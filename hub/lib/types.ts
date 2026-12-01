/**
 * The hub's data model. Everything private lives in one JSON file
 * (`Documents/Carnet/carnet.json`), described by `Store`. The profile is not
 * here: it is `src/content/profile.json`, shared with the website.
 *
 * Dates are strings with a precision: "2026-11-12", "2026-11" (a month) or
 * "2026" (a year), optionally prefixed with "~" for "about" (see dates.ts).
 */
import type { Profile } from "@/content/types";

export type Lang = "fr" | "en";
export const langs: Lang[] = ["fr", "en"];

// ── Applications ─────────────────────────────────────────────────────────────

export const applicationKinds = ["offer", "spontaneous", "agency"] as const;
export type ApplicationKind = (typeof applicationKinds)[number];

export const statuses = [
  "preparing",
  "sent",
  "in_process",
  "on_hold",
  "offer",
  "rejected",
  "no_response",
  "withdrawn",
  "undelivered",
] as const;
export type Status = (typeof statuses)[number];

/** Statuses where something may still happen. */
export const openStatuses: Status[] = [
  "preparing",
  "sent",
  "in_process",
  "on_hold",
  "offer",
];

export const eventKinds = [
  "acknowledged",
  "reply",
  "invitation",
  "interview",
  "test",
  "followup",
  "message",
  "rejection",
  "offer",
  "undelivered",
  "note",
] as const;
export type EventKind = (typeof eventKinds)[number];

export interface AppEvent {
  id: string;
  date: string;
  /** "13:30", or "" */
  time: string;
  place: string;
  kind: EventKind;
  /** One short sentence: the fact. */
  note: string;
}

export interface NextStep {
  date: string;
  note: string;
}

export interface Application {
  id: string;
  company: string;
  position: string;
  location: string;
  contact: string;
  kind: ApplicationKind;
  channel: string;
  lang: Lang;
  offerUrl: string;
  reference: string;
  offerText: string;
  status: Status;
  /** Date sent; empty while preparing. */
  appliedOn: string;
  next: NextStep | null;
  /** Private, never printed. */
  notes: string;
  events: AppEvent[];
  createdAt: string;
  updatedAt: string;
}

// ── Activities ───────────────────────────────────────────────────────────────

export const activityKinds = [
  "appointment",
  "session",
  "test",
  "training",
  "contact",
  "event",
  "admin",
  "other",
] as const;
export type ActivityKind = (typeof activityKinds)[number];

/** Kinds where an outcome is expected once the date has passed. */
export const outcomeExpected: ActivityKind[] = [
  "appointment",
  "session",
  "test",
  "contact",
];

export interface Activity {
  id: string;
  date: string;
  time: string;
  place: string;
  kind: ActivityKind;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
  createdAt: string;
  updatedAt: string;
}

// ── Documents ────────────────────────────────────────────────────────────────

export const sectionKinds = [
  "summary",
  "experience",
  "projects",
  "education",
  "skills",
] as const;
export type SectionKind = (typeof sectionKinds)[number];

/** Lines of an entry that can be hidden in one CV. */
export type EntryLine = "tech" | "summary" | "place" | "period";

export interface CvEntry {
  /** Id of the profile entry (or "languages" in the skills section). */
  id: string;
  /** Included bullet ids, in order. Absent = every bullet of the profile. */
  bullets?: string[];
  hide?: EntryLine[];
}

export interface CvSection {
  kind: SectionKind;
  on: boolean;
  /** Included entries, in order. Absent = every entry of the profile. */
  entries?: CvEntry[];
}

/** A text adapted for one document, per language. */
export type TextOverride = Partial<Record<Lang, string>>;

interface DocBase {
  id: string;
  title: string;
  lang: Lang;
  applicationId: string | null;
  showPhone: boolean;
  /** Set once the document was sent: it is then read-only. */
  sentAt: string;
  /** Copy of the profile when it was sent, so it renders the same forever. */
  frozenProfile: Profile | null;
  /** Last PDF downloaded from the editor, reused when sending if unchanged. */
  lastExport: { sha: string; hash: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CvDoc extends DocBase {
  kind: "cv";
  /** The CV published on the portfolio (only one). */
  isPublic: boolean;
  sections: CvSection[];
  /** Adapted texts, by field key (see cv.ts). Also holds CV-only bullets. */
  text: Record<string, TextOverride>;
}

export interface Paragraph {
  id: string;
  text: string;
}

export interface LetterDoc extends DocBase {
  kind: "letter";
  /** Header headline, when it differs from the profile's. */
  headline: TextOverride;
  /** Lines separated by "\n". */
  recipient: string;
  place: string;
  date: string;
  subject: string;
  greeting: string;
  paragraphs: Paragraph[];
  closing: string;
  signature: string;
}

export type Doc = CvDoc | LetterDoc;

// ── Files ────────────────────────────────────────────────────────────────────

export const provenances = ["original", "reconstructed", "missing"] as const;
export type Provenance = (typeof provenances)[number];

export interface FileRecord {
  id: string;
  applicationId: string | null;
  activityId: string | null;
  documentId: string | null;
  /** "sent" with an application; "evidence" is a proof (confirmation, e-mail). */
  role: "sent" | "evidence" | "library";
  /** What it is: "CV", "Lettre de motivation", "Évaluation de stage 3D-Side". */
  label: string;
  /** File name as sent, e.g. "Simon_Fontaine_CV_FR.pdf"; "" when missing. */
  name: string;
  /** SHA-256 of the content (the stored file is fichiers/<sha><ext>). */
  sha: string;
  size: number;
  mime: string;
  provenance: Provenance;
  note: string;
  date: string;
  createdAt: string;
}

// ── Settings and store ───────────────────────────────────────────────────────

export interface Settings {
  /** Private, printed on the CVs and letters made here, never on public CVs. */
  phone: string;
  /** Date of registration with the Forem (start of the default report period). */
  foremSince: string;
  /** Second line of the report, e.g. "Bachelier en informatique (EPHEC, 2026)". */
  reportSubtitle: string;
  /** An application without news for this many days is shown as quiet. */
  staleDays: number;
  /** Optional second folder that receives a copy of each daily backup. */
  backupMirror: string;
  /** Hash of the inputs of the public CV PDFs when they were last written. */
  publicCvHash: string;
}

export interface Store {
  version: 1;
  settings: Settings;
  applications: Application[];
  activities: Activity[];
  documents: Doc[];
  files: FileRecord[];
}

export const defaultSettings: Settings = {
  phone: "",
  foremSince: "",
  reportSubtitle: "",
  staleDays: 14,
  backupMirror: "",
  publicCvHash: "",
};
