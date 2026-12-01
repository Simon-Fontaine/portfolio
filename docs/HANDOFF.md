# Handoff

The repository holds the public portfolio and a private, local job-search hub.
Read `docs/REVIEW.md` for why the hub looks the way it does, and `docs/adr/`
for the decisions (seven short records).

## Map

```text
apps/web            public portfolio, static, deployed on Vercel (unchanged)
apps/hub            local hub, http://127.0.0.1:4310
  src/app           pages and 5 download routes (files, documents, variants, forem, backup)
  src/actions       Server Actions (every mutation and upload)
  src/components    shell, lists, application page, settings…
  src/editor        profile, CV and letter editors (live A4 preview, autosave, undo)
  src/documents     Tailwind print templates, PDF renderer, public-CV stamp and CLI
  src/server        SQLite schema, migrations, services, Forem report, XLSX, backups
  scripts           hub:db CLI, data cleanup engine (its change list stays in private/)
packages/content    data/profile.json, data/cv-variants.json (git-tracked), zod schema, CV resolution
packages/ui         Tailwind v4 theme and a few primitives
private/            your data (git-ignored): hub.sqlite, backups/
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run hub` | start the hub |
| `npm run web` / `npm run dev` | portfolio / both |
| `npm run cv` / `npm run cv:check` | regenerate / check the public CVs |
| `npm run hub:db -- status\|backup\|restore <file>\|rollback` | database maintenance |
| `npm run check` | lint, typecheck, unit tests |
| `npm run test:e2e` | hub end to end (temp database, temp copy of the content) |
| `npm run test:visual` | portfolio screenshots and axe, Linux Docker |
| `npm run build` / `npm -w @portfolio/hub run build` | builds |

## Data

One file, `private/hub.sqlite` (override with `HUB_DATA_DIR`). Tables:
`applications`, `events` (timeline), `activities` (other Forem actions),
`documents` (CV and letter content; locked once sent), `files` (bytes of sent
files and proofs, with provenance), `snippets` (letter paragraphs),
`settings`. Dates are `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when only that is
known. Schema version is `PRAGMA user_version` (3).

The profile and CV variants are not in the database: they are the JSON files
in `packages/content/data/`, edited by the hub and committed with git.

## Backups and rollback

- Daily automatic copy in `private/backups/hub-YYYY-MM-DD.sqlite` (30 kept),
  also copied to the folder set in Settings (or `HUB_BACKUP_DIR`).
- Settings: download a backup, restore one (a safety copy is kept).
- Every migration first writes `backups/pre-migration-…sqlite`;
  `npm run hub:db -- rollback` restores it.
- Your database was migrated to v3 and cleaned on 01/12/2026. The copies from
  before are `pre-consolidation-20261201T192400.sqlite`,
  `pre-migration-v2-to-v3-…sqlite` and `pre-cleanup-…sqlite`. The old
  `private/files/` folder is no longer read; delete it once you are happy.

## Flow

1. `N`: new application (draft). Drafts never appear in the Forem report.
2. Application page: Préparer le CV (from a variant, then reorder, hide or
   reword; the editor lists differences from the variant) and Préparer la
   lettre (pre-filled; start from another letter or the paragraph library).
3. Marquer comme envoyée: each chosen document is rendered once and stored as
   the exact file sent (`original`); documents become read-only.
4. Suivi: add replies, interviews… (status follows: interview → En cours,
   refus → Refusée). Set the next action; Aujourd'hui lists what is due.
5. Relevé Forem: period (default from the registration date), on-screen
   preview, PDF and Excel.

## Provenance

`original` only for the exact file sent: frozen by the hub, or uploaded with
"c'est exactement le fichier envoyé" and a source. `reconstructed` for rebuilt
files, `missing` for known but unarchived ones. Adding an original fills a
`missing` placeholder, or sits next to a `reconstructed` file.

## Security (localhost)

127.0.0.1 only; other `Host` headers and cross-site writes are refused
(`src/proxy.ts`); refuses to start on Vercel; uploads limited to known types
and 25 MB, served as downloads or sandboxed; no file path from the data ever
reaches the filesystem. Public CVs never carry the phone number (`CV_PHONE` is
read from `.env.local` only for hub documents).

## Known limits

- The CV editor does not edit skill items per variant (edit them in the
  profile); variants can still override them in the JSON.
- `npm run cv` must run after content or template changes (the pre-commit
  hook blocks stale public PDFs).
- Turbopack warns that the PDF browser detection traces the whole project:
  harmless for a local app.
