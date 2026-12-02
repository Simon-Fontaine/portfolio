/**
 * A CV is a selection of the profile: which sections, entries and bullets,
 * in which order, plus texts adapted for this CV only. `resolveCv` turns the
 * CV and the profile into exactly what the page shows; the edit helpers below
 * are pure functions used by the editor.
 *
 * Text keys: "headline", "summary", "title:<section>",
 * "<section>:<entry>:<field>" and "<section>:<entry>:b:<bullet>".
 * Bullets whose id starts with "x-" exist only in this CV.
 */
import type {
  Education,
  Experience,
  Profile,
  Project,
  SkillGroup,
} from "@/content/types";
import type { Text } from "@/i18n/localize";
import { displayUrl, formatPeriod } from "@/lib/format";
import { docLabels } from "./labels";
import type {
  CvDoc,
  CvEntry,
  CvSection,
  EntryLine,
  Lang,
  SectionKind,
} from "./types";

export function tr(text: Text | undefined, lang: Lang): string {
  if (text === undefined) return "";
  return typeof text === "string" ? text : (text[lang] ?? "");
}

export interface Field {
  key: string;
  value: string;
  /** The profile's text. */
  base: string;
  /** True when this document changes the profile's text. */
  adapted: boolean;
}

function field(
  text: CvDoc["text"],
  key: string,
  base: string,
  lang: Lang,
): Field {
  const own = text[key]?.[lang];
  return {
    key,
    base,
    value: own ?? base,
    adapted: own !== undefined && own !== base,
  };
}

export interface Contact {
  label: string;
  url?: string;
}

export interface HeaderView {
  name: string;
  headline: Field;
  lines: Contact[][];
}

export function headerOf(
  profile: Profile,
  lang: Lang,
  headline: Field,
  phone: string,
): HeaderView {
  const labels = docLabels[lang];
  const place = `${profile.location.city}, ${tr(profile.location.country, lang)}`;
  return {
    name: profile.name,
    headline,
    lines: [
      [
        { label: profile.email, url: `mailto:${profile.email}` },
        ...(phone
          ? [{ label: phone, url: `tel:${phone.replace(/[^\d+]/g, "")}` }]
          : []),
        { label: place },
      ],
      [
        {
          label: `${labels.portfolio}${labels.colon}${displayUrl(profile.website)}`,
          url: profile.website,
        },
        ...profile.social.map((link) => ({ label: link.label, url: link.url })),
      ],
    ],
  };
}

// ── Profile entries per section ──────────────────────────────────────────────

type ProfileEntry = Experience | Project | Education | SkillGroup;

const LANGUAGES = "languages";

/** Ids available in the profile for a section, in profile order. */
export function availableIds(kind: SectionKind, profile: Profile): string[] {
  switch (kind) {
    case "experience":
      return profile.experience.map((e) => e.id);
    case "projects":
      return profile.projects.map((e) => e.id);
    case "education":
      return profile.education.map((e) => e.id);
    case "skills":
      return [...profile.skills.map((e) => e.id), LANGUAGES];
    default:
      return [];
  }
}

function profileEntry(
  kind: SectionKind,
  id: string,
  profile: Profile,
): ProfileEntry | undefined {
  switch (kind) {
    case "experience":
      return profile.experience.find((e) => e.id === id);
    case "projects":
      return profile.projects.find((e) => e.id === id);
    case "education":
      return profile.education.find((e) => e.id === id);
    case "skills":
      return profile.skills.find((e) => e.id === id);
    default:
      return undefined;
  }
}

function highlightsOf(entry: ProfileEntry | undefined) {
  return entry && "highlights" in entry ? (entry.highlights ?? []) : [];
}

/** The section's included entries, in order (missing ids are dropped). */
export function includedEntries(
  section: CvSection,
  profile: Profile,
): CvEntry[] {
  const available = availableIds(section.kind, profile);
  const entries = section.entries ?? available.map((id) => ({ id }));
  return entries.filter((e) => available.includes(e.id));
}

export const isLocal = (bulletId: string) => bulletId.startsWith("x-");

export function bulletKey(
  kind: SectionKind,
  entryId: string,
  bulletId: string,
) {
  return `${kind}:${entryId}:b:${bulletId}`;
}

/** Included bullet ids of an entry, in order. */
export function includedBullets(
  doc: CvDoc,
  kind: SectionKind,
  entry: CvEntry,
  profile: Profile,
): string[] {
  const highlights = highlightsOf(profileEntry(kind, entry.id, profile));
  const ids = entry.bullets ?? highlights.map((h) => h.id);
  return ids.filter((id) =>
    isLocal(id)
      ? Boolean(doc.text[bulletKey(kind, entry.id, id)])
      : highlights.some((h) => h.id === id),
  );
}

// ── The resolved CV ──────────────────────────────────────────────────────────

export interface BulletView {
  id: string;
  local: boolean;
  text: Field;
}

export interface EntryView {
  id: string;
  /** "<section>:<entry>", used to link the page and the outline. */
  block: string;
  title: Field;
  titleUrl?: string;
  note?: Field;
  subtitle?: Field;
  subtitleUrl?: string;
  period?: string;
  place?: string;
  tech?: Field;
  summary?: Field;
  bullets: BulletView[];
}

export interface SkillLineView {
  id: string;
  block: string;
  label: Field;
  value: Field;
}

export type SectionView =
  | { kind: "summary"; title: Field; text: Field }
  | {
      kind: "experience" | "projects" | "education";
      title: Field;
      entries: EntryView[];
    }
  | { kind: "skills"; title: Field; lines: SkillLineView[] };

export interface CvView {
  lang: Lang;
  header: HeaderView;
  sections: SectionView[];
}

export function resolveCv(
  doc: CvDoc,
  profile: Profile,
  lang: Lang,
  phone: string,
): CvView {
  const labels = docLabels[lang];
  const t = doc.text;
  const f = (key: string, base: string) => field(t, key, base, lang);
  const period = (p: Experience["period"] | undefined) =>
    p ? formatPeriod(p, lang, labels.present) : undefined;
  const place = (p: Experience["location"]) =>
    `${p.city}, ${tr(p.country, lang)}`;

  const sections: SectionView[] = [];
  for (const section of normalizeSections(doc.sections)) {
    if (!section.on) continue;
    const kind = section.kind;
    if (kind === "summary") {
      sections.push({
        kind,
        title: f("title:summary", labels.sections.summary),
        text: f("summary", tr(profile.summary, lang)),
      });
      continue;
    }
    const entries = includedEntries(section, profile);
    if (kind === "skills") {
      const lines = entries.map((entry): SkillLineView => {
        const block = `skills:${entry.id}`;
        if (entry.id === LANGUAGES)
          return {
            id: entry.id,
            block,
            label: f(`skills:${LANGUAGES}:name`, labels.languages),
            value: f(
              `skills:${LANGUAGES}:items`,
              profile.languages
                .map((l) => `${tr(l.name, lang)} – ${tr(l.level, lang)}`)
                .join(labels.listSeparator),
            ),
          };
        const group = profile.skills.find((s) => s.id === entry.id);
        return {
          id: entry.id,
          block,
          label: f(`skills:${entry.id}:name`, tr(group?.name, lang)),
          value: f(
            `skills:${entry.id}:items`,
            (group?.items ?? []).map((item) => tr(item, lang)).join(", "),
          ),
        };
      });
      const withLanguages = entries.some((e) => e.id === LANGUAGES);
      sections.push({
        kind,
        title: f(
          "title:skills",
          withLanguages ? labels.sections.skills : labels.skillsOnly,
        ),
        lines,
      });
      continue;
    }

    const views = entries.map((entry): EntryView => {
      const id = entry.id;
      const key = (name: string) => `${kind}:${id}:${name}`;
      const hide = new Set<EntryLine>(entry.hide ?? []);
      const source = profileEntry(kind, id, profile);
      const bullets = includedBullets(doc, kind, entry, profile).map(
        (bulletId): BulletView => {
          const highlight = highlightsOf(source).find((h) => h.id === bulletId);
          return {
            id: bulletId,
            local: isLocal(bulletId),
            text: f(bulletKey(kind, id, bulletId), tr(highlight?.text, lang)),
          };
        },
      );
      const optional = (name: EntryLine, base: string | undefined) =>
        hide.has(name) || !base ? undefined : f(key(name), base);
      const view: EntryView = {
        id,
        block: `${kind}:${id}`,
        title: f(key("title"), ""),
        bullets,
      };
      if (kind === "experience") {
        const e = source as Experience;
        view.title = f(key("role"), tr(e.role, lang));
        view.subtitle = f(key("organization"), tr(e.organization, lang));
        view.subtitleUrl = e.url;
        view.period = hide.has("period") ? undefined : period(e.period);
        view.place = hide.has("place") ? undefined : place(e.location);
        view.tech = optional("tech", e.tech?.join(", "));
        view.summary = optional("summary", tr(e.summary, lang));
      } else if (kind === "projects") {
        const p = source as Project;
        view.title = f(key("name"), tr(p.name, lang));
        view.titleUrl = p.demo ?? p.repository;
        view.note = f(key("context"), tr(p.context, lang));
        view.period = hide.has("period") ? undefined : period(p.period);
        view.tech = optional("tech", p.tech.join(", "));
        view.summary = optional("summary", tr(p.summary, lang));
      } else {
        const e = source as Education;
        view.title = f(key("degree"), tr(e.degree, lang));
        view.subtitle = f(key("school"), e.school);
        view.subtitleUrl = e.url;
        view.period = hide.has("period") ? undefined : period(e.period);
        view.place = hide.has("place") ? undefined : place(e.location);
        view.summary = optional("summary", tr(e.summary, lang));
      }
      return view;
    });
    sections.push({
      kind,
      title: f(`title:${kind}`, labels.sections[kind]),
      entries: views,
    });
  }

  return {
    lang,
    header: headerOf(
      profile,
      lang,
      f("headline", tr(profile.headline, lang)),
      doc.showPhone && !doc.isPublic ? phone : "",
    ),
    sections,
  };
}

// ── Outline (the editor's left panel) ────────────────────────────────────────

export interface OutlineBullet {
  id: string;
  label: string;
  included: boolean;
  local: boolean;
  adapted: boolean;
}

export interface OutlineEntry {
  id: string;
  label: string;
  sub: string;
  included: boolean;
  bullets: OutlineBullet[];
  lines: { line: EntryLine; label: string; hidden: boolean }[];
}

export interface OutlineSection {
  kind: SectionKind;
  on: boolean;
  entries: OutlineEntry[];
}

const lineNames: Record<EntryLine, string> = {
  tech: "Technologies",
  summary: "Description",
  period: "Dates",
  place: "Lieu",
};

export function outline(
  doc: CvDoc,
  profile: Profile,
  lang: Lang,
): OutlineSection[] {
  return normalizeSections(doc.sections).map((section) => {
    const kind = section.kind;
    const included = includedEntries(section, profile);
    const others = availableIds(kind, profile).filter(
      (id) => !included.some((e) => e.id === id),
    );
    const describe = (cvEntry: CvEntry, isIncluded: boolean): OutlineEntry => {
      const id = cvEntry.id;
      const source = profileEntry(kind, id, profile);
      let label = "";
      let sub = "";
      const lines: EntryLine[] = [];
      if (id === LANGUAGES) label = docLabels[lang].languages;
      else if (kind === "experience") {
        const e = source as Experience;
        label = tr(e.role, lang);
        sub = tr(e.organization, lang);
        if (e.tech?.length) lines.push("tech");
        if (e.summary) lines.push("summary");
        lines.push("period", "place");
      } else if (kind === "projects") {
        const p = source as Project;
        label = tr(p.name, lang);
        sub = tr(p.context, lang);
        lines.push(
          "tech",
          "summary",
          ...(p.period ? (["period"] as const) : []),
        );
      } else if (kind === "education") {
        const e = source as Education;
        label = tr(e.degree, lang);
        sub = e.school;
        if (e.summary) lines.push("summary");
        lines.push("period", "place");
      } else if (kind === "skills") {
        label = tr((source as SkillGroup).name, lang);
      }
      const highlights = highlightsOf(source);
      const chosen = isIncluded
        ? includedBullets(doc, kind, cvEntry, profile)
        : highlights.map((h) => h.id);
      const bullets: OutlineBullet[] = chosen.map((bulletId) => {
        const key = bulletKey(kind, id, bulletId);
        const base = tr(highlights.find((h) => h.id === bulletId)?.text, lang);
        const own = doc.text[key]?.[lang];
        return {
          id: bulletId,
          label: own ?? base,
          included: isIncluded,
          local: isLocal(bulletId),
          adapted: own !== undefined && own !== base && !isLocal(bulletId),
        };
      });
      if (isIncluded)
        for (const h of highlights)
          if (!chosen.includes(h.id))
            bullets.push({
              id: h.id,
              label:
                doc.text[bulletKey(kind, id, h.id)]?.[lang] ?? tr(h.text, lang),
              included: false,
              local: false,
              adapted: false,
            });
      const hidden = new Set(cvEntry.hide ?? []);
      return {
        id,
        label,
        sub,
        included: isIncluded,
        bullets,
        lines: lines.map((line) => ({
          line,
          label: lineNames[line],
          hidden: hidden.has(line),
        })),
      };
    };
    return {
      kind,
      on: section.on,
      entries: [
        ...included.map((e) => describe(e, true)),
        ...others.map((id) => describe({ id }, false)),
      ],
    };
  });
}

// ── Edits ────────────────────────────────────────────────────────────────────

export const allSections: SectionKind[] = [
  "summary",
  "experience",
  "projects",
  "education",
  "skills",
];

/** Every section exactly once, in the CV's order, new ones switched off. */
export function normalizeSections(sections: CvSection[]): CvSection[] {
  const known = sections.filter(
    (s, i) =>
      allSections.includes(s.kind) &&
      sections.findIndex((t) => t.kind === s.kind) === i,
  );
  const missing = allSections
    .filter((kind) => !known.some((s) => s.kind === kind))
    .map((kind): CvSection => ({ kind, on: false }));
  return [...known, ...missing];
}

export function defaultSections(): CvSection[] {
  return [
    { kind: "summary", on: false },
    { kind: "experience", on: true },
    { kind: "projects", on: true },
    { kind: "education", on: true },
    { kind: "skills", on: true },
  ];
}

function updateSection(
  doc: CvDoc,
  kind: SectionKind,
  change: (section: CvSection) => CvSection,
): CvDoc {
  return {
    ...doc,
    sections: normalizeSections(doc.sections).map((s) =>
      s.kind === kind ? change(s) : s,
    ),
  };
}

function materialize(section: CvSection, profile: Profile): CvEntry[] {
  return includedEntries(section, profile);
}

export const cvEdit = {
  toggleSection(doc: CvDoc, kind: SectionKind): CvDoc {
    return updateSection(doc, kind, (s) => ({ ...s, on: !s.on }));
  },
  moveSection(doc: CvDoc, from: number, to: number): CvDoc {
    return {
      ...doc,
      sections: move(normalizeSections(doc.sections), from, to),
    };
  },
  toggleEntry(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    profile: Profile,
  ): CvDoc {
    return updateSection(doc, kind, (s) => {
      const entries = materialize(s, profile);
      const has = entries.some((e) => e.id === id);
      return {
        ...s,
        on: has ? s.on : true,
        entries: has
          ? entries.filter((e) => e.id !== id)
          : [...entries, { id }],
      };
    });
  },
  moveEntry(
    doc: CvDoc,
    kind: SectionKind,
    from: number,
    to: number,
    profile: Profile,
  ): CvDoc {
    return updateSection(doc, kind, (s) => ({
      ...s,
      entries: move(materialize(s, profile), from, to),
    }));
  },
  updateEntry(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    profile: Profile,
    change: (entry: CvEntry, bullets: string[]) => CvEntry,
  ): CvDoc {
    return updateSection(doc, kind, (s) => ({
      ...s,
      entries: materialize(s, profile).map((e) =>
        e.id === id ? change(e, includedBullets(doc, kind, e, profile)) : e,
      ),
    }));
  },
  toggleBullet(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    bulletId: string,
    profile: Profile,
  ): CvDoc {
    return cvEdit.updateEntry(doc, kind, id, profile, (e, bullets) => ({
      ...e,
      bullets: bullets.includes(bulletId)
        ? bullets.filter((b) => b !== bulletId)
        : [...bullets, bulletId],
    }));
  },
  moveBullet(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    from: number,
    to: number,
    profile: Profile,
  ): CvDoc {
    return cvEdit.updateEntry(doc, kind, id, profile, (e, bullets) => ({
      ...e,
      bullets: move(bullets, from, to),
    }));
  },
  /** Add a bullet that exists only in this CV, after `afterId` (or at the end). */
  addBullet(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    profile: Profile,
    lang: Lang,
    newBulletId: string,
    afterId?: string,
    text = "",
  ): CvDoc {
    const next = cvEdit.updateEntry(doc, kind, id, profile, (e, bullets) => {
      const at = afterId ? bullets.indexOf(afterId) + 1 : bullets.length;
      const copy = [...bullets];
      copy.splice(at > 0 ? at : bullets.length, 0, newBulletId);
      return { ...e, bullets: copy };
    });
    return {
      ...next,
      text: {
        ...next.text,
        [bulletKey(kind, id, newBulletId)]: { [lang]: text },
      },
    };
  },
  removeBullet(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    bulletId: string,
    profile: Profile,
  ): CvDoc {
    const next = cvEdit.updateEntry(doc, kind, id, profile, (e, bullets) => ({
      ...e,
      bullets: bullets.filter((b) => b !== bulletId),
    }));
    if (!isLocal(bulletId)) return next;
    const text = { ...next.text };
    delete text[bulletKey(kind, id, bulletId)];
    return { ...next, text };
  },
  toggleLine(
    doc: CvDoc,
    kind: SectionKind,
    id: string,
    line: EntryLine,
    profile: Profile,
  ): CvDoc {
    return cvEdit.updateEntry(doc, kind, id, profile, (e) => {
      const hide = new Set(e.hide ?? []);
      if (hide.has(line)) hide.delete(line);
      else hide.add(line);
      return { ...e, hide: [...hide] };
    });
  },
  /** Set a text for one language; the profile's own text removes the override. */
  setText(
    doc: CvDoc,
    key: string,
    lang: Lang,
    value: string,
    base: string,
    local: boolean,
  ): CvDoc {
    const current = { ...(doc.text[key] ?? {}) };
    if (value === base && !local) delete current[lang];
    else current[lang] = value;
    const text = { ...doc.text };
    if (Object.keys(current).length === 0) delete text[key];
    else text[key] = current;
    return { ...doc, text };
  },
  resetText(doc: CvDoc, key: string, lang: Lang): CvDoc {
    const current = { ...(doc.text[key] ?? {}) };
    delete current[lang];
    const text = { ...doc.text };
    if (Object.keys(current).length === 0) delete text[key];
    else text[key] = current;
    return { ...doc, text };
  },
};

/** Every editable text of a resolved CV, by key (for the editor's toolbar). */
export function fieldByKey(view: CvView, key: string): Field | undefined {
  if (view.header.headline.key === key) return view.header.headline;
  for (const section of view.sections) {
    if (section.title.key === key) return section.title;
    if (section.kind === "summary" && section.text.key === key)
      return section.text;
    if (section.kind === "skills")
      for (const line of section.lines)
        for (const f of [line.label, line.value]) if (f.key === key) return f;
    if ("entries" in section)
      for (const entry of section.entries) {
        const fields = [
          entry.title,
          entry.note,
          entry.subtitle,
          entry.tech,
          entry.summary,
          ...entry.bullets.map((b) => b.text),
        ];
        for (const f of fields) if (f?.key === key) return f;
      }
  }
  return undefined;
}

export function move<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}
