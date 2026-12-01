# ADR-002: PDFs from Tailwind print templates and the local Chrome

- **Status:** Accepted (unchanged in substance)
- **Date:** 2026-12-01

## Decision

CVs, letters and the Forem report are React components styled with Tailwind
v4 and `@page` rules. `playwright-core` prints them with the local Chrome or
Edge (or Playwright Chromium), then `pdf-lib` writes metadata and a date from
the inputs, so the same inputs give byte-identical PDFs. Fonts are embedded;
ligatures and automatic hyphenation are off (ATS-safe text); links stay
clickable; the PDF is tagged. The editors preview the same components inside
`A4PreviewFrame`, which reports one-page fit and which entries overflow.

Public CVs are committed in `apps/web/public/cv/` with `apps/hub/cv-stamp.json`
(hash of what the CV prints plus the rendering code). The pre-commit hook and
CI (`npm run cv:check`) refuse stale PDFs, so Vercel never needs a browser.
They never contain the phone number (`CV_PHONE` lives in `.env.local`).
