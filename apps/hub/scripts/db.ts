/**
 * Database maintenance from the terminal (stop the hub first for restore and rollback).
 *
 *   npm run hub:db -- status             version, counts, latest backups
 *   npm run hub:db -- backup             snapshot now (backups/manual-<time>.sqlite)
 *   npm run hub:db -- restore <file>     replace the database (a safety copy is kept)
 *   npm run hub:db -- rollback           undo the last migration: restore the newest
 *                                        backups/pre-migration-*.sqlite
 */
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  inspectBackup,
  listBackups,
  restoreBackup,
} from "../src/server/backup";
import {
  backupsDir,
  openHub,
  resolveDataDir,
  snapshotTo,
} from "../src/server/db";
import { LATEST_VERSION } from "../src/server/migrations";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

function main() {
  const [command = "status", arg] = process.argv.slice(2);
  const dataDir = resolveDataDir();
  const dbPath = path.join(dataDir, "hub.sqlite");

  if (command === "status") {
    if (!existsSync(dbPath))
      return console.log(`No database yet in ${dataDir}.`);
    const db = new Database(dbPath, { readonly: true });
    const version = db.pragma("user_version", { simple: true });
    db.close();
    console.log(`Database: ${dbPath}`);
    console.log(`Schema version: ${version} (this code: ${LATEST_VERSION})`);
    if (Number(version) === LATEST_VERSION) {
      const s = inspectBackup(dbPath);
      console.log(
        `${s.applications} applications, ${s.activities} other actions, ${s.files} files`,
      );
    }
    const dir = backupsDir(dataDir);
    const recent = existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".sqlite"))
          .map((f) => ({ f, t: statSync(path.join(dir, f)).mtimeMs }))
          .sort((a, b) => b.t - a.t)
          .slice(0, 5)
      : [];
    console.log("Latest backups:");
    for (const b of recent) console.log(`  ${b.f}`);
    return;
  }

  if (command === "backup") {
    const ctx = openHub(dataDir);
    const file = path.join(backupsDir(dataDir), `manual-${stamp()}.sqlite`);
    snapshotTo(ctx.sqlite, file);
    ctx.close();
    return console.log(`Backup written: ${file}`);
  }

  if (command === "restore") {
    if (!arg || !existsSync(arg))
      throw new Error("Usage: npm run hub:db -- restore <file.sqlite>");
    const ctx = openHub(dataDir);
    const { safetyCopy, summary } = restoreBackup(ctx, readFileSync(arg));
    console.log(
      `Restored ${summary.applications} applications. Previous database kept as ${safetyCopy}.`,
    );
    openHub(dataDir).close(); // migrate an older backup now
    return;
  }

  if (command === "rollback") {
    const ctx = openHub(dataDir);
    const snapshots = listBackups(ctx).filter((b) =>
      b.name.startsWith("pre-migration-"),
    );
    ctx.close();
    const latest = snapshots[0];
    if (!latest) throw new Error("No pre-migration snapshot in backups/.");
    const safety = path.join(
      backupsDir(dataDir),
      `pre-rollback-${stamp()}.sqlite`,
    );
    copyFileSync(dbPath, safety);
    for (const suffix of ["-wal", "-shm"])
      rmSync(`${dbPath}${suffix}`, { force: true });
    copyFileSync(path.join(backupsDir(dataDir), latest.name), dbPath);
    console.log(`Restored ${latest.name} (schema before the migration).`);
    console.log(`The migrated database is kept as ${safety}.`);
    console.log(
      "This code migrates on open: check out the previous version of the hub before starting it.",
    );
    return;
  }

  throw new Error(
    `Unknown command "${command}". Use status, backup, restore <file> or rollback.`,
  );
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
