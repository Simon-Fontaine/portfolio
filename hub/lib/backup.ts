/**
 * Backups: one zip holding `carnet.json`, `profile.json` and the stored files.
 * One is written automatically each day (the last 30 are kept, and copied to
 * an optional second folder); one can be downloaded or restored at any time.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Profile } from "@/content/types";
import { today } from "./dates";
import { blobPath, hasBlob, referencedBlobs } from "./files";
import { backupsDir, filesDir, profileFile, storeFile } from "./paths";
import { normalizeStore, writeJson } from "./store";
import type { Store } from "./types";
import { unzip, type ZipEntry, zip } from "./zip";

const KEEP_DAILY = 30;

function currentStore(): Store {
  return existsSync(storeFile)
    ? normalizeStore(JSON.parse(readFileSync(storeFile, "utf8")))
    : normalizeStore({});
}

export function backupZip(): Buffer {
  const entries: ZipEntry[] = [];
  if (existsSync(storeFile))
    entries.push({ name: "carnet.json", data: readFileSync(storeFile) });
  if (existsSync(profileFile))
    entries.push({ name: "profile.json", data: readFileSync(profileFile) });
  for (const [stored, record] of referencedBlobs(currentStore())) {
    if (hasBlob(record))
      entries.push({
        name: `fichiers/${stored}`,
        data: readFileSync(blobPath(record.sha, record.name)),
      });
  }
  return zip(entries);
}

export function backupName(prefix = "carnet") {
  return `${prefix}-${today()}.zip`;
}

/** Write today's backup if it does not exist yet; keep the last 30. */
export function dailyBackup() {
  mkdirSync(backupsDir, { recursive: true });
  const file = path.join(backupsDir, backupName());
  if (existsSync(file)) return;
  writeFileSync(file, backupZip());
  const daily = readdirSync(backupsDir)
    .filter((name) => /^carnet-\d{4}-\d{2}-\d{2}\.zip$/.test(name))
    .sort();
  for (const old of daily.slice(0, Math.max(0, daily.length - KEEP_DAILY)))
    unlinkSync(path.join(backupsDir, old));
  const mirror = currentStore().settings.backupMirror;
  if (mirror) {
    try {
      mkdirSync(mirror, { recursive: true });
      copyFileSync(file, path.join(mirror, path.basename(file)));
    } catch (error) {
      console.error("[carnet] backup mirror failed", error);
    }
  }
}

export function listBackups() {
  if (!existsSync(backupsDir)) return [];
  return readdirSync(backupsDir)
    .filter((name) => name.endsWith(".zip"))
    .map((name) => ({
      name,
      size: statSync(path.join(backupsDir, name)).size,
      at: statSync(path.join(backupsDir, name)).mtime.toISOString(),
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * Replace the data with a backup. The current state is saved first
 * (`avant-restauration-….zip`), so a restore can itself be undone.
 */
export function restoreBackup(buffer: Buffer) {
  const entries = unzip(buffer);
  const byName = new Map(entries.map((e) => [e.name, e.data]));
  const storeData = byName.get("carnet.json");
  if (!storeData)
    throw new Error("Cette archive ne contient pas de carnet.json.");
  const store = normalizeStore(JSON.parse(storeData.toString("utf8")));
  const profileData = byName.get("profile.json");
  const profile = profileData
    ? (JSON.parse(profileData.toString("utf8")) as Profile)
    : null;

  mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  writeFileSync(
    path.join(backupsDir, `avant-restauration-${stamp}.zip`),
    backupZip(),
  );

  mkdirSync(filesDir, { recursive: true });
  for (const entry of entries) {
    const match = /^fichiers\/([0-9a-f]{64}(\.[a-z0-9]{1,8})?)$/.exec(
      entry.name,
    );
    if (match) writeFileSync(path.join(filesDir, match[1]), entry.data);
  }
  writeJson(storeFile, store);
  if (profile) writeJson(profileFile, profile);
  return {
    applications: store.applications.length,
    activities: store.activities.length,
    documents: store.documents.length,
    files: store.files.length,
  };
}
