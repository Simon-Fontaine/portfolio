# ADR-002: HTML + Tailwind CSS `@media print` PDF Pipeline via `playwright-core`

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Previously, CVs, cover letters, and Forem reports were rendered with `@react-pdf/renderer` using React Native-style JS `StyleSheet` objects, separate from Tailwind CSS. This prevented true WYSIWYG live preview in the browser and maintained a parallel styling system.

## Decision
Render CVs, cover letters, and the Forem report as React components styled with **Tailwind CSS v4** and `@media print` / `@page` rules in `packages/documents`:

1. **PDF generation:** Use `playwright-core` driving locally installed Chrome or Edge (`channel: "chrome"` / `"msedge"`, falling back to downloaded Chromium only if neither is found). Self-host all fonts (`Source Sans 3`, `Figtree`, `Bricolage Grotesque`) with zero network calls, wait for `document.fonts.ready`, and export with `preferCSSPageSize: true` and `printBackground: true`.
2. **WYSIWYG preview:** The Document Studio renders the exact same React component in an A4 frame and measures rendered height against A4 page height for live 1-page fit feedback.
3. **Public CVs on Vercel:** Generate `apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf` locally (strictly without phone number) and commit them alongside an input-hash stamp file (`cv-stamp.json`) hashed from profile data, templates, styles, and font metadata. A test fails locally and in CI if the committed PDFs are out of date, and `.githooks/pre-commit` automatically regenerates them when inputs change.
4. **Verification:** Test reading-order ATS text extraction, embedded fonts, 1-page constraint, and absence of phone numbers using `pdfjs-dist`. Keep `@react-pdf/renderer` until side-by-side visual approval of old vs. new PDFs is completed, then remove it.

## Consequences
- One design system (Tailwind CSS v4) covers portfolio, dashboard, previews, and printed PDFs.
- Vercel builds stay fast and browser-free while still serving guaranteed up-to-date public CVs.
- Local PDF generation uses the already-installed system browser with no heavy browser download required.
