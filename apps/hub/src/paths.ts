/**
 * Absolute paths the hub needs at runtime. Next.js bundles server code into
 * `.next/`, so `import.meta.url` is not a reliable anchor: walk up from it (and
 * from the working directory) until the repository root is found.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function isRepoRoot(dir: string) {
  return existsSync(
    /* turbopackIgnore: true */ path.join(dir, "apps", "hub", "package.json"),
  );
}

function findRepoRoot(): string {
  const starts = [path.dirname(fileURLToPath(import.meta.url)), process.cwd()];
  for (const start of starts) {
    let dir = path.resolve(/* turbopackIgnore: true */ start);
    for (let i = 0; i < 12; i++) {
      if (isRepoRoot(dir)) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error(
    "Cannot find the repository root (a folder containing apps/hub/package.json).",
  );
}

export const REPO_ROOT = findRepoRoot();
export const HUB_DIR = path.join(REPO_ROOT, "apps", "hub");
export const CONTENT_DIR = path.join(REPO_ROOT, "packages", "content");
export const DOCUMENTS_SRC_DIR = path.join(HUB_DIR, "src", "documents");
export const THEME_CSS = path.join(
  REPO_ROOT,
  "packages",
  "ui",
  "src",
  "theme.css",
);
export const PUBLIC_CV_DIR = path.join(
  REPO_ROOT,
  "apps",
  "web",
  "public",
  "cv",
);
