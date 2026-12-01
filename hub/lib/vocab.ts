/** Words of the interface for the model's values, and their colours. */
import type { Tone } from "~/components/ui";
import type {
  ActivityKind,
  ApplicationKind,
  EventKind,
  Provenance,
  Status,
} from "./types";

export const statusInfo: Record<
  Status,
  { label: string; tone: Tone; hint: string }
> = {
  preparing: {
    label: "En préparation",
    tone: "amber",
    hint: "Pas encore envoyée",
  },
  sent: { label: "Envoyée", tone: "blue", hint: "En attente d'une réponse" },
  in_process: {
    label: "En cours",
    tone: "violet",
    hint: "Test ou entretien en cours",
  },
  on_hold: {
    label: "En suspens",
    tone: "amber",
    hint: "À recontacter plus tard",
  },
  offer: {
    label: "Offre reçue",
    tone: "green",
    hint: "Une proposition d'emploi",
  },
  rejected: { label: "Refusée", tone: "red", hint: "Réponse négative" },
  no_response: {
    label: "Sans réponse",
    tone: "grey",
    hint: "Classée sans réponse",
  },
  withdrawn: {
    label: "Abandonnée",
    tone: "grey",
    hint: "Je ne donne pas suite",
  },
  undelivered: {
    label: "Non transmise",
    tone: "red",
    hint: "Erreur technique à l'envoi",
  },
};

export const kindInfo: Record<
  ApplicationKind,
  { label: string; short: string }
> = {
  offer: { label: "Réponse à une offre", short: "Offre" },
  spontaneous: { label: "Candidature spontanée", short: "Spontanée" },
  agency: { label: "Via une agence", short: "Agence" },
};

export const eventInfo: Record<
  EventKind,
  {
    label: string;
    tone: Tone;
    placeholder: string;
    status?: Status;
    scheduled?: boolean;
  }
> = {
  acknowledged: {
    label: "Accusé de réception",
    tone: "grey",
    placeholder: "Par e-mail, sur le portail…",
  },
  reply: {
    label: "Réponse",
    tone: "blue",
    placeholder: "Ce que dit la réponse, en une phrase",
  },
  invitation: {
    label: "Invitation",
    tone: "violet",
    placeholder: "À un test, à un entretien…",
    status: "in_process",
  },
  interview: {
    label: "Entretien",
    tone: "violet",
    placeholder: "Avec qui, combien de temps",
    status: "in_process",
    scheduled: true,
  },
  test: {
    label: "Test",
    tone: "violet",
    placeholder: "Test technique, de logique…",
    status: "in_process",
    scheduled: true,
  },
  followup: {
    label: "Relance",
    tone: "grey",
    placeholder: "Par e-mail, par téléphone…",
  },
  message: {
    label: "Échange",
    tone: "grey",
    placeholder: "Disponibilités envoyées, question posée…",
  },
  rejection: {
    label: "Refus",
    tone: "red",
    placeholder: "La raison donnée, s'il y en a une",
    status: "rejected",
  },
  offer: {
    label: "Offre d'emploi",
    tone: "green",
    placeholder: "Poste, conditions…",
    status: "offer",
  },
  undelivered: {
    label: "Non remise",
    tone: "red",
    placeholder: "Ce qui n'a pas fonctionné",
    status: "undelivered",
  },
  note: { label: "Note", tone: "grey", placeholder: "Le fait, en une phrase" },
};

export const activityInfo: Record<ActivityKind, { label: string; tone: Tone }> =
  {
    appointment: { label: "Rendez-vous", tone: "blue" },
    session: { label: "Séance d'information", tone: "violet" },
    test: { label: "Test ou évaluation", tone: "violet" },
    training: { label: "Formation", tone: "green" },
    contact: { label: "Contact recruteur", tone: "amber" },
    event: { label: "Salon, événement", tone: "amber" },
    admin: { label: "Démarche administrative", tone: "grey" },
    other: { label: "Autre", tone: "grey" },
  };

export const provenanceInfo: Record<
  Provenance,
  { label: string; tone: Tone; hint: string }
> = {
  original: {
    label: "Original",
    tone: "green",
    hint: "Le fichier exact envoyé",
  },
  reconstructed: {
    label: "Reconstitué",
    tone: "amber",
    hint: "Recréé après coup : peut différer du fichier envoyé",
  },
  missing: {
    label: "Manquant",
    tone: "red",
    hint: "Envoyé, mais le fichier n'est pas archivé",
  },
};

/** Channels offered as suggestions (any text is accepted). */
export const channelSuggestions = [
  "Site de l'entreprise",
  "Site de l'agence",
  "Indeed",
  "LinkedIn",
  "Le Forem",
  "Guide Social",
  "Jobat",
  "StepStone",
  "E-mail",
  "Téléphone",
  "Sur place",
  "Salon de l'emploi",
];
