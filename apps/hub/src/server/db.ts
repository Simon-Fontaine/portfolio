/**
 * Open the hub database (`HUB_DATA_DIR/hub.sqlite`, default `<repo>/private/`),
 * migrate it, and make sure the settings row exists.
 *
 * Every migration of an existing database is preceded by a snapshot in
 * `backups/pre-migration-v<from>-to-v<to>-<time>.sqlite`.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  type BetterSQLite3Database,
  drizzle,
} from "drizzle-orm/better-sqlite3";
import { REPO_ROOT } from "../paths";
import { nowIso } from "./dates";
import { LATEST_VERSION, MIGRATIONS } from "./migrations";
import * as schema from "./schema";

export type HubDb = BetterSQLite3Database<typeof schema>;

export interface HubContext {
  dataDir: string;
  dbPath: string;
  sqlite: Database.Database;
  db: HubDb;
  close: () => void;
}

export interface MigrationReport {
  from: number;
  to: number;
  snapshot: string | null;
  warnings: string[];
}

export function resolveDataDir(override?: string): string {
  const raw = override?.trim() || process.env.HUB_DATA_DIR?.trim();
  return raw ? path.resolve(raw) : path.join(REPO_ROOT, "private");
}

export function backupsDir(dataDir: string) {
  return path.join(dataDir, "backups");
}

/** Version of an existing database (databases made before user_version count as 2). */
function currentVersion(sqlite: Database.Database): number {
  const version = sqlite.pragma("user_version", { simple: true }) as number;
  if (version > 0) return version;
  const drizzle = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
    )
    .get();
  if (!drizzle) return 0;
  const applied = sqlite
    .prepare("SELECT count(*) AS n FROM __drizzle_migrations")
    .get() as { n: number };
  return applied.n;
}

export function snapshotTo(sqlite: Database.Database, file: string) {
  mkdirSync(path.dirname(file), { recursive: true });
  sqlite.prepare("VACUUM INTO ?").run(file);
}

export function migrate(
  sqlite: Database.Database,
  dataDir: string,
  { snapshot = true }: { snapshot?: boolean } = {},
): MigrationReport {
  const from = currentVersion(sqlite);
  const report: MigrationReport = {
    from,
    to: from,
    snapshot: null,
    warnings: [],
  };
  if (from > LATEST_VERSION)
    throw new Error(
      `This database (version ${from}) is newer than this hub (version ${LATEST_VERSION}). Update the code first.`,
    );
  const pending = MIGRATIONS.filter((m) => m.version > from);
  if (pending.length === 0) return report;

  if (from > 0 && snapshot) {
    const stamp = nowIso().replace(/[:.]/g, "-");
    report.snapshot = path.join(
      backupsDir(dataDir),
      `pre-migration-v${from}-to-v${LATEST_VERSION}-${stamp}.sqlite`,
    );
    snapshotTo(sqlite, report.snapshot);
  }

  // Foreign keys must be off while tables are rebuilt; checked again before commit.
  sqlite.pragma("foreign_keys = OFF");
  try {
    sqlite.transaction(() => {
      for (const migration of pending) {
        report.warnings.push(...migration.up(sqlite, dataDir));
        sqlite.pragma(`user_version = ${migration.version}`);
        report.to = migration.version;
      }
      const broken = sqlite.pragma("foreign_key_check") as unknown[];
      if (broken.length)
        throw new Error(
          `Migration left ${broken.length} broken references; nothing was changed.`,
        );
    })();
  } finally {
    sqlite.pragma("foreign_keys = ON");
  }
  return report;
}

function ensureSettings(db: HubDb) {
  const row = db.select().from(schema.settings).get();
  if (!row)
    db.insert(schema.settings)
      .values({ id: 1, ownerName: "Simon Fontaine", updatedAt: nowIso() })
      .run();
}

export function openHub(
  dataDirOverride?: string,
  options: { onMigrated?: (report: MigrationReport) => void } = {},
): HubContext {
  const dataDir = resolveDataDir(dataDirOverride);
  mkdirSync(backupsDir(dataDir), { recursive: true });
  const dbPath = path.join(dataDir, "hub.sqlite");
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 5000");
  const report = migrate(sqlite, dataDir);
  if (report.to !== report.from) options.onMigrated?.(report);
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  ensureSettings(db);
  return { dataDir, dbPath, sqlite, db, close: () => sqlite.close() };
}

/** An empty, migrated, in-memory database (tests). */
export function openMemoryHub(dataDir = ":memory:"): HubContext {
  const sqlite = new Database(":memory:");
  migrate(sqlite, dataDir, { snapshot: false });
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema });
  ensureSettings(db);
  return {
    dataDir,
    dbPath: ":memory:",
    sqlite,
    db,
    close: () => sqlite.close(),
  };
}
