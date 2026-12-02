# Changelog

Newest first. Versions follow [semantic versioning](https://semver.org): a
feature bumps the minor version (v1.1.0), a fix the patch version (v1.0.1).

## v1.0.0 – 2026-12-02

First version.

- **Portfolio:** the bilingual website (French and English) at
  [simonfontaine.com](https://www.simonfontaine.com), with the public CVs to
  download (`/cv/Simon_Fontaine_CV_FR.pdf` and `/cv/Simon_Fontaine_CV_EN.pdf`).
- **Carnet** (`hub/`): the private job-search hub, run on this computer only.
  Profile, CVs and cover letters on a live A4 page, tailoring with any AI chat,
  applications and their follow-up (shown "Sans réponse" after 30 days without
  an answer), other job-search activities, the Forem report (PDF and Excel),
  and daily backups.
- **Icons:** [Papicons](https://github.com/PapillonApp/papicons) in both apps,
  through one shared `Icon` component; the GitHub and LinkedIn logos stay the
  official brand marks.
- **Audience measurement (portfolio only):** Vercel Web Analytics and Speed
  Insights, loaded only after the visitor accepts. Global Privacy Control
  counts as a refusal, the choice stays in the browser (no cookie), and URLs
  are sent without query string or fragment.
- **Styles:** both apps written with Tailwind CSS utilities and theme tokens;
  plain CSS only for keyframes, transitions on entry, the scroll-driven
  timelines, view transitions and printing. Class names are joined with
  `cn()` (`tailwind-merge`), shared by both apps.
