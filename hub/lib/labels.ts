/** Fixed words printed on CVs and letters, per language. */
import type { Lang, SectionKind } from "./types";

// French typography: a non-breaking space before ":" and ";".
const NBSP = " ";

export const docLabels = {
  fr: {
    sections: {
      summary: "Profil",
      experience: "Expérience professionnelle",
      projects: "Projets",
      education: "Formation",
      skills: "Compétences et langues",
    } satisfies Record<SectionKind, string>,
    skillsOnly: "Compétences",
    languages: "Langues",
    present: "Aujourd'hui",
    colon: `${NBSP}: `,
    listSeparator: `${NBSP}; `,
    portfolio: "Portfolio",
    subject: "Objet",
    greeting: "Madame, Monsieur,",
    closing: "Bien à vous,",
    placeDate: (place: string, date: string) =>
      place ? `${place}, le ${date}` : `Le ${date}`,
  },
  en: {
    sections: {
      summary: "Profile",
      experience: "Work Experience",
      projects: "Projects",
      education: "Education",
      skills: "Skills and Languages",
    } satisfies Record<SectionKind, string>,
    skillsOnly: "Skills",
    languages: "Languages",
    present: "Present",
    colon: ": ",
    listSeparator: "; ",
    portfolio: "Portfolio",
    subject: "Subject",
    greeting: "Dear Sir or Madam,",
    closing: "Kind regards,",
    placeDate: (place: string, date: string) =>
      place ? `${place}, ${date}` : date,
  },
} satisfies Record<Lang, unknown>;

export type DocLabels = (typeof docLabels)[Lang];

/** Names of the sections in the interface (always French). */
export const sectionNames: Record<SectionKind, string> = {
  summary: "Profil",
  experience: "Expérience",
  projects: "Projets",
  education: "Formation",
  skills: "Compétences et langues",
};
