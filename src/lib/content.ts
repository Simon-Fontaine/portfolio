/**
 * The two content files, typed. Both are validated before every build
 * (scripts/check-content.ts).
 */
import profileData from "../content/profile.json";
import siteData from "../content/site.json";
import { say } from "../cv/text.ts";
import type { Locale } from "./i18n.ts";
import type { Entry, Profile, SkillGroup, Site } from "./schema.ts";

export const profile = profileData as Profile;
export const site = siteData as Site;

export function entries(id: "experience" | "projects" | "education"): Entry[] {
  const section = profile.sections.find((s) => s.id === id);
  return section?.kind === "entries" ? section.entries : [];
}

/** "Junior Software Developer | Web, data and systems" → role and field. */
export function headline(locale: Locale) {
  const [role, field] = say(profile.headline, locale).split("|");
  return { role: role.trim(), field: field?.trim() };
}

export function skillGroups(): SkillGroup[] {
  const section = profile.sections.find((s) => s.id === "skills");
  return section?.kind === "skills" ? section.groups : [];
}
