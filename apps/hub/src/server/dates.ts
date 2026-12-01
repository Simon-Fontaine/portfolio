/**
 * Dates as written in the data: `YYYY-MM-DD`, or `YYYY-MM` / `YYYY` when only
 * the month or the year is known. The format is the precision. Calendar days
 * are computed in `Europe/Brussels`.
 */

export const HUB_TIMEZONE = "Europe/Brussels";

export type DatePrecision = "day" | "month" | "year";

export interface DatePeriod {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;
const ISO_YEAR = /^(\d{4})$/;
const BE_DAY = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/;
const BE_MONTH = /^(\d{1,2})[/. -](\d{4})$/;

const pad2 = (n: number) => String(n).padStart(2, "0");

function isValidYmd(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** Today (`YYYY-MM-DD`) in Brussels, never the UTC day. */
export function todayBrussels(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HUB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function nowIso(now: Date = new Date()): string {
  return now.toISOString();
}

export function precisionOf(value: string): DatePrecision {
  if (ISO_DAY.test(value)) return "day";
  if (ISO_MONTH.test(value)) return "month";
  return "year";
}

/**
 * Read a date typed as `2026-11-19`, `19/11/2026`, `2026-11`, `11/2026` or
 * `2026`. Returns the stored form, or null when it is not a real date.
 */
export function parseDateInput(raw: string): string | null {
  const v = raw.trim();
  let m = v.match(ISO_DAY);
  if (m) return isValidYmd(Number(m[1]), Number(m[2]), Number(m[3])) ? v : null;
  m = v.match(BE_DAY);
  if (m) {
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return isValidYmd(y, mo, d) ? `${y}-${pad2(mo)}-${pad2(d)}` : null;
  }
  m = v.match(ISO_MONTH) ?? v.match(BE_MONTH);
  if (m) {
    const [y, mo] = ISO_MONTH.test(v)
      ? [Number(m[1]), Number(m[2])]
      : [Number(m[2]), Number(m[1])];
    return mo >= 1 && mo <= 12 ? `${y}-${pad2(mo)}` : null;
  }
  m = v.match(ISO_YEAR);
  if (m) return Number(m[1]) >= 1900 && Number(m[1]) <= 2100 ? v : null;
  return null;
}

/** `19/11/2026`, `11/2026` or `2026`. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  let m = value.match(ISO_DAY);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  m = value.match(ISO_MONTH);
  if (m) return `${m[2]}/${m[1]}`;
  return value;
}

/** `19 nov. 2026`: compact, for lists. */
export function formatDateShort(value: string | null | undefined): string {
  if (!value) return "";
  const m = value.match(ISO_DAY);
  if (!m) return formatDate(value);
  return new Intl.DateTimeFormat("fr-BE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))));
}

/** First and last calendar day covered by a date. */
export function dateBounds(value: string): { start: string; end: string } {
  const precision = precisionOf(value);
  if (precision === "day") return { start: value, end: value };
  if (precision === "month") {
    const [y, mo] = value.split("-").map(Number);
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return { start: `${value}-01`, end: `${value}-${pad2(last)}` };
  }
  return { start: `${value}-01-01`, end: `${value}-12-31` };
}

export function overlapsPeriod(value: string, period: DatePeriod): boolean {
  const { start, end } = dateBounds(value);
  return start <= period.to && end >= period.from;
}

/** A follow-up is due once its first day has come. */
export function isDue(value: string, today = todayBrussels()): boolean {
  return dateBounds(value).start <= today;
}

/** Whole days from `from` to `to` (both `YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((parse(to) - parse(from)) / 86_400_000);
}

/** A real Excel date cell only for exact days. */
export function exactDateToUtc(value: string): Date | null {
  const m = value.match(ISO_DAY);
  return m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
    : null;
}

export function formatPeriodFr(period: DatePeriod): string {
  return `du ${formatDate(period.from)} au ${formatDate(period.to)}`;
}
