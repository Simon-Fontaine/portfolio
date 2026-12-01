# Review: portfolio and job-search hub (branch `feat/job-hunting-platform`, PR #5)

Written on 1 December 2026, from a fresh read of the code, docs and data, all checks
run, and the hub used against a copy of the real database.

> **Status:** implemented on branch `refactor/consolidation` (see `docs/HANDOFF.md`).
> Changes from this plan: the data cleanup report is git-ignored (the repository is
> public and the report holds contacts and notes); per-variant skill items are edited in
> the JSON, not in the CV editor.

## TL;DR

The public portfolio and the PDF pipeline are good. The hub around them is
over-built for one person with a few dozen records. It has six workspaces, three backup
formats, two ways to import "originals", a custom OLE2 parser, an SSRF-hardened
scraper, a zip-bomb-proof ZIP reader, FTS5 search over about 40 rows, a bilingual UI
for one user, and two tables that both record "what I sent". The piece that matters
most, the CV and letter editor, is the weakest. You can only change a CV's headline
and its project list, and a letter is one textarea.

The data also has real problems:

- **Forem report period.** It starts at the first application, not at the Forem
  registration date. The v1 migrator never copied that date, so the default report
  leaves out the registration itself.
- **Wrong `original` label.** A document is labelled `original` (a web-form
  message) but has no file and no text. Its "PDF" button renders an empty letter
  marked "Original envoyé".
- **English and internal text in the UI.** Provenance notes such as "Legacy
  @react-pdf baseline…" and badges such as "47d" and "LETTER v1" appear in a French
  interface.

The report can be needed at short notice, so before changing anything I exported a
correct one (PDF and XLSX, from the registration date) from the untouched data into
the git-ignored `out/` folder.

## What works (keep)

- **Isolation between public and private code.** `apps/web` depends only on
  `content` and `ui`. `vercel.json` installs only the web workspace, and a boundary
  test enforces this. Simple and effective.
- **PDF pipeline.** React and Tailwind templates are printed by the local Chrome or
  Edge (`playwright-core`) and normalised by `pdf-lib`. Output is tagged and
  deterministic, has no ligatures and keeps clickable links. `inspectPdf` checks it.
  This is the best part of the repo.
- **CV and letter templates** (`cv-template`, `letter-template`,
  `document-header`). Clean, ATS-safe, one page.
- **SQLite through `better-sqlite3`.** Right for a local, single-user app.
- **Provenance model** (`original` / `reconstructed` / `missing`). The idea is right.
  Its implementation is duplicated (see below).
- **Committed public CVs with a freshness stamp.** Vercel stays browser-free. The
  pre-commit hook and CI check `cv:check`.
- **Visual regression in Linux Docker for the portfolio.**

## Over-engineered (for one user, one machine, about 15 records a month)

| Thing | Why it doesn't earn its place |
| --- | --- |
| 6 workspaces (`core`, `documents` separate from `hub`) | Only the hub uses `core` and `documents`. The boundaries add exports maps, `transpilePackages`, repo-root discovery hacks and `turbopackIgnore` comments. The isolation that matters is web versus everything else. |
| Three backup formats (daily `VACUUM INTO`, weekly ZIP, JSON) plus diff-preview import | Three formats to keep compatible, plus a custom ZIP reader hardened against zip-slip, symlinks and bombs, only to read back our own backups. |
| Files on disk in content-addressed buckets | Requires path-traversal, symlink and NUL guards, and files must be bundled into the ZIP backup. About 20 PDFs total 300 KB. |
| `.msg` OLE2 parser, `.eml` inbox, auto-matching to applications | Never used (0 evidence rows). Best-effort parser, 536 lines plus a 411-line modal. |
| Offer-URL fetcher, SSRF guard, HTML sanitiser, sandboxed snapshot route | 414 lines plus a route plus CSP plumbing. Job boards (Indeed, LinkedIn) block scraping anyway. Pasting the offer text is more reliable. |
| Forem "proof bundle" ZIP with `manifest.json` and SHA-256 | No Forem advisor reads a manifest. The report and per-application downloads are enough. |
| `--originals-dir` importer (607 lines) plus the v1 migrator (1,190 lines) | The v1 migration is done, and its source is backed up. Importing originals should be one "Replace with the original file" button. |
| FTS5 virtual table and sync triggers | An in-memory filter over 40 rows is instant. |
| Weekly buckets in the report (third XLSX sheet) | Derived data. It lists only non-empty weeks, which is either misleading or useless, and it repeats the dated list. |
| `companies` and `contacts` tables (+ 533-line page) | Companies with no website, notes or aliases, and contacts with only a name. Text fields are enough. |
| Bilingual hub UI (1,004 lines of dictionaries) | One user, French data, a French report. Each UI string is written twice, and EN is never used. Documents stay FR/EN. |
| 15 API routes next to Server Actions | Uploads and mutations can be Server Actions. Only downloads need GET routes. |
| `drizzle-kit` plus 2,576 lines of snapshot JSON | Hand-written SQL migrations are clearer. `drizzle-orm` stays for typed queries. |
| `date_uncertain` flags, `status_manual_override`, `legacy_id`, `verify` | Unused (all 0 or null) or redundant with notes and next action. |

## Illogical or broken

1. **Two records for "what I sent".** `documents.pdf_*` and `sent_attachments`
   duplicate each other (22 of 25 attachment rows mirror a document row). Each pair
   repeats the same path, hash and provenance.
2. **"Mark as sent" stays the primary button on an application that is already
   sent.** A draft and a sent application look the same.
3. **The studio is crammed into a 650 px tab** under a form sidebar. It renders
   *locked* reconstructed CVs from the *current* profile, so the preview is not what
   was sent.
4. **The master profile is a 380-line YAML-in-Markdown file** that you edit by hand.
   The hub can "regenerate public CVs" but can't edit the profile they come from.
5. **Report default period** ignores the Forem registration date (see TL;DR).
6. **Wrong `original`**: a web-form message has no file and no content.
7. **Event notes duplicate structured fields.** A note such as "Entretien final à
   <ville>, 13h30…" puts the time and place in the note, although `time` and
   `location` fields exist. Long notes go into the Forem report word for word.
8. **Channels are free text**: "Site de l'entreprise (<domaine>)", "Site
   jobs.<entreprise>.be", "Portail carrières (Workday)". They can't be grouped or kept
   consistent.
9. **Mixed languages in the UI**: "47d", "LETTER v1 (EN)", "Title", and English
   provenance notes.
10. **The dashboard** spends a third of its space on an email drop zone and six KPI
    tiles. The useful part, what to do next, is a small list.
11. **Duplicate entry points**: "Nouvelle candidature" appears twice on the
    dashboard, and "Importer un email" in three places.

## Data problems (details in the private, git-ignored `docs/data-cleanup-report.md`)

- **Long timeline notes and repeated information.** Dates repeated inside the text
  ("17/07 : …"), time and place in notes, self-references ("indiqué sur mon CV").
- **Internal to-dos stored as data**: `verify` = "Présence et suite à compléter."
- **Inconsistent names**:
  - Companies mix legal and usual names ("X S.A." next to "Y"). One record puts a
    department into the company name.
  - Channels are free text (see above).
- **Possible factual errors** (not changed, waiting for you):
  - missing Forem registration date;
  - `original` label without a file;
  - an open-application letter linked to no application;
  - administrative Forem appointments listed as job-search actions.

## Decisions

| Module / page / dependency | Decision | Reason |
| --- | --- | --- |
| `apps/web` | **keep** | Untouched. Visual tests are the contract. |
| `packages/content` | **simplify** | Profile and variants become validated JSON data the hub can write (zod schema shared with the forms). `yaml` is dropped. |
| `packages/ui` | **keep** | The one Tailwind v4 theme. Prune unused primitives. |
| `packages/documents` | **merge** into `apps/hub` | Only the hub and the `cv` CLI use it. |
| `packages/core` | **merge** into `apps/hub` | Same reason. |
| PDF renderer, templates, `inspectPdf` | **keep** | The output contract. |
| CV variants in YAML/MD, `engine/variant.ts` | **rebuild** | Structured spec: sections, entries and bullets ordered, hidden or reworded. Shared by repo variants and tailored CVs. |
| Document Studio | **rebuild** | Full-width editor with a live A4 preview, autosave, undo, drag and drop, and overflow markers. |
| Letter editing | **rebuild** | Structured letter, pre-filled from the application, paragraph library, "start from a previous letter". |
| `documents` + `sent_attachments` + `evidence` | **merge** → `documents` (editable content) + `files` (bytes with provenance) | One concept per thing. |
| Files on disk | **remove** → BLOBs in SQLite | The backup is one file. Path-traversal, symlink and zip-slip risks disappear by construction. |
| Backups (3 formats, diff import) | **simplify** | One format, a `.sqlite` snapshot. Daily automatic, plus an optional mirror folder, download and restore. A safety snapshot is taken before every restore and migration. |
| `zip.ts` | **simplify** | Writer only (needed for XLSX). Reader removed. |
| `xlsx.ts` | **keep** | ~140 lines, no dependency. Two sheets. |
| Proof bundle ZIP | **remove** | No reader for it. |
| Weekly breakdown | **remove** | Derived and misleading. |
| `.eml`/`.msg` inbox, parser, matching | **remove** | Proofs are opaque uploads. Originals come from an explicit "this is the exact file I sent" upload. |
| Offer fetcher, snapshots, sanitiser | **remove** | Paste the offer text instead. |
| `originals.ts`, `migrate-v1.ts`, CLI | **remove** | One-off work, done. Replaced by the upload. |
| FTS5 search | **remove** | Client-side filter in the command palette. |
| `companies`, `contacts` tables, page | **remove** | Text fields with autocomplete. Repeat detection on the normalised company name. |
| Activities ("autres démarches") | **keep, simplify** | Needed for Forem. Drop `verify`, "convert to application" and archive. |
| Events / timeline | **keep, simplify** | Same kinds (they are facts). Drop `contact_id` and `uncertain`. |
| Dashboard | **rebuild** → "Aujourd'hui" | Only what needs action: follow-ups due, no news, activities missing an outcome, drafts. |
| Application detail (4 tabs + sidebar form) | **rebuild** | One page. Header with a status-aware primary action, timeline, autosaved details, documents, files. |
| Companies page | **remove** | No longer an entity. |
| Documents page | **rebuild** → "CV & lettres" | Profile, variants, letter library, public CV status. |
| Forem page | **simplify** | Period (defaults to the registration date), on-screen preview, PDF and XLSX. |
| Settings | **simplify** | Owner, registration date, backup folder, backup and restore. |
| Command palette | **simplify** | Navigation and "new" actions over an in-memory list. |
| Hub i18n (FR/EN) | **remove** | French UI. |
| Server Actions vs API routes | **simplify** | Mutations and uploads are actions. GET routes only for downloads (~5 routes). |
| Proxy (Host + Origin check), localhost bind, Vercel guard | **keep** | Real protection against DNS rebinding and CSRF for a localhost app. |
| SSRF guard, HTML sanitiser, zip-bomb limits, symlink checks | **remove** | Their attack surface is removed. |
| Global CSP duplicated in `next.config` and proxy | **simplify** | One small set of headers in the proxy. Files are served with `nosniff` and `CSP: sandbox`. |
| `drizzle-orm` | **keep** | Typed queries. |
| `drizzle-kit`, migration snapshots | **remove** | Hand-written SQL migrations with `PRAGMA user_version`. |
| `zod` | **keep** | One schema per input, shared with forms. |
| `yaml` | **remove** | JSON content. |
| `pdfjs-dist`, `pdf-lib`, `playwright-core` | **keep** | Pipeline and checks. |
| `tailwind-merge`, `clsx` | **keep** | Small, used by `cn()`. |
| `@axe-core/playwright`, visual tests | **keep** | Portfolio contract. |
| Hub E2E | **rebuild** | Around the new flows. |
| ADR-001…007 | **retire / replace** | One short ADR set for the new shape. |

## Target architecture

```text
apps/web            public portfolio (unchanged; reads packages/content at build time)
apps/hub            local hub (127.0.0.1:4310)
  src/app           pages + 5 download routes
  src/components    UI (French)
  src/editor        CV and letter editors (client)
  src/documents     templates, PDF renderer, inspect, public-CV stamp, CLI (`npm run cv`)
  src/server        db (SQLite + migrations), services, Forem report, XLSX, backup, repo-content writer
packages/content    profile.json + cv-variants.json (git-tracked), types, zod schema, formatting
packages/ui         Tailwind v4 theme + primitives
```

**Where the master profile lives.** The profile and the CV variants are
**git-tracked JSON in `packages/content/data/`**. The hub edits them through forms
and writes the files atomically. The website and the public CV are built from those
files, so nothing exists only in the database. The hub shows when the public PDFs are
out of date and regenerates them with one click. You commit as usual; the pre-commit
hook still blocks stale public CVs. Private things, such as tailored CVs, letters,
the paragraph library and sent PDFs, live only in SQLite.

**Data model (SQLite, one file).**

```text
settings      owner, intro, forem_registered_on, stale_after_days, backup_dir
applications  company, position, location, kind, channel (fixed list), language, offer_url,
              reference, offer_text, contact, date(+precision), status, next_action(+note), notes
events        application_id, date(+precision), time, location, kind, note
activities    date(+precision), kind, organisation, title, detail, outcome
documents     application_id?, kind cv|letter, title, lang, content (JSON spec), base_variant,
              locked_at, frozen_profile
files         application_id? / activity_id?, role sent|proof, kind cv|letter|other, label,
              filename, mime, data BLOB, sha256, size, provenance, provenance_source, sent_at,
              document_id?
snippets      lang, title, text           (letter paragraph library)
```

## Page map

| Page | Purpose |
| --- | --- |
| `/` Aujourd'hui | Follow-ups due, applications with no news, activities without an outcome, drafts in progress |
| `/applications` | List with status groups (À envoyer / En cours / Terminées), keyboard navigation |
| `/applications/[id]` | One page: header and primary action, timeline, details (autosave), documents, sent files, proofs |
| `/applications/[id]/cv/[docId]`, `/applications/[id]/letter/[docId]` | Full-width editors |
| `/activities` | Other Forem actions, inline add and edit |
| `/documents` | Profile, CV variants, letters, paragraph library, public CV status |
| `/documents/profile` | Master profile forms |
| `/documents/cv/[variant]` | Variant editor |
| `/forem` | Report preview and PDF/XLSX |
| `/settings` | Owner, registration date, backups |

## Main flows

1. **Found an offer.** Press `N` or "Nouvelle candidature": company, position,
   channel, URL, pasted offer text. This creates a draft. The draft is not in the
   report.
2. **Prepare.** "Préparer le CV" starts from a variant: reorder, hide and reword
   bullets, then see the diff from the base. "Préparer la lettre" pre-fills the
   recipient, subject and language. Start from a previous letter or insert saved
   paragraphs. Download the PDF.
3. **Apply.** "Marquer comme envoyée" asks for the date and which documents. The
   PDFs are frozen as the exact bytes (`original`, made by the hub). The application
   becomes "Envoyée" and the documents are read-only.
4. **Follow up.** Add timeline entries (reply, interview…) and set the next action.
   "Aujourd'hui" lists what is due or stale.
5. **Forem.** Choose the period (default: from the registration date), check the
   preview, then download the PDF and XLSX. Drafts and notes are never included.
6. **Backup.** Daily automatic snapshot plus an optional mirror folder. Download or
   restore a `.sqlite` file from Settings. A safety snapshot is taken before every
   restore and migration.

## Plan (ordered, each step leaves the app working)

1. Remove the features that don't earn their place: email inbox and parsers, offer
   fetcher and snapshots, proof bundle, weekly buckets, JSON backup and diff import,
   FTS5, originals and v1 importers.
2. Merge `core` and `documents` into `apps/hub`, and drop `drizzle-kit`.
3. New schema migration: inline company and contact, `files` with BLOBs, merge the
   attachment tables, drop dead columns. Backup before migrating, rollback command.
   Single-file backups.
4. Profile and variants as JSON with a zod schema. The web reads them, with visual
   tests unchanged.
5. Hub UI rebuild in French: shell, Aujourd'hui, applications, activities, Forem,
   settings.
6. Editors: profile, variants, tailored CV with diff, structured letter, paragraph
   library, freeze on send.
7. Data cleanup script (dry run, report, apply), and writing guidelines.
8. Tests (unit and E2E for the new flows), docs and ADRs, PR.
