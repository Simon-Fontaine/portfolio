/**
 * Company names compared for repeat detection.
 * Recognizes the same company despite accents, case, parenthetical divisions,
 * and Belgian/EU legal forms (`S.A.`, `SRL`, `ASBL`, `NV`, `BV`, `Belgium`, …).
 */

const LEGAL_FORMS =
  /\b(s\.?a\.?|s\.?r\.?l\.?|s\.?p\.?r\.?l\.?|a\.?s\.?b\.?l\.?|s\.?c\.?|n\.?v\.?|b\.?v\.?|gmbh|ltd|inc|llc|group|belgium|belgique|europe)\b/g;

export function stripDiacritics(input: string): string {
  return input.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

export function normalizeCompanyName(name: string): string {
  const base = stripDiacritics(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(LEGAL_FORMS, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return (
    base ||
    stripDiacritics(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
  );
}

/** Accent- and case-insensitive text for filtering lists. */
export function searchKey(text: string): string {
  return stripDiacritics(text).toLowerCase();
}
