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
Réglages         /reglages            phone, Forem details, follow-up delays, backups, theme
```

Seven entries in the sidebar. The editor takes the whole window.

## Core flows

**Find an offer → apply.** "Nouvelle candidature" asks for four things
(company, position, link, type); "Plus de détails" adds the place, the
contact, the channel and a one- or two-sentence description of the job (never
the offer's text pasted in). The application starts as *En préparation*.
Its page offers "Créer le CV" (copied from a template, so the template stays
untouched) and "Écrire la lettre" (pre-filled: recipient, subject, greeting,
date and place). Both open the editor, linked back to the application.

**Send.** "Marquer comme envoyée" asks for the date and channel, ticks the
newest CV, the newest letter and any reusable attachment (the internship
evaluation), and
proposes a follow-up reminder two weeks later. At that moment the documents are
frozen: their PDFs are stored with the application (the exact file downloaded,
when nothing changed since) and the documents become read-only. "Dupliquer"
starts a new version.

**Follow up.** The timeline has a composer ("Accusé de réception", "Entretien",
"Refus"…); each event is one short sentence ("Entretien RH en visio, 30 min").
Logging an answer updates the status (an interview sets *En cours*,
a refusal sets *Refusée*). *Aujourd'hui* lists what is due: upcoming
interviews and appointments, next steps, applications without news for two
weeks (with "J'ai relancé"), activities whose outcome is missing.

**No response.** An application still *Envoyée* with no answer from the
employer for more than 30 days is shown as *Sans réponse*, everywhere: the
lists, *Aujourd'hui* (it leaves the follow-up list) and the Forem report. The
clock starts at the date sent or at the employer's last answer (reply,
invitation, interview, test); an acknowledgement, a follow-up or a note does
not restart it. Nothing is stored: logging an answer brings the application
back, and the delay is a setting ("Suivi des candidatures" in Réglages, with
the two weeks of the follow-up nudge).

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

## Tailoring with an AI chat

"Adapter avec une IA" (editor top bar) works with any chat assistant, through
the clipboard: no key, no connection.

1. **Copy** one block: instructions in the document's language, the offer
   (position, organisation, description) and the CV or the letter as JSON.
   The rules: only select, reorder, shorten or rephrase what is there; never
   invent; keep the ids; one page; answer with JSON only.
2. **Paste the answer back** ("Importer la réponse de l'IA"). The reader is
   forgiving (text around the JSON, code fences, typographic quotes, trailing
   commas) and explains problems in French.
3. **Review** the changes section by section, as a word-level before/after.
   Accept all, or one by one. Anything not found in the profile, the document
   or the offer (a figure, a tool, a name) is flagged and left unticked.
4. **Create the adapted version**: a new CV or letter for that application,
   checked against one page as soon as it opens. The source document and the
   master profile do not change, except a wording ticked "Reprendre dans le
   profil".

The JSON format (version 1, CV and letter) is documented once, at the top of
`hub/lib/ai.ts`.

## File names

Every file that leaves Carnet (download, PDF kept with an application,
attachment, backup) has a clean name; the PDF's title is the same name.

```
Simon_Fontaine_CV_FR.pdf                       Simon_Fontaine_CV_EN.pdf
Simon_Fontaine_Lettre_de_motivation_Acme.pdf   Simon_Fontaine_Cover_Letter_Acme.pdf
Simon_Fontaine_Evaluation_de_stage.pdf
Simon_Fontaine_Releve_Forem_2026-08-04_2026-12-02.pdf (and .xlsx)
```

The organisation is its short name: no accents, `_` for spaces, no legal form
(SA, SRL, asbl, NV…), about 24 characters at most. Downloads send
`Content-Disposition` with `filename*`. Inside `Documents/Carnet/fichiers/`,
files are stored by their SHA-256; nobody sees those names.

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

- **Application**: organisation (its real name), position (as in the offer;
  "Candidature spontanée – développeur junior" when there is none), place,
  contact, type (offer, spontaneous, temp agency), channel, language, offer
  link, reference, description (one or two plain sentences), status, date
  sent, next step (date, note), private notes, events.
- **Status**: En préparation, Envoyée, En cours, En suspens, Offre reçue,
  Refusée, Abandonnée, Non transmise. *Sans réponse* is never stored: it is
  how an old *Envoyée* is shown (see "No response").
- **Channel**: one of a fixed list: Site de l'entreprise, Site de l'agence
  (a temp agency's own site), Portail carrières, Indeed, LinkedIn, Guide
  Social, Le Forem, E-mail, Agence d'intérim, Sur place, Autre.
- **Event**: date, optional time and place, kind, one-line note.
- **Activity**: date, kind, organisation, title, detail, outcome.
- **CV**: language, sections (order, included entries and bullets, hidden
  lines), texts adapted for this CV, phone shown or not; frozen with a copy of
  the profile once sent.
- **Letter**: language, recipient, place, date, subject, greeting, paragraphs,
  closing, signature.
- **File**: what it is ("CV", "Lettre de motivation", "Évaluation de stage"),
  its clean name, role (sent, evidence, or reusable attachment), date,
  application or activity. A file can be recorded before its PDF is added:
  adding it once fills every record waiting for the same file.
- **Dates** are forgiving: `2026-11-12`, `2026-11` (a month), `2026` (a year),
  with an optional "vers le" (`~`). The date field reads "12/11", "hier",
  "novembre", "vers le 3/10".

The profile stays in the repository (`src/content/profile.json`) because the
portfolio is built from it. It holds nothing private: the phone number lives in
the hub's settings.

Backups: a zip with `carnet.json`, `profile.json` and the files under their
clean names, sorted by application (`candidatures/2026-11-25 Acme/…`),
activity (`demarches/…`) and reusable attachment (`pieces-jointes/`). One per
day, automatically; "Télécharger une sauvegarde" and "Restaurer" in Réglages
(files are recognised by their content); an optional second folder (OneDrive,
USB drive) receives a copy.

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
- **Shape:** 8 px controls (5 px for checkboxes and the segments inside a
  control), 12 px cards, round chips. 1 px lines.
- **Icons:** Papicons, through the `Icon` component shared with the portfolio
  (`src/components/icon.tsx`), at fixed sizes (12, 14, 16, 20, 24 px).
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
  drop). No database, no ORM, no validation library, no test runner. Shared
  with the portfolio: `tailwind-merge` (`cn()` in `src/lib/cn.ts`), the theme
  basics in `src/app/shared.css` and the `Icon` component.
- Safety: bound to 127.0.0.1, requests with another `Host` are refused, user
  text is always rendered as text.
- The portfolio never imports from `hub/`, and Vercel never receives `hub/`
  (`.vercelignore`).
