# ADR-002: HTML + Tailwind CSS `@media print` PDF Pipeline via `playwright-core`

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Previously, CVs, cover letters, and Forem reports were rendered with `@react-pdf/renderer` using React Native-style JS `StyleSheet` objects, separate from Tailwind CSS. This prevented true WYSIWYG live preview in the browser and maintained a parallel styling system.

## Decision
Render CVs, cover letters, and the Forem report as React components styled with **Tailwind CSS v4** and `@media print` / `@page` rules in `packages/documents`:

1. **PDF generation:** Use `playwright-core` driving locally installed Chrome or Edge (`channel: "chrome"` / `"msedge"`, falling back to downloaded Playwright Chromium, and failing loudly with `PdfBrowserNotFoundError` + install instructions if none is found). Self-host all fonts (`Source Sans 3`) with zero network calls (`page.route` blocks external requests), wait for `document.fonts.ready`, and export with `preferCSSPageSize: true`, `printBackground: true`, `tagged: true`, and `outline: true`.
2. **Deterministic output & metadata:** Post-process generated PDFs with `pdf-lib` (`useObjectStreams: false`) to set `lang`, `title`, `author`, and `subject` metadata and normalize volatile creation/modification timestamps (`2026-01-01T00:00:00Z`) and producer strings while preserving Chrome's `/StructTreeRoot` tags, `/Outlines`, embedded fonts, and clickable `/URI` links. Identical inputs produce byte-identical PDFs with zero noisy Git diffs.
3. **WYSIWYG preview:** The Document Studio renders the exact same React component inside `A4PreviewFrame` and measures rendered height against A4 page height (`297mm`) for live 1-page fit feedback.
4. **Public CVs on Vercel:** Generate `apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf` locally (strictly without phone number) and commit them alongside `packages/documents/cv-stamp.json` (stored outside `public/` so it is never served over HTTP) hashed from profile data, templates, PDF renderer, theme tokens, and `@fontsource/source-sans-3` version. `npm run cv` skips regeneration when the input hash matches; a test fails locally and in CI if committed PDFs are stale; and `.githooks/pre-commit` (installed automatically via `npm run prepare` → `scripts/setup-hooks.mjs`) regenerates them only when CV inputs are staged.
5. **Verification:** Test reading-order ATS text extraction, embedded fonts, clickable links, metadata/tags/outline, 1-page constraint, byte-determinism, and absence of phone numbers using `pdfjs-dist`. Keep `@react-pdf/renderer` until side-by-side visual approval of old vs. new PDFs (Review Gate #2) is completed, then remove it.

## Consequences
- One design system (Tailwind CSS v4) covers portfolio, dashboard, previews, and printed PDFs.
- Vercel builds stay fast and browser-free while still serving guaranteed up-to-date public CVs.
- Local PDF generation uses the already-installed system browser with no heavy browser download required.
