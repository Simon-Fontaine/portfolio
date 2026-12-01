/**
 * Forgiving dates. A stored date is "2026-11-12", "2026-11" (a month) or
 * "2026" (a year), optionally prefixed with "~" when it is approximate.
 * `parseDate` reads what people type ("12/11", "hier", "novembre",
 * "vers le 3/10") and `describe` / `short` print it back.
 */
import type { Lang } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Today on this machine, "2026-12-01". */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Whole days from `a` to `b` (both "YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  const t = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
}

export interface DateParts {
  year: number;
  month?: number;
  day?: number;
  approx: boolean;
}

export function parts(value: string): DateParts | null {
  const match = /^(~)?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(value ?? "");
  if (!match) return null;
  return {
    approx: Boolean(match[1]),
    year: Number(match[2]),
    month: match[3] ? Number(match[3]) : undefined,
    day: match[4] ? Number(match[4]) : undefined,
  };
}

export function isApprox(value: string) {
  return value.startsWith("~");
}

/** First day covered by the date: "2026-11" → "2026-11-01". */
export function startOf(value: string): string {
  const p = parts(value);
  if (!p) return "";
  return `${p.year}-${pad(p.month ?? 1)}-${pad(p.day ?? 1)}`;
}

/** Last day covered by the date: "2026-11" → "2026-11-30". */
export function endOf(value: string): string {
  const p = parts(value);
  if (!p) return "";
  if (p.day) return `${p.year}-${pad(p.month ?? 1)}-${pad(p.day)}`;
  const month = p.month ?? 12;
  const last = new Date(Date.UTC(p.year, month, 0)).getUTCDate();
  return `${p.year}-${pad(month)}-${pad(last)}`;
}

/** For sorting: dates without a day sort at the start of their month or year. */
export function sortKey(value: string): string {
  return startOf(value) || "9999-99-99";
}

// ── Parsing ──────────────────────────────────────────────────────────────────

const monthWords: [string, number][] = [
  ["janvier", 1],
  ["janv", 1],
  ["january", 1],
  ["jan", 1],
  ["fevrier", 2],
  ["fevr", 2],
  ["fev", 2],
  ["february", 2],
  ["feb", 2],
  ["mars", 3],
  ["march", 3],
  ["mar", 3],
  ["avril", 4],
  ["avr", 4],
  ["april", 4],
  ["apr", 4],
  ["mai", 5],
  ["may", 5],
  ["juin", 6],
  ["june", 6],
  ["jun", 6],
  ["juillet", 7],
  ["juil", 7],
  ["july", 7],
  ["jul", 7],
  ["aout", 8],
  ["august", 8],
  ["aug", 8],
  ["septembre", 9],
  ["september", 9],
  ["sept", 9],
  ["sep", 9],
  ["octobre", 10],
  ["october", 10],
  ["oct", 10],
  ["novembre", 11],
  ["november", 11],
  ["nov", 11],
  ["decembre", 12],
  ["december", 12],
  ["dec", 12],
];

const weekdays =
  /\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b,?/g;

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function validDay(year: number, month: number, day: number) {
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= new Date(Date.UTC(year, month, 0)).getUTCDate()
  );
}

/** Pick the year that puts day/month closest to `ref` (or in the past/future). */
function guessYear(
  month: number,
  day: number,
  ref: string,
  prefer: Prefer,
): number {
  const refYear = Number(ref.slice(0, 4));
  const candidates = [refYear - 1, refYear, refYear + 1].filter((y) =>
    validDay(y, month, day),
  );
  const score = (y: number) => {
    const diff = daysBetween(ref, `${y}-${pad(month)}-${pad(day)}`);
    if (prefer === "past" && diff > 31) return Number.POSITIVE_INFINITY;
    if (prefer === "future" && diff < -31) return Number.POSITIVE_INFINITY;
    return Math.abs(diff);
  };
  return candidates.sort((a, b) => score(a) - score(b))[0] ?? refYear;
}

type Prefer = "past" | "future" | "near";

export type ParseResult =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Read a date as typed. Empty input gives `{ ok: true, value: "" }`.
 * `prefer` decides the year when it is omitted ("12/11").
 */
export function parseDate(
  input: string,
  { prefer = "near", ref = today() }: { prefer?: Prefer; ref?: string } = {},
): ParseResult {
  let text = normalize(input);
  if (!text) return { ok: true, value: "" };

  let approx = false;
  const approxMatch =
    /^(~|≈|\+-|±|vers (le |la |l')?|environ |env\.? |autour du |circa |ca\.? |about |around )/.exec(
      text,
    );
  if (approxMatch) {
    approx = true;
    text = text.slice(approxMatch[0].length).trim();
  }
  const done = (value: string): ParseResult => ({
    ok: true,
    value: approx ? `~${value}` : value,
  });

  const relative: Record<string, number> = {
    "aujourd'hui": 0,
    aujourdhui: 0,
    auj: 0,
    today: 0,
    hier: -1,
    yesterday: -1,
    "avant-hier": -2,
    "avant hier": -2,
    demain: 1,
    tomorrow: 1,
    "apres-demain": 2,
    "apres demain": 2,
  };
  if (text in relative) return done(addDays(ref, relative[text]));

  text = text
    .replace(weekdays, "")
    .replace(/\b(le|the)\b/g, "")
    .trim();
  text = text.replace(/(\d+)(er|eme|e|st|nd|rd|th)\b/g, "$1").trim();

  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(text);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : 0];
    if (d) {
      if (!validDay(y, mo, d)) return { ok: false, error: "Date impossible" };
      return done(`${y}-${pad(mo)}-${pad(d)}`);
    }
    if (mo < 1 || mo > 12) return { ok: false, error: "Mois impossible" };
    return done(`${y}-${pad(mo)}`);
  }

  m = /^(\d{4})$/.exec(text);
  if (m) return done(m[1]);

  m = /^(\d{1,2})[/.\- ](\d{4})$/.exec(text);
  if (m) {
    const mo = Number(m[1]);
    if (mo < 1 || mo > 12) return { ok: false, error: "Mois impossible" };
    return done(`${m[2]}-${pad(mo)}`);
  }

  m = /^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{2}|\d{4}))?$/.exec(text);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = m[3] ? Number(m[3]) : guessYear(mo, d, ref, prefer);
    if (y < 100) y += 2000;
    if (!validDay(y, mo, d)) return { ok: false, error: "Date impossible" };
    return done(`${y}-${pad(mo)}-${pad(d)}`);
  }

  // Words: "12 novembre 2026", "12 nov", "novembre 2026", "nov 26", "novembre"
  const tokens = text.replace(/[.,]/g, " ").split(" ").filter(Boolean);
  let day = 0;
  let month = 0;
  let year = 0;
  for (const token of tokens) {
    if (/^\d{1,2}$/.test(token) && !day && !month) day = Number(token);
    else if (/^\d{4}$/.test(token)) year = Number(token);
    else if (/^\d{2}$/.test(token) && month) year = 2000 + Number(token);
    else {
      const found = monthWords.find(([word]) => token === word);
      if (!found) return { ok: false, error: "Date non reconnue" };
      month = found[1];
    }
  }
  if (!month) return { ok: false, error: "Date non reconnue" };
  if (day) {
    const y = year || guessYear(month, day, ref, prefer);
    if (!validDay(y, month, day))
      return { ok: false, error: "Date impossible" };
    return done(`${y}-${pad(month)}-${pad(day)}`);
  }
  const y = year || guessYear(month, 15, ref, prefer);
  return done(`${y}-${pad(month)}`);
}

/** "13h30", "13:30", "9h", "9" → "13:30", "09:00". */
export function parseTime(input: string): string | null {
  const text = input.trim().toLowerCase();
  if (!text) return "";
  const m = /^(\d{1,2})(?:\s*[h:.]\s*(\d{2})?)?$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

// ── Formatting ───────────────────────────────────────────────────────────────

const monthsFr = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];
const monthsEn = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const weekdaysFr = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];

function weekday(p: DateParts) {
  if (!p.day || !p.month) return "";
  return weekdaysFr[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
}

/** "jeudi 12 novembre 2026", "novembre 2026", "vers le 12 novembre 2026". */
export function describe(value: string, withWeekday = true): string {
  const p = parts(value);
  if (!p) return "";
  const prefix = p.approx ? (p.day ? "vers le " : "vers ") : "";
  if (!p.month) return `${prefix}${p.year}`;
  const month = monthsFr[p.month - 1];
  if (!p.day) return `${prefix}${month} ${p.year}`;
  const day = p.day === 1 ? "1er" : String(p.day);
  const wd = withWeekday && !p.approx ? `${weekday(p)} ` : "";
  return `${prefix}${wd}${day} ${month} ${p.year}`;
}

/** "12/11/2026", "11/2026", "2026"; "≈ 12/11/2026" when approximate. */
export function short(value: string): string {
  const p = parts(value);
  if (!p) return "";
  const prefix = p.approx ? "≈ " : "";
  if (!p.month) return `${prefix}${p.year}`;
  if (!p.day) return `${prefix}${pad(p.month)}/${p.year}`;
  return `${prefix}${pad(p.day)}/${pad(p.month)}/${p.year}`;
}

/** Like `short`, without the year when it is the current one: "12/11". */
export function compact(value: string, ref = today()): string {
  const p = parts(value);
  if (!p) return "";
  if (p.year !== Number(ref.slice(0, 4)) || !p.month) return short(value);
  const prefix = p.approx ? "≈ " : "";
  if (!p.day) return `${prefix}${monthsFr[p.month - 1]}`;
  return `${prefix}${pad(p.day)}/${pad(p.month)}`;
}

/** "aujourd'hui", "hier", "il y a 6 jours", "dans 3 semaines". */
export function relative(value: string, ref = today()): string {
  const p = parts(value);
  if (!p) return "";
  if (!p.day) return describe(value);
  const diff = daysBetween(ref, startOf(value));
  if (diff === 0) return "aujourd'hui";
  if (diff === -1) return "hier";
  if (diff === 1) return "demain";
  const n = Math.abs(diff);
  const amount =
    n < 14
      ? `${n} jours`
      : n < 60
        ? `${Math.round(n / 7)} semaines`
        : `${Math.round(n / 30)} mois`;
  return diff < 0 ? `il y a ${amount}` : `dans ${amount}`;
}

/** Date line of a letter: "15 octobre 2026" / "November 24, 2026". */
export function letterDate(value: string, lang: Lang): string {
  const p = parts(value);
  if (!p) return "";
  if (!p.month) return String(p.year);
  if (lang === "en") {
    const month = monthsEn[p.month - 1];
    return p.day ? `${month} ${p.day}, ${p.year}` : `${month} ${p.year}`;
  }
  const month = monthsFr[p.month - 1];
  if (!p.day) return `${month} ${p.year}`;
  return `${p.day === 1 ? "1er" : p.day} ${month} ${p.year}`;
}

/** "Novembre 2026" for month headings. */
export function monthTitle(value: string): string {
  const p = parts(value);
  if (!p?.month) return p ? String(p.year) : "";
  const month = monthsFr[p.month - 1];
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${p.year}`;
}
