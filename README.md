# simonfontaine.com — portfolio and job-search hub

- **`apps/web`**: the public bilingual portfolio (Next.js, static, Vercel).
- **`apps/hub`**: a private, local hub for the job search: applications and
  their timeline, CV and cover-letter editors, sent files with provenance,
  and the Forem report (PDF and Excel). Runs on http://127.0.0.1:4310 only.
- **`packages/content`**: the master profile and CV variants (JSON, in git),
  which the website, the public CVs and the hub all read.
- **`packages/ui`**: the shared Tailwind CSS v4 theme.

Stack: npm workspaces · Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 ·
SQLite (`better-sqlite3`, `drizzle-orm`) · zod · Playwright (PDF and tests) · Biome.

## Start

Node.js 22.

```sh
npm ci
npm run hub     # the hub: http://127.0.0.1:4310
npm run web     # the portfolio: http://localhost:3000
npm run dev     # both
```

Optional `.env.local` (see `.env.example`): `CV_PHONE` (printed on hub
documents, never on public CVs), `HUB_DATA_DIR`, `HUB_BACKUP_DIR`.

## Everyday use

| Key | Action |
| --- | --- |
| `N` | new application |
| `1`–`5` | Aujourd'hui, Candidatures, Démarches, CV & lettres, Relevé Forem |
| `Ctrl+K` | search and go |
| `J` / `K`, `Entrée`, `/` | move, open, filter in lists |
| `Ctrl+Z` / `Ctrl+Y` | undo / redo in the editors |
| `Alt+↑` / `Alt+↓` | reorder sections, entries, bullets, paragraphs |

Your data is one file, `private/hub.sqlite` (git-ignored). A copy is written
every day in `private/backups/` and, if set, to a backup folder (Settings).
Settings can also download or restore a backup. See `docs/HANDOFF.md`.

## Profile and public CVs

Edit the profile and the CV variants in the hub (CV & lettres). The hub writes
`packages/content/data/*.json`; commit them like any change. When the public
CV changes, the hub (or `npm run cv`) regenerates
`apps/web/public/cv/Simon_Fontaine_CV_{FR,EN}.pdf`; the pre-commit hook and CI
refuse stale PDFs. Public CVs never contain the phone number.

## Writing rules (keep entries short and factual)

| Field | Rule | Example |
| --- | --- | --- |
| Entreprise | Usual name, no legal form, no department | `Acme`, not `Acme S.A.` |
| Poste | Exact title from the offer | `Développeur junior (F/H/X)` |
| Lieu | City only | `Namur` |
| Canal | One of the fixed choices | `Site de l'entreprise`, `Indeed` |
| Contact | Name and role, or the department | `Mme Dupont (RH)` |
| Suivi : note | One sentence, the fact only. No date, time or place (they have fields), nothing the type already says. Printed in the Forem report. | `Test technique en ligne, 1 h.` |
| Prochaine action | Verb and person | `Relancer M. Dupont` |
| Notes privées | What fits nowhere else. Never printed. | `Contact rencontré lors d'un salon de l'emploi.` |
| Démarche | What I did, in a few words | `Séance d'information sur un métier en pénurie` |
| Détail | Useful facts (place, reference), no repeated date | `Centre de formation, test et entretien individuel.` |
| Suite / résultat | What came of it; empty until known (the hub lists empty ones) | `Niveau C1.` |
| Preuve | What the file shows | `Accusé de réception (e-mail)` |

## Quality

| Command | Checks |
| --- | --- |
| `npm run check` | Biome, TypeScript, unit tests (content, PDFs, hub services, migration, backups, boundaries) |
| `npm run test:e2e` | hub flows end to end, on a temp database and a temp copy of the content |
| `npm run test:visual` | 49 portfolio screenshots and axe checks in Linux Docker (no snapshot updates allowed without review) |
| `npm run cv:check` | public CVs match their inputs |

Vercel installs and builds only `apps/web` (`vercel.json`).

Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage),
[Figtree](https://github.com/erikdkennedy/figtree),
[Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL OFL).
Icons: [Papicons](https://github.com/PapillonApp/papicons) (MIT).
