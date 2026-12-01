/**
 * One open database per server process. The first request of each day also
 * writes the daily backup.
 */
import {
  dailyBackup,
  type HubContext,
  openHub,
  resolveDataDir,
  todayBrussels,
} from "@/server";

const g = globalThis as unknown as {
  __hub?: HubContext;
  __hubDir?: string;
  __hubBackupDay?: string;
};

export function getHub(): HubContext {
  const dir = resolveDataDir();
  if (g.__hub && g.__hubDir !== dir) {
    g.__hub.close();
    g.__hub = undefined;
  }
  if (!g.__hub) {
    g.__hub = openHub(dir, {
      onMigrated: (r) =>
        console.log(
          `[hub] database migrated v${r.from} → v${r.to}${r.snapshot ? ` (snapshot: ${r.snapshot})` : ""}${r.warnings.length ? `\n  ${r.warnings.join("\n  ")}` : ""}`,
        ),
    });
    g.__hubDir = dir;
  }
  const today = todayBrussels();
  if (g.__hubBackupDay !== today) {
    g.__hubBackupDay = today;
    dailyBackup(g.__hub, today);
  }
  return g.__hub;
}

/** After a restore: the file under the connection was replaced. */
export function forgetHub() {
  g.__hub = undefined;
  g.__hubDir = undefined;
}
