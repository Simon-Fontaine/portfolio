import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { cvFileName, locales, resolveCv } from "@portfolio/content";
import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import {
  CONTENT_DIR,
  DOCUMENTS_SRC_DIR,
  HUB_DIR,
  PUBLIC_CV_DIR,
  REPO_ROOT,
  THEME_CSS,
} from "../../paths";

const nativeRequire = createRequire(
  /* turbopackIgnore: true */ import.meta.url,
);

export { REPO_ROOT };

export function resolveSourceSansDir(): string {
  // `@fontsource/source-sans-3` is declared in `serverExternalPackages` in apps/hub,
  // so Node resolves its package.json path directly relative to `import.meta.url`
  // regardless of `process.cwd()`.
  const pkgPath = nativeRequire.resolve(
    "@fontsource/source-sans-3/package.json",
  );
  return path.dirname(pkgPath);
}

export function getSourceSansVersion(): string {
  const pkgPath = path.join(resolveSourceSansDir(), "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

export { PUBLIC_CV_DIR };
export const CV_STAMP_FILE = path.join(HUB_DIR, "cv-stamp.json");

export interface CvStamp {
  inputHash: string;
  /** Latest modification timestamp (UTC ISO-8601, whole seconds) of the CV inputs. */
  sourceDate: string;
  files: Record<string, string>;
}

function collectFiles(target: string): string[] {
  if (!existsSync(target)) return [];
  const entries = readdirSync(target, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  return entries.flatMap((entry) => {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) return collectFiles(full);
    return [full];
  });
}

/**
 * Files whose contents affect the published public CVs.
 * Also mirrored by `.githooks/pre-commit` to skip regeneration on unrelated commits.
 */
export function publicCvInputPaths(): string[] {
  return [
    path.join(CONTENT_DIR, "data", "profile.json"),
    path.join(CONTENT_DIR, "data", "cv-variants.json"),
    // Only the content code that changes what is printed (not the loaders).
    path.join(CONTENT_DIR, "src", "format.ts"),
    path.join(CONTENT_DIR, "src", "cv-spec.ts"),
    ...collectFiles(path.join(CONTENT_DIR, "src", "i18n")),
    ...collectFiles(path.join(DOCUMENTS_SRC_DIR, "templates")),
    ...collectFiles(path.join(DOCUMENTS_SRC_DIR, "pdf")),
    THEME_CSS,
  ].sort();
}

/**
 * What the public CV prints: the published variant resolved against the
 * profile. Website-only fields (about, availability, images…) are left out, so
 * editing them does not make the public PDFs stale.
 */
export function publicCvContent(): unknown {
  const master = loadProfile();
  const published = loadCvVariants(master).find((v) => v.publish);
  if (!published) throw new Error("No CV variant is published.");
  const { profile: p, sections } = resolveCv(master, published);
  return {
    fileName: published.fileName,
    sections,
    name: p.name,
    headline: p.headline,
    email: p.email,
    website: p.website,
    social: p.social,
    location: p.location,
    experience: p.experience,
    projects: p.projects.map(
      ({ image, screenshot, featured, ...rest }) => rest,
    ),
    education: p.education,
    skills: p.skills,
    languages: p.languages,
  };
}

export function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

function floorToSeconds(ms: number): Date {
  return new Date(Math.floor(ms / 1000) * 1000);
}

/**
 * Compute a realistic, deterministic latest-modification date across a set of
 * input files: uses the latest Git commit timestamp of those files, overridden
 * by file `mtime` for any locally modified/untracked file (floored to whole seconds).
 */
export function computeLatestInputDate(files: string[]): Date {
  const existing = files.filter((file) => existsSync(file));
  if (existing.length === 0) return floorToSeconds(Date.now());

  const relFiles = existing.map((file) =>
    path.relative(REPO_ROOT, file).replace(/\\/g, "/"),
  );

  let latestMs = 0;
  try {
    const gitTime = execFileSync(
      "git",
      ["log", "-1", "--format=%cI", "--", ...relFiles],
      { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
    if (gitTime) {
      const parsed = Date.parse(gitTime);
      if (!Number.isNaN(parsed)) latestMs = Math.max(latestMs, parsed);
    }

    const statusOut = execFileSync(
      "git",
      ["status", "--porcelain", "--", ...relFiles],
      { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    for (const line of statusOut.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const rel = line.slice(3).trim().replace(/^"|"$/g, "");
      const full = path.join(REPO_ROOT, rel);
      if (existsSync(full)) {
        latestMs = Math.max(latestMs, statSync(full).mtimeMs);
      }
    }
  } catch {
    // Outside git or git unavailable: fall back to filesystem mtimes below.
  }

  if (latestMs === 0) {
    for (const file of existing) {
      latestMs = Math.max(latestMs, statSync(file).mtimeMs);
    }
  }

  return floorToSeconds(latestMs);
}

/**
 * Resolve the realistic `CreationDate` / `ModDate` for public CVs.
 * When the input hash matches the committed stamp file, reuse the recorded
 * `sourceDate` so forced rebuilds remain byte-identical across machines/CI.
 */
export function resolvePublicCvSourceDate(inputHash: string): Date {
  const existing = readCvStamp();
  if (existing && existing.inputHash === inputHash && existing.sourceDate) {
    const parsed = Date.parse(existing.sourceDate);
    if (!Number.isNaN(parsed)) return new Date(parsed);
  }
  return computeLatestInputDate(publicCvInputPaths());
}

/** Deterministic SHA-256 hash over every input that affects the public CVs. */
export function computePublicCvInputHash(): string {
  const hash = createHash("sha256");
  hash.update(`source-sans-3:${getSourceSansVersion()}\n`);
  hash.update(`CONTENT:${JSON.stringify(publicCvContent())}
`);
  for (const file of publicCvInputPaths()) {
    if (file.endsWith(".json")) continue; // hashed above, as printed content
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, "/");
    hash.update(`FILE:${rel}\n`);
    // Normalize CRLF → LF so hashes match identically on Windows and Linux CI.
    const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    hash.update(text);
    hash.update("\n");
  }
  return hash.digest("hex");
}

export function readCvStamp(): CvStamp | null {
  if (!existsSync(CV_STAMP_FILE)) return null;
  try {
    return JSON.parse(readFileSync(CV_STAMP_FILE, "utf8")) as CvStamp;
  } catch {
    return null;
  }
}

export function writeCvStamp(stamp: CvStamp): void {
  writeFileSync(CV_STAMP_FILE, `${JSON.stringify(stamp, null, 2)}\n`);
}

export function isPublicCvUpToDate(): {
  upToDate: boolean;
  reason?: string;
  inputHash: string;
} {
  const inputHash = computePublicCvInputHash();
  const stamp = readCvStamp();
  if (!stamp) {
    return { upToDate: false, reason: "cv-stamp.json is missing", inputHash };
  }
  if (!stamp.sourceDate || Number.isNaN(Date.parse(stamp.sourceDate))) {
    return {
      upToDate: false,
      reason: "cv-stamp.json is missing a valid sourceDate",
      inputHash,
    };
  }
  if (stamp.inputHash !== inputHash) {
    return {
      upToDate: false,
      reason: `input hash changed (stamp=${stamp.inputHash.slice(0, 12)}, current=${inputHash.slice(0, 12)})`,
      inputHash,
    };
  }
  for (const locale of locales) {
    const name = cvFileName(locale);
    const full = path.join(PUBLIC_CV_DIR, name);
    if (!existsSync(full)) {
      return { upToDate: false, reason: `${name} is missing`, inputHash };
    }
    const actualHash = sha256(readFileSync(full));
    if (stamp.files[name] !== actualHash) {
      return {
        upToDate: false,
        reason: `${name} hash does not match cv-stamp.json`,
        inputHash,
      };
    }
  }
  return { upToDate: true, inputHash };
}
