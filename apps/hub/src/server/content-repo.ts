/**
 * The hub writes the master profile and the CV variants back to the
 * git-tracked JSON files in `packages/content/data/`. The website and the
 * public CVs are built from those files, so an edit made in the hub is
 * committed like any other change (the pre-commit hook still checks that the
 * public PDFs are fresh).
 */
import { execFileSync } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  ContentError,
  type CvVariant,
  cvSpecProblems,
  type Profile,
  parseCvVariants,
  parseProfile,
} from "@portfolio/content";
import {
  loadCvVariants,
  loadProfile,
  PROFILE_FILE,
  VARIANTS_FILE,
} from "@portfolio/content/master";
import { isPublicCvUpToDate } from "../documents/pdf/stamp";
import { REPO_ROOT } from "../paths";

function writeAtomic(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

function checkVariants(profile: Profile, variants: CvVariant[]) {
  const problems = variants.flatMap((v) =>
    cvSpecProblems(profile, v).map((p) => `${v.name} : ${p}`),
  );
  if (problems.length)
    throw new ContentError("cv-variants.json", [
      "Ces CV utilisent des éléments qui n'existent plus :",
      ...problems,
    ]);
}

export function saveProfile(data: unknown): Profile {
  const profile = parseProfile(data);
  checkVariants(profile, loadCvVariants(loadProfile()));
  writeAtomic(PROFILE_FILE, profile);
  return profile;
}

export function saveVariants(data: unknown): CvVariant[] {
  const variants = parseCvVariants(data);
  checkVariants(loadProfile(), variants);
  writeAtomic(VARIANTS_FILE, variants);
  return variants;
}

/** Uncommitted edits to the content files, and whether the public PDFs are fresh. */
export function contentStatus() {
  let changed: string[] = [];
  try {
    changed = execFileSync(
      "git",
      [
        "status",
        "--porcelain",
        "--",
        path.relative(REPO_ROOT, PROFILE_FILE),
        path.relative(REPO_ROOT, VARIANTS_FILE),
        "apps/web/public/cv",
        "apps/hub/cv-stamp.json",
      ],
      { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.slice(3));
  } catch {
    // not a git checkout
  }
  const publicCv = isPublicCvUpToDate();
  return {
    uncommitted: changed,
    publicCvUpToDate: publicCv.upToDate,
    publicCvReason: publicCv.reason ?? null,
  };
}
