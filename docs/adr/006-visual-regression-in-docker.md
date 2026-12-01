# ADR-006: Portfolio visual regression on Linux, in Docker

- **Status:** Accepted (unchanged; was ADR-006)
- **Date:** 2026-12-01

One set of Linux screenshots (`tests/visual/__snapshots__/linux/`) made with
the official Playwright image pinned to the `@playwright/test` version. In CI
the job runs inside that image; on Windows or macOS `npm run test:visual`
serves the site on the host and runs Playwright in the container. The 49
tests (screenshots and axe WCAG A/AA) are the contract that the portfolio
does not change.
