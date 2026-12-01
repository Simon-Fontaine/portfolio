/**
 * The master profile and the CV variants, read from the git-tracked JSON files
 * in `packages/content/data/`. These files are the single source of truth: the
 * website shows the whole profile, each CV is a variant of it, and the hub
 * edits both through forms (and writes them back here, so the change is
 * committed like any other).
 *
 * Server-only (reads files).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type CvVariant, cvSpecProblems } from "./cv-spec";
import { ContentError, parseCvVariants, parseProfile } from "./schema";
import type { Profile } from "./types";

function resolveDataDir(): string {
  // Tests point the hub at a copy, so they never rewrite the real files.
  const override = process.env.PORTFOLIO_CONTENT_DIR?.trim();
  if (override) return path.resolve(override);
  const starts = [path.dirname(fileURLToPath(import.meta.url)), process.cwd()];
  for (const start of starts) {
    let dir = path.resolve(/* turbopackIgnore: true */ start);
    for (let i = 0; i < 12; i++) {
      for (const candidate of [
        path.join(dir, "data"),
        path.join(dir, "packages", "content", "data"),
      ])
        if (
          existsSync(
            /* turbopackIgnore: true */ path.join(candidate, "profile.json"),
          )
        )
          return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("Cannot find packages/content/data/profile.json.");
}

export const DATA_DIR = resolveDataDir();
export const PROFILE_FILE = path.join(DATA_DIR, "profile.json");
export const VARIANTS_FILE = path.join(DATA_DIR, "cv-variants.json");

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8"));
}

/** Read and validate the profile now (the hub calls this on every request). */
export function loadProfile(): Profile {
  return parseProfile(
    readJson(PROFILE_FILE),
    "packages/content/data/profile.json",
  );
}

/** Read and validate the variants, and check them against the profile. */
export function loadCvVariants(master: Profile = loadProfile()): CvVariant[] {
  const variants = parseCvVariants(
    readJson(VARIANTS_FILE),
    "packages/content/data/cv-variants.json",
  );
  const problems = variants.flatMap((variant) =>
    cvSpecProblems(master, variant).map((p) => `${variant.id}: ${p}`),
  );
  if (problems.length)
    throw new ContentError("packages/content/data/cv-variants.json", problems);
  return variants;
}

/** The profile as it was when this module loaded (website build). */
export const profile: Profile = loadProfile();

/** The name as used in file names: "Simon_Fontaine". */
export const fileStem = profile.name.replace(/\s+/g, "_");
