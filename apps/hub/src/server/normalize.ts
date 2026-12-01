/**
 * Company name normalization and repeat/duplicate detection.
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

export function normalizeAliasList(aliases: string[]): string[] {
  return [...new Set(aliases.map((a) => a.trim()).filter(Boolean))];
}

export function matchesCompanyKey(
  candidateName: string,
  company: { normalizedName: string; aliases: string[] },
): boolean {
  const key = normalizeCompanyName(candidateName);
  if (!key) return false;
  if (key === company.normalizedName) return true;
  return company.aliases.some((alias) => normalizeCompanyName(alias) === key);
}

/** Normalize free-text query for accent-insensitive FTS5 matching. */
export function buildFtsMatchQuery(raw: string): string | null {
  const tokens = stripDiacritics(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return null;
  // Prefix match every token so typing "Mutu" or "dev" finds "Mutualité", "Développeur".
  return tokens.map((t) => `${t}*`).join(" ");
}
