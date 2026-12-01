# Reviewer Handoff Guide — Portfolio & Local Job-Hunting Platform

This document is written for a fresh reviewer with no prior context on branch `feat/job-hunting-platform` (PR #5 into `main`).

---

## 1. Architecture Overview & Folder Map

The repository is an **npm workspaces monorepo** separating the public portfolio (`apps/web`, deployed to Vercel) from a **local-only job-hunting platform** (`apps/hub`, bound to `127.0.0.1:4310`) and shared packages (`content`, `ui`, `documents`, `core`).

Public/private isolation is enforced **by construction**, not by runtime feature flags:
- `apps/web` depends strictly on `@portfolio/ui` and `@portfolio/content` (verified by `tests/boundaries.test.ts`).
- `vercel.json` scopes Vercel installs to `npm ci --workspace=@portfolio/web --include-workspace-root=false`, so `better-sqlite3`, `playwright-core`, `pdfjs-dist`, `packages/core`, `packages/documents`, and `apps/hub` are never installed or bundled on Vercel.
- `apps/hub` refuses to start if `VERCEL` or `VERCEL_ENV` is set (`apps/hub/scripts/guard-local.mjs`) and rejects non-localhost `Host` headers and cross-site mutations (`apps/hub/src/proxy.ts`).

```text
.
├── .github/workflows/quality.yml   # CI: `verify` (Node 22) + `visual-and-e2e` (Linux Playwright container)
├── .githooks/pre-commit            # Blocks commits when CV inputs changed without fresh public PDFs
├── .npmrc                          # `ignore-scripts=true` (security + zero node-gyp builds)
├── .env.example                    # Local-only env vars (`CV_PHONE`, `HUB_DATA_DIR`, etc.)
├── vercel.json                     # Web-only Vercel install + build (`@portfolio/web`)
├── apps/
│   ├── web/                        # Public bilingual static portfolio (Next.js 16, FR/EN, /privacy, 404)
│   │   ├── public/cv/              # Committed public CVs (no phone number)
│   │   └── src/                    # App Router pages, static OG images, sections, proxy
│   └── hub/                        # Local-only job-hunting platform (127.0.0.1:4310)
│       ├── scripts/guard-local.mjs # Refuses execution when VERCEL / VERCEL_ENV is set
│       ├── next.config.ts          # `serverExternalPackages` + global CSP/security headers
│       └── src/
│           ├── proxy.ts            # Localhost Host allow-list + CSRF Origin/Sec-Fetch-Site guard
│           ├── actions/            # Next.js Server Actions for CRUD & atomic state transitions
│           ├── app/api/            # Binary Route Handlers (PDFs, XLSX, ZIPs, snapshots, evidence, email)
│           ├── components/         # Dashboard, Applications, Workspace, WYSIWYG Studios, Forem, Settings
│           ├── i18n/               # Typed FR (default) / EN dictionaries
│           └── lib/                # Singleton SQLite access, server PDF render helpers, Studio catalog
├── packages/
│   ├── content/                    # Master profile (`cvs/generic.md`), CV variants (`cvs/*.md`), i18n, formatting
│   ├── ui/                         # Shared Tailwind CSS v4 tokens (`theme.css`), `cn()`, React primitives, icons
│   ├── documents/                  # HTML + Tailwind `@media print` templates (CV, Letter, Forem) & Playwright PDF
│   │   ├── cv-stamp.json           # Input hash + sourceDate + SHA-256 of committed public CVs
│   │   └── src/
│   │       ├── cli.ts              # `npm run cv`, `npm run cv:check`, `npm run doc`
│   │       ├── engine/             # Variant/letter YAML+Markdown loaders and scaffolding
│   │       ├── pdf/                # Browser detection, input-hash CSS/font cache, Playwright print, pdf-lib normalize, inspect
│   │       └── templates/          # `CvTemplate`, `LetterTemplate`, `ForemReportTemplate`, `A4PreviewFrame`
│   └── core/                       # SQLite + Drizzle ORM store, FTS5, Belgian fuzzy dates, security, Forem & backups
│       ├── drizzle/                # Versioned SQL migrations
│       └── src/
│           ├── db/                 # `schema.ts`, `client.ts` (WAL, FK, FTS5 setup)
│           ├── cli/migrate-v1.ts   # Lossless v1 JSON/letters migrator & `--originals-dir` CLI
│           ├── files.ts            # Pure hash-based storage, filename sanitization, path/symlink/upload guards
│           ├── zip.ts              # Zero-dependency ZIP reader/writer (zip-slip, symlink & zip-bomb hardened)
│           ├── xlsx.ts             # Zero-dependency 3-sheet OOXML Forem workbook writer
│           └── services/           # `hub-service`, `forem`, `backup`, `email-import`, `offer-fetch`, `originals`, `migrate-v1`, `search`
├── docs/
│   ├── adr/                        # Architecture Decision Records (001–007)
│   └── HANDOFF.md                  # This document
├── scripts/                        # `dev.mjs`, `setup-hooks.mjs`, `test-visual-docker.mjs`, `test-hub-e2e.mjs`
├── tests/                          # Unit, boundary, content, i18n, UI, document/PDF, core/security, hub-cwd, visual, E2E
├── private/                        # Git-ignored local data (`hub.sqlite`, `files/`, `backups/`, `letters/`)
└── out/                            # Git-ignored local generated PDFs (`npm run doc`)
```

---

## 2. Architecture Decision Records (`docs/adr/`)

| ADR | Summary |
| :--- | :--- |
| [ADR-001](adr/001-npm-workspaces-monorepo.md) | Uses an npm workspaces monorepo (`apps/web`, `apps/hub`, `packages/*`) so public/private isolation is enforced by package boundaries rather than runtime flags. |
| [ADR-002](adr/002-tailwind-print-pdf-pipeline.md) | Replaces `@react-pdf/renderer` with Tailwind CSS v4 `@media print` React templates rendered via `playwright-core` + `pdf-lib` (tagged, ATS-safe, deterministic, input-hash CSS cached, WYSIWYG previewable). |
| [ADR-003](adr/003-sqlite-drizzle-local-store.md) | Uses local SQLite (`better-sqlite3` + Drizzle ORM, WAL, FKs, FTS5) under `HUB_DATA_DIR`, preserving Belgian fuzzy dates (`Europe/Brussels`), soft-delete Undo, and portable backups. |
| [ADR-004](adr/004-bilingual-ui-and-server-actions.md) | Implements a typed FR/EN Hub UI (FR default, official Forem exports always FR) using Next.js Server Components + Server Actions for CRUD and Route Handlers strictly for binary I/O. |
| [ADR-005](adr/005-dependency-free-xlsx-and-forem-exports.md) | Uses zero-dependency OOXML `.xlsx` and `.zip` writers in `packages/core` for the 3-sheet Forem workbook and Forem Proof Bundle ZIP (`manifest.json` + provenance labeling). |
| [ADR-006](adr/006-visual-regression-ci-strategy.md) | Pins one canonical Linux snapshot baseline (`tests/visual/__snapshots__/linux/`) run inside `mcr.microsoft.com/playwright:v1.59.1-noble` locally via Docker and in GitHub Actions CI. |
| [ADR-007](adr/007-lifecycle-scripts-and-git-hooks.md) | Keeps `.npmrc` `ignore-scripts=true` (avoiding `node-gyp` on Windows and supply-chain scripts; `better-sqlite3@13.2.0` ships bundled N-API prebuilds) while activating `.githooks` automatically from local npm scripts plus `cv:check` in CI. |

---

## 3. Install, Run, Test & Build

### Prerequisites
- **Node.js 22.12+** (CI `verify` uses Node 22; Playwright container uses Node 24; `better-sqlite3@13.2.0` prebuilt N-API binaries work across both with `ignore-scripts=true`).
- **Local Chrome, Edge, or Playwright Chromium** for local PDF generation (`detectPdfBrowser()` checks `PLAYWRIGHT_PDF_EXECUTABLE` → Chrome → Edge → bundled Chromium).
- **Docker** on Windows/macOS for running Linux visual snapshots locally (`npm run test:visual`). On Linux (including CI), `test:visual` runs natively.

### Setup & Local Environment
```sh
npm ci
cp .env.example .env.local   # optional: set CV_PHONE, HUB_DATA_DIR, HUB_BACKUP_MIRROR_DIR
```
The first local command (`npm run dev`, `hub`, `web`, `cv`, `check`, `format`) automatically runs `scripts/setup-hooks.mjs` to set `git config core.hooksPath .githooks`.

### Common Commands
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Verify/refresh public CVs and start both `apps/web` (`:3000`) and `apps/hub` (`127.0.0.1:4310`) |
| `npm run web` | Start only the public portfolio (`apps/web`) |
| `npm run hub` | Start only the local job-hunting hub (`apps/hub`) |
| `npm run cv` | Regenerate deterministic public CVs in `apps/web/public/cv/` (no phone number) + `cv-stamp.json` |
| `npm run cv:check` | Fail with exit code 1 if committed public CVs or `cv-stamp.json` are stale |
| `npm run doc -- list` / `all` | List or generate local CV variants & letters into `out/` (reads `CV_PHONE` from `.env.local`) |
| `npm run build` | Production build of `apps/web` (exact command used by Vercel) |
| `npm -w @portfolio/hub run build` | Production build of `apps/hub` |
| `npm run lint` / `npm run format` | Biome lint/format check or auto-fix |
| `npm run typecheck` | Next.js `typegen` + `tsc --noEmit` across `apps/web`, `apps/hub`, and root workspace |
| `npm run check` | Full local gate: hooks + Biome + typecheck + all unit/integration/security/CWD tests |
| `npm run test:visual` | 41 Linux visual snapshots + 8 axe WCAG A/AA checks against `apps/web` |
| `npm run test:a11y` | Fast native axe-only accessibility run (no Docker needed) |
| `npm run test:e2e` | 10-test Playwright E2E lifecycle suite for `apps/hub` using an isolated temp `HUB_DATA_DIR` |
| `npm audit --audit-level=moderate` | Dependency vulnerability audit (0 vulnerabilities) |

### CI Pipeline (`.github/workflows/quality.yml`)
Two parallel jobs run on every push and PR:
1. **`verify`** (`ubuntu-latest`, Node 22): `npm ci` → `npm run cv:check` → `npm run build` → `npm -w @portfolio/hub run build` → `npm run check` (includes `tests/hub-cwd.test.ts` launching the compiled hub from `os.tmpdir()` and generating a PDF) → `npm audit --audit-level=moderate`.
2. **`visual-and-e2e`** (`mcr.microsoft.com/playwright:v1.59.1-noble`): `npm ci` → builds both apps → `npm run test:visual` (49 tests) → `npm run test:e2e` (10 tests).

---

## 4. Data Model, Data Location, Backup/Restore & Provenance Rules

### Data Location (`HUB_DATA_DIR`, defaults to `<repo>/private/`)
All private data is git-ignored:
- `hub.sqlite` (+ `-wal`/`-shm`): SQLite database in WAL mode with `PRAGMA foreign_keys = ON`.
- `files/{sent,evidence,snapshots,documents}/`: Binary artifact store using **pure hash-based filenames** (`<64-hex-sha256><safeExt>`).
- `backups/`: Automatic daily `VACUUM INTO` snapshots (60-day retention) and weekly full ZIP archives. If `HUB_BACKUP_MIRROR_DIR` (or the Settings UI mirror path) is configured, snapshots and ZIPs are mirrored there automatically.

### SQLite Schema (`packages/core/src/db/schema.ts`)
- **`settings`**: Singleton owner profile (`owner_name`, `owner_intro`, `owner_since`), `stale_after_days` (default 21), `default_language`, backup mirror dir, and last backup timestamps.
- **`companies`**: Canonical `name`, accent/legal-form-stripped unique `normalized_name`, `aliases_json`, `website`, `notes`, soft-delete/archive timestamps.
- **`contacts`**: Optional recruiter/contact linked to `companies`.
- **`applications`**: Linked to `companies`/`contacts`; stores Belgian fuzzy dates (`date`, `date_precision`, `date_uncertain`), `position`, `location`, `kind`, `language`, `channel`, `offer_url`, `reference`, `offer_text`, sanitized `offer_snapshot_html_path` + SHA-256, `status` + `status_manual_override`, fuzzy `next_action_at` + `next_action_note`, private `notes` & `verify`, and `archived_at`/`deleted_at`.
- **`events`**: Timeline rows (`acknowledged`, `reply`, `invitation`, `test`, `interview`, `followup`, `message`, `offer`, `rejection`, `withdrawal`, `undelivered`, `note`) with fuzzy dates and soft-delete.
- **`documents`**: Versioned CV & cover letter drafts/locked snapshots (`content_json`, `frozen_profile_json`, `locked`, `provenance`, `provenance_source`, `provenance_note`, `sent_at`, `pdf_rel_path`, `pdf_sha256`, `pdf_size_bytes`, `original_file_mtime`).
- **`sent_attachments`**: Immutable record of files actually sent per application (`kind`: `cv` | `letter` | `internship_eval` | `other`, `provenance`, `file_rel_path`, `file_sha256`, `size_bytes`, `original_file_mtime`).
- **`activities`**: Non-application Forem activities (`forem`, `session`, `training`, `test`, `contact`, `other`) with optional conversion to an application.
- **`evidence`**: Uploaded proof files (`.eml`, `.msg`, PDFs, screenshots) linked to an application or activity.
- **FTS5 virtual table (`hub_search`)**: Accent-insensitive full-text index powering `Ctrl+K` global search.

### Backup & Restore (`packages/core/src/services/backup.ts`)
- **Daily SQLite snapshot:** `VACUUM INTO` on write (throttled to 1/day, pruned to 60 days).
- **Full ZIP backup (`/api/backup/zip`):** Bundles `backup.json` + all referenced files under `files/{sent,evidence,snapshots,documents}/` + `manifest.json`.
- **JSON backup (`/api/backup/json`):** Portable human-readable metadata snapshot.
- **Restore (`/api/backup/preview` → `/api/backup/import`):** Validates schema and ZIP paths, computes a diff preview before applying, creates a pre-import safety backup automatically, and restores atomically (verified end-to-end into a brand-new empty `HUB_DATA_DIR` in E2E Test 10).

### Document Provenance Rules (Strict Honesty)
Every `documents` and `sent_attachments` row carries `provenance: "original" | "reconstructed" | "missing"`:
1. **`original`**: Reserved **exclusively** for authentic files actually sent — created via (a) atomic **Mark as applied** in the Hub, (b) `.eml`/`.msg` email inbox attachment promotion, (c) `--originals-dir` CLI import, or (d) verified web-form submission text (Guide Social #8).
2. **`reconstructed`**: Used for legacy v1 baseline PDFs re-rendered from current sources. **Never** upgraded to `original`. Kept side-by-side as a separate clearly labeled version when an authentic original is later imported.
3. **`missing`**: Placeholder for known sent files whose physical bytes are not yet archived (e.g. historical internship evaluations).
4. **Forem Proof Bundle ZIP:** Prefers `original` files; if only a `reconstructed` file exists, prefixes/suffixes it clearly with `_RECONSTITUE` and records exact provenance + SHA-256 in `manifest.json`. Never exports drafts or private `notes`/`verify`.
5. **Importing historical originals from disk:**
   ```sh
   # Dry-run first (writes zero bytes; prints file -> app -> target doc/attachment, provenance change, full SHA-256)
   npx tsx packages/core/src/cli/migrate-v1.ts --originals-only --originals-dir /path/to/originals --dry-run

   # Apply atomically (handles multiple files per kind in one subfolder & alternative filenames like Simon_Fontaine_CL_MeTech.pdf)
   npx tsx packages/core/src/cli/migrate-v1.ts --originals-only --originals-dir /path/to/originals --source "Sent Mail"
   ```

---

## 5. Security Measures & Their Tests

| Control | Implementation | Automated Verification |
| :--- | :--- | :--- |
| **Public / private workspace isolation** | `apps/web/package.json`, `vercel.json` web-only `npm ci`, zero cross-imports | `tests/boundaries.test.ts` (`apps/web package.json only depends on...`, `apps/web source code never imports...`) |
| **Vercel startup refusal for Hub** | `apps/hub/scripts/guard-local.mjs` checks `VERCEL` / `VERCEL_ENV` | `tests/boundaries.test.ts` (`apps/hub refuses to start when VERCEL env var is set`) |
| **Localhost-only host & CSRF guard** | `apps/hub/src/proxy.ts` enforces `127.0.0.1`/`localhost` `Host`, same-origin `Origin`, and `Sec-Fetch-Site` on mutations | `tests/boundaries.test.ts` (`apps/hub proxy blocks non-localhost hosts and cross-site mutations`) |
| **Untrusted HTML snapshot & email isolation** | `sanitizeUntrustedHtml()` (`offer-fetch.ts`); dedicated `/api/applications/[id]/snapshot` with `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, `CSP: default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'`; rendered solely in `<iframe sandbox="">` (`application-workspace.tsx`, `email-inbox-modal.tsx`) | `tests/core.test.ts` (HTML sanitizer, snapshot save, malicious `.eml` tests) + `tests/e2e/hub.spec.ts` Test 9 (proves `<script>` and `onerror` cannot execute or hit `/api/backup/*`) |
| **Global hub CSP & download sandboxing** | `apps/hub/next.config.ts` `headers()` (`X-Frame-Options: DENY` globally, `SAMEORIGIN` on snapshot route only); non-safe uploads on `/api/evidence/[id]` & `/api/attachments/[id]` force `Content-Disposition: attachment` + `CSP: default-src 'none'; sandbox` | `tests/hub-cwd.test.ts` (asserts CSP & security headers on live compiled hub) |
| **Path traversal, symlink & filename safety** | Pure hash-based storage (`files/<bucket>/<64-hex><ext>`), `sanitizeFilename()`, `resolveSafeDataPath()` (blocks `..`, absolute paths, drive letters, backslashes, NUL bytes, symlinks including dangling symlinks) in `packages/core/src/files.ts` | `tests/core.test.ts` (`storeBinaryFile uses pure hash-based generated filenames...`) |
| **ZIP zip-slip, symlink & zip-bomb protection** | `packages/core/src/zip.ts` rejects traversal paths, POSIX symlinks (`0o120000`), >500 entries, >25 MB/entry, >100 MB total, and caps `inflateRawSync({ maxOutputLength })`; `backup.ts` allow-lists restored paths | `tests/core.test.ts` (`readZip & parseBackupInput reject zip-slip paths, POSIX symlinks, excess entries, and zip bombs`) |
| **Upload size, extension & MIME allow-lists** | `validateUploadFile()` in `packages/core/src/files.ts` (`HUB_MAX_UPLOAD_BYTES`, default 25 MiB) | `tests/core.test.ts` (`validateUploadFile enforces max upload size...`) + `tests/e2e/hub.spec.ts` Test 9 (`.exe` rejected with HTTP 400) |
| **Offer fetch SSRF protection** | `packages/core/src/services/offer-fetch.ts`: `http:`/`https:` only, DNS IP check blocking RFC1918/loopback/link-local/CGNAT/ULA/IPv4-mapped-IPv6, manual redirect check on every hop (max 5), timeout, streaming size cap | `tests/core.test.ts` (`offer fetch SSRF guard blocks private/loopback IPs...`) |
| **Phone number privacy** | `CV_PHONE` read only from `.env.local` in local hub/`npm run doc`; never passed to `npm run cv` or `apps/web` | `tests/documents.test.ts` (`no phone number in the files that get committed`, committed PDF inspection checks) |
| **Supply-chain script hardening** | `.npmrc` `ignore-scripts=true`; `better-sqlite3@13.2.0` uses bundled N-API prebuilds | CI `verify` & `visual-and-e2e` + `npm audit --audit-level=moderate` |

---

## 6. Known Limitations, Open Questions & Where to Review First

### Known Limitations & Open Items
- **Vercel Preview SSO:** The Vercel Preview deployment (`portfolio-git-feat-job-hunting-platform-simon-personal.vercel.app`) has Vercel Deployment Protection enabled on the team, so unauthenticated HTTP requests receive `302` to `vercel.com/sso-api`. The site owner can inspect it directly once signed in; all static routes (`/fr`, `/en`, `/fr/privacy`, `/en/privacy`, 404 FR/EN, and `/cv/Simon_Fontaine_CV_{FR,EN}.pdf`) were also verified directly against the production `@portfolio/web` server and 49 Linux Playwright visual/axe tests.
- **Historical originals pending user import:** In the owner's local `private/hub.sqlite`, 20 baseline documents/attachments remain honestly marked `reconstructed` and 5 internship evaluations remain `missing` until Simon imports the actual files sent via `--originals-dir` (or drops `.eml` files into the Inbox). Guide Social (#8) holds `provenance: "original"` metadata awaiting the confirmation `.eml` body.
- **Outlook `.msg` parser scope:** `parseMsgBuffer()` in `packages/core/src/services/email-import.ts` is a dependency-free best-effort OLE2 extractor (recovers `From`/`To`/`Subject`/`Date` headers and embedded `%PDF-...%%EOF` streams) rather than a full MAPI/RTF parser. Standard RFC 5322 `.eml` files have full MIME multipart support.
- **Native prebuild assumption under `ignore-scripts=true`:** `better-sqlite3@13.2.0` works without `postinstall` because it ships all 8 prebuilt `.node` binaries inside the npm package. Any future major upgrade of `better-sqlite3` should verify those bundled prebuilds remain present.
- **Next.js Turbopack `existsSync` trace warnings in `apps/hub`:** During `apps/hub` build, Turbopack prints 4 non-fatal file-tracing hints for dynamic data-directory paths in `packages/core`. Since `apps/hub` is strictly local (never deployed to serverless/Vercel), these are harmless.

### High-Signal Files to Review First
1. **Isolation & deployment boundary:** `vercel.json`, `apps/web/package.json`, `apps/hub/next.config.ts`, `apps/hub/src/proxy.ts`, `tests/boundaries.test.ts`.
2. **Untrusted content & filesystem security:** `packages/core/src/files.ts`, `packages/core/src/zip.ts`, `packages/core/src/services/offer-fetch.ts`, `apps/hub/src/app/api/applications/[id]/snapshot/route.ts`, and `tests/core.test.ts` (security suite).
3. **Document PDF pipeline & caching:** `packages/documents/src/pdf/styles.ts`, `packages/documents/src/pdf/renderer.ts`, `packages/documents/src/pdf/stamp.ts`, and `tests/documents.test.ts`.
4. **Provenance & originals import:** `packages/core/src/services/originals.ts`, `packages/core/src/services/migrate-v1.ts`, `packages/core/src/services/forem.ts`.
5. **End-to-end hub verification & CI:** `tests/e2e/hub.spec.ts`, `tests/hub-cwd.test.ts`, `.github/workflows/quality.yml`.
