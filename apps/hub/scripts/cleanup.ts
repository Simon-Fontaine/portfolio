/**
 * Apply a reviewed list of text changes to the hub database, with a dry run
 * and a before/after report. The list itself contains private data, so it
 * lives next to the database (git-ignored), never in the repository:
 *
 *   npx tsx apps/hub/scripts/cleanup.ts [changes.json]            # dry run on a copy
 *   npx tsx apps/hub/scripts/cleanup.ts [changes.json] --apply    # backup, then apply `text`
 *   npx tsx apps/hub/scripts/cleanup.ts [changes.json] --apply --facts
 *
 * Default list: `<HUB_DATA_DIR>/cleanup-2026-12.json`, shaped as
 * `{ text: Change[], facts: Change[], questions: string[] }`. `facts` are
 * corrections of facts, applied only with --facts after approval. Each change
 * states the value it replaces; a record that changed since is skipped.
 * The report goes to docs/data-cleanup-report.md (git-ignored).
 */
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "../src/paths";
import {
  backupsDir,
  openHub,
  resolveDataDir,
  snapshotTo,
} from "../src/server/db";

const TABLES = [
  "applications",
  "events",
  "activities",
  "files",
  "settings",
] as const;
type Table = (typeof TABLES)[number];

interface Change {
  table: Table;
  id: number;
  field: string;
  before: string | null;
  after: string | null;
  why: string;
}

type Db = ReturnType<typeof openHub>;
type State = "todo" | "done" | "changed" | "absent";

function load(file: string) {
  const data = JSON.parse(readFileSync(file, "utf8")) as {
    text: Change[];
    facts?: Change[];
    questions?: string[];
  };
  for (const c of [...data.text, ...(data.facts ?? [])])
    if (!TABLES.includes(c.table) || !/^[a-z_]+$/.test(c.field))
      throw new Error(`Invalid change: ${JSON.stringify(c)}`);
  return {
    text: data.text,
    facts: data.facts ?? [],
    questions: data.questions ?? [],
  };
}

function plan(db: Db, changes: Change[]) {
  return changes.map((c) => {
    const row = db.sqlite
      .prepare(`SELECT ${c.field} AS v FROM ${c.table} WHERE id = ?`)
      .get(c.id) as { v: unknown } | undefined;
    const now = row ? row.v : undefined;
    const state: State =
      now === undefined
        ? "absent"
        : now === c.after
          ? "done"
          : now === c.before
            ? "todo"
            : "changed";
    const where =
      c.table === "applications"
        ? `Candidature n° ${c.id} (${(db.sqlite.prepare("SELECT company FROM applications WHERE id = ?").get(c.id) as { company?: string } | undefined)?.company ?? "?"})`
        : c.table === "events"
          ? `Suivi n° ${c.id}`
          : c.table === "activities"
            ? `Démarche n° ${c.id}`
            : c.table === "files"
              ? `Fichier n° ${c.id}`
              : "Paramètres";
    return { ...c, state, where };
  });
}
type Planned = ReturnType<typeof plan>[number];

function apply(db: Db, rows: Planned[]) {
  const now = new Date().toISOString();
  db.sqlite.transaction(() => {
    for (const r of rows.filter((x) => x.state === "todo")) {
      const stamp = r.table === "files" ? "" : ", updated_at = @now";
      db.sqlite
        .prepare(
          `UPDATE ${r.table} SET ${r.field} = @after${stamp} WHERE id = @id`,
        )
        .run({ after: r.after, id: r.id, now });
    }
  })();
}

const markApplied = (rows: Planned[]): Planned[] =>
  rows.map((r) => (r.state === "todo" ? { ...r, state: "done" } : r));

const show = (v: unknown) =>
  v === null || v === undefined || v === ""
    ? "*(vide)*"
    : String(v).replace(/\|/g, "\\|");

const STATE_FR: Record<State, string> = {
  todo: "à appliquer",
  done: "appliqué",
  changed: "ignoré (valeur modifiée depuis)",
  absent: "ignoré (introuvable)",
};

function report(
  text: Planned[],
  facts: Planned[],
  questions: string[],
  info: { mode: string; dbPath: string; backup: string | null; list: string },
) {
  const table = (rows: Planned[]) => [
    "| Où | Champ | Avant | Après | Pourquoi | État |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      (r) =>
        `| ${r.where} | ${r.field} | ${show(r.before)} | ${show(r.after)} | ${r.why} | ${STATE_FR[r.state]} |`,
    ),
  ];
  const count = (s: State) => text.filter((r) => r.state === s).length;
  return [
    "# Nettoyage des données",
    "",
    "> Fichier privé (git-ignoré) : il contient des données personnelles. Ne pas le publier.",
    "",
    `- Mode : ${info.mode}`,
    `- Base : \`${info.dbPath}\``,
    `- Liste des modifications : \`${info.list}\``,
    `- Sauvegarde avant modification : ${info.backup ? `\`${info.backup}\`` : "aucune (simulation sur une copie)"}`,
    "",
    "## Résumé",
    "",
    `- ${text.length} modifications de texte : ${count("todo")} à appliquer, ${count("done")} appliquées, ${count("changed") + count("absent")} ignorées.`,
    `- ${facts.length} corrections de faits, appliquées seulement avec \`--facts\`.`,
    `- ${questions.length} questions.`,
    "",
    "Rien d'autre n'est changé : dates, entreprises, postes, statuts, types d'événements et fichiers envoyés restent identiques.",
    "",
    "## Modifications de texte",
    "",
    ...table(text),
    "",
    "## Corrections de faits (à valider)",
    "",
    ...table(facts),
    "",
    "## Questions",
    "",
    ...questions.map((q) => `- ${q}`),
    "",
  ].join("\n");
}

function main() {
  const args = process.argv.slice(2);
  const applyIt = args.includes("--apply");
  const withFacts = args.includes("--facts");
  const dataDir = resolveDataDir();
  const list = path.resolve(
    args.find((a) => !a.startsWith("--")) ??
      path.join(dataDir, "cleanup-2026-12.json"),
  );
  const { text, facts, questions } = load(list);
  if (!existsSync(path.join(dataDir, "hub.sqlite")))
    throw new Error(`No database in ${dataDir}`);

  let workDir = dataDir;
  if (!applyIt) {
    // Dry run: copy the database (and old files, for a migration) to a temp folder.
    workDir = mkdtempSync(path.join(os.tmpdir(), "hub-cleanup-"));
    for (const f of ["hub.sqlite", "hub.sqlite-wal", "hub.sqlite-shm"])
      if (existsSync(path.join(dataDir, f)))
        copyFileSync(path.join(dataDir, f), path.join(workDir, f));
    if (existsSync(path.join(dataDir, "files")))
      cpSync(path.join(dataDir, "files"), path.join(workDir, "files"), {
        recursive: true,
      });
  }
  const db = openHub(workDir);
  try {
    let backup: string | null = null;
    if (applyIt) {
      backup = path.join(
        backupsDir(dataDir),
        `pre-cleanup-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`,
      );
      snapshotTo(db.sqlite, backup);
    }
    const textRows = plan(db, text);
    const factRows = plan(db, facts);
    if (applyIt) {
      apply(db, textRows);
      if (withFacts) apply(db, factRows);
    }
    const mode = applyIt
      ? withFacts
        ? "appliqué (texte et faits)"
        : "appliqué (texte seulement)"
      : "simulation (aucune écriture dans votre base)";
    const out = path.join(REPO_ROOT, "docs", "data-cleanup-report.md");
    writeFileSync(
      out,
      report(
        applyIt ? markApplied(textRows) : textRows,
        applyIt && withFacts ? markApplied(factRows) : factRows,
        questions,
        { mode, dbPath: path.join(dataDir, "hub.sqlite"), backup, list },
      ),
    );
    console.log(
      `${mode}: ${textRows.filter((r) => r.state === "todo").length} text changes to apply, ${textRows.filter((r) => r.state === "changed" || r.state === "absent").length} skipped. Report: ${out}`,
    );
  } finally {
    db.close();
    if (!applyIt) rmSync(workDir, { recursive: true, force: true });
  }
}

main();
