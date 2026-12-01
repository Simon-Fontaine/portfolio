/** French labels for the interface (browser-safe). */
import type {
  ActivityKind,
  ApplicationKind,
  ApplicationStatus,
  EventKind,
  FileKind,
  Provenance,
} from "@/server/enums";

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  draft: "À envoyer",
  sent: "Envoyée",
  in_progress: "En cours",
  on_hold: "En suspens",
  offer: "Offre reçue",
  accepted: "Acceptée",
  rejected: "Refusée",
  declined: "Déclinée",
  withdrawn: "Retirée",
  no_response: "Sans réponse",
  undelivered: "Non transmise",
};

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger";

export const STATUS_TONE: Record<ApplicationStatus, Tone> = {
  draft: "accent",
  sent: "neutral",
  in_progress: "success",
  on_hold: "warning",
  offer: "success",
  accepted: "success",
  rejected: "danger",
  declined: "neutral",
  withdrawn: "neutral",
  no_response: "neutral",
  undelivered: "danger",
};

/** List groups: what still moves, what is over. */
export const STATUS_GROUP: Record<
  ApplicationStatus,
  "draft" | "open" | "closed"
> = {
  draft: "draft",
  sent: "open",
  in_progress: "open",
  on_hold: "open",
  offer: "open",
  accepted: "closed",
  rejected: "closed",
  declined: "closed",
  withdrawn: "closed",
  no_response: "closed",
  undelivered: "closed",
};

export const KIND_LABEL: Record<ApplicationKind, string> = {
  offer: "Réponse à une offre",
  spontaneous: "Candidature spontanée",
  agency: "Via une agence",
  inbound: "Contact entrant",
};

export const EVENT_LABEL: Record<EventKind, string> = {
  acknowledged: "Accusé de réception",
  reply: "Réponse de l'employeur",
  invitation: "Invitation",
  test: "Test",
  interview: "Entretien",
  followup: "Relance",
  message: "Échange",
  offer: "Offre d'emploi",
  rejection: "Refus",
  withdrawal: "Désistement",
  undelivered: "Non remise",
  note: "Note",
};

/** What to write in each event note (placeholders). */
export const EVENT_HINT: Partial<Record<EventKind, string>> = {
  acknowledged: "Rien, ou la forme (e-mail automatique, portail…)",
  reply: "Ce que dit la réponse, en une phrase",
  invitation: "À quoi (test, entretien) et pour quand",
  interview: "Avec qui, format (visio, sur place), durée",
  test: "Type de test, durée",
  followup: "Comment j'ai relancé",
  message: "Ce que j'ai envoyé ou reçu",
  rejection: "Motif s'il est donné",
};

export const ACTIVITY_LABEL: Record<ActivityKind, string> = {
  forem: "Forem",
  session: "Séance d'information",
  training: "Formation",
  test: "Test / évaluation",
  contact: "Contact réseau / recruteur",
  other: "Autre démarche",
};

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  original: "Original envoyé",
  reconstructed: "Reconstitué",
  missing: "Manquant",
};

export const PROVENANCE_TONE: Record<Provenance, Tone> = {
  original: "success",
  reconstructed: "warning",
  missing: "danger",
};

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  cv: "CV",
  letter: "Lettre",
  other: "Autre",
};
