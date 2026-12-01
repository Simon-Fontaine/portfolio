# ADR-005: Hub interface: French, Server Actions, downloads as GET routes

- **Status:** Accepted (replaces the former ADR-004)
- **Date:** 2026-12-01

## Decision

- The hub interface is French only. It has one user, the data and the Forem
  report are French, and a second dictionary doubled every string change.
  Documents stay FR/EN.
- Mutations (including uploads and restore) are Server Actions; five GET
  routes serve downloads (files, document PDFs, variant PDFs, Forem PDF and
  Excel, backup).
- Five pages in the navigation (Aujourd'hui, Candidatures, Démarches, CV &
  lettres, Relevé Forem) plus Paramètres. Keyboard: `N` new application,
  `1`–`5` pages, `Ctrl+K` search, `J`/`K` in lists, `Ctrl+Z` in editors,
  `Alt+↑/↓` to reorder.
- Security for a localhost app: bind to 127.0.0.1, refuse other `Host`
  headers (DNS rebinding) and cross-site writes (CSRF), refuse to start on
  Vercel, serve uploaded files as downloads or sandboxed, cap uploads.
