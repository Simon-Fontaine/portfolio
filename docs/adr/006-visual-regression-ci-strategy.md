# ADR-006: Linux Docker Visual Regression Baselines for Cross-Platform CI Reliability

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Playwright screenshot comparisons (`toHaveScreenshot`) are sensitive to OS-level font rasterization (Windows DirectWrite vs. Linux FreeType) and browser build differences. Committing Windows baselines causes visual tests to fail on Linux GitHub Actions runners; committing both Windows and Linux snapshots doubles repository binary bloat and allows the two platforms to drift.

## Decision
Maintain **one canonical set of Linux visual baselines** (`tests/visual/__snapshots__/linux/`) generated and verified with the official Playwright Docker image pinned to the exact `@playwright/test` version in `package.json` (`mcr.microsoft.com/playwright:v1.59.1-noble`):

1. **In CI (`.github/workflows/quality.yml`):** Run the visual regression and axe accessibility job inside `container: mcr.microsoft.com/playwright:v1.59.1-noble` against the built `apps/web` production server.
2. **Locally on Windows/macOS (`npm run test:visual`):** A small host script (`scripts/test-visual-docker.mjs`) starts `apps/web` on the host (`0.0.0.0:3100`) and executes Playwright inside `mcr.microsoft.com/playwright:v1.59.1-noble` pointed at `http://host.docker.internal:3100`. Because the host runs Next.js and the container only executes pure-JS Playwright + `@axe-core/playwright` against the preinstalled Linux Chromium, no Linux `node_modules` reinstall is needed and snapshots match CI byte-for-byte.
3. **Locally on Linux:** `scripts/test-visual-docker.mjs` runs `playwright test` directly without Docker overhead.

## Consequences
- Visual regression tests run reliably in GitHub Actions CI on every push and PR with a tight threshold (`maxDiffPixelRatio: 0.002`).
- Only one set of snapshots is tracked in Git.
- Local visual checks on Windows/macOS require Docker; a fast native a11y-only check (`npm run test:a11y`) remains runnable directly with local Chrome/Edge without Docker.
