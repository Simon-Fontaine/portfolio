# ADR-002: HTML + Tailwind CSS `@media print` PDF Pipeline via `playwright-core`

- **Status:** Accepted (Completed — `@react-pdf/renderer` removed after Review Gate #2)
- **Date:** 2026-12-01

## Context
Previously, CVs, cover letters, and Forem reports were rendered with `@react-pdf/renderer` using React Native-style JS `StyleSheet` objects, separate from Tailwind CSS. This prevented true WYSIWYG live preview in the browser and maintained a parallel styling system.

## Decision
Render CVs, cover letters, and the Forem report as React components styled with **Tailwind CSS v4** and `@media print` / `@page` rules in `packages/documents`:

1. **PDF generation:** Use `playwright-core` driving locally installed Chrome or Edge (`channel: "chrome"` / `"msedge"`, falling back to downloaded Playwright Chromium, and failing loudly with `PdfBrowserNotFoundError` + install instructions if none is found). Self-host all fonts (`Source Sans 3`) with zero network calls (`page.route` blocks external requests), wait for `document.fonts.ready`, and export with `preferCSSPageSize: true`, `printBackground: true`, `tagged: true`, and `outline: true`.
2. **ATS-safe typography:** Disable all ligatures (`font-variant-ligatures: none`, `font-feature-settings: "liga" 0, "clig" 0, "dlig" 0`) and set `hyphens: manual` across `.print-document, .print-document *` so keywords are never split or turned into ligature glyphs (`U+FB00–U+FB06`), soft hyphens (`U+00AD`), or private-use characters (`U+E000–U+F8FF`).
3. **Deterministic output & realistic metadata dates:** Post-process generated PDFs with `pdf-lib` (`useObjectStreams: false`) to set `lang`, `title`, `author`, and `subject` metadata and write realistic `CreationDate`/`ModDate` timestamps derived from the latest modification date of the document's inputs (recorded as `sourceDate` in `packages/documents/cv-stamp.json` for public CVs, the letter date for cover letters, and the report date for Forem exports) while preserving Chrome's `/MarkInfo << /Marked true >>`, `/StructTreeRoot`, `/Outlines`, embedded `/FontFile*` streams, and clickable `/URI` links. Identical inputs produce byte-identical PDFs with zero noisy Git diffs.
4. **WYSIWYG preview & input-hash CSS cache:** The Document Studio renders the exact same React component inside `A4PreviewFrame` against Next.js's build-time `globals.css` and measures rendered height against A4 printable height via `computePageFit()` for live 1-page fit feedback. For headless PDF generation (`packages/documents/src/pdf/styles.ts`), compiled Tailwind v4 print CSS and base64-embedded `Source Sans 3` `@font-face` rules are cached by SHA-256 input hash both in memory and on disk (`node_modules/.cache/portfolio-documents/`), avoiding repeated PostCSS compiles across renders and cold starts.
5. **Public CVs on Vercel:** Generate `apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf` locally (strictly without phone number) and commit them alongside `packages/documents/cv-stamp.json` (stored outside `public/` so it is never served over HTTP) hashed from profile data, templates, PDF renderer, theme tokens, and `@fontsource/source-sans-3` version. `npm run cv` skips regeneration when the input hash matches; `.githooks/pre-commit` (activated automatically by `scripts/setup-hooks.mjs`, see ADR-007) runs `npm run cv:check` and blocks commits with stale public PDFs; and both CI `verify` (`npm run cv:check`) and `tests/documents.test.ts` enforce freshness even if hooks are skipped.
6. **Verification & legacy removal:**
   - `inspectPdf()` verifies the **final** post-`pdf-lib` PDF bytes using both `pdf-lib` object-graph catalog inspection (`/MarkInfo << /Marked true >>`, `/StructTreeRoot`, `/Outlines`, `/Lang`, embedded font descriptors, dates) and `pdfjs-dist` (reading-order text, forbidden ATS char scan, whole-word keyword checks, clickable links).
   - During Review Gate #2, a 150 DPI pixel/overlay/heatmap and LCS word-for-word comparison verified all 17 documents against the `@react-pdf/renderer` baselines before the legacy engine and one-off comparison script were removed.
   - Synthetic layout stress tests verify overlong CVs (Studio 1-page check), overlong cover letters (clean 2-page break with closing + signature intact), and 110-application + 25-activity Forem reports (zero split rows, repeated headers, accurate page counters, zero horizontal clipping).
   - Following Review Gate #2 approval and follow-up verification, `@react-pdf/renderer`, `packages/documents/src/render/*`, and the temporary comparison script were removed permanently.

## Consequences
- One design system (Tailwind CSS v4) covers portfolio, dashboard, WYSIWYG previews, and printed PDFs, with zero `@react-pdf/renderer` dependency bloat.
- Vercel builds stay fast and browser-free while serving guaranteed up-to-date, byte-deterministic public CVs with realistic creation dates.
- Local PDF generation uses the already-installed system browser with full PDF accessibility tagging, outlines, and ATS guarantees.
