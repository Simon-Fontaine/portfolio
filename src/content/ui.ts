/**
 * Interface text. Career content lives in `profile.json`. English sets the
 * shape, French must match it.
 */
import { typeset } from "../cv/text.ts";
import type { Locale } from "../lib/i18n.ts";

const en = {
  nav: {
    label: "Main navigation",
    skip: "Skip to content",
    open: "Open menu",
    close: "Close menu",
    work: "Work",
    experience: "Experience",
    skills: "Skills",
    contact: "Contact",
    language: "Lire ce site en français",
    theme: "Toggle dark mode",
  },
  actions: {
    viewCv: "View my CV",
    cv: "CV",
    email: "Email me",
    copy: "Copy address",
    copied: "Copied",
    demo: "View project",
    video: "Watch the demo",
    source: "Source code",
  },
  sections: {
    work: "Selected work",
    more: "More projects",
    experience: "Experience",
    skills: "Skills and languages",
    languages: "Languages",
    education: "Education",
    contact: "Contact",
  },
  labels: {
    internshipAt: "Internship at",
    newTab: "(opens in a new tab)",
    contribution: "My contribution",
    imageMissing: "Image unavailable",
  },
  contact: {
    text: "I'm available immediately for a first role in software development or IT. Email is the easiest way to reach me.",
  },
  cv: {
    title: "CV",
    description: "My CV, exactly as it prints.",
    open: "Open the PDF",
    download: "Download",
    print: "Print",
  },
  privacy: {
    title: "Privacy",
    description: "What this site stores, and above all what it doesn't.",
    intro:
      "This site presents my background and my projects. No accounts, no forms, no ads, no cookies and no analytics.",
    owner: {
      title: "Owner and contact",
      text: "Simon Fontaine, in Brussels, Belgium. For any question, or to exercise your rights, write to the address below.",
    },
    preferences: {
      title: "Your preferences",
      text: "The theme you choose is kept in your browser (local storage, key “theme”), with no identifier; otherwise the site follows your system. The language offered follows your browser's.",
    },
    hosting: {
      title: "Hosting",
      text: "Cloudflare hosts the site and receives, on each visit, what it takes to show the page: your IP address, the page requested, your browser. It may keep technical logs to run and secure the service.",
    },
    links: {
      title: "Email and links",
      text: "The email link opens your own email app: the site sends nothing itself, and I only use your emails to reply. Linked sites (GitHub, LinkedIn…) receive nothing until you open their links.",
    },
    rights: {
      title: "Your rights",
      text: "You can ask me for access to your data, for its correction or deletion, object to its use, and complain to the Belgian Data Protection Authority. No profiling, no automated decisions.",
    },
    more: "Further information",
    authority: "Belgian Data Protection Authority",
    authorityUrl: "https://www.dataprotectionauthority.be/citizen",
    host: "Cloudflare privacy policy",
  },
  footer: { privacy: "Privacy", links: "Footer links" },
  errors: {
    notFoundTitle: "Page not found",
    notFoundText: "This page doesn't exist, or no longer does.",
    errorTitle: "Unable to display this page",
    errorText: "Check your connection, then try again.",
    retry: "Try again",
    home: "Back to the home page",
  },
};

const fr: typeof en = {
  nav: {
    label: "Navigation principale",
    skip: "Aller au contenu",
    open: "Ouvrir le menu",
    close: "Fermer le menu",
    work: "Projets",
    experience: "Expérience",
    skills: "Compétences",
    contact: "Contact",
    language: "Read this site in English",
    theme: "Activer ou désactiver le mode sombre",
  },
  actions: {
    viewCv: "Voir mon CV",
    cv: "CV",
    email: "M'écrire",
    copy: "Copier l'adresse",
    copied: "Copié",
    demo: "Voir le projet",
    video: "Voir la démo",
    source: "Code source",
  },
  sections: {
    work: "Projets choisis",
    more: "Autres projets",
    experience: "Expérience",
    skills: "Compétences et langues",
    languages: "Langues",
    education: "Formation",
    contact: "Contact",
  },
  labels: {
    internshipAt: "Stage chez",
    newTab: "(nouvel onglet)",
    contribution: "Ma contribution",
    imageMissing: "Image indisponible",
  },
  contact: {
    text: "Je suis disponible immédiatement pour un premier poste en développement logiciel ou en informatique. Le plus simple est de m'écrire par e-mail.",
  },
  cv: {
    title: "CV",
    description: "Mon CV, tel qu'il est imprimé.",
    open: "Ouvrir le PDF",
    download: "Télécharger",
    print: "Imprimer",
  },
  privacy: {
    title: "Confidentialité",
    description:
      "Ce que ce site enregistre, et surtout ce qu'il n'enregistre pas.",
    intro:
      "Ce site présente mon parcours et mes projets. Ni compte, ni formulaire, ni publicité, ni cookie, ni mesure d'audience.",
    owner: {
      title: "Responsable et contact",
      text: "Simon Fontaine, à Bruxelles (Belgique). Pour toute question ou pour exercer vos droits, écrivez à l'adresse ci-dessous.",
    },
    preferences: {
      title: "Vos préférences",
      text: "Le thème choisi est gardé dans votre navigateur (stockage local, clé « theme »), sans aucun identifiant ; sans choix, le site suit votre système. La langue proposée suit celle de votre navigateur.",
    },
    hosting: {
      title: "Hébergement",
      text: "Cloudflare héberge le site et reçoit, à chaque visite, ce qu'il faut pour afficher la page : votre adresse IP, la page demandée, votre navigateur. Il peut en garder des journaux techniques pour faire fonctionner et sécuriser le service.",
    },
    links: {
      title: "E-mail et liens",
      text: "Le lien e-mail ouvre votre messagerie : le site n'envoie rien lui-même, et je n'utilise vos e-mails que pour vous répondre. Les sites liés (GitHub, LinkedIn…) ne reçoivent rien avant que vous ouvriez leurs liens.",
    },
    rights: {
      title: "Vos droits",
      text: "Vous pouvez me demander l'accès à vos données, leur correction ou leur effacement, vous opposer à leur usage, et vous plaindre auprès de l'Autorité de protection des données. Ni profilage, ni décision automatisée.",
    },
    more: "Pour en savoir plus",
    authority: "Autorité de protection des données",
    authorityUrl: "https://www.autoriteprotectiondonnees.be/citoyen",
    host: "Politique de confidentialité de Cloudflare",
  },
  footer: { privacy: "Confidentialité", links: "Liens du pied de page" },
  errors: {
    notFoundTitle: "Page introuvable",
    notFoundText: "Cette page n'existe pas, ou elle n'existe plus.",
    errorTitle: "Impossible d'afficher cette page",
    errorText: "Vérifiez votre connexion, puis réessayez.",
    retry: "Réessayer",
    home: "Retour à l'accueil",
  },
};

/** The same tree with French spacing applied to every text. */
const spaced = <T>(tree: T): T =>
  (typeof tree === "string"
    ? typeset(tree, "fr")
    : Object.fromEntries(
        Object.entries(tree as object).map(([k, v]) => [k, spaced(v)]),
      )) as T;

export const ui: Record<Locale, typeof en> = { en, fr: spaced(fr) };
