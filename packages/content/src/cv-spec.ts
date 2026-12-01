/**
 * A CV is a recipe over the master profile: which sections, which entries and
 * bullets, in which order, and which wording is changed. The same shape is used
 * for the git-tracked variants (`data/cv-variants.json`) and for the CVs
 * tailored to one application (stored in the hub database).
 *
 * Browser-safe: the hub editor resolves CVs live, in the page.
 */
import type { Localized, Text } from "./i18n/localize";
import type { Highlight, Profile } from "./types";

export const CV_SECTIONS = [
  "experience",
  "projects",
  "education",
  "skills",
] as const;
export type CvSectionId = (typeof CV_SECTIONS)[number];

export interface CvBullet {
  /** A master bullet id, or a new id for a bullet that exists only in this CV. */
  id: string;
  /** Wording for this CV (required for a bullet that is not in the master). */
  text?: Localized;
}

export interface CvEntry {
  /** Id of an experience, project, education entry or skill group. */
  id: string;
  /** Absent: the master summary. `null`: no summary. Text: reworded. */
  summary?: Localized | null;
  /** Absent: the master bullets, in master order. */
  bullets?: CvBullet[];
  /** Skill groups only: replaces the items. */
  items?: Text[];
}

export interface CvSection {
  id: CvSectionId;
  /** In display order. Entries not listed are left out. */
  entries: CvEntry[];
}

export interface CvSpec {
  /** Absent: the master headline. */
  headline?: Localized;
  /** In display order. Sections not listed are left out. */
  sections: CvSection[];
}

export interface CvVariant extends CvSpec {
  /** Stable slug, e.g. "cybersecurity". */
  id: string;
  /** Name shown in the hub, e.g. "Cybersécurité". */
  name: string;
  /** PDF base name, without language suffix: "Simon_Fontaine_CV". */
  fileName: string;
  /** The one variant published on the website (never with a phone number). */
  publish: boolean;
}

export interface ResolvedCv {
  profile: Profile;
  sections: CvSectionId[];
}

const masterList = (master: Profile, id: CvSectionId) =>
  master[id] as { id: string }[];

function resolveBullets(
  master: Highlight[] | undefined,
  bullets: CvBullet[] | undefined,
): Highlight[] | undefined {
  if (!bullets) return master;
  return bullets.flatMap((bullet) => {
    const base = master?.find((h) => h.id === bullet.id);
    if (bullet.text) return [{ id: bullet.id, text: bullet.text }];
    return base ? [base] : [];
  });
}

/** Apply a CV spec to the master profile. Unknown ids are skipped (see `cvSpecProblems`). */
export function resolveCv(master: Profile, spec: CvSpec): ResolvedCv {
  const picked = (id: CvSectionId) =>
    spec.sections.find((section) => section.id === id)?.entries ?? [];

  const entries = <T extends { id: string }>(
    list: T[],
    id: CvSectionId,
    apply: (item: T, entry: CvEntry) => T,
  ): T[] =>
    picked(id).flatMap((entry) => {
      const item = list.find((candidate) => candidate.id === entry.id);
      return item ? [apply(item, entry)] : [];
    });

  const withText = <T extends { summary?: Text; highlights?: Highlight[] }>(
    item: T,
    entry: CvEntry,
  ): T => {
    const next = { ...item };
    if (entry.summary === null) delete next.summary;
    else if (entry.summary) next.summary = entry.summary;
    if ("highlights" in item || entry.bullets) {
      const bullets = resolveBullets(item.highlights, entry.bullets);
      if (bullets?.length) next.highlights = bullets;
      else delete next.highlights;
    }
    return next;
  };

  return {
    profile: {
      ...master,
      headline: spec.headline ?? master.headline,
      experience: entries(master.experience, "experience", withText),
      projects: entries(master.projects, "projects", withText),
      education: entries(master.education, "education", withText),
      skills: entries(master.skills, "skills", (group, entry) =>
        entry.items ? { ...group, items: entry.items } : group,
      ),
    },
    sections: spec.sections.map((section) => section.id),
  };
}

/** References to entries or bullets that no longer exist in the master. */
export function cvSpecProblems(master: Profile, spec: CvSpec): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const section of spec.sections) {
    if (seen.has(section.id))
      problems.push(`section \`${section.id}\` is listed twice`);
    seen.add(section.id);
    const list = masterList(master, section.id) as {
      id: string;
      highlights?: Highlight[];
    }[];
    for (const entry of section.entries) {
      const item = list.find((candidate) => candidate.id === entry.id);
      if (!item) {
        problems.push(`${section.id}: unknown entry \`${entry.id}\``);
        continue;
      }
      for (const bullet of entry.bullets ?? [])
        if (!bullet.text && !item.highlights?.some((h) => h.id === bullet.id))
          problems.push(
            `${section.id}.${entry.id}: unknown bullet \`${bullet.id}\``,
          );
    }
  }
  return problems;
}

/** A spec that shows everything in the master, in master order. */
export function fullCvSpec(master: Profile): CvSpec {
  return {
    sections: CV_SECTIONS.map((id) => ({
      id,
      entries: masterList(master, id).map((item) => ({ id: item.id })),
    })),
  };
}

/** Deep copy, so edits never leak into the source spec. */
export function cloneCvSpec<T extends CvSpec>(spec: T): T {
  return structuredClone(spec);
}
