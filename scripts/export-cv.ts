/**
 * Prints the two public CVs from the CV pages into public/cv, with the
 * installed Chrome. Run after a change to the content or to the sheet.
 */
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import { preview } from "vite";

import { locales } from "../src/lib/i18n.ts";
import { cvPdf } from "../src/lib/site.ts";
import { cvFingerprint, lockFile, root } from "./cv-source.ts";

const build = () =>
  execSync("npx vite build", { cwd: fileURLToPath(root), stdio: "inherit" });

build();
const server = await preview({
  root: fileURLToPath(root),
  preview: { port: 4321, strictPort: true },
});
const origin = "http://localhost:4321";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const locale of locales) {
    const page = await browser.newPage();
    await page.route("**", (route) =>
      route.request().url().startsWith(origin)
        ? route.continue()
        : route.abort(),
    );
    await page.goto(`${origin}/${locale}/cv`, { waitUntil: "networkidle" });
    await page.emulateMedia({ media: "print" });
    // The page names the file on beforeprint, which page.pdf() never fires.
    await page.evaluate(async () => {
      window.dispatchEvent(new Event("beforeprint"));
      await document.fonts.ready;
    });
    await page.pdf({
      path: fileURLToPath(new URL(`public${cvPdf(locale)}`, root)),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.close();
    console.log(`Printed ${cvPdf(locale)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
const lock = Object.fromEntries(
  locales.map((locale) => [locale, cvFingerprint(locale)]),
);
writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
// Build again so the output holds the new files.
build();
