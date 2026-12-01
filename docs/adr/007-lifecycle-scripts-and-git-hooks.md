# ADR-007: Disable npm Lifecycle Scripts (`ignore-scripts=true`) with Automatic Git Hook Installation

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

1. `packages/core` uses `better-sqlite3@13.2.0`, which bundles prebuilt N-API binaries for all major targets (`win32-x64`, `win32-arm64`, `linux-x64`, `linux-arm64`, `linuxmusl-*`, `darwin-*`) directly inside `node_modules/better-sqlite3/prebuilds/` and declares `"gypfile": false`.
2. However, npm 11's `npm ci` detects `binding.gyp` inside the tarball and synthesizes `node-gyp rebuild`, which fails on Windows machines without Python / Visual Studio C++ Build Tools despite the prebuilt `.node` binary already being present.
3. Disabling npm lifecycle scripts globally via `ignore-scripts=true` in `.npmrc` eliminates spurious `node-gyp` rebuilds AND hardens the repository against supply-chain attacks executed through third-party `postinstall` scripts.
4. Side effect: `ignore-scripts=true` also suppresses the repository's own `prepare` script, which previously ran `node scripts/setup-hooks.mjs` to set `git config core.hooksPath .githooks`.

## Decision

Keep `ignore-scripts=true` in `.npmrc`, and restore automatic, zero-friction Git hook installation without relying on `prepare`:

1. `scripts/setup-hooks.mjs` is fast and idempotent: when `.git` exists and `git config --local --get core.hooksPath` is not already `.githooks`, it sets `core.hooksPath` to `.githooks`. Otherwise it exits immediately without writing.
2. Every common developer entrypoint (`npm run dev`, `npm run web`, `npm run hub`, `npm run cv`, `npm run check`, `npm run format`, and `npm run prepare`) invokes `node scripts/setup-hooks.mjs` first. The first command run after `git clone && npm ci` configures `.githooks` automatically.
3. `.githooks/pre-commit` enforces freshness rather than silently rewriting files mid-commit: when CV input files are staged, it runs `npm run cv:check` and verifies that `apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf` and `packages/documents/cv-stamp.json` have no unstaged drift, blocking the commit with an actionable message if stale.
4. As a CI backstop (in case commits bypass hooks with `--no-verify` or hooks were not yet installed), the `verify` job in `.github/workflows/quality.yml` also runs `npm run cv:check` directly.

## Alternatives Considered

- **Removing `ignore-scripts=true` and using `allow-scripts`:** npm 11's `allow-scripts` is not uniformly supported across npm 10 (shipped with Node 22 LTS in CI/Vercel) and npm 11, and still exposes the repo to `better-sqlite3`'s synthesized `node-gyp` step unless explicitly suppressed per-package.
- **Switching to `better-sqlite3@12.x` (`prebuild-install`):** `prebuild-install` is deprecated, requires outbound GitHub downloads during `npm ci`, and falls back to `node-gyp` when a Node 22 patch version lacks a prebuild asset.

## Consequences

- `npm ci` runs cleanly and deterministically on Windows (no Python/C++ toolchain), macOS, and Linux CI with zero third-party install script execution.
- `vercel.json` scopes Vercel installs strictly to `npm ci --workspace=@portfolio/web --include-workspace-root=false`, so `better-sqlite3` and `playwright-core` are never even downloaded on Vercel.
- Git hooks are automatically activated on the first local command and strictly block stale public CV commits.
