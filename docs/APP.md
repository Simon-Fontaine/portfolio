# Carnet: product brief

Carnet is Simon's private job-search hub. It runs on this machine only
(http://127.0.0.1:4310) and lives in `hub/`. The public portfolio (repository
root, deployed on Vercel) is a separate static site; they share one thing, the
profile in `src/content/profile.json`.

## Purpose

One calm place to:

1. keep the **profile** (experience, projects, education, skills, languages),
   the single source for the portfolio and every CV;
2. write **CVs and cover letters** in French and English on a live A4 page;
3. follow **applications** from the offer to the answer, with the exact PDFs sent;
4. log **other job-search activities** (Forem, information sessions, tests,
   recruiters);
5. print the **Forem report** (PDF and Excel) in one click.

Everything else is left out on purpose: no keyboard shortcuts, no command
palette, no dashboards, no statistics beyond what the Forem asks.

## Page map

```
Aujourd'hui      /                    what needs attention now
Candidatures     /candidatures        the list, filtered by "en cours / clôturées"
  Candidature    /candidatures/[id]   documents, timeline, details, next step
Démarches        /demarches           other activities, edited in place
Documents        /documents           CV and letter templates, documents per application
  Éditeur        /editeur/[id]        the A4 editor (full screen)
Profil           /profil              the master profile, French and English side by side
Relevé Forem     /forem               period, checks, preview, PDF and Excel
Réglages         /reglages            phone, Forem details, backups, theme
```

Seven entries in the sidebar. The editor takes the whole window.

## Core flows

**Find an offer → apply.** "Nouvelle candidature" asks for four things
(company, position, link, type). The application starts as *En préparation*.
Its page offers "Créer le CV" (copied from a template, so the template stays
untouched) and "Écrire la lettre" (pre-filled: recipient, subject, greeting,
date and place). Both open the editor, linked back to the application.

**Send.** "Marquer comme envoyée" asks for the date and channel, ticks the CV,
the letter and any reusable attachment (the internship evaluation), and
proposes a follow-up reminder two weeks later. At that moment the documents are
frozen: their PDFs are stored with the application (the exact file downloaded,
when nothing changed since) and the documents become read-only. "Dupliquer"
starts a new version.

**Follow up.** The timeline has a composer ("Accusé de réception", "Entretien",
"Refus"…). Logging an answer updates the status (an interview sets *En cours*,
a refusal sets *Refusée*). *Aujourd'hui* lists what is due: upcoming
interviews and appointments, next steps, applications without news for two
weeks (with "J'ai relancé" and "Classer sans réponse"), activities whose
outcome is missing.

**Forem report.** Pick a period (default: since the Forem registration),
read the short list of things to check, download the PDF or the Excel file.

## The editor

A live A4 page in the middle of the window, and one calm panel on the left.

- **On the page:** every text is edited in place. The browser spell-checks in
  the document's language. In a CV, changing a text adapts it *for this CV
  only*: a dotted underline marks it, and a small button in the page margin
  restores the profile's wording (another one removes a bullet from this CV).
  Enter in a bullet adds a bullet; in a letter, Enter starts a new paragraph
  and Backspace at the start joins it to the previous one.
- **In the panel (CV):** the outline. Sections, entries and bullets are ticked
  to include them and dragged to reorder them. Entries the CV does not use are
  listed, unticked, under the others. "Ajouter un point" adds a bullet that
  exists only in this CV.
- **In the panel (letter):** place and date, the paragraph list (drag to
  reorder), and "Réutiliser" with every paragraph of earlier letters, searchable.
- **Linked:** hovering an outline row highlights its block on the page;
  clicking a block on the page selects its row.
- **One page:** under the page, "Il reste 2,1 cm" or, in red, "Dépasse de
  1,4 cm". The page shows a "fin de page" line and fades what falls below it.
- **Safety:** autosave (status in the top bar), undo and redo for the whole
  session, duplicate, start from any earlier document, switch FR/EN.
- **PDF:** printed by the local Chrome (or Edge) from the very same page:
  Source Sans 3, selectable text without ligatures or hyphenation, clickable
  links, A4, tagged PDF. The public CVs never contain the phone number. The
  CV keeps the former typography (9.3 pt, 1.26 line height); its side margins
  are 32 pt instead of 38 pt because Chrome breaks a few lines differently
  from the former PDF engine, and the CVs must stay on one page.

## Data model

All private data is one JSON file plus a folder of files, outside the
repository: `Documents/Carnet/` (override with `CARNET_DATA_DIR`).

```
Documents/Carnet/
  carnet.json      settings, applications (with their timeline), activities,
                   documents (CVs and letters), file records
  fichiers/        stored files, named by their SHA-256
  sauvegardes/     one automatic zip per day (30 kept), plus manual ones
  archive/         the old hub's data, as imported
```

- **Application**: company, position, place, contact, type (offer, spontaneous,
  agency), channel, language, offer link, reference, offer text, status, date
  sent, next step (date, note), private notes, events.
- **Event**: date, optional time and place, kind, one-line note.
- **Activity**: date, kind, organisation, title, detail, outcome.
- **CV**: language, sections (order, included entries and bullets, hidden
  lines), texts adapted for this CV, phone shown or not; frozen with a copy of
  the profile once sent.
- **Letter**: language, recipient, place, date, subject, greeting, paragraphs,
  closing, signature.
- **File**: what it is ("CV", "Lettre de motivation", "Évaluation de stage"),
  role (sent or evidence), provenance (*original*, *reconstitué*, *manquant*),
  date, application or activity.
- **Dates** are forgiving: `2026-11-12`, `2026-11` (a month), `2026` (a year),
  with an optional "vers le" (`~`). The date field reads "12/11", "hier",
  "novembre", "vers le 3/10".

The profile stays in the repository (`src/content/profile.json`) because the
portfolio is built from it. It holds nothing private: the phone number lives in
the hub's settings.

Backups: a zip with `carnet.json`, `profile.json` and the files. One per day,
automatically; "Télécharger une sauvegarde" and "Restaurer" in Réglages; an
optional second folder (OneDrive, USB drive) receives a copy.

## Visual direction

Warm paper, ink, one accent: the portfolio's palette, quieter.

- **Type:** Figtree for the interface (14 px body, 13 px secondary, 12 px
  labels), Bricolage Grotesque only for page titles (26 px). Source Sans 3 for
  documents, in points.
- **Spacing:** a 4 px grid, used as 4, 8, 12, 16, 24, 32, 48. Pages have a
  48 px top margin and a 1040 px reading width; cards have 16–20 px padding.
- **Colour:** semantic tokens only (`bg`, `surface`, `sunken`, `line`, `ink`,
  `ink-2`, `ink-3`, `accent`, and soft/strong pairs for the statuses). Status
  colours: blue *Envoyée*, violet *En cours*, amber *En préparation* and *En
  suspens*, green *Offre*, red *Refusée* and *Non transmise*, grey otherwise.
  Documents stay white paper in dark mode, on a darker desk.
- **Shape:** 8 px controls, 12 px cards, round chips. 1 px lines.
- **Motion:** 150 ms colour and opacity, 200 ms for panels and dialogs. Nothing
  moves on its own.
- **Components:** Button, IconButton, Field, Textarea (grows), DateField,
  Select, Segmented, Checkbox, Menu, Dialog, Toast (with "Annuler"), Badge,
  StatusPill, Card, Empty. Deleting never asks "are you sure": it deletes and
  offers "Annuler" for ten seconds.

## Architecture

- One `package.json` at the root; the portfolio at the root (unchanged), the
  hub in `hub/` as a second Next.js app (`npm run hub`).
- Server components read `carnet.json`; server actions write it (atomic write,
  one lock). Two small JSON routes for autosave (documents, profile).
- PDFs: `playwright-core` drives the installed Chrome or Edge, which prints the
  hub's own `/print/...` pages. No headless browser download.
- Excel and zip: a few dozen lines each, no library.
- Dependencies added for the hub: `playwright-core` and `@dnd-kit` (drag and
  drop). No database, no ORM, no validation library, no test runner.
- Safety: bound to 127.0.0.1, requests with another `Host` are refused, user
  text is always rendered as text.
- The portfolio never imports from `hub/`, and Vercel never receives `hub/`
  (`.vercelignore`).
