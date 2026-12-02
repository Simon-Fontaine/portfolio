/** Words of the interface for the model's values, and their colours. */
import type { Tone } from "~/components/ui";
import type {
  ActivityKind,
  ApplicationKind,
  EventKind,
  ShownStatus,
  Status,
} from "./types";

export const statusInfo: Record<
  ShownStatus,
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
    hint: "Pas de réponse dans le délai fixé dans Réglages",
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
  agency: { label: "Agence d'intérim", short: "Intérim" },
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
    placeholder: "Accusé de réception par e-mail",
  },
  reply: {
    label: "Réponse",
    tone: "blue",
    placeholder: "Pas de poste pour l'instant, rappel en janvier",
  },
  invitation: {
    label: "Invitation",
    tone: "violet",
    placeholder: "Invitation à un entretien RH",
    status: "in_process",
  },
  interview: {
    label: "Entretien",
    tone: "violet",
    placeholder: "Entretien RH en visio, 30 min",
    status: "in_process",
    scheduled: true,
  },
  test: {
    label: "Test",
    tone: "violet",
    placeholder: "Test technique en ligne réussi",
    status: "in_process",
    scheduled: true,
  },
  followup: {
    label: "Relance",
    tone: "grey",
    placeholder: "Relance par e-mail",
  },
  message: {
    label: "Échange",
    tone: "grey",
    placeholder: "Disponibilités envoyées pour l'entretien",
  },
  rejection: {
    label: "Refus",
    tone: "red",
    placeholder: "Refus après l'entretien final",
    status: "rejected",
  },
  offer: {
    label: "Offre d'emploi",
    tone: "green",
    placeholder: "Offre reçue : CDI, début en janvier",
    status: "offer",
  },
  undelivered: {
    label: "Non remise",
    tone: "red",
    placeholder: "E-mail non remis",
    status: "undelivered",
  },
  note: {
    label: "Note",
    tone: "grey",
    placeholder: "Candidature toujours active sur le portail",
  },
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

/** The ways an application is sent: a fixed list, chosen in a menu. */
export const channels = [
  "Site de l'entreprise",
  "Site de l'agence",
  "Portail carrières",
  "Indeed",
  "LinkedIn",
  "Guide Social",
  "Le Forem",
  "E-mail",
  "Agence d'intérim",
  "Sur place",
  "Autre",
];
