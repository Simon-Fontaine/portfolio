import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import {
  type BetterSQLite3Database,
  drizzle,
} from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { nowIso } from "../dates";
import * as schema from "./schema";

function findMonorepoRoot(startDir: string): string {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "packages", "core", "drizzle"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  let cwd = path.resolve(process.cwd());
  for (let i = 0; i < 6; i++) {
    if (existsSync(path.join(cwd, "packages", "core", "drizzle"))) {
      return cwd;
    }
    const parent = path.dirname(cwd);
    if (parent === cwd) break;
    cwd = parent;
  }
  return path.resolve(startDir, "..", "..", "..", "..");
}

export const CORE_REPO_ROOT = findMonorepoRoot(
  path.dirname(fileURLToPath(import.meta.url)),
);
export const MIGRATIONS_DIR = path.join(
  CORE_REPO_ROOT,
  "packages",
  "core",
  "drizzle",
);

export type HubDrizzleDb = BetterSQLite3Database<typeof schema>;

export interface HubContext {
  dataDir: string;
  dbPath: string;
  sqlite: Database.Database;
  db: HubDrizzleDb;
  close: () => void;
}

/**
 * Resolve `HUB_DATA_DIR`: explicit argument → `process.env.HUB_DATA_DIR` → `<repoRoot>/private`.
 */
export function resolveHubDataDir(override?: string): string {
  const raw = override?.trim() || process.env.HUB_DATA_DIR?.trim();
  if (raw) return path.resolve(raw);
  return path.join(CORE_REPO_ROOT, "private");
}

export function ensureDataDirectories(dataDir: string): void {
  const dirs = [
    dataDir,
    path.join(dataDir, "files", "sent"),
    path.join(dataDir, "files", "evidence"),
    path.join(dataDir, "files", "snapshots"),
    path.join(dataDir, "files", "documents"),
    path.join(dataDir, "backups"),
  ];
  for (const dir of dirs) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }
}

/**
 * Open (or create) the local SQLite database at `<dataDir>/hub.sqlite`,
 * enable WAL mode + foreign keys, apply versioned Drizzle migrations,
 * and ensure the singleton `settings` row exists.
 */
export function openHubDb(dataDirOverride?: string): HubContext {
  const dataDir = resolveHubDataDir(dataDirOverride);
  ensureDataDirectories(dataDir);
  const dbPath = path.join(dataDir, "hub.sqlite");

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });

  const existingSettings = db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.id, 1))
    .get();
  if (!existingSettings) {
    db.insert(schema.settings)
      .values({
        id: 1,
        ownerName: "Simon Fontaine",
        ownerIntro: "",
        ownerSince: null,
        staleAfterDays: 21,
        defaultLanguage: "fr",
        updatedAt: nowIso(),
      })
      .run();
  }

  return {
    dataDir,
    dbPath,
    sqlite,
    db,
    close: () => {
      sqlite.close();
    },
  };
}

/**
 * Open an in-memory SQLite database with the full Drizzle schema applied,
 * creating zero files or directories on disk (used for zero-write dry-runs and tests).
 */
export function openInMemoryHubDb(dataDirOverride?: string): HubContext {
  const dataDir = resolveHubDataDir(dataDirOverride);
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  db.insert(schema.settings)
    .values({
      id: 1,
      ownerName: "Simon Fontaine",
      ownerIntro: "",
      ownerSince: null,
      staleAfterDays: 21,
      defaultLanguage: "fr",
      updatedAt: nowIso(),
    })
    .run();
  return {
    dataDir,
    dbPath: ":memory:",
    sqlite,
    db,
    close: () => sqlite.close(),
  };
}
