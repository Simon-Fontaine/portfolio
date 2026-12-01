/** Content of hub documents (browser-safe: shared by editors and server). */
import type { CvSpec } from "@portfolio/content";

/** A CV tailored to one application: a copy of a variant's spec, then edited. */
export interface CvDocumentContent {
  /** The git-tracked variant it started from (for the "what changed" diff). */
  baseVariant: string;
  spec: CvSpec;
}

/** A structured cover letter. */
export interface LetterContent {
  /** CV variant whose headline is printed in the letter header. */
  cv?: string;
  /** Recipient: person or department, company, address lines. */
  contact?: string;
  company?: string;
  address: string[];
  /** Place written before the date (defaults to the profile's city). */
  place?: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** Position, used for the default subject. */
  role?: string;
  subject?: string;
  greeting?: string;
  paragraphs: string[];
  closing?: string;
}

export function parseCvContent(raw: string): CvDocumentContent {
  const parsed = JSON.parse(raw) as Partial<CvDocumentContent>;
  return {
    baseVariant: parsed.baseVariant ?? "generic",
    spec: parsed.spec ?? { sections: [] },
  };
}

export function parseLetterContent(raw: string): LetterContent {
  const parsed = JSON.parse(raw) as Partial<LetterContent>;
  return {
    ...parsed,
    address: Array.isArray(parsed.address) ? parsed.address : [],
    paragraphs: Array.isArray(parsed.paragraphs) ? parsed.paragraphs : [],
    date: parsed.date ?? new Date().toISOString().slice(0, 10),
  };
}
