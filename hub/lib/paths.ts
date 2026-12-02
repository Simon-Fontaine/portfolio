/** Where things live on disk. */
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Private data, outside the repository (override with CARNET_DATA_DIR). */
export const dataDir =
  process.env.CARNET_DATA_DIR || path.join(os.homedir(), "Documents", "Carnet");
export const storeFile = path.join(dataDir, "carnet.json");
export const filesDir = path.join(dataDir, "fichiers");
export const backupsDir = path.join(dataDir, "sauvegardes");

/** The repository root (`npm run hub` runs there). */
export const repoDir = existsSync(path.join(process.cwd(), "src", "content"))
  ? process.cwd()
  : path.resolve(process.cwd(), "..");

/** The profile, shared with the website. Public data only. */
export const profileFile = path.join(repoDir, "src", "content", "profile.json");

/** Where the website serves the public CVs from. */
export const publicCvDir = path.join(repoDir, "public", "cv");
