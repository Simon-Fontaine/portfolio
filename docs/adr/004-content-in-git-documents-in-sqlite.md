# ADR-004: Profile and variants in git, tailored documents in SQLite

- **Status:** Accepted (new)
- **Date:** 2026-12-01

## Decision

The master profile and the CV variants are public material: the website and
the public CV are built from them. They live in
`packages/content/data/{profile,cv-variants}.json`, validated by one zod
schema. The hub edits them with forms and writes the files (atomically); the
change is then committed like any other. The hub shows uncommitted content
and regenerates the public PDFs on demand.

A CV (variant or tailored) is a spec over the profile: sections, entries and
bullets in order, each one kept, hidden or reworded (FR/EN). Tailored CVs,
letters and the paragraph library are private and live in SQLite. A tailored
CV keeps the id of its base variant, and the editor lists what changed.

## Provenance

A sent file is `original` only when it is the exact file sent: frozen by the
hub when the application is marked as sent, or uploaded with an explicit
"this is the exact file" confirmation and a source. Rebuilt files are
`reconstructed`; known but unarchived ones are `missing`. Adding an original
keeps a reconstructed file next to it.
