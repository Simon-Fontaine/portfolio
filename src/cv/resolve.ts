/**
 * The public CV is a selection of the profile (`cv` in site.json). This turns
 * both into exactly the strings the A4 sheet prints, in one language.
 */
import type { Locale } from "../lib/i18n.ts";
import type { Entry, Profile, Site } from "../lib/schema.ts";
import {
  displayUrl,
  formatPeriod,
  formatPlace,
  NBSP,
  say,
  typeset,
} from "./text.ts";

const words = {
  fr: { colon: `${NBSP}: `, listSeparator: `${NBSP}; ` },
  en: { colon: ": ", listSeparator: "; " },
};

export interface CvContact {
  label: string;
  url?: string;
}

export interface CvEntry {
  id: string;
  title: string;
  titleUrl?: string;
  note?: string;
  subtitle?: string;
  subtitleUrl?: string;
  period?: string;
  place?: string;
  tags?: string;
  summary?: string;
  bullets: { id: string; text: string }[];
}

export type CvSection = { id: string; title: string } & (
  | { kind: "entries"; entries: CvEntry[] }
  | { kind: "skills"; lines: { id: string; label: string; value: string }[] }
);

export interface CvView {
  lang: Locale;
  name: string;
  headline: string;
  contacts: CvContact[][];
  /** The colon after a skill group's name. */
  colon: string;
  sections: CvSection[];
}

function contactLines({ contact }: Profile, lang: Locale): CvContact[][] {
  return [
    [
      { label: contact.email, url: `mailto:${contact.email}` },
      { label: formatPlace(contact.location, lang) },
    ],
    [
      {
        label: `Portfolio${words[lang].colon}${displayUrl(contact.website)}`,
        url: contact.website,
      },
      ...contact.links,
    ],
  ];
}

function entryView(entry: Entry, bullets: string[] | undefined, lang: Locale) {
  const optional = (value: string) => value || undefined;
  const subtitle = optional(say(entry.subtitle, lang));
  const highlights = entry.highlights ?? [];
  return {
    id: entry.id,
    title: say(entry.title, lang),
    // The link goes on the organisation, or on the title when there is none.
    titleUrl: subtitle ? undefined : (entry.url ?? entry.repository),
    note: optional(say(entry.note, lang)),
    subtitle,
    subtitleUrl: subtitle ? entry.url : undefined,
    period: entry.period && formatPeriod(entry.period, lang, "numeric"),
    place: optional(formatPlace(entry.location, lang)),
    tags: optional(entry.tags?.join(", ") ?? ""),
    summary: optional(say(entry.summary, lang)),
    bullets: (bullets ?? highlights.map((h) => h.id)).flatMap((id) => {
      const highlight = highlights.find((h) => h.id === id);
      return highlight ? [{ id, text: say(highlight.text, lang) }] : [];
    }),
  } satisfies CvEntry;
}

export function resolveCv(
  profile: Profile,
  layout: Site["cv"],
  lang: Locale,
): CvView {
  const own = (key: string, base: string) =>
    typeset(layout.text[key]?.[lang] ?? base, lang);

  const sections = layout.sections.flatMap((chosen): CvSection[] => {
    const section = profile.sections.find((s) => s.id === chosen.id);
    if (!section) return [];
    const head = { id: section.id, title: say(section.title, lang) };
    if (section.kind === "skills")
      return [
        {
          ...head,
          kind: "skills",
          lines: section.groups.map((group) => {
            const items = group.items.map((item) => say(item, lang));
            // Items with commas or dashes of their own are split by ";".
            const separator = items.some((item) => /[,–]/.test(item))
              ? words[lang].listSeparator
              : ", ";
            return {
              id: group.id,
              label: say(group.name, lang),
              value: own(
                `${section.id}:${group.id}:items`,
                items.join(separator),
              ),
            };
          }),
        },
      ];
    const entries =
      chosen.entries ??
      section.entries.map(({ id }) => ({ id, bullets: undefined }));
    return [
      {
        ...head,
        kind: "entries",
        entries: entries.flatMap(({ id, bullets }) => {
          const entry = section.entries.find((e) => e.id === id);
          return entry ? [entryView(entry, bullets, lang)] : [];
        }),
      },
    ];
  });

  return {
    lang,
    name: profile.name,
    headline: say(profile.headline, lang),
    contacts: contactLines(profile, lang),
    colon: words[lang].colon.trimEnd(),
    sections,
  };
}
