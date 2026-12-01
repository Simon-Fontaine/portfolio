# ADR-001: Two apps, two shared packages

- **Status:** Accepted (replaces the former ADR-001, six workspaces)
- **Date:** 2026-12-01

## Decision

- `apps/web`: the public portfolio, static, the only thing deployed (Vercel).
- `apps/hub`: the local job-search hub (127.0.0.1 only). It contains its own
  server code (`src/server`) and the PDF pipeline (`src/documents`).
- `packages/content`: the profile and CV variants (git-tracked JSON), their
  zod schema, CV resolution, formatting. Used by both apps.
- `packages/ui`: the one Tailwind v4 theme and a few primitives.

Isolation that matters is web versus everything private: `apps/web` depends
only on `content` and `ui`; `vercel.json` installs only the web workspace; a
boundary test checks both. `core` and `documents` were separate packages used
by the hub alone; merging them removed exports maps, `transpilePackages`
entries and repo-root discovery code.

## Consequences

The public CV generator (`npm run cv`) lives in the hub, since it is private
tooling. Server and document code use relative imports so the root test
runner can load them.
