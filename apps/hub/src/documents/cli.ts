/**
 * Public CVs (the published variant, FR and EN, never with a phone number):
 *
 *   npm run cv          regenerate apps/web/public/cv/*.pdf when inputs changed
 *   npm run cv:check    exit 1 when the committed PDFs are stale (hook and CI)
 *
 * Everything else (tailored CVs, letters) is done in the hub.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cvFileName, locales } from "@portfolio/content";
import { loadCvVariants } from "@portfolio/content/master";
import { closePdfBrowser, countPdfPages, renderCv } from "./index";
import {
  isPublicCvUpToDate,
  PUBLIC_CV_DIR,
  resolvePublicCvSourceDate,
  sha256,
  writeCvStamp,
} from "./pdf/stamp";

/** Regenerate the public CVs. Returns false when they were already up to date. */
export async function publishPublicCvs(force = false): Promise<boolean> {
  const status = isPublicCvUpToDate();
  if (!force && status.upToDate) return false;
  const published = loadCvVariants().find((v) => v.publish);
  if (!published) throw new Error("No CV variant is published.");

  // Public: no private details; realistic CreationDate/ModDate from inputs.
  const sourceDate = resolvePublicCvSourceDate(status.inputHash);
  mkdirSync(PUBLIC_CV_DIR, { recursive: true });
  const files: Record<string, string> = {};
  for (const locale of locales) {
    const started = performance.now();
    const pdf = await renderCv(published, locale, {}, { sourceDate });
    const pages = countPdfPages(pdf);
    if (pages !== 1)
      throw new Error(
        `The public ${locale.toUpperCase()} CV is ${pages} pages long: shorten it in the hub first.`,
      );
    const name = cvFileName(locale);
    writeFileSync(path.join(PUBLIC_CV_DIR, name), pdf);
    files[name] = sha256(pdf);
    console.log(
      `✓ ${path.join("apps/web/public/cv", name)} (1 page, ${Math.round(pdf.length / 1024)} KB, ${Math.round(performance.now() - started)} ms)`,
    );
  }
  writeCvStamp({
    inputHash: status.inputHash,
    sourceDate: sourceDate.toISOString(),
    files,
  });
  return true;
}

async function main() {
  const [command = "help", ...args] = process.argv.slice(2);
  if (command === "check") {
    const status = isPublicCvUpToDate();
    if (!status.upToDate) {
      console.error(`✗ Public CVs are out of date: ${status.reason}`);
      console.error("  Run: npm run cv");
      process.exitCode = 1;
    } else
      console.log(
        `✓ Public CVs are up to date (input hash ${status.inputHash.slice(0, 12)}).`,
      );
  } else if (command === "publish") {
    const done = await publishPublicCvs(args.includes("--force"));
    console.log(
      done
        ? "Public CVs regenerated (no private details)."
        : "Public CVs are already up to date.",
    );
  } else {
    console.log("Usage: npm run cv | npm run cv:check");
    if (command !== "help") process.exitCode = 1;
  }
}

if (process.argv[1] && /cli\.[tj]s$/.test(process.argv[1])) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await closePdfBrowser();
  }
}
