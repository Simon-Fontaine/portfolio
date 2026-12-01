# simonfontaine.com — Portfolio & Local Job-Hunting Platform

Bilingual (French / English) static portfolio of Simon Fontaine paired with a
**local-first job-hunting platform** (`apps/hub`) and an HTML + Tailwind CSS
**PDF document pipeline** (`packages/documents`) for tailored CVs, cover
letters, and official Forem reports.

**Stack:** npm workspaces · Next.js 16 (App Router, Turbopack) · React 19 ·
TypeScript · Tailwind CSS 4 · SQLite (`better-sqlite3` + Drizzle ORM + FTS5) ·
Playwright PDF & E2E · Biome · Node's test runner.

## Quick start

Requires Node.js 22.12+.

```sh
npm ci
npm run dev        # starts public portfolio (http://localhost:3000) + local hub (http://127.0.0.1:4310)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Refresh public CVs if needed and start both `apps/web` (`:3000`) and `apps/hub` (`127.0.0.1:4310`) |
| `npm run web` | Start only the public portfolio (`apps/web`) |
| `npm run hub` | Start only the local job-hunting platform (`apps/hub`) |
| `npm run cv` | Regenerate deterministic public CVs in `apps/web/public/cv/` (no phone number) |
| `npm run cv:check` | Verify committed public CVs match current inputs (used by pre-commit hook and CI) |
| `npm run doc -- all` | Generate every CV variant and cover letter into `out/` (with `CV_PHONE` from `.env.local`) |
| `npm run build` | Build the public portfolio (`apps/web`) for Vercel |
| `npm -w @portfolio/hub run build` | Build the local hub (`apps/hub`) |
| `npm run check` | Biome lint + TypeScript typecheck across all workspaces + Node unit/integration tests |
| `npm run format` | Auto-format and auto-fix lint issues |
| `npm run test:visual` | Run Linux Docker Playwright visual regression + axe WCAG A/AA checks for `apps/web` |
| `npm run test:e2e` | Run Playwright end-to-end tests for `apps/hub` against an isolated temp `HUB_DATA_DIR` |

## Monorepo architecture

Isolation between public and private code is enforced by construction (verified by
[tests/boundaries.test.ts](tests/boundaries.test.ts)):

```
apps/
  web/        Public bilingual portfolio (the ONLY app deployed to Vercel, 100% static).
              Depends strictly on @portfolio/ui and @portfolio/content.
  hub/        Local-only job-hunting platform (127.0.0.1:4310).
              Refuses to start if VERCEL / VERCEL_ENV is set; enforces Host/Origin/Sec-Fetch-Site guards.
packages/
  content/    Master profile (cvs/generic.md), CV variants (cvs/*.md), bilingual website copy (ui.ts).
  ui/         Shared Tailwind CSS v4 design tokens (theme.css), cn() helper, and React primitives.
  documents/  HTML + Tailwind @media print templates (CV, Cover Letter, Forem report) + Playwright PDF
              pipeline, deterministic public CV stamp (cv-stamp.json), and CLI (`npm run cv`, `npm run doc`).
  core/       SQLite + Drizzle schema & migrations, accent-insensitive FTS5 search, Belgian fuzzy dates,
              offer URL scraper, email (.eml/.msg) parser, Forem report/XLSX/Proof Bundle ZIP, backups.
docs/adr/     Architecture Decision Records (001–007).
docs/HANDOFF.md  Reviewer handoff guide (architecture, data model, provenance, security, commands).
private/      Local-only private data (SQLite DB, attachments, backups, letters) — git-ignored.
out/          Generated PDFs & comparison reports — git-ignored.
tests/        Unit, boundary, document, core, visual (Docker Linux), and Hub E2E tests.
```

## Updating content & public CVs

The master profile lives in **`packages/content/cvs/generic.md`** (validated on load
by `packages/content/src/master.ts`). Both the portfolio website (`apps/web`) and
every CV variant read from this single source of truth.

- **Public CVs** (`apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf`) are committed
  and tracked by `packages/documents/cv-stamp.json`. The first local command
  (`npm run dev`, `npm run check`, `npm run cv`, `npm run hub`, etc.) automatically
  configures `core.hooksPath = .githooks` (see [ADR-007](docs/adr/007-lifecycle-scripts-and-git-hooks.md)).
  The pre-commit hook runs `npm run cv:check` whenever CV inputs are staged and
  blocks commits with stale or unstaged public PDFs, keeping Vercel builds fast
  and browser-free.
- **Phone number privacy:** `CV_PHONE` exists only in `.env.local` (git-ignored) and
  is injected into local application documents (`npm run doc` and `apps/hub`),
  **never** into committed public CVs or `apps/web`. Automated tests enforce this.
- **ATS & determinism:** all PDFs embed self-hosted `Source Sans 3`, disable
  ligatures (`liga: 0, clig: 0`) and auto-hyphenation, preserve `/MarkInfo`,
  `/StructTreeRoot`, `/Outlines`, `/Lang`, and clickable `/URI` links, and use
  input-derived metadata timestamps so identical inputs yield byte-identical PDFs.

```sh
npm run cv                            # regenerate committed public CVs (no phone)
npm run doc -- list                   # list CV variants and cover letters
npm run doc -- all                    # render every CV variant & letter into out/
npm run doc -- cv cybersecurity       # render one CV variant
npm run doc -- new cv data-analyst    # scaffold a new CV variant
npm run doc -- new letter 2026-acme   # scaffold a new cover letter
```

## Local Job-Hunting Platform (`apps/hub`)

Start with `npm run hub` (or `npm run dev`) and open **http://127.0.0.1:4310**.

- **Bilingual UI:** French by default, switchable to English in the topbar. Official
  Forem exports remain strictly in French regardless of UI language.
- **Keyboard-first workflow:** `Ctrl/Cmd+K` (accent-insensitive FTS5 command palette),
  `C` (new application with Offer URL auto-fill & HTML snapshot capture), `A` (new
  activity), `/` (focus search), `J` / `K` / `Enter` (list navigation), `E` (add
  timeline event), `Esc` (close modal), `?` (shortcuts help).
- **WYSIWYG Document Studios:** tailor CVs and cover letters side by side with a
  live A4 preview (`A4PreviewFrame`) and real-time 1-page fit indicator.
- **Atomic "Mark as applied":** freezes selected draft CVs/letters, renders and
  locks exact PDFs with SHA-256 digests (`provenance: "original"`), and records
  immutable `sent_attachments`.
- **Document provenance:** every document and sent attachment carries explicit
  provenance (`original` | `reconstructed` | `missing`) plus source and notes so
  re-rendered documents are never confused with files actually sent.
- **Email Inbox (`.eml` / `.msg`):** drag and drop sent emails or employer
  confirmations on the Dashboard or inside an application to match the target
  application, archive the email as evidence, and promote real PDF attachments as
  verified `original` records.
- **Forem exports (`/forem`):** generates the official French PDF report, a 3-sheet
  `.xlsx` workbook (`Candidatures`, `Autres démarches`, `Par semaine`), and a
  **Proof Bundle ZIP** combining report PDF + XLSX + verified originals (or clearly
  labeled `_RECONSTITUE` renders when no original is archived) + evidence +
  `manifest.json`. Drafts and private notes are always excluded.
- **Soft-delete & Undo:** archiving and deleting always support one-click Undo.

### Data location, backups & originals import

By default, all private data lives in `private/` (override with `HUB_DATA_DIR`):

- `private/hub.sqlite` — SQLite database (WAL mode, `foreign_keys = ON`, Drizzle migrations)
- `private/files/{sent,evidence,snapshots,documents}/` — content-addressed binary store
- `private/backups/` — automatic daily `VACUUM INTO` snapshots (60-day retention) and weekly full ZIP backups

**Secondary backup mirror:** set `HUB_BACKUP_MIRROR_DIR` (or configure the folder in
`/settings`, e.g. a OneDrive directory) to automatically mirror daily snapshots and
weekly full ZIPs. The Dashboard and `/settings` display a warning if the last
successful backup is older than 7 days.

**Importing historical originals from disk:**

```sh
# Preview matching, provenance transitions, and SHA-256 without writing anything:
npx tsx packages/core/src/cli/migrate-v1.ts --originals-only --originals-dir /path/to/originals --dry-run

# Commit authentic originals into SQLite and files/sent/:
npx tsx packages/core/src/cli/migrate-v1.ts --originals-only --originals-dir /path/to/originals --source "Outlook & Portals"
```

Place authentic sent files inside per-application subfolders prefixed with the
application ID (e.g. `02-easi/`, `04-metech/`, `10-nn/`) to attach them as
verified `original` documents alongside any reconstructed renders.

## Quality, testing & deployment

- **Unit & integration tests:** `npm run check` runs Biome, TypeScript across all
  workspaces, workspace boundary checks, content validation, PDF structure/ATS/stress
  tests, and SQLite/migration/backup/Forem/security core tests. CI `verify` also runs
  `npm run cv:check` directly so stale public CVs always fail the build.
- **Visual regression & accessibility (`apps/web`):** `npm run test:visual` runs 41
  canonical Linux visual snapshots (desktop, tablet, mobile, dark/light, privacy,
  404, open menu, focus states, print media) plus 8 axe WCAG A/AA checks inside
  Docker (`mcr.microsoft.com/playwright:v1.59.1-noble`). See
  [docs/adr/006-visual-regression-ci-strategy.md](docs/adr/006-visual-regression-ci-strategy.md).
- **Hub E2E suite (`apps/hub`):** `npm run test:e2e` runs 10 end-to-end Playwright tests
  against an isolated temp `HUB_DATA_DIR` covering bilingual switching, WYSIWYG A4
  studios, atomic Mark as Applied + PDF download, timeline + Undo, `.eml` import,
  stale triage, Forem PDF/XLSX/Proof Bundle ZIP, untrusted HTML `<iframe sandbox>`
  isolation, and full ZIP backup restore into an empty data directory.
- **Deployment (Vercel):** configured via [vercel.json](vercel.json) to build and
  deploy `apps/web` exclusively (`npm run build`), with zero private code or browser
  dependencies.
- **Reviewer handoff:** see [docs/HANDOFF.md](docs/HANDOFF.md) for the complete
  architecture, data model, provenance rules, security controls, and review checklist.

Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage),
[Figtree](https://github.com/erikdkennedy/figtree), and
[Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL Open Font License,
self-hosted via npm packages). Icons: [Papicons](https://github.com/PapillonApp/papicons) (MIT).
