/**
 * Belgian-aware fuzzy dates (`Europe/Brussels` timezone) with explicit
 * `precision` (`day` | `month` | `year`) and `uncertain` flag.
 */

export const HUB_TIMEZONE = "Europe/Brussels";

export type DatePrecision = "day" | "month" | "year";

export interface FuzzyDate {
  /** Canonical ISO-prefix string: YYYY-MM-DD (day), YYYY-MM (month), or YYYY (year). */
  value: string;
  precision: DatePrecision;
  uncertain: boolean;
}

export interface DatePeriod {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;
const ISO_YEAR = /^(\d{4})$/;
const BE_DAY = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/;
const BE_MONTH = /^(\d{1,2})[/. -](\d{4})$/;

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Current local calendar day (`YYYY-MM-DD`) in `Europe/Brussels`.
 * Never uses UTC midnight (`toISOString().slice(0, 10)`).
 */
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

/**
 * Parse a date typed either in ISO (`2026-11-19`, `2026-12`, `2026`) or
 * Belgian format (`19/11/2026`, `12/2026`), with optional trailing `?` for uncertain dates.
 */
export function parseFuzzyDateInput(raw: string): FuzzyDate | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const uncertain = trimmed.endsWith("?");
  const core = (uncertain ? trimmed.slice(0, -1) : trimmed).trim();

  let m = core.match(ISO_DAY);
  if (m) {
    const [, y, mo, d] = m;
    if (!isValidYmd(Number(y), Number(mo), Number(d))) return null;
    return { value: `${y}-${mo}-${d}`, precision: "day", uncertain };
  }

  m = core.match(BE_DAY);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    if (!isValidYmd(y, mo, d)) return null;
    return {
      value: `${y}-${pad2(mo)}-${pad2(d)}`,
      precision: "day",
      uncertain,
    };
  }

  m = core.match(ISO_MONTH);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    return { value: `${y}-${pad2(mo)}`, precision: "month", uncertain };
  }

  m = core.match(BE_MONTH);
  if (m) {
    const mo = Number(m[1]);
    const y = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    return { value: `${y}-${pad2(mo)}`, precision: "month", uncertain };
  }

  m = core.match(ISO_YEAR);
  if (m) {
    const y = Number(m[1]);
    if (y < 1900 || y > 2100) return null;
    return { value: String(y), precision: "year", uncertain };
  }

  return null;
}

/** Format a fuzzy date in Belgian style (`DD/MM/YYYY`, `MM/YYYY`, `YYYY`), with `?` suffix when uncertain. */
export function formatFuzzyDate(
  value: string | null | undefined,
  precision: DatePrecision = "day",
  uncertain = false,
): string {
  if (!value) return "";
  let out = value;
  if (precision === "day") {
    const m = value.match(ISO_DAY);
    if (m) out = `${m[3]}/${m[2]}/${m[1]}`;
  } else if (precision === "month") {
    const m = value.match(ISO_MONTH);
    if (m) out = `${m[2]}/${m[1]}`;
  }
  return uncertain ? `${out} ?` : out;
}

/** Convert a fuzzy date to its inclusive `[start, end]` ISO calendar-day bounds. */
export function fuzzyDateBounds(
  value: string,
  precision: DatePrecision,
): { start: string; end: string } {
  if (precision === "day") {
    return { start: value, end: value };
  }
  if (precision === "month") {
    const [y, mo] = value.split("-").map(Number);
    const last = daysInMonth(y, mo);
    return { start: `${value}-01`, end: `${value}-${pad2(last)}` };
  }
  return { start: `${value}-01-01`, end: `${value}-12-31` };
}

/** Convert an exact `day`-precision date to a UTC midnight `Date` (used for real Excel date cells). */
export function exactDateToUtc(
  value: string,
  precision: DatePrecision,
  uncertain: boolean,
): Date | null {
  if (precision !== "day" || uncertain) return null;
  const m = value.match(ISO_DAY);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Whether a fuzzy date overlaps `[period.from, period.to]`. */
export function overlapsPeriod(
  value: string,
  precision: DatePrecision,
  period: DatePeriod,
): boolean {
  const { start, end } = fuzzyDateBounds(value, precision);
  return start <= period.to && end >= period.from;
}

/** A reminder/next-action is due once its start date has arrived (`start <= today`). */
export function isDueOn(
  value: string,
  precision: DatePrecision,
  today: string = todayBrussels(),
): boolean {
  const { start } = fuzzyDateBounds(value, precision);
  return start <= today;
}

/** Whole calendar days between two `YYYY-MM-DD` strings (`to - from`). */
export function daysBetween(fromIso: string, toIso: string): number {
  const parse = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((parse(toIso) - parse(fromIso)) / 86_400_000);
}

/**
 * ISO 8601 week key (`YYYY-Www`) and French readable week range (`du DD/MM au DD/MM`)
 * for Forem weekly breakdown reporting.
 */
export function isoWeekInfo(isoDay: string): {
  week: string;
  monday: string;
  sunday: string;
  labelFr: string;
} {
  const [y, mo, d] = isoDay.split("-").map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  const dayNum = date.getUTCDay() || 7; // Monday = 1, Sunday = 7
  const mondayDate = new Date(date.getTime() - (dayNum - 1) * 86_400_000);
  const sundayDate = new Date(mondayDate.getTime() + 6 * 86_400_000);

  // ISO week year & week number based on Thursday of the same week.
  const thursday = new Date(mondayDate.getTime() + 3 * 86_400_000);
  const weekYear = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(weekYear, 0, 1));
  const weekNo = Math.ceil(
    ((thursday.getTime() - jan1.getTime()) / 86_400_000 + 1) / 7,
  );

  const fmtIso = (dt: Date) =>
    `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  const fmtFr = (dt: Date) =>
    `${pad2(dt.getUTCDate())}/${pad2(dt.getUTCMonth() + 1)}/${dt.getUTCFullYear()}`;

  const week = `${weekYear}-W${pad2(weekNo)}`;
  return {
    week,
    monday: fmtIso(mondayDate),
    sunday: fmtIso(sundayDate),
    labelFr: `${week} (${fmtFr(mondayDate)} – ${fmtFr(sundayDate)})`,
  };
}

export function formatPeriodFr(period: DatePeriod): string {
  return `du ${formatFuzzyDate(period.from, "day")} au ${formatFuzzyDate(period.to, "day")}`;
}
