/**
 * CLI runner for safe v1 → SQLite migration and `--originals-dir` authentic import:
 *   npx tsx packages/core/src/cli/migrate-v1.ts --dry-run
 *   npx tsx packages/core/src/cli/migrate-v1.ts
 *   npx tsx packages/core/src/cli/migrate-v1.ts --originals-dir <path> --source "Outlook & Portals" [--dry-run]
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { openHubDb, openInMemoryHubDb, resolveHubDataDir } from "../db/client";
import { migrateV1Data } from "../services/migrate-v1";
import {
  formatOriginalsImportReport,
  importOriginalsFromDir,
} from "../services/originals";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const originalsOnly = args.includes("--originals-only");
let originalsDir: string | undefined;
let originalsSourceLabel: string | undefined;
let dataDir: string | undefined;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--originals-dir" && args[i + 1]) {
    originalsDir = args[++i];
  } else if (args[i] === "--source" && args[i + 1]) {
    originalsSourceLabel = args[++i];
  } else if (args[i] === "--data-dir" && args[i + 1]) {
    dataDir = args[++i];
  }
}

const resolvedDir = resolveHubDataDir(dataDir);
const dbExists = existsSync(path.join(resolvedDir, "hub.sqlite"));
const ctx =
  dryRun && !dbExists ? openInMemoryHubDb(resolvedDir) : openHubDb(resolvedDir);

try {
  if (originalsOnly) {
    if (!originalsDir) {
      throw new Error("--originals-only requires --originals-dir <path>");
    }
    const origReport = importOriginalsFromDir(ctx, originalsDir, {
      dryRun,
      sourceLabel: originalsSourceLabel,
    });
    console.log(`\n${formatOriginalsImportReport(origReport)}`);
  } else {
    const report = migrateV1Data(ctx, {
      dryRun,
      originalsDir,
      originalsSourceLabel,
    });
    console.log(
      `\n=== v1 → SQLite Migration (${dryRun ? "DRY RUN — no writes" : "COMMITTED"}) ===`,
    );
    console.log(`Source JSON: ${report.sourceJsonPath}`);
    console.log(`Letters dir: ${report.lettersDir}`);
    if (report.v1BackupDir) console.log(`v1 backup:   ${report.v1BackupDir}`);
    console.log("\nSource v1 counts:", report.sourceCounts);
    console.log("Inserted counts: ", report.insertedCounts);
    console.log("Skipped existing:", report.skippedExisting);
    console.log("DB totals after: ", report.dbTotalsAfter);
    console.log("Provenance totals:", report.provenanceSummary);

    console.log("\nData verification checks:");
    for (const check of report.verificationChecks) {
      console.log(`  ${check.ok ? "✓" : "✗"} ${check.label}`);
      console.log(`    ${check.detail}`);
    }

    if (report.originalsImport) {
      console.log(`\n${formatOriginalsImportReport(report.originalsImport)}`);
    }
  }
} finally {
  ctx.close();
}
