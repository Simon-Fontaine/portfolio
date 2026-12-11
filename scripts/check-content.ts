/**
 * Runs before every build: the content files must be valid, their pictures
 * present, and the two public CVs printed from the current content.
 */
import { existsSync, readFileSync } from "node:fs";

import { locales } from "../src/lib/i18n.ts";
import { cvPdf } from "../src/lib/site.ts";
import { cvFingerprint, lockFile, readContent, root } from "./cv-source.ts";
import { readPdf } from "./pdf.ts";

const errors: string[] = [];
const { profile, site } = readContent();

const ids = profile.sections.flatMap((section) =>
  section.kind === "entries" ? section.entries.map((e) => e.id) : [],
);
for (const id of [...Object.keys(site.projects), ...site.education])
  if (!ids.includes(id)) errors.push(`site.json names "${id}", not in profile`);

for (const { image } of Object.values(site.projects)) {
  if (!image) continue;
  const sources =
    typeof image.src === "string" ? [image.src] : Object.values(image.src);
  for (const src of sources)
    if (!existsSync(new URL(`public${src}`, root)))
      errors.push(`public${src} is missing`);
}

const lock: Record<string, string> = existsSync(lockFile)
  ? JSON.parse(readFileSync(lockFile, "utf8"))
  : {};

for (const locale of locales) {
  const path = `public${cvPdf(locale)}`;
  if (!existsSync(new URL(path, root))) {
    errors.push(`${path} is missing: run npm run cv`);
    continue;
  }
  if (lock[locale] !== cvFingerprint(locale))
    errors.push(`${path} is out of date: run npm run cv`);
  const pdf = await readPdf(new URL(path, root));
  if (pdf.pages !== 1) errors.push(`${path} has ${pdf.pages} pages, not one`);
  if (pdf.size.join("x") !== "210x297")
    errors.push(`${path} is ${pdf.size.join("x")} mm, not A4`);
  if (pdf.links.some((url) => url?.startsWith("tel:")))
    errors.push(`${path} links a phone number`);
}

if (errors.length) {
  console.error(errors.map((error) => `✖ ${error}`).join("\n"));
  process.exit(1);
}
console.log("Content and public CVs checked.");
