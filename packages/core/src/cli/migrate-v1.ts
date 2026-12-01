/**
 * CLI runner for safe v1 → SQLite migration:
 *   npm -w @portfolio/core run migrate:v1 -- --dry-run
 *   npm -w @portfolio/core run migrate:v1 -- [--originals-dir <path>] [--data-dir <path>]
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { openHubDb, openInMemoryHubDb, resolveHubDataDir } from "../db/client";
import { migrateV1Data } from "../services/migrate-v1";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const originalsDirs: string[] = [];
let dataDir: string | undefined;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--originals-dir" && args[i + 1]) {
    originalsDirs.push(args[++i]);
  } else if (args[i] === "--data-dir" && args[i + 1]) {
    dataDir = args[++i];
  }
}

const resolvedDir = resolveHubDataDir(dataDir);
const dbExists = existsSync(path.join(resolvedDir, "hub.sqlite"));
const ctx =
  dryRun && !dbExists ? openInMemoryHubDb(resolvedDir) : openHubDb(resolvedDir);
try {
  const report = migrateV1Data(ctx, { dryRun, originalsDirs });
  console.log(
    `\n=== v1 → SQLite Migration (${dryRun ? "DRY RUN — no writes" : "COMMITTED"}) ===`,
  );
  console.log(`Source JSON: ${report.sourceJsonPath}`);
  console.log(`Letters dir: ${report.lettersDir}`);
  if (report.v1BackupDir) {
    console.log(`v1 backup:   ${report.v1BackupDir}`);
  }
  console.log("\nSource v1 counts:", report.sourceCounts);
  console.log("Inserted counts: ", report.insertedCounts);
  if (report.updatedAttachments > 0) {
    console.log("Backfilled missing originals:", report.updatedAttachments);
  }
  console.log("Skipped existing:", report.skippedExisting);
  console.log("DB totals after: ", report.dbTotalsAfter);

  console.log("\nData verification checks:");
  for (const check of report.verificationChecks) {
    console.log(`  ${check.ok ? "✓" : "✗"} ${check.label}`);
    console.log(`    ${check.detail}`);
  }

  console.log(
    `\nOriginal legacy PDFs matched (${report.attachedOriginals.length}):`,
  );
  for (const orig of report.attachedOriginals) {
    console.log(
      `  ✓ ${orig.filename} (${orig.sizeBytes} B, mtime ${orig.originalFileMtime}, used ×${orig.usedCount}, sha256=${orig.sha256.slice(0, 12)})`,
    );
  }

  if (report.missingOrReconstructed.length > 0) {
    console.log(
      `\nMissing / reconstructed documents (${report.missingOrReconstructed.length}):`,
    );
    for (const item of report.missingOrReconstructed) {
      console.log(
        `  ⚠ [app #${item.applicationLegacyId ?? "standalone"} · ${item.company}] ${item.kind}: ${item.expectedFilename} — ${item.reason}`,
      );
    }
  } else {
    console.log("\nMissing / reconstructed documents: none.");
  }
} finally {
  ctx.close();
}
