/** Wording, dates and places, shared by the pages and the CV. */
import type { Locale } from "../lib/i18n.ts";
import type { Period, Place, Text } from "../lib/schema.ts";

export const NBSP = " ";

/** French spacing: a no-break space before : ; ! ? » and after «. */
const frenchSpacing = (text: string) =>
  text.replace(/ +(?=[:;!?»])/g, NBSP).replace(/« +/g, `«${NBSP}`);

export const typeset = (text: string, lang: Locale) =>
  lang === "fr" ? frenchSpacing(text) : text;

/** A text of the profile as shown in one language. */
export const say = (text: Text | undefined, lang: Locale) =>
  typeset(
    text === undefined ? "" : typeof text === "string" ? text : text[lang],
    lang,
  );

export const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

export const lowerFirst = (text: string) =>
  text.charAt(0).toLowerCase() + text.slice(1);

function formatDate(value: string, lang: Locale, style: "numeric" | "long") {
  const [year, month] = value.split("-").map(Number);
  if (!month) return String(year);
  if (style === "numeric") return `${String(month).padStart(2, "0")}/${year}`;
  return new Intl.DateTimeFormat(lang, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/**
 * - `numeric` (the CV): "02/2026 – 05/2026", "2020 – 2025", "07/2025"
 * - `long` (the pages): "Février 2026 – mai 2026", "July 2025"
 */
export function formatPeriod(
  period: Period,
  lang: Locale,
  style: "numeric" | "long" = "long",
) {
  const start = formatDate(period.start, lang, style);
  if (!period.end || period.end === period.start) return capitalize(start);
  const end =
    period.end === "present"
      ? { fr: "Aujourd'hui", en: "Present" }[lang]
      : formatDate(period.end, lang, style);
  return capitalize(`${start} – ${end}`);
}

/** "Bruxelles, Belgique"; the city alone when there is no country. */
export const formatPlace = (place: Place | undefined, lang: Locale) =>
  [say(place?.city, lang), say(place?.country, lang)]
    .filter(Boolean)
    .join(", ");

/** "https://www.example.com/" → "example.com" */
export const displayUrl = (url: string) =>
  url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");
