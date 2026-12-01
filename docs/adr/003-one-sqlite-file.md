# ADR-003: All private data in one SQLite file

- **Status:** Accepted (replaces the former ADR-003 and ADR-005)
- **Date:** 2026-12-01

## Decision

`HUB_DATA_DIR/hub.sqlite` (default `private/`) holds every record and every
file (sent PDFs, proofs) as BLOBs. Queries go through `drizzle-orm`; schema
changes are plain migrations (`apps/hub/src/server/migrations.ts`) tracked by
`PRAGMA user_version`. Before migrating an existing database the hub writes
`backups/pre-migration-v<from>-to-v<to>-<time>.sqlite`;
`npm run hub:db -- rollback` puts it back.

Backups have one format: a copy of the file (`VACUUM INTO`). The hub writes
one a day (30 kept) and copies it to an optional folder (OneDrive, USB drive);
Settings can download one or restore one (after an integrity check and a
safety copy of the current database).

## Why

Files on disk needed path, symlink and ZIP-entry defenses and a ZIP backup
format that had to be read back safely. Inside the database there are no
paths to trust and a backup is a single file. A personal job search is far
below the sizes where BLOBs in SQLite become a problem.
