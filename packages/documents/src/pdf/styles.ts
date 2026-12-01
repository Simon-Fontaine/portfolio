import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindPostcss from "@tailwindcss/postcss";
import postcss from "postcss";
import { getSourceSansVersion, REPO_ROOT, resolveSourceSansDir } from "./stamp";

export { getSourceSansVersion };

const nativeRequire = createRequire(
  /* turbopackIgnore: true */ import.meta.url,
);

function resolveDocumentsSrcDir(): string {
  const start = path.dirname(fileURLToPath(import.meta.url));
  const direct = path.resolve(/* turbopackIgnore: true */ start, "..");
  if (
    existsSync(
      /* turbopackIgnore: true */ path.join(
        direct,
        "templates",
        "cv-template.tsx",
      ),
    )
  ) {
    return direct;
  }
  let dir = path.resolve(/* turbopackIgnore: true */ start);
  for (let i = 0; i < 10; i++) {
    const candidate = path.join(dir, "packages", "documents", "src");
    if (
      existsSync(
        /* turbopackIgnore: true */ path.join(
          candidate,
          "templates",
          "cv-template.tsx",
        ),
      )
    ) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return direct;
}

const srcDir = resolveDocumentsSrcDir();

const LATIN_RANGE =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT_RANGE =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF";

const FONT_FACES = [
  { subset: "latin-ext", range: LATIN_EXT_RANGE, weight: 400, style: "normal" },
  { subset: "latin", range: LATIN_RANGE, weight: 400, style: "normal" },
  { subset: "latin-ext", range: LATIN_EXT_RANGE, weight: 400, style: "italic" },
  { subset: "latin", range: LATIN_RANGE, weight: 400, style: "italic" },
  { subset: "latin-ext", range: LATIN_EXT_RANGE, weight: 600, style: "normal" },
  { subset: "latin", range: LATIN_RANGE, weight: 600, style: "normal" },
  { subset: "latin-ext", range: LATIN_EXT_RANGE, weight: 700, style: "normal" },
  { subset: "latin", range: LATIN_RANGE, weight: 700, style: "normal" },
] as const;

let cachedTailwindVersion: string | null = null;
const fontsCssByVersion = new Map<string, string>();
const tailwindCssByHash = new Map<string, Promise<string>>();
let tailwindCompileCount = 0;

function getTailwindPostcssVersion(): string {
  if (cachedTailwindVersion) return cachedTailwindVersion;
  try {
    const pkgPath = nativeRequire.resolve("@tailwindcss/postcss/package.json");
    const pkg = JSON.parse(
      readFileSync(/* turbopackIgnore: true */ pkgPath, "utf8"),
    ) as { version?: string };
    cachedTailwindVersion = pkg.version ?? "unknown";
  } catch {
    cachedTailwindVersion = "unknown";
  }
  return cachedTailwindVersion;
}

function resolveCssCacheDir(): string {
  const candidates = [
    path.join(REPO_ROOT, "node_modules", ".cache", "portfolio-documents"),
    path.join(os.tmpdir(), "portfolio-documents-cache"),
  ];
  for (const dir of candidates) {
    try {
      mkdirSync(/* turbopackIgnore: true */ dir, { recursive: true });
      return dir;
    } catch {
      // Fall back to next cache directory if read-only.
    }
  }
  return candidates[candidates.length - 1];
}

function collectFilesRecursive(dir: string): string[] {
  if (!existsSync(/* turbopackIgnore: true */ dir)) return [];
  const entries = readdirSync(/* turbopackIgnore: true */ dir, {
    withFileTypes: true,
  }).sort((a, b) => a.name.localeCompare(b.name));
  const out: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function writeCacheAtomic(
  cacheDir: string,
  filename: string,
  content: string,
  prunePrefix: string,
): void {
  try {
    const target = path.join(cacheDir, filename);
    const tmp = path.join(
      cacheDir,
      `${filename}.${process.pid}.${Date.now()}.tmp`,
    );
    writeFileSync(/* turbopackIgnore: true */ tmp, content, "utf8");
    renameSync(/* turbopackIgnore: true */ tmp, target);
    for (const existing of readdirSync(/* turbopackIgnore: true */ cacheDir)) {
      if (
        existing.startsWith(prunePrefix) &&
        existing.endsWith(".css") &&
        existing !== filename
      ) {
        try {
          unlinkSync(/* turbopackIgnore: true */ path.join(cacheDir, existing));
        } catch {
          // Ignore concurrent prune races.
        }
      }
    }
  } catch {
    // Disk cache is strictly an optimization; never fail rendering if unwritable.
  }
}

/**
 * Deterministic SHA-256 hash over every input that affects the compiled print
 * Tailwind stylesheet (`@portfolio/ui/theme.css`, all template components in
 * `packages/documents/src/templates/`, and `@tailwindcss/postcss` version).
 */
export function computeDocumentTailwindInputHash(): string {
  const hash = createHash("sha256");
  hash.update(`tailwindcss-postcss:${getTailwindPostcssVersion()}\n`);

  const themeFile = path.join(REPO_ROOT, "packages", "ui", "src", "theme.css");
  const templateFiles = collectFilesRecursive(path.join(srcDir, "templates"));
  const inputs = [themeFile, ...templateFiles];

  for (const file of inputs) {
    if (!existsSync(/* turbopackIgnore: true */ file)) continue;
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, "/");
    hash.update(`FILE:${rel}\n`);
    hash.update(
      readFileSync(/* turbopackIgnore: true */ file, "utf8").replace(
        /\r\n/g,
        "\n",
      ),
    );
    hash.update("\n");
  }
  return hash.digest("hex");
}

/**
 * Self-hosted Source Sans 3 `@font-face` rules with embedded base64 WOFF2 data,
 * guaranteeing zero network requests and embedded fonts in every printed PDF.
 * Cached in memory and on disk by `@fontsource/source-sans-3` version.
 */
export function getDocumentFontsCss(): string {
  const version = getSourceSansVersion();
  const mem = fontsCssByVersion.get(version);
  if (mem) return mem;

  const cacheDir = resolveCssCacheDir();
  const cacheFilename = `fonts-${version.replace(/[^a-zA-Z0-9._-]/g, "_")}.css`;
  const cachePath = path.join(cacheDir, cacheFilename);
  if (existsSync(/* turbopackIgnore: true */ cachePath)) {
    try {
      const diskCss = readFileSync(
        /* turbopackIgnore: true */ cachePath,
        "utf8",
      );
      if (diskCss.includes("@font-face")) {
        fontsCssByVersion.set(version, diskCss);
        return diskCss;
      }
    } catch {
      // Re-encode below.
    }
  }

  const pkgDir = resolveSourceSansDir();
  const rules = FONT_FACES.map(({ subset, range, weight, style }) => {
    const file = path.join(
      pkgDir,
      "files",
      `source-sans-3-${subset}-${weight}-${style}.woff2`,
    );
    const base64 = readFileSync(/* turbopackIgnore: true */ file).toString(
      "base64",
    );
    return [
      "@font-face {",
      '  font-family: "Source Sans 3";',
      `  font-style: ${style};`,
      `  font-weight: ${weight};`,
      "  font-display: block;",
      `  src: url(data:font/woff2;base64,${base64}) format("woff2");`,
      `  unicode-range: ${range};`,
      "}",
    ].join("\n");
  });
  const compiled = rules.join("\n");
  fontsCssByVersion.set(version, compiled);
  writeCacheAtomic(cacheDir, cacheFilename, compiled, "fonts-");
  return compiled;
}

/**
 * Compiles Tailwind CSS v4 from `@portfolio/ui/theme.css` scoped to the
 * document templates in `packages/documents/src/templates/`.
 *
 * Cached by SHA-256 input hash both in-memory (auto-invalidating if templates
 * or theme tokens change) and on disk (`node_modules/.cache/portfolio-documents/`)
 * so cold CLI runs, hub workers, and repeated PDF renders never re-run PostCSS.
 */
export function getDocumentTailwindCss(): Promise<string> {
  const inputHash = computeDocumentTailwindInputHash();
  const existing = tailwindCssByHash.get(inputHash);
  if (existing) return existing;

  const cacheDir = resolveCssCacheDir();
  const cacheFilename = `tailwind-${inputHash.slice(0, 16)}.css`;
  const cachePath = path.join(cacheDir, cacheFilename);

  if (existsSync(/* turbopackIgnore: true */ cachePath)) {
    try {
      const diskCss = readFileSync(
        /* turbopackIgnore: true */ cachePath,
        "utf8",
      );
      if (diskCss.length > 0) {
        const resolved = Promise.resolve(diskCss);
        tailwindCssByHash.set(inputHash, resolved);
        return resolved;
      }
    } catch {
      // Fall through to PostCSS compile.
    }
  }

  const cssInput = [
    '@import "@portfolio/ui/theme.css";',
    '@source "./templates/**/*.{ts,tsx}";',
  ].join("\n");

  tailwindCompileCount++;
  const promise = postcss([tailwindPostcss()])
    .process(cssInput, { from: path.join(srcDir, "print.css") })
    .then((result) => {
      writeCacheAtomic(cacheDir, cacheFilename, result.css, "tailwind-");
      return result.css;
    });

  tailwindCssByHash.set(inputHash, promise);
  return promise;
}

/** Diagnostic helpers for testing input-hash cache hits without recompilation. */
export function clearDocumentCssMemoryCache(): void {
  tailwindCssByHash.clear();
  fontsCssByVersion.clear();
}

export function getDocumentTailwindCompileCount(): number {
  return tailwindCompileCount;
}
