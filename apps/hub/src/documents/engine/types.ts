import type { Locale, Localize, Profile } from "@portfolio/content";

/** The master profile (or a CV resolved from it) for one language. */
export type LocalizedProfile = Localize<Profile>;

/** Details that never belong in the repository: they live in `.env.local`. */
export interface PrivateDetails {
  phone?: string;
}

/** A cover letter, as printed. */
export interface Letter {
  /** Output file name, without extension. */
  name: string;
  lang: Locale;
  /** Id of the CV variant whose headline is shown in the letter's header. */
  cv?: string;
  /** Leave out for an open application sent to no company in particular. */
  company?: string;
  /** Person or department addressed (optional). */
  contact?: string;
  role?: string;
  /** Extra address lines under the company. */
  address: string[];
  /** ISO date, `YYYY-MM-DD`. */
  date: string;
  /** Place written before the date. Defaults to the profile's city. */
  place?: string;
  subject?: string;
  greeting?: string;
  closing?: string;
  /** Paragraphs of the body (inline Markdown: **bold**, *italic*, [link](url)). */
  paragraphs: string[];
}
