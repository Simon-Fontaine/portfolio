/**
 * Backups: one format, a copy of the SQLite file (everything is inside it,
 * files included).
 *
 * - Daily: the first request of the day writes `backups/hub-YYYY-MM-DD.sqlite`
 *   (the last 30 are kept) and copies it to the backup folder if one is set.
 * - Download: the same snapshot, made on demand.
 * - Restore: the file is checked first, the current database is saved as
 *   `backups/pre-restore-<time>.sqlite`, then replaced.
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
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { nowIso, todayBrussels } from "./dates";
import { backupsDir, type HubContext, snapshotTo } from "./db";
import { LATEST_VERSION } from "./migrations";
import { settings } from "./schema";

const KEEP_DAILY = 30;
const DAILY = /^hub-\d{4}-\d{2}-\d{2}\.sqlite$/;

export interface BackupInfo {
  name: string;
  size: number;
  modifiedAt: string;
}

export function listBackups(ctx: HubContext): BackupInfo[] {
  const dir = backupsDir(ctx.dataDir);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sqlite"))
    .map((name) => {
      const stat = statSync(path.join(dir, name));
      return { name, size: stat.size, modifiedAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

function copyToMirror(ctx: HubContext, file: string): string | null {
  const s = ctx.db.select().from(settings).get();
  const mirror = s?.backupDir?.trim() || process.env.HUB_BACKUP_DIR?.trim();
  if (!mirror) return null;
  mkdirSync(mirror, { recursive: true });
  const target = path.join(mirror, path.basename(file));
  copyFileSync(file, target);
  return target;
}

/** Today's snapshot, once a day. Never throws (a backup must not block the app). */
export function dailyBackup(ctx: HubContext, today = todayBrussels()) {
  try {
    const file = path.join(backupsDir(ctx.dataDir), `hub-${today}.sqlite`);
    if (existsSync(file)) return null;
    snapshotTo(ctx.sqlite, file);
    const daily = listBackups(ctx).filter((b) => DAILY.test(b.name));
    for (const old of daily.slice(KEEP_DAILY))
      rmSync(path.join(backupsDir(ctx.dataDir), old.name), { force: true });
    let mirrored: string | null = null;
    try {
      mirrored = copyToMirror(ctx, file);
    } catch {
      // mirror folder unavailable (unplugged drive…): the local copy exists.
    }
    ctx.db
      .update(settings)
      .set({ lastBackupAt: nowIso() })
      .where(eq(settings.id, 1))
      .run();
    return { file, mirrored };
  } catch {
    return null;
  }
}

/** A fresh snapshot as bytes, for download. */
export function exportBackup(ctx: HubContext): Buffer {
  const tmp = path.join(
    os.tmpdir(),
    `hub-export-${process.pid}-${Date.now()}.sqlite`,
  );
  try {
    snapshotTo(ctx.sqlite, tmp);
    const bytes = readFileSync(tmp);
    try {
      copyToMirror(ctx, tmp);
    } catch {
      // optional
    }
    ctx.db
      .update(settings)
      .set({ lastBackupAt: nowIso() })
      .where(eq(settings.id, 1))
      .run();
    return bytes;
  } finally {
    rmSync(tmp, { force: true });
  }
}

export interface BackupSummary {
  version: number;
  applications: number;
  activities: number;
  files: number;
}

/** Open a candidate backup read-only and check it is a hub database. */
export function inspectBackup(file: string): BackupSummary {
  let opened: Database.Database | null = null;
  try {
    const db = new Database(file, { readonly: true, fileMustExist: true });
    opened = db;
    const integrity = db.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") throw new Error("fichier corrompu");
    const version = db.pragma("user_version", { simple: true }) as number;
    const tables = new Set(
      (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all() as { name: string }[]
      ).map((r) => r.name),
    );
    if (!tables.has("applications") || !tables.has("settings"))
      throw new Error("ce n'est pas une sauvegarde du hub");
    if (version > LATEST_VERSION)
      throw new Error("sauvegarde faite par une version plus récente du hub");
    const count = (table: string) =>
      tables.has(table)
        ? (
            db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as {
              n: number;
            }
          ).n
        : 0;
    return {
      version,
      applications: count("applications"),
      activities: count("activities"),
      files: count("files"),
    };
  } catch (error) {
    throw new Error(
      `Sauvegarde refusée : ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    opened?.close();
  }
}

/**
 * Replace the database with a backup. The caller must close `ctx` first and
 * reopen afterwards (older backups are migrated on open).
 */
export function restoreBackup(
  ctx: HubContext,
  bytes: Buffer,
): { safetyCopy: string; summary: BackupSummary } {
  const tmp = path.join(
    os.tmpdir(),
    `hub-restore-${process.pid}-${Date.now()}.sqlite`,
  );
  writeFileSync(tmp, bytes);
  try {
    const summary = inspectBackup(tmp);
    const safetyCopy = path.join(
      backupsDir(ctx.dataDir),
      `pre-restore-${nowIso().replace(/[:.]/g, "-")}.sqlite`,
    );
    snapshotTo(ctx.sqlite, safetyCopy);
    ctx.close();
    for (const suffix of ["-wal", "-shm"])
      rmSync(`${ctx.dbPath}${suffix}`, { force: true });
    copyFileSync(tmp, ctx.dbPath);
    return { safetyCopy, summary };
  } finally {
    rmSync(tmp, { force: true });
  }
}
