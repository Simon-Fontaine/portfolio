# ADR-005: Dependency-Free XLSX/ZIP Writer and Forem Proof Bundle

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Forem requires clean, printable proof of active job search in both PDF and Excel (`.xlsx`) formats, plus supporting evidence (acknowledgments, portal screenshots, invitations).

## Decision
1. **Reuse and extend the dependency-free `.xlsx` / `.zip` writer** moved into `packages/core/src/xlsx.ts` and `packages/core/src/zip.ts` (with Forem assembly in `packages/core/src/services/forem.ts`). It generates valid OOXML workbooks with A4 landscape print setup, fit-to-1-page-width, repeated header rows (`_xlnm.Print_Titles`), frozen headers, autofilters, wrapped text, custom column widths, and native Excel dates (while preserving fuzzy/uncertain dates as readable text).
2. **Weekly Activity Breakdown:** Extend the Forem report model (`packages/core/src/services/forem.ts`) to include a 3rd sheet (`Par semaine`) with ISO-week counts of applications and other activities alongside the summary block and detailed tables (`Candidatures`, `Autres démarches`), strictly excluding drafts, internal notes, offer text, reminders, and `verify` items.
3. **Proof Bundle Export:** Reuse the same zero-dependency ZIP writer to export a Forem proof bundle containing the period's Forem PDF report, the 3-sheet `.xlsx` workbook, sent documents (verified originals, or clearly labeled `_RECONSTITUE` renders when no original is archived), linked evidence files, and a machine-readable `manifest.json` with SHA-256 digests and provenance metadata.

## Consequences
- Zero external spreadsheet or archive library dependencies, deterministic output, and full compliance with Forem printing and documentation needs.
