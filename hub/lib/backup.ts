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
import { blobPath, hasBlob, saveBlob } from "./files";
import { ascii, shortOrganisation } from "./names";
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

/**
 * The zip: carnet.json, profile.json, and every file under its clean name,
 * by application (candidatures/2026-11-25 Acme/…), activity
 * (demarches/…) or reusable attachment (pieces-jointes/…).
 */
export function backupZip(): Buffer {
  const entries: ZipEntry[] = [];
  if (existsSync(storeFile))
    entries.push({ name: "carnet.json", data: readFileSync(storeFile) });
  if (existsSync(profileFile))
    entries.push({ name: "profile.json", data: readFileSync(profileFile) });
  const store = currentStore();
  const used = new Set<string>();
  for (const file of store.files) {
    if (!hasBlob(file)) continue;
    const application = store.applications.find(
      (a) => a.id === file.applicationId,
    );
    const activity = store.activities.find((a) => a.id === file.activityId);
    const folder = application
      ? `candidatures/${application.appliedOn || "en-preparation"} ${shortOrganisation(application.company)}`
      : activity
        ? `demarches/${activity.date} ${ascii(activity.title).slice(0, 40)}`
        : file.role === "library"
          ? "pieces-jointes"
          : "documents";
    const base = file.name || `${file.sha.slice(0, 8)}.pdf`;
    let name = `${folder}/${base}`;
    for (let n = 2; used.has(name); n++)
      name = `${folder}/${base.replace(/(\.[^.]+)?$/, ` (${n})$1`)}`;
    used.add(name);
    entries.push({ name, data: readFileSync(blobPath(file.sha, file.name)) });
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
  // Files are recognised by their content, whatever their path in the zip.
  for (const entry of entries)
    if (entry.name !== "carnet.json" && entry.name !== "profile.json")
      saveBlob(entry.data, entry.name);
  writeJson(storeFile, store);
  if (profile) writeJson(profileFile, profile);
  return {
    applications: store.applications.length,
    activities: store.activities.length,
    documents: store.documents.length,
    files: store.files.length,
  };
}
