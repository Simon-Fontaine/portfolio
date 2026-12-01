/**
 * Dates in the tracker can be partial or uncertain, because real life is:
 * "2026-08-09" (known), "2026-08" (day unknown), "2026" (only the year),
 * each optionally followed by "?" when it is a guess ("2026-08-09?").
 *
 * They are stored as these ISO-like strings, so they sort as text and stay
 * readable in the JSON file. They are typed and shown the Belgian way:
 * 09/08/2026, 08/2026, 2026, and "09/08/2026 ?" for a guess.
 */
export type FuzzyDate = string;

const STORED = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?(\?)?$/;

function validParts(year: number, month?: number, day?: number) {
  if (year < 1990 || year > 2100) return false;
  if (month === undefined) return true;
  if (month < 1 || month > 12) return false;
  if (day === undefined) return true;
  return day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Is this a well-formed stored date ("2026-08-09", "2026-08", "2026", with an optional "?")? */
export function isFuzzyDate(value: unknown): value is FuzzyDate {
  if (typeof value !== "string") return false;
  const match = STORED.exec(value);
  if (!match) return false;
  const [, y, m, d] = match;
  return validParts(
    Number(y),
    m === undefined ? undefined : Number(m),
    d === undefined ? undefined : Number(d),
  );
}

/** The date without its "?" mark. */
export const plain = (date: FuzzyDate) => date.replace("?", "");
export const isUncertain = (date: FuzzyDate) => date.endsWith("?");
/** Only the day is known exactly when the date is complete and certain. */
export const isExact = (date: FuzzyDate) =>
  !isUncertain(date) && date.length === 10;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Read what was typed in a form. Accepts 09/08/2026, 9/8/26, 09-08-2026,
 * 09.08.2026, 08/2026, 2026 and 2026-08-09, plus a trailing "?" for a guess.
 * Returns "" for an empty field and null when the text is not a date.
 */
export function parseDateInput(input: string): FuzzyDate | "" | null {
  let text = input.trim();
  if (!text) return "";
  let uncertain = false;
  if (/^(~|env\.?|vers)\s*/i.test(text) || /\(?\?\)?$/.test(text)) {
    uncertain = true;
    text = text
      .replace(/^(~|env\.?|vers)\s*/i, "")
      .replace(/\s*\(?\?\)?$/, "")
      .trim();
  }
  let year: number;
  let month: number | undefined;
  let day: number | undefined;
  const iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(text);
  const local = /^(?:(\d{1,2})[/.-])?(\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text);
  if (iso) {
    year = Number(iso[1]);
    month = iso[2] ? Number(iso[2]) : undefined;
    day = iso[3] ? Number(iso[3]) : undefined;
  } else if (local) {
    day = local[1] ? Number(local[1]) : undefined;
    month = Number(local[2]);
    year = Number(local[3].length === 2 ? `20${local[3]}` : local[3]);
  } else return null;
  if (!validParts(year, month, day)) return null;
  const parts = [String(year)];
  if (month !== undefined) parts.push(pad(month));
  if (day !== undefined) parts.push(pad(day));
  return parts.join("-") + (uncertain ? "?" : "");
}

/** "09/08/2026", "08/2026", "2026", followed by " ?" when uncertain. */
export function formatDate(date: FuzzyDate | undefined): string {
  if (!date) return "";
  const [y, m, d] = plain(date).split("-");
  const text = [d, m, y].filter(Boolean).join("/");
  return isUncertain(date) ? `${text} ?` : text;
}

/** Today in local time, as a stored date. */
export function today(now = new Date()): FuzzyDate {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Chronological order. A partial date sorts before the full dates it contains. */
export const compareDates = (a: FuzzyDate, b: FuzzyDate) =>
  plain(a) < plain(b) ? -1 : plain(a) > plain(b) ? 1 : 0;

/**
 * Does the date fall within [from, to] (both complete dates, both optional)?
 * A partial date counts when it overlaps the range: "2026-08" is within
 * 15/08/2026 – 31/12/2026.
 */
export function inRange(date: FuzzyDate, from?: FuzzyDate, to?: FuzzyDate) {
  const value = plain(date);
  if (from && value < plain(from).slice(0, value.length)) return false;
  if (to && value > plain(to).slice(0, value.length)) return false;
  return true;
}

/** First day the date can be: "2026-08" → 1 August 2026 (UTC midnight). */
export function firstDay(date: FuzzyDate): Date {
  const [y, m = "01", d = "01"] = plain(date).split("-");
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
}

/** Whole days from a to b (b later = positive), using the first possible day of each. */
export const daysBetween = (a: FuzzyDate, b: FuzzyDate) =>
  Math.round((firstDay(b).getTime() - firstDay(a).getTime()) / 86_400_000);

/** Has the date arrived? A month or year counts as soon as it starts ("à recontacter en décembre"). */
export const isDue = (date: FuzzyDate, now: FuzzyDate) =>
  plain(date) <= plain(now).slice(0, plain(date).length);
