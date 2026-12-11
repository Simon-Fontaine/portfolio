/**
 * A fingerprint of what each CV PDF is printed from. `npm run cv` records it
 * next to the PDFs; the build fails when the content or the sheet has changed
 * since.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { resolveCv } from "../src/cv/resolve.ts";
import type { Locale } from "../src/lib/i18n.ts";
import { profileSchema, siteSchema } from "../src/lib/schema.ts";

export const root = new URL("../", import.meta.url);
export const lockFile = new URL("scripts/cv.lock.json", root);

const read = (path: string) =>
  readFileSync(new URL(path, root), "utf8").replaceAll("\r\n", "\n");

export function readContent() {
  return {
    profile: profileSchema.parse(JSON.parse(read("src/content/profile.json"))),
    site: siteSchema.parse(JSON.parse(read("src/content/site.json"))),
  };
}

export function cvFingerprint(locale: Locale) {
  const { profile, site } = readContent();
  return createHash("sha256")
    .update(JSON.stringify(resolveCv(profile, site.cv, locale)))
    .update(read("src/cv/cv-paper.tsx"))
    .update(read("src/styles/print.css"))
    .digest("hex");
}
