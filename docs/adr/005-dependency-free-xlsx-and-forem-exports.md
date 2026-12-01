# ADR-005: Dependency-Free XLSX/ZIP Writer and Forem Proof Bundle

- **Status:** Accepted
- **Date:** 2026-12-01

## Context
Forem requires clean, printable proof of active job search in both PDF and Excel (`.xlsx`) formats, plus supporting evidence (acknowledgments, portal screenshots, invitations).

## Decision
1. **Reuse and extend the dependency-free `.xlsx` / `.zip` writer** originally written in `tracker/export/xlsx.ts`, moved into `packages/core/src/export/`. It already generates valid OOXML workbooks with A4 landscape print setup, fit-to-1-page-width, repeated header rows (`_xlnm.Print_Titles`), frozen headers, autofilters, wrapped text, custom column widths, and native Excel dates (while preserving fuzzy/uncertain dates as readable text).
2. **Weekly Activity Breakdown:** Extend the Forem report model (`packages/core`) to include per-week counts of applications and other activities alongside the summary block and detailed tables (strictly excluding drafts, internal notes, offer text, reminders, and `verify` items).
3. **Proof Bundle Export:** Reuse the same zero-dependency ZIP writer to export a Forem proof bundle containing the period's Forem PDF report plus all evidence files linked to applications and activities in that period.

## Consequences
- Zero external spreadsheet or archive library dependencies, deterministic output, and full compliance with Forem printing and documentation needs.
