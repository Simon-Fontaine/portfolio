import { existsSync } from "node:fs";
import path from "node:path";
import {
  CORE_REPO_ROOT,
  createDailySnapshot,
  getSettings,
  type HubContext,
  type HubLanguage,
  openHubDb,
  resolveHubDataDir,
  todayBrussels,
} from "@portfolio/core";
import type { PrivateDetails } from "@portfolio/documents/engine/types";

const globalForHub = globalThis as unknown as {
  __hubContext?: HubContext;
  __hubDataDir?: string;
  __hubLastDailyBackupDay?: string;
};

/**
 * Returns the local SQLite HubContext for `HUB_DATA_DIR`, automatically ensuring
 * today's daily `VACUUM INTO` snapshot exists once per calendar day (Europe/Brussels).
 */
export function getHub(): HubContext {
  const targetDir = resolveHubDataDir();
  if (globalForHub.__hubContext && globalForHub.__hubDataDir !== targetDir) {
    globalForHub.__hubContext.close();
    globalForHub.__hubContext = undefined;
  }
  if (!globalForHub.__hubContext) {
    globalForHub.__hubContext = openHubDb(targetDir);
    globalForHub.__hubDataDir = targetDir;
  }

  const today = todayBrussels();
  if (globalForHub.__hubLastDailyBackupDay !== today) {
    globalForHub.__hubLastDailyBackupDay = today;
    try {
      createDailySnapshot(globalForHub.__hubContext, { today });
    } catch {
      // Never block reads if backup mirror is temporarily offline.
    }
  }
  return globalForHub.__hubContext;
}

export function getHubLanguage(): HubLanguage {
  const s = getSettings(getHub());
  return s.defaultLanguage === "en" ? "en" : "fr";
}

export function getPrivateDetails(): PrivateDetails {
  const envFile = path.join(CORE_REPO_ROOT, ".env.local");
  if (!process.env.CV_PHONE && existsSync(envFile)) {
    try {
      process.loadEnvFile(envFile);
    } catch {
      // Ignore if already loaded or unreadable.
    }
  }
  return { phone: process.env.CV_PHONE?.trim() || undefined };
}
