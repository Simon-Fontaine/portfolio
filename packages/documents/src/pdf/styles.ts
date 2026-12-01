import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindPostcss from "@tailwindcss/postcss";
import postcss from "postcss";
import { getSourceSansVersion, resolveSourceSansDir } from "./stamp";

export { getSourceSansVersion };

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

let cachedFontsCss: string | null = null;
let cachedTailwindCss: Promise<string> | null = null;

/**
 * Self-hosted Source Sans 3 `@font-face` rules with embedded base64 WOFF2 data,
 * guaranteeing zero network requests and embedded fonts in every printed PDF.
 */
export function getDocumentFontsCss(): string {
  if (cachedFontsCss) return cachedFontsCss;
  const pkgDir = resolveSourceSansDir();
  const rules = FONT_FACES.map(({ subset, range, weight, style }) => {
    const file = path.join(
      pkgDir,
      "files",
      `source-sans-3-${subset}-${weight}-${style}.woff2`,
    );
    const base64 = readFileSync(file).toString("base64");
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
  cachedFontsCss = rules.join("\n");
  return cachedFontsCss;
}

/**
 * Compiles Tailwind CSS v4 from `@portfolio/ui/theme.css` scoped to the
 * document templates in `packages/documents/src/templates/`. Cached per process.
 */
export function getDocumentTailwindCss(): Promise<string> {
  if (!cachedTailwindCss) {
    const cssInput = [
      '@import "@portfolio/ui/theme.css";',
      '@source "./templates/**/*.{ts,tsx}";',
    ].join("\n");
    cachedTailwindCss = postcss([tailwindPostcss()])
      .process(cssInput, { from: path.join(srcDir, "print.css") })
      .then((result) => result.css);
  }
  return cachedTailwindCss;
}
