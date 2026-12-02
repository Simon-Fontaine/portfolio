# simonfontaine.com and Carnet

Two things live in this repository:

- **The portfolio** (repository root): the public bilingual website, static,
  deployed on Vercel. Next.js 16, React 19, Tailwind CSS 4.
- **Carnet** (`hub/`): my private job-search hub. Profile, CVs and cover
  letters on a live A4 page (adapted to an offer with any AI chat, through
  the clipboard), applications and their follow-up, other job-search
  activities, and the report for the Forem (PDF and Excel). It runs on this
  computer only and is never deployed.

They share one file: `src/content/profile.json`, the profile shown on the
website and used by every CV. It holds public information only.

## Run

Requires Node.js 22 and Chrome or Edge (used to print the PDFs).

```sh
npm install
npm run hub     # Carnet on http://127.0.0.1:4310
npm run dev     # the portfolio on http://localhost:3000
```

## Where my data lives

Everything private is in one folder, outside the repository, so Git can never
publish or delete it:

```
Documents/Carnet/
  carnet.json    applications, activities, CVs, letters, settings (phone…)
  fichiers/      the PDFs and other files, named by their SHA-256
  sauvegardes/   one zip per day, the last 30 are kept
  archive/       the old hub's data and the import report
```

Set `CARNET_DATA_DIR` to use another folder.

## Back up and restore

- **Automatic:** before the first change of each day, Carnet writes
  `sauvegardes/carnet-YYYY-MM-DD.zip` (data, profile and files). An optional
  second folder (OneDrive, USB drive) gets a copy: Réglages → Vos données.
- **By hand:** Réglages → "Télécharger une sauvegarde".
- **Restore:** Réglages → "Choisir une sauvegarde". The current state is saved
  first (`sauvegardes/avant-restauration-….zip`), so a restore can be undone.
  A backup is a plain zip you can open: `carnet.json`, `profile.json`, and
  every file under its clean name, sorted by application
  (`candidatures/2026-11-25 Acme/Simon_Fontaine_CV_FR.pdf`).

## Publish the profile and the CVs

1. Edit the profile in Carnet (Profil). It saves itself once complete.
2. Click "Mettre à jour les PDF du portfolio" (Profil, Documents or the
   editor of the CV marked *Portfolio*): Carnet prints
   `public/cv/Simon_Fontaine_CV_{FR,EN}.pdf`, never with the phone number.
3. Commit `src/content/profile.json` and `public/cv/`, then push. Vercel builds
   the website only (`hub/` and `docs/` are in `.vercelignore`).

## Audience measurement (portfolio only)

The website can load Vercel Web Analytics and Speed Insights, and only once
the visitor accepts in the small card at the bottom of the page. Before a
choice, after a refusal, or when the browser sends Global Privacy Control,
nothing is loaded or sent. The choice stays in the visitor's browser (local
storage, no cookie); the footer link "Mesure d'audience" / "Analytics" shows
it again. Every event leaves without its query string and fragment
(`src/components/analytics.tsx`). Carnet never loads either tool.

On Vercel, both have to be switched on once, in the project's *Analytics* and
*Speed Insights* tabs, then redeployed.

## Checks

```sh
npm run lint        # Biome
npm run typecheck   # TypeScript, website and hub
npm run build       # the website, as Vercel builds it
```

The product brief, with the page map and the data model, is in
[docs/APP.md](docs/APP.md). Branches, commit messages and versions follow
[docs/GIT.md](docs/GIT.md); releases are listed in [CHANGELOG.md](CHANGELOG.md).

Fonts: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage),
[Figtree](https://github.com/erikdkennedy/figtree),
[Source Sans 3](https://github.com/adobe-fonts/source-sans) (SIL OFL).
Icons: [Papicons](https://github.com/PapillonApp/papicons) by Association
Papillon (MIT) in both apps, drawn from their SVG paths
(`src/components/papicons.ts`); the GitHub and LinkedIn logos from
[Simple Icons](https://simpleicons.org) (CC0).
