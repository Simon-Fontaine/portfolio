# ADR-003: SQLite + Drizzle ORM + `better-sqlite3` Local Data Store

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Job-hunting data is inherently relational (`companies`, `contacts`, `applications`, `events`, versioned `documents`, `sent_attachments`, `evidence`, `activities`). Operations such as marking an application as sent require atomic multi-entity updates (status change + timeline event + locking sent documents/attachments). Writing a single JSON file concurrently from a Next.js server risks silent lost updates.

## Decision
Store structured job-search data in a local SQLite database inside `HUB_DATA_DIR` (defaulting to the git-ignored `private/`):

- **Engine & ORM:** `better-sqlite3` with Drizzle ORM, WAL mode enabled, `PRAGMA foreign_keys = ON`, versioned SQL migrations managed via `drizzle-kit`, and Zod schemas validating every external input boundary.
- **Full-Text Search:** SQLite FTS5 virtual table over companies, positions, offer text, and notes with accent-insensitive normalization.
- **Binary Artifacts:** Sent PDFs, offer HTML/PDF snapshots, and uploaded evidence files live on disk under `HUB_DATA_DIR/files/` and are referenced by relative path + SHA-256 hash.
- **Fuzzy Dates & Timezone:** Preserve Belgian fuzzy dates with explicit `precision` (`day` | `month` | `year`) and `uncertain` flag, normalizing all date math to `Europe/Brussels`.
- **Soft Delete:** Archive / soft-delete (`deleted_at` / `archived_at`) everywhere with an undo toast in the UI; no hard deletes from the UI.
- **Backups & Portability:** Daily `VACUUM INTO` snapshots (60 days retained), one-click full ZIP backup (database + files), human-readable JSON export, validated JSON/ZIP import with diff preview + automatic pre-import backup, and a tested lossless importer from v1 `private/job-search.json` and `private/letters/`.

## Consequences
- Atomic transactions eliminate lost updates and guarantee immutable sent-document records.
- Data stays 100% local, portable, and trivially restorable without external services.
