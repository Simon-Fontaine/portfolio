/**
 * Backups & Export/Import:
 * - Daily SQLite `VACUUM INTO` snapshots (retaining the last 60 days).
 * - Weekly full ZIP snapshots (database + all binary files).
 * - Optional secondary backup mirror (`HUB_BACKUP_MIRROR_DIR` env var or `settings.backupMirrorDir`,
 *   e.g. a OneDrive folder) receiving copies of daily snapshots & weekly full ZIPs.
 * - Backup health check reporting last successful backup time + >7-day stale warning.
 * - Human-readable validated JSON export (`schemaVersion: 2`).
 * - Validated JSON/ZIP import with diff preview AND automatic pre-import backup.
 */
import {
  copyFileSync,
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
import { isoWeekInfo, nowIso, todayBrussels } from "../dates";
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
const WEEKLY_BACKUP_RE = /^hub-full-(\d{4}-W\d{2})\.zip$/;

export interface DailyBackupResult {
  created: boolean;
  path: string;
  pruned: string[];
  mirrorPath: string | null;
  mirrorError: string | null;
}

export interface WeeklyBackupResult {
  created: boolean;
  path: string;
  mirrorPath: string | null;
  mirrorError: string | null;
}

export interface BackupHealth {
  lastBackupAt: string | null;
  lastMirrorBackupAt: string | null;
  mirrorDir: string | null;
  mirrorConfigured: boolean;
  daysSinceLastBackup: number | null;
  isStale: boolean;
}

function sqlStringLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function resolveBackupMirrorDir(ctx: HubContext): string | null {
  const s = ctx.db.select().from(settings).where(eq(settings.id, 1)).get();
  const configured =
    s?.backupMirrorDir?.trim() || process.env.HUB_BACKUP_MIRROR_DIR?.trim();
  return configured ? path.resolve(configured) : null;
}

function pruneMatchingFiles(
  dir: string,
  pattern: RegExp,
  keepCount: number,
): string[] {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir)
    .filter((f) => pattern.test(f))
    .sort();
  const pruned: string[] = [];
  while (files.length > keepCount) {
    const oldest = files.shift();
    if (!oldest) break;
    rmSync(path.join(dir, oldest), { force: true });
    pruned.push(oldest);
  }
  return pruned;
}

/**
 * Create a consistent daily SQLite backup via `VACUUM INTO`, keeping the latest
 * `retentionDays` (default 60) daily snapshots and mirroring to `HUB_BACKUP_MIRROR_DIR`
 * when configured.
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

  const pruned = pruneMatchingFiles(backupsDir, DAILY_BACKUP_RE, retentionDays);
  const now = nowIso();
  if (created) {
    ctx.db
      .update(settings)
      .set({ lastBackupAt: now, updatedAt: now })
      .where(eq(settings.id, 1))
      .run();
  }

  let mirrorPath: string | null = null;
  let mirrorError: string | null = null;
  const mirrorRoot = resolveBackupMirrorDir(ctx);
  if (mirrorRoot) {
    try {
      const mirrorDaily = path.join(mirrorRoot, "daily");
      mkdirSync(mirrorDaily, { recursive: true });
      mirrorPath = path.join(mirrorDaily, `hub-${today}.sqlite`);
      if (!existsSync(mirrorPath) || created || options?.force) {
        copyFileSync(targetPath, mirrorPath);
        pruneMatchingFiles(mirrorDaily, DAILY_BACKUP_RE, retentionDays);
        ctx.db
          .update(settings)
          .set({ lastMirrorBackupAt: now, updatedAt: now })
          .where(eq(settings.id, 1))
          .run();
      }
    } catch (error) {
      mirrorError = error instanceof Error ? error.message : String(error);
    }
  }

  return { created, path: targetPath, pruned, mirrorPath, mirrorError };
}

/**
 * Create a weekly full ZIP backup (DB + all files) and copy to `HUB_BACKUP_MIRROR_DIR`
 * when configured. Keeps the latest 16 weekly archives.
 */
export function createWeeklyFullZipBackup(
  ctx: HubContext,
  options?: { today?: string; force?: boolean; keepWeeks?: number },
): WeeklyBackupResult {
  const today = options?.today ?? todayBrussels();
  const keepWeeks = options?.keepWeeks ?? 16;
  const week = isoWeekInfo(today).week;
  const weeklyDir = path.join(ctx.dataDir, "backups", "weekly");
  mkdirSync(weeklyDir, { recursive: true });

  const fileName = `hub-full-${week}.zip`;
  const targetPath = path.join(weeklyDir, fileName);
  let created = false;
  if (!existsSync(targetPath) || options?.force) {
    const zipBytes = exportZipBackup(ctx);
    writeFileSync(targetPath, zipBytes);
    created = true;
    pruneMatchingFiles(weeklyDir, WEEKLY_BACKUP_RE, keepWeeks);
  }

  const now = nowIso();
  if (created) {
    ctx.db
      .update(settings)
      .set({ lastBackupAt: now, updatedAt: now })
      .where(eq(settings.id, 1))
      .run();
  }

  let mirrorPath: string | null = null;
  let mirrorError: string | null = null;
  const mirrorRoot = resolveBackupMirrorDir(ctx);
  if (mirrorRoot) {
    try {
      const mirrorWeekly = path.join(mirrorRoot, "weekly");
      mkdirSync(mirrorWeekly, { recursive: true });
      mirrorPath = path.join(mirrorWeekly, fileName);
      if (!existsSync(mirrorPath) || created || options?.force) {
        copyFileSync(targetPath, mirrorPath);
        pruneMatchingFiles(mirrorWeekly, WEEKLY_BACKUP_RE, keepWeeks);
        ctx.db
          .update(settings)
          .set({ lastMirrorBackupAt: now, updatedAt: now })
          .where(eq(settings.id, 1))
          .run();
      }
    } catch (error) {
      mirrorError = error instanceof Error ? error.message : String(error);
    }
  }

  return { created, path: targetPath, mirrorPath, mirrorError };
}

/** Report backup freshness and warn if the last successful backup is older than 7 days. */
export function getBackupHealth(
  ctx: HubContext,
  now: Date = new Date(),
): BackupHealth {
  const s = ctx.db.select().from(settings).where(eq(settings.id, 1)).get();
  const mirrorDir = resolveBackupMirrorDir(ctx);
  const lastBackupAt = s?.lastBackupAt ?? null;
  const lastMirrorBackupAt = s?.lastMirrorBackupAt ?? null;

  let daysSinceLastBackup: number | null = null;
  if (lastBackupAt) {
    const parsed = Date.parse(lastBackupAt);
    if (!Number.isNaN(parsed)) {
      daysSinceLastBackup = Math.max(
        0,
        Math.floor((now.getTime() - parsed) / 86_400_000),
      );
    }
  }

  return {
    lastBackupAt,
    lastMirrorBackupAt,
    mirrorDir,
    mirrorConfigured: Boolean(mirrorDir),
    daysSinceLastBackup,
    isStale: daysSinceLastBackup === null || daysSinceLastBackup > 7,
  };
}

export function listSnapshots(ctx: HubContext) {
  const backupsDir = path.join(ctx.dataDir, "backups");
  if (!existsSync(backupsDir)) return [];
  const items: { name: string; sizeBytes: number; modifiedAt: string }[] = [];
  for (const f of readdirSync(backupsDir)) {
    if (f.endsWith(".sqlite") || f.endsWith(".zip")) {
      const st = statSync(path.join(backupsDir, f));
      items.push({
        name: f,
        sizeBytes: st.size,
        modifiedAt: st.mtime.toISOString(),
      });
    }
  }
  const weeklyDir = path.join(backupsDir, "weekly");
  if (existsSync(weeklyDir)) {
    for (const f of readdirSync(weeklyDir)) {
      if (f.endsWith(".zip")) {
        const st = statSync(path.join(weeklyDir, f));
        items.push({
          name: `weekly/${f}`,
          sizeBytes: st.size,
          modifiedAt: st.mtime.toISOString(),
        });
      }
    }
  }
  return items.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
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
      backupMirrorDir: s.backupMirrorDir,
      lastBackupAt: s.lastBackupAt,
      lastMirrorBackupAt: s.lastMirrorBackupAt,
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

const SAFE_BACKUP_FILE_RE =
  /^files\/(sent|evidence|snapshots|documents)\/[a-zA-Z0-9._-]+$/;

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
        if (!SAFE_BACKUP_FILE_RE.test(name)) {
          throw new Error(`Unsafe backup binary file path rejected: ${name}`);
        }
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

  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const preImportBackupPath = path.join(
    ctx.dataDir,
    "backups",
    `pre-import-${stamp}.sqlite`,
  );
  mkdirSync(path.dirname(preImportBackupPath), { recursive: true });
  ctx.sqlite.exec(`VACUUM INTO ${sqlStringLiteral(preImportBackupPath)};`);

  for (const [rel, data] of files) {
    const dest = resolveSafeDataPath(ctx.dataDir, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, data);
  }

  const restoreTx = ctx.sqlite.transaction(() => {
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
        backupMirrorDir: payload.settings.backupMirrorDir ?? null,
        lastBackupAt: payload.settings.lastBackupAt ?? null,
        lastMirrorBackupAt: payload.settings.lastMirrorBackupAt ?? null,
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
