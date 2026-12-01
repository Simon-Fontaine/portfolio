# ADR-004: Bilingual Hub UI and Next.js Server Components + Server Actions

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
The public portfolio is already bilingual (`fr` / `en`) via a typed localization tree, while the legacy tracker was French-only and relied on full-page form POST reloads. The new platform should feel as fast and responsive as Linear while remaining easy to maintain solo.

## Decision
1. **Bilingual Hub UI (`apps/hub/src/i18n/`):** Default to French (`fr`), with English (`en`) switchable from the UI, backed by a typed i18n dictionary following the portfolio's pattern—no hardcoded UI strings. Forem exports (PDF and XLSX) always use French Forem terminology; CVs and cover letters remain FR/EN per document.
2. **Data & Mutations:** Use Next.js React Server Components for reads and Server Actions paired with `useOptimistic` for mutations, giving instant optimistic UI updates without hand-rolling a REST API for CRUD.
3. **Route Handlers:** Reserve Next.js Route Handlers exclusively for binary downloads and uploads (rendered PDFs, Forem PDF/XLSX, full/proof-bundle ZIPs, JSON backup export/import, and evidence file upload/serving).

## Consequences
- Minimal client-side state plumbing with instant Linear-like responsiveness and keyboard shortcuts.
- Clean separation between interactive UI mutations and streaming binary file endpoints.
