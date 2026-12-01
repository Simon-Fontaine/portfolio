/**
 * Backups & Export/Import:
 * - Daily SQLite `VACUUM INTO` snapshots (retaining the last 60 days).
 * - Human-readable validated JSON export (`schemaVersion: 2`).
 * - Full ZIP backup (`backup.json` + consistent `VACUUM INTO` `hub.sqlite` + all binary files + `manifest.json`).
 * - Validated JSON/ZIP import with diff preview AND automatic pre-import backup.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { nowIso, todayBrussels } from "../dates";
import type { HubContext } from "../db/client";
import {
  activities,
  applications,
  companies,
  contacts,
  documents,
  events,
  evidence,
  sentAttachments,
  settings,
} from "../db/schema";
import { resolveSafeDataPath, sha256Buffer } from "../files";
import { type HubBackupPayload, hubBackupPayloadSchema } from "../validation";
import { createZip, readZip, type ZipEntry } from "../zip";
import { rebuildSearchIndex } from "./search";

const DAILY_BACKUP_RE = /^hub-(\d{4}-\d{2}-\d{2})\.sqlite$/;

export interface DailyBackupResult {
  created: boolean;
  path: string;
  pruned: string[];
}

function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Create a consistent daily SQLite backup via `VACUUM INTO`, keeping the latest
 * `retentionDays` (default 60) daily snapshots and pruning older ones.
 */
export function createDailySnapshot(
  ctx: HubContext,
  options?: { today?: string; retentionDays?: number; force?: boolean },
): DailyBackupResult {
  const today = options?.today ?? todayBrussels();
  const retentionDays = options?.retentionDays ?? 60;
  const backupsDir = path.join(ctx.dataDir, "backups");
  mkdirSync(backupsDir, { recursive: true });

  const targetPath = path.join(backupsDir, `hub-${today}.sqlite`);
  let created = false;
  if (!existsSync(targetPath) || options?.force) {
    if (existsSync(targetPath)) rmSync(targetPath, { force: true });
    ctx.sqlite.exec(`VACUUM INTO ${sqlStringLiteral(targetPath)};`);
    created = true;
  }

  const dailyFiles = readdirSync(backupsDir)
    .filter((f) => DAILY_BACKUP_RE.test(f))
    .sort();
  const pruned: string[] = [];
  while (dailyFiles.length > retentionDays) {
    const oldest = dailyFiles.shift();
    if (!oldest) break;
    rmSync(path.join(backupsDir, oldest), { force: true });
    pruned.push(oldest);
  }

  return { created, path: targetPath, pruned };
}

export function listSnapshots(ctx: HubContext) {
  const backupsDir = path.join(ctx.dataDir, "backups");
  if (!existsSync(backupsDir)) return [];
  return readdirSync(backupsDir)
    .filter((f) => f.endsWith(".sqlite") || f.endsWith(".zip"))
    .sort()
    .reverse()
    .map((name) => {
      const full = path.join(backupsDir, name);
      const st = statSync(full);
      return {
        name,
        sizeBytes: st.size,
        modifiedAt: st.mtime.toISOString(),
      };
    });
}

/** Export the entire relational database as human-readable validated JSON. */
export function exportJsonBackup(ctx: HubContext): HubBackupPayload {
  const s = ctx.db.select().from(settings).get();
  if (!s) throw new Error("Settings row missing");

  const payload: HubBackupPayload = {
    schemaVersion: 2,
    exportedAt: nowIso(),
    settings: {
      ownerName: s.ownerName,
      ownerIntro: s.ownerIntro,
      ownerSince: s.ownerSince,
      staleAfterDays: s.staleAfterDays,
      defaultLanguage: s.defaultLanguage,
      updatedAt: s.updatedAt,
    },
    companies: ctx.db.select().from(companies).orderBy(asc(companies.id)).all(),
    contacts: ctx.db.select().from(contacts).orderBy(asc(contacts.id)).all(),
    applications: ctx.db
      .select()
      .from(applications)
      .orderBy(asc(applications.id))
      .all(),
    events: ctx.db.select().from(events).orderBy(asc(events.id)).all(),
    documents: ctx.db.select().from(documents).orderBy(asc(documents.id)).all(),
    sentAttachments: ctx.db
      .select()
      .from(sentAttachments)
      .orderBy(asc(sentAttachments.id))
      .all(),
    activities: ctx.db
      .select()
      .from(activities)
      .orderBy(asc(activities.id))
      .all(),
    evidence: ctx.db.select().from(evidence).orderBy(asc(evidence.id)).all(),
  };

  return hubBackupPayloadSchema.parse(payload);
}

function walkBinaryFiles(dir: string, root: string): string[] {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkBinaryFiles(full, root));
    } else {
      out.push(path.relative(root, full).replace(/\\/g, "/"));
    }
  }
  return out;
}

/**
 * Full ZIP backup containing:
 * - `backup.json` (human-readable validated JSON export)
 * - `hub.sqlite` (consistent `VACUUM INTO` copy)
 * - Every file under `<HUB_DATA_DIR>/files/**`
 * - `manifest.json` (SHA-256 digests of every included binary file)
 */
export function exportZipBackup(ctx: HubContext): Buffer {
  const jsonPayload = exportJsonBackup(ctx);
  const tmpSqlite = path.join(
    ctx.dataDir,
    "backups",
    `.tmp-export-${Date.now()}.sqlite`,
  );
  mkdirSync(path.dirname(tmpSqlite), { recursive: true });
  ctx.sqlite.exec(`VACUUM INTO ${sqlStringLiteral(tmpSqlite)};`);
  const sqliteBytes = readFileSync(tmpSqlite);
  rmSync(tmpSqlite, { force: true });

  const entries: ZipEntry[] = [
    {
      name: "backup.json",
      data: Buffer.from(`${JSON.stringify(jsonPayload, null, 2)}\n`, "utf8"),
    },
    { name: "hub.sqlite", data: sqliteBytes },
  ];

  const filesRoot = path.join(ctx.dataDir, "files");
  const relFiles = walkBinaryFiles(filesRoot, ctx.dataDir);
  const manifest: Record<string, { sha256: string; sizeBytes: number }> = {};

  for (const rel of relFiles) {
    const data = readFileSync(resolveSafeDataPath(ctx.dataDir, rel));
    entries.push({ name: rel, data });
    manifest[rel] = { sha256: sha256Buffer(data), sizeBytes: data.length };
  }

  entries.push({
    name: "manifest.json",
    data: Buffer.from(
      `${JSON.stringify(
        {
          schemaVersion: 2,
          exportedAt: jsonPayload.exportedAt,
          sqliteSha256: sha256Buffer(sqliteBytes),
          files: manifest,
        },
        null,
        2,
      )}\n`,
      "utf8",
    ),
  });

  return createZip(entries);
}

export interface ParsedBackupInput {
  payload: HubBackupPayload;
  files: Map<string, Buffer>;
}

/** Parse and strictly validate either a JSON backup or a ZIP backup buffer. */
export function parseBackupInput(input: Buffer | string): ParsedBackupInput {
  if (
    Buffer.isBuffer(input) &&
    input.length >= 4 &&
    input.readUInt32LE(0) === 0x04034b50
  ) {
    const entries = readZip(input);
    const jsonBuf = entries.get("backup.json");
    if (!jsonBuf) {
      throw new Error("Invalid backup ZIP: missing backup.json");
    }
    const payload = hubBackupPayloadSchema.parse(
      JSON.parse(jsonBuf.toString("utf8")),
    );
    const files = new Map<string, Buffer>();
    for (const [name, data] of entries) {
      if (name.startsWith("files/")) {
        files.set(name, data);
      }
    }
    return { payload, files };
  }

  const rawText = Buffer.isBuffer(input) ? input.toString("utf8") : input;
  const payload = hubBackupPayloadSchema.parse(JSON.parse(rawText));
  return { payload, files: new Map() };
}

export interface TableDiffCounts {
  before: number;
  incoming: number;
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
}

export interface BackupImportPreview {
  exportedAt: string;
  tables: Record<
    | "companies"
    | "contacts"
    | "applications"
    | "events"
    | "documents"
    | "sentAttachments"
    | "activities"
    | "evidence",
    TableDiffCounts
  >;
  binaryFilesIncoming: number;
  binaryFilesNew: number;
}

function diffById<T extends { id: number }>(
  current: T[],
  incoming: T[],
): TableDiffCounts {
  const currentMap = new Map(current.map((r) => [r.id, JSON.stringify(r)]));
  const incomingMap = new Map(incoming.map((r) => [r.id, JSON.stringify(r)]));
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const [id, json] of incomingMap) {
    const prev = currentMap.get(id);
    if (prev === undefined) added++;
    else if (prev === json) unchanged++;
    else updated++;
  }
  let removed = 0;
  for (const id of currentMap.keys()) {
    if (!incomingMap.has(id)) removed++;
  }
  return {
    before: current.length,
    incoming: incoming.length,
    added,
    updated,
    removed,
    unchanged,
  };
}

/** Preview exact table-by-table and binary-file changes before applying a restore. */
export function previewBackupImport(
  ctx: HubContext,
  input: Buffer | string,
): BackupImportPreview {
  const current = exportJsonBackup(ctx);
  const { payload, files } = parseBackupInput(input);

  let binaryFilesNew = 0;
  for (const rel of files.keys()) {
    if (!existsSync(resolveSafeDataPath(ctx.dataDir, rel))) {
      binaryFilesNew++;
    }
  }

  return {
    exportedAt: payload.exportedAt,
    tables: {
      companies: diffById(current.companies, payload.companies),
      contacts: diffById(current.contacts, payload.contacts),
      applications: diffById(current.applications, payload.applications),
      events: diffById(current.events, payload.events),
      documents: diffById(current.documents, payload.documents),
      sentAttachments: diffById(
        current.sentAttachments,
        payload.sentAttachments,
      ),
      activities: diffById(current.activities, payload.activities),
      evidence: diffById(current.evidence, payload.evidence),
    },
    binaryFilesIncoming: files.size,
    binaryFilesNew,
  };
}

/**
 * Restore a validated JSON or ZIP backup:
 * 1. Creates an automatic pre-import SQLite snapshot in `<HUB_DATA_DIR>/backups/`.
 * 2. Restores binary files safely inside `<HUB_DATA_DIR>/files/`.
 * 3. Replaces all tables inside a single atomic transaction and rebuilds the FTS5 index.
 */
export function applyBackupImport(
  ctx: HubContext,
  input: Buffer | string,
): { preImportBackupPath: string; preview: BackupImportPreview } {
  const { payload, files } = parseBackupInput(input);
  const preview = previewBackupImport(ctx, input);

  // Automatic pre-import backup before modifying anything.
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const preImportBackupPath = path.join(
    ctx.dataDir,
    "backups",
    `pre-import-${stamp}.sqlite`,
  );
  mkdirSync(path.dirname(preImportBackupPath), { recursive: true });
  ctx.sqlite.exec(`VACUUM INTO ${sqlStringLiteral(preImportBackupPath)};`);

  // Write binary files safely inside HUB_DATA_DIR/files/.
  for (const [rel, data] of files) {
    const dest = resolveSafeDataPath(ctx.dataDir, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  }

  const restoreTx = ctx.sqlite.transaction(() => {
    // Delete in reverse FK order.
    ctx.db.delete(evidence).run();
    ctx.db.delete(sentAttachments).run();
    ctx.db.delete(documents).run();
    ctx.db.delete(events).run();
    ctx.db.delete(activities).run();
    ctx.db.delete(applications).run();
    ctx.db.delete(contacts).run();
    ctx.db.delete(companies).run();

    ctx.db
      .update(settings)
      .set({
        ownerName: payload.settings.ownerName,
        ownerIntro: payload.settings.ownerIntro,
        ownerSince: payload.settings.ownerSince,
        staleAfterDays: payload.settings.staleAfterDays,
        defaultLanguage: payload.settings.defaultLanguage,
        updatedAt: payload.settings.updatedAt,
      })
      .where(eq(settings.id, 1))
      .run();

    if (payload.companies.length) {
      ctx.db.insert(companies).values(payload.companies).run();
    }
    if (payload.contacts.length) {
      ctx.db.insert(contacts).values(payload.contacts).run();
    }
    if (payload.applications.length) {
      ctx.db.insert(applications).values(payload.applications).run();
    }
    if (payload.events.length) {
      ctx.db.insert(events).values(payload.events).run();
    }
    if (payload.documents.length) {
      ctx.db.insert(documents).values(payload.documents).run();
    }
    if (payload.sentAttachments.length) {
      ctx.db.insert(sentAttachments).values(payload.sentAttachments).run();
    }
    if (payload.activities.length) {
      ctx.db.insert(activities).values(payload.activities).run();
    }
    if (payload.evidence.length) {
      ctx.db.insert(evidence).values(payload.evidence).run();
    }
  });

  restoreTx();
  rebuildSearchIndex(ctx);

  return { preImportBackupPath, preview };
}
