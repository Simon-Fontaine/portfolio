/**
 * The profile file shared with the website (`src/content/profile.json`).
 * The hub is its only editor: it checks the profile before writing it, so the
 * website build never meets a broken file.
 */
import { readFileSync } from "node:fs";
import type { Profile } from "@/content/types";
import { profileFile } from "./paths";
import { writeJson } from "./store";

export function readProfile(): Profile {
  return JSON.parse(readFileSync(profileFile, "utf8")) as Profile;
}

const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

/** `{ fr: "x", en: "x" }` becomes `"x"`: same text in both languages. */
function simplify<T>(value: T): T {
  if (Array.isArray(value)) return value.map(simplify) as T;
  if (value && typeof value === "object") {
    const keys = Object.keys(value);
    const record = value as Record<string, unknown>;
    if (
      keys.length === 2 &&
      keys.includes("fr") &&
      keys.includes("en") &&
      typeof record.fr === "string" &&
      record.fr === record.en
    )
      return record.fr as T;
    return Object.fromEntries(
      Object.entries(record)
        .filter(([, item]) => item !== undefined && item !== "")
        .map(([key, item]) => [key, simplify(item)]),
    ) as T;
  }
  return value;
}

/** Problems that would break the website or a CV, as "where: what". */
export function checkProfile(p: Profile): string[] {
  const errors: string[] = [];
  const text = (value: unknown, where: string) => {
    if (typeof value === "string") {
      if (!value.trim()) errors.push(`${where} : vide`);
    } else if (value && typeof value === "object") {
      const v = value as Record<string, unknown>;
      if (typeof v.fr !== "string" || !v.fr.trim())
        errors.push(`${where} : français manquant`);
      if (typeof v.en !== "string" || !v.en.trim())
        errors.push(`${where} : anglais manquant`);
    } else errors.push(`${where} : vide`);
  };
  const url = (value: unknown, where: string) => {
    if (value === undefined || value === "") return;
    try {
      if (new URL(String(value)).protocol !== "https:") throw new Error();
    } catch {
      errors.push(`${where} : adresse https:// attendue`);
    }
  };
  const period = (
    value: Profile["experience"][number]["period"] | undefined,
    where: string,
    required = true,
  ) => {
    if (!value) {
      if (required) errors.push(`${where} : date de début manquante`);
      return;
    }
    if (!DATE.test(value.start ?? "")) errors.push(`${where} : début invalide`);
    if (value.end && value.end !== "present" && !DATE.test(value.end))
      errors.push(`${where} : fin invalide`);
  };
  const place = (value: Profile["location"] | undefined, where: string) => {
    if (!value?.city?.trim()) errors.push(`${where} : ville manquante`);
    text(value?.country, `${where} (pays)`);
  };

  if (!p.name?.trim()) errors.push("Nom : vide");
  text(p.headline, "Titre");
  text(p.summary, "Présentation");
  text(p.about, "À propos");
  text(p.availability, "Disponibilité");
  place(p.location, "Lieu");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email ?? ""))
    errors.push("E-mail : adresse invalide");
  url(p.website, "Site web");
  if (!p.website) errors.push("Site web : vide");
  for (const link of p.social ?? []) url(link.url, link.label || "Lien");

  p.experience.forEach((e, i) => {
    const where = `Expérience ${i + 1}`;
    text(e.role, `${where}, poste`);
    text(e.organization, `${where}, organisation`);
    url(e.url, `${where}, lien`);
    period(e.period, where);
    place(e.location, where);
    e.highlights?.forEach((h, j) => {
      text(h.text, `${where}, point ${j + 1}`);
    });
  });
  p.projects.forEach((e, i) => {
    const where = `Projet ${i + 1}`;
    text(e.name, `${where}, nom`);
    text(e.context, `${where}, contexte`);
    text(e.summary, `${where}, résumé`);
    url(e.repository, `${where}, dépôt`);
    url(e.demo, `${where}, démo`);
    period(e.period, where, false);
    e.highlights?.forEach((h, j) => {
      text(h.text, `${where}, point ${j + 1}`);
    });
  });
  p.education.forEach((e, i) => {
    const where = `Formation ${i + 1}`;
    text(e.degree, `${where}, diplôme`);
    if (!e.school?.trim()) errors.push(`${where}, école : vide`);
    url(e.url, `${where}, lien`);
    period(e.period, where);
    place(e.location, where);
  });
  p.skills.forEach((s, i) => {
    text(s.name, `Compétences ${i + 1}, nom`);
    if (!s.items.length) errors.push(`Compétences ${i + 1} : aucun élément`);
    s.items.forEach((item, j) => {
      text(item, `Compétences ${i + 1}, élément ${j + 1}`);
    });
  });
  p.languages.forEach((l, i) => {
    text(l.name, `Langue ${i + 1}`);
    text(l.level, `Langue ${i + 1}, niveau`);
  });
  return errors;
}

export function writeProfile(profile: Profile): string[] {
  const clean = simplify(profile);
  const errors = checkProfile(clean);
  if (errors.length === 0) writeJson(profileFile, clean);
  return errors;
}

/** Put adapted wordings back into the profile (headline, summary, bullets…). */
export function adoptInProfile(
  items: { key: string; lang: "fr" | "en"; text: string }[],
) {
  const profile = readProfile();
  const set = (current: unknown, lang: "fr" | "en", text: string) => {
    const fr =
      typeof current === "string"
        ? current
        : ((current as { fr?: string })?.fr ?? "");
    const en =
      typeof current === "string"
        ? current
        : ((current as { en?: string })?.en ?? "");
    return { fr: lang === "fr" ? text : fr, en: lang === "en" ? text : en };
  };
  for (const item of items) {
    if (item.key === "headline")
      profile.headline = set(profile.headline, item.lang, item.text);
    else if (item.key === "summary")
      profile.summary = set(profile.summary, item.lang, item.text);
    else {
      const [kind, id, field, bullet] = item.key.split(":");
      const list =
        kind === "experience"
          ? profile.experience
          : kind === "projects"
            ? profile.projects
            : kind === "education"
              ? profile.education
              : [];
      const entry = (
        list as {
          id: string;
          summary?: unknown;
          highlights?: { id: string; text: unknown }[];
        }[]
      ).find((e) => e.id === id);
      if (!entry) continue;
      if (field === "summary")
        entry.summary = set(entry.summary, item.lang, item.text);
      if (field === "b") {
        const h = entry.highlights?.find((x) => x.id === bullet);
        if (h) h.text = set(h.text, item.lang, item.text);
      }
    }
  }
  return writeProfile(profile);
}
