/**
 * Hub services on a real SQLite database: migration of an old database,
 * application lifecycle, honest provenance, Forem report, backups.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import Database from "better-sqlite3";
import { closePdfBrowser } from "../apps/hub/src/documents";
import {
  addEvent,
  attachOriginal,
  buildForemReport,
  buildForemXlsx,
  checkUpload,
  createActivity,
  createApplication,
  createCv,
  createLetter,
  dailyBackup,
  defaultPeriod,
  duplicateDocument,
  exportBackup,
  findRepeats,
  getApplication,
  getDocument,
  getFile,
  getToday,
  inspectBackup,
  listActivities,
  listBackups,
  markAsSent,
  openHub,
  openMemoryHub,
  parseDateInput,
  restoreBackup,
  safeFilename,
  setApplicationDeleted,
  updateActivity,
  updateApplication,
  updateDocument,
  updateSettings,
} from "../apps/hub/src/server";
import { addFile } from "../apps/hub/src/server/files";
import { LATEST_VERSION } from "../apps/hub/src/server/migrations";

const tmp = () => mkdtempSync(path.join(os.tmpdir(), "hub-test-"));
after(async () => {
  await closePdfBrowser();
});

describe("dates", () => {
  test("Belgian and ISO input, precision kept by the format", () => {
    assert.equal(parseDateInput("19/11/2026"), "2026-11-19");
    assert.equal(parseDateInput("2026-11-19"), "2026-11-19");
    assert.equal(parseDateInput("11/2026"), "2026-11");
    assert.equal(parseDateInput("2026"), "2026");
    assert.equal(parseDateInput("31/02/2026"), null);
    assert.equal(parseDateInput("13/2026"), null);
  });
});

describe("migration of a version-2 database (the schema before consolidation)", () => {
  test("keeps every record and value, moves files into the database, and snapshots first", () => {
    const dir = tmp();
    try {
      // Build a v2 database exactly like the previous hub did.
      const sqlite = new Database(path.join(dir, "hub.sqlite"));
      for (const name of ["0001_init.sql", "0002_fts5_search.sql"])
        for (const sql of readFileSync(
          path.join("apps/hub/migrations", name),
          "utf8",
        ).split("--> statement-breakpoint"))
          if (sql.trim()) sqlite.exec(sql);
      sqlite.exec(
        `CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT, created_at NUMERIC);
         INSERT INTO __drizzle_migrations VALUES (1, 'a', 1), (2, 'b', 2);`,
      );
      const t = "2026-12-01T10:00:00.000Z";
      mkdirSync(path.join(dir, "files", "documents"), { recursive: true });
      const pdf = Buffer.from("%PDF-1.7 fake letter");
      writeFileSync(path.join(dir, "files", "documents", "letter.pdf"), pdf);
      const sha = execFileSync(process.execPath, [
        "-e",
        `process.stdout.write(require('crypto').createHash('sha256').update(require('fs').readFileSync(${JSON.stringify(path.join(dir, "files", "documents", "letter.pdf"))})).digest('hex'))`,
      ]).toString();
      sqlite.exec(`
        INSERT INTO settings (id, owner_name, owner_intro, owner_since, stale_after_days, default_language, updated_at)
          VALUES (1, 'Simon Fontaine', 'Intro', '2026-08-04', 21, 'fr', '${t}');
        INSERT INTO companies (id, name, normalized_name, website, created_at, updated_at)
          VALUES (1, 'Acme SA', 'acme', 'https://acme.example', '${t}', '${t}');
        INSERT INTO contacts (id, company_id, name, role, created_at, updated_at)
          VALUES (1, 1, 'Mme Dupont', 'RH', '${t}', '${t}');
        INSERT INTO applications (id, legacy_id, company_id, contact_id, date, date_precision, position, kind, language, channel, status, notes, verify, next_action_at, next_action_precision, created_at, updated_at)
          VALUES (1, 1, 1, 1, '2026-10-01', 'day', 'Dev', 'offer', 'fr', 'Indeed', 'sent', 'Note privée', 'Vérifier la date', '2026-12', 'month', '${t}', '${t}');
        INSERT INTO events (id, application_id, date, date_precision, kind, note, created_at, updated_at)
          VALUES (1, 1, '2026-10-02', 'day', 'acknowledged', NULL, '${t}', '${t}');
        INSERT INTO activities (id, date, kind, organisation, title, verify, created_at, updated_at)
          VALUES (1, '2026-08-04', 'forem', 'Le Forem', 'Inscription', 'Suite à compléter', '${t}', '${t}');
        INSERT INTO documents (id, application_id, kind, version, lang, title, slug, content_json, locked, provenance, sent_at, pdf_rel_path, pdf_sha256, created_at, updated_at)
          VALUES (1, 1, 'letter', 1, 'fr', 'Simon_Fontaine_LM_Acme', 'x', '{"name":"x","lang":"fr","company":"Acme SA","date":"2026-10-01","paragraphs":["Bonjour."]}', 1, 'reconstructed', '2026-10-01', 'files/documents/letter.pdf', '${sha}', '${t}', '${t}'),
                 (2, 1, 'cv', 1, 'fr', 'Simon_Fontaine_CV_FR', 'generic', '{"variant":"generic","lang":"fr","source":"v1-migration"}', 1, 'reconstructed', '2026-10-01', NULL, NULL, '${t}', '${t}');
        INSERT INTO sent_attachments (id, application_id, document_id, label, kind, file_rel_path, file_sha256, provenance, provenance_source, sent_at, created_at)
          VALUES (1, 1, 1, 'Simon_Fontaine_LM_Acme.pdf', 'letter', 'files/documents/letter.pdf', '${sha}', 'reconstructed', 'Rendu à nouveau', '2026-10-01', '${t}'),
                 (2, 1, NULL, 'Évaluation de stage', 'internship_eval', NULL, NULL, 'missing', NULL, '2026-10-01', '${t}');
      `);
      sqlite.close();

      const ctx = openHub(dir);
      try {
        assert.equal(
          ctx.sqlite.pragma("user_version", { simple: true }),
          LATEST_VERSION,
        );
        assert.ok(
          readdirSync(path.join(dir, "backups")).some((f) =>
            f.startsWith("pre-migration-v2-to-v3"),
          ),
          "a snapshot is taken before migrating",
        );
        const app = getApplication(ctx, 1);
        assert.ok(app);
        assert.equal(app.company, "Acme SA");
        assert.equal(app.contact, "Mme Dupont (RH)");
        assert.equal(app.nextActionAt, "2026-12");
        assert.match(app.notes ?? "", /Note privée/);
        assert.match(app.notes ?? "", /À vérifier : Vérifier la date/);
        assert.match(app.notes ?? "", /Site : https:\/\/acme\.example/);
        assert.equal(app.events.length, 1);
        assert.equal(app.documents.length, 1, "the v1 CV stub is not kept");
        // letter + missing evaluation + the CV recorded as sent (no bytes on disk)
        assert.equal(app.files.length, 3);
        assert.ok(app.files.some((f) => f.kind === "cv" && !f.hasData));
        const letter = app.files.find((f) => f.kind === "letter");
        assert.equal(letter?.provenance, "reconstructed");
        assert.equal(letter?.hasData, true);
        assert.deepEqual(getFile(ctx, letter?.id ?? 0)?.data, pdf);
        const evaluation = app.files.find((f) => f.kind === "other");
        assert.equal(evaluation?.provenance, "missing");
        assert.equal(evaluation?.hasData, false);
        assert.equal(defaultPeriod(ctx, "2026-12-01").from, "2026-08-04");
      } finally {
        ctx.close();
      }
      // Opening again is a no-op.
      const again = openHub(dir);
      assert.equal(getApplication(again, 1)?.company, "Acme SA");
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("application lifecycle", () => {
  test("draft → tailored CV and letter → sent with frozen originals → follow-up → Forem", async () => {
    const ctx = openMemoryHub();
    try {
      updateSettings(ctx, {
        ownerName: "Simon Fontaine",
        ownerIntro: "Bachelier",
        foremRegisteredOn: "04/08/2026",
        staleAfterDays: 21,
      });
      const first = createApplication(ctx, {
        company: "Acme SA",
        position: "Développeur junior",
        date: "2026-11-02",
        status: "sent",
        channel: "Indeed",
        notes: "PRIVATE-NOTE",
      });
      const { id, repeats } = createApplication(ctx, {
        company: "ACME",
        position: "Analyste",
        contact: "Madame Dupont",
        location: "Bruxelles",
        date: "2026-11-20",
        channel: "Site de l'entreprise",
      });
      assert.deepEqual(
        repeats.map((r) => r.id),
        [first.id],
        "a second application to the same company is flagged",
      );
      assert.equal(findRepeats(ctx, "acme s.a.").length, 2);

      const cv = createCv(ctx, {
        applicationId: id,
        variantId: "cybersecurity",
        lang: "fr",
      });
      const letter = createLetter(ctx, { applicationId: id });
      const letterDoc = getDocument(ctx, letter.id);
      assert.ok(letterDoc);
      const content = JSON.parse(letterDoc.content);
      assert.equal(content.company, "ACME");
      assert.equal(content.greeting, "Madame Dupont,");
      assert.equal(content.subject, "Candidature au poste de Analyste");
      updateDocument(ctx, letter.id, {
        content: { ...content, paragraphs: ["Premier paragraphe."] },
      });

      // Drafts never reach the Forem report.
      const before = buildForemReport(ctx, undefined, "2026-12-01");
      assert.equal(before.applications.length, 1);

      await markAsSent(ctx, id, {
        date: "2026-11-21",
        documentIds: [cv.id, letter.id],
      });
      const sent = getApplication(ctx, id);
      assert.ok(sent);
      assert.equal(sent.status, "sent");
      assert.equal(sent.date, "2026-11-21");
      const frozen = sent.files.filter((f) => f.role === "sent");
      assert.equal(frozen.length, 2);
      assert.ok(frozen.every((f) => f.provenance === "original" && f.hasData));
      assert.throws(
        () => updateDocument(ctx, cv.id, { title: "x" }),
        /ne peut plus changer/,
      );
      const copy = duplicateDocument(ctx, cv.id);
      assert.doesNotThrow(() => updateDocument(ctx, copy.id, { title: "v2" }));

      const followUp = addEvent(ctx, {
        applicationId: id,
        date: "2026-11-25",
        kind: "interview",
        time: "14h30",
        note: "Entretien RH",
      });
      assert.equal(followUp.status, "in_progress");

      createActivity(ctx, {
        date: "2026-08-04",
        kind: "forem",
        organisation: "Le Forem",
        title: "Inscription comme demandeur d'emploi",
        notes: "PRIVATE-ACTIVITY-NOTE",
      });

      const report = buildForemReport(ctx, undefined, "2026-12-01");
      assert.equal(report.period.from, "2026-08-04");
      assert.equal(report.applications.length, 2);
      assert.equal(report.activities.length, 1);
      assert.match(report.applications[1].timeline[0], /\(14:30\) : Entretien/);
      const text = JSON.stringify(report);
      assert.ok(!text.includes("PRIVATE"), "private notes never leak");
      const xlsx = buildForemXlsx(report);
      assert.equal(xlsx.subarray(0, 2).toString(), "PK");

      setApplicationDeleted(ctx, first.id, true);
      assert.equal(
        buildForemReport(ctx, undefined, "2026-12-01").applications.length,
        1,
      );
      setApplicationDeleted(ctx, first.id, false);

      const today = getToday(ctx, "2026-12-30");
      assert.ok(
        today.stale.some((i) => i.href === `/applications/${first.id}`),
      );
    } finally {
      ctx.close();
    }
  });
});

describe("patches", () => {
  test("a partial update never resets fields it does not mention", () => {
    const ctx = openMemoryHub();
    try {
      const { id } = createApplication(ctx, {
        company: "X",
        date: "2026-10-01",
        status: "in_progress",
        kind: "agency",
        language: "en",
        channel: "Indeed",
      });
      updateApplication(ctx, id, { notes: "Une note" });
      const app = getApplication(ctx, id);
      assert.equal(app?.status, "in_progress");
      assert.equal(app?.kind, "agency");
      assert.equal(app?.language, "en");
      assert.equal(app?.channel, "Indeed");
      assert.equal(app?.notes, "Une note");
      const act = createActivity(ctx, {
        date: "2026-10-02",
        kind: "session",
        organisation: "Forem",
        title: "Séance",
      });
      updateActivity(ctx, act.id, { outcome: "Présent" });
      assert.equal(listActivities(ctx)[0].kind, "session");
    } finally {
      ctx.close();
    }
  });
});

describe("provenance", () => {
  test("original requires bytes; missing is filled in place; reconstructed stays next to the original", () => {
    const ctx = openMemoryHub();
    try {
      const { id } = createApplication(ctx, {
        company: "X",
        date: "2026-10-01",
        status: "sent",
      });
      assert.throws(
        () =>
          addFile(ctx, {
            applicationId: id,
            role: "sent",
            label: "CV",
            filename: null,
            mime: null,
            data: null,
            provenance: "original",
          }),
        /needs its bytes/,
      );
      const missing = addFile(ctx, {
        applicationId: id,
        role: "sent",
        label: "Évaluation",
        filename: null,
        mime: null,
        data: null,
        provenance: "missing",
      });
      const rebuilt = addFile(ctx, {
        applicationId: id,
        role: "sent",
        kind: "cv",
        label: "CV.pdf",
        filename: "CV.pdf",
        mime: "application/pdf",
        data: Buffer.from("%PDF rebuilt"),
        provenance: "reconstructed",
      });
      const upload = { filename: "eval.pdf", data: Buffer.from("%PDF eval") };
      assert.throws(
        () => attachOriginal(ctx, missing.id, upload, " "),
        /d'où vient/,
      );
      attachOriginal(ctx, missing.id, upload, "E-mail envoyé le 01/10");
      assert.equal(getFile(ctx, missing.id)?.provenance, "original");
      attachOriginal(
        ctx,
        rebuilt.id,
        { filename: "CV.pdf", data: Buffer.from("%PDF sent") },
        "E-mail envoyé",
      );
      const files = getApplication(ctx, id)?.files ?? [];
      assert.deepEqual(files.map((f) => f.provenance).sort(), [
        "original",
        "original",
        "reconstructed",
      ]);
    } finally {
      ctx.close();
    }
  });

  test("uploads: allowed types and size only, safe names", () => {
    assert.throws(() => checkUpload("run.exe", 10), /refusé/);
    assert.throws(() => checkUpload("big.pdf", 26 * 1024 * 1024), /lourd/);
    assert.equal(checkUpload("Preuve.PDF", 10).mime, "application/pdf");
    assert.equal(safeFilename("../../etc/passwd"), "passwd");
    assert.equal(safeFilename('a<b>:"c".pdf'), "a_b_c_.pdf");
  });
});

describe("backups", () => {
  test("daily snapshot, download, and restore with a safety copy", () => {
    const dir = tmp();
    try {
      let ctx = openHub(dir);
      createApplication(ctx, { company: "Before", date: "2026-11-01" });
      assert.ok(dailyBackup(ctx, "2026-12-01"));
      assert.equal(dailyBackup(ctx, "2026-12-01"), null, "once a day");
      const bytes = exportBackup(ctx);
      assert.equal(
        inspectBackup(path.join(dir, "backups", "hub-2026-12-01.sqlite"))
          .applications,
        1,
      );

      createApplication(ctx, { company: "After", date: "2026-11-02" });
      const result = restoreBackup(ctx, bytes);
      assert.ok(existsSync(result.safetyCopy));
      ctx = openHub(dir);
      assert.deepEqual(
        ctx.sqlite.prepare("SELECT company FROM applications").all(),
        [{ company: "Before" }],
      );
      assert.ok(listBackups(ctx).some((b) => b.name.startsWith("pre-restore")));
      assert.throws(
        () => restoreBackup(ctx, Buffer.from("not a database")),
        /Sauvegarde refusée/,
      );
      ctx.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
