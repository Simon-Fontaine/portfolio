# ADR-001: npm Workspaces Monorepo for Strict Public/Private Isolation

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
The repository hosts both a public bilingual portfolio deployed on Vercel (`simonfontaine.com`) and a local-only job-hunting platform (application tracking, document generation, private job offers, and Forem proof bundles). Relying on runtime environment flags or Next.js `pageExtensions` to hide private routes inside a single app introduces a configuration hazard: one misconfigured environment variable could deploy local routes or server code to production.

## Decision
Use an **npm workspaces** monorepo with no extra build orchestrator:

- `apps/web`: public bilingual portfolio (the sole app deployed to Vercel, 100% static). Depends **only** on `@portfolio/ui` and `@portfolio/content`.
- `apps/hub`: local-only job-hunting platform (Next.js 16, React 19, Tailwind CSS v4). Binds strictly to `127.0.0.1`, enforces `Host` / `Origin` / `Sec-Fetch-Site` guards, and refuses to start if `process.env.VERCEL` is present.
- `packages/content`: master profile (`cvs/generic.md`), CV variants, YAML/Markdown loaders, locale config, and date/place formatting helpers.
- `packages/ui`: shared Tailwind CSS v4 design system (`@theme` tokens, self-hosted fonts, `@media print` rules) and reusable React UI primitives.
- `packages/documents`: HTML + Tailwind print templates (CV, cover letter, Forem report), Playwright PDF pipeline, and CLI (`npm run cv`, `npm run doc`).
- `packages/core`: SQLite + Drizzle ORM database, migrations, FTS5 search, fuzzy dates, stale/duplicate detection, v1 importer, Forem report model, XLSX/ZIP/proof-bundle exporters, and backup/restore logic.

## Consequences
- Isolation is guaranteed by construction: `apps/web` cannot import `apps/hub`, `packages/core`, or `packages/documents`, enforced both by `package.json` dependencies and automated boundary tests.
- Vercel builds only `apps/web` with zero private code or database dependencies.
- Both apps share one Tailwind CSS v4 theme (`@source` picks up `packages/ui` and `packages/documents`) and one master profile without code duplication.
