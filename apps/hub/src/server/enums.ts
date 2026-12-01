/** Fixed lists used by the schema, validation and the interface (browser-safe). */

export const APPLICATION_KINDS = [
  "offer",
  "spontaneous",
  "agency",
  "inbound",
] as const;
export type ApplicationKind = (typeof APPLICATION_KINDS)[number];

export const APPLICATION_STATUSES = [
  "draft",
  "sent",
  "in_progress",
  "on_hold",
  "offer",
  "accepted",
  "rejected",
  "declined",
  "withdrawn",
  "no_response",
  "undelivered",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Statuses that still need something from me or from the employer. */
export const OPEN_STATUSES: readonly ApplicationStatus[] = [
  "sent",
  "in_progress",
  "on_hold",
  "offer",
];

/** How the application reached the employer: a fixed list, printed in the Forem report. */
export const CHANNELS = [
  "Site de l'entreprise",
  "Site de l'agence",
  "Indeed",
  "LinkedIn",
  "Le Forem",
  "Guide Social",
  "Autre site d'emploi",
  "E-mail",
  "Téléphone",
  "En personne",
  "Autre",
] as const;
export type Channel = (typeof CHANNELS)[number];

export const EVENT_KINDS = [
  "acknowledged",
  "reply",
  "invitation",
  "test",
  "interview",
  "followup",
  "message",
  "offer",
  "rejection",
  "withdrawal",
  "undelivered",
  "note",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const ACTIVITY_KINDS = [
  "forem",
  "session",
  "training",
  "test",
  "contact",
  "other",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const DOCUMENT_KINDS = ["cv", "letter"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const FILE_ROLES = ["sent", "proof"] as const;
export type FileRole = (typeof FILE_ROLES)[number];

export const FILE_KINDS = ["cv", "letter", "other"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/**
 * `original`: the exact file that was sent, from a trusted source (frozen by
 * the hub when marking as sent, or uploaded and confirmed by me).
 * `reconstructed`: rebuilt later; may differ from what was sent.
 * `missing`: known to have been sent, bytes not archived.
 */
export const PROVENANCES = ["original", "reconstructed", "missing"] as const;
export type Provenance = (typeof PROVENANCES)[number];

export const LANGUAGES = ["fr", "en"] as const;
export type Language = (typeof LANGUAGES)[number];
