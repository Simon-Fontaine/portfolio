# ADR-007: No install scripts; hooks installed by the npm scripts

- **Status:** Accepted (unchanged; was ADR-007)
- **Date:** 2026-12-01

`.npmrc` sets `ignore-scripts=true`: no third-party install scripts run, and
`better-sqlite3` uses its bundled prebuilt binaries (no Python or C++ build
tools on Windows). Because this also skips `prepare`, the common scripts
(`dev`, `web`, `hub`, `cv`, `check`, `format`) run `scripts/setup-hooks.mjs`,
which points git to `.githooks/`. The pre-commit hook checks public CVs when
their inputs are staged; CI runs `npm run cv:check` as a backstop.
