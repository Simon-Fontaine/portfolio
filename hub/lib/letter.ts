/** Cover letters: defaults pre-filled from an application, and file names. */
import type { Profile } from "@/content/types";
import { type Field, type HeaderView, headerOf, tr } from "./cv";
import { letterDate } from "./dates";
import { docLabels } from "./labels";
import type { Application, CvDoc, Doc, Lang, LetterDoc } from "./types";

/** "Mme Dupont (RH)" → "Madame Dupont,"; otherwise the usual greeting. */
export function greetingFor(contact: string, lang: Lang): string {
  const name = contact.replace(/\(.*?\)/g, "").trim();
  if (lang === "fr") {
    const m = /^(mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Madame ${m[2]},`;
    const h = /^(m\.|monsieur)\s*(.+)$/i.exec(name);
    if (h) return `Monsieur ${h[2]},`;
  } else {
    const m = /^(ms|mrs|mme|madame)\.?\s+(.+)$/i.exec(name);
    if (m) return `Dear Ms ${m[2]},`;
    const h = /^(mr|m\.|monsieur)\.?\s*(.+)$/i.exec(name);
    if (h) return `Dear Mr ${h[2]},`;
  }
  return docLabels[lang].greeting;
}

export function subjectFor(application: Application | null, lang: Lang) {
  const position = application?.position.trim();
  if (application?.kind === "spontaneous" || !position)
    return lang === "fr" ? "Candidature spontanée" : "Unsolicited application";
  return lang === "fr"
    ? `Candidature au poste de ${position}`
    : `Application for the ${position} position`;
}

export function recipientFor(application: Application | null) {
  if (!application) return "";
  const contact = application.contact.replace(/\(.*?\)/g, "").trim();
  const full = contact
    .replace(/^mme\.?\s+/i, "Madame ")
    .replace(/^m\.\s*/i, "Monsieur ");
  return [full, application.company, application.location]
    .filter(Boolean)
    .join("\n");
}

/** The parts of a letter that come from its application. */
export function letterFromApplication(
  application: Application | null,
  lang: Lang,
) {
  return {
    recipient: recipientFor(application),
    subject: subjectFor(application, lang),
    greeting: greetingFor(application?.contact ?? "", lang),
  };
}

export interface LetterView {
  lang: Lang;
  header: HeaderView;
  recipient: string;
  placeDate: string;
  subjectLabel: string;
  subject: string;
  greeting: string;
  paragraphs: LetterDoc["paragraphs"];
  closing: string;
  signature: string;
}

export function resolveLetter(
  letter: LetterDoc,
  profile: Profile,
  phone: string,
): LetterView {
  const lang = letter.lang;
  const labels = docLabels[lang];
  const base = tr(profile.headline, lang);
  const own = letter.headline[lang];
  const headline: Field = {
    key: "headline",
    base,
    value: own ?? base,
    adapted: own !== undefined && own !== base,
  };
  return {
    lang,
    header: headerOf(profile, lang, headline, letter.showPhone ? phone : ""),
    recipient: letter.recipient,
    placeDate: letter.date
      ? labels.placeDate(letter.place, letterDate(letter.date, lang))
      : letter.place,
    subjectLabel: labels.subject,
    subject: letter.subject,
    greeting: letter.greeting,
    paragraphs: letter.paragraphs,
    closing: letter.closing,
    signature: letter.signature || profile.name,
  };
}

function ascii(text: string) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** "Simon_Fontaine_CV_FR.pdf", "Simon_Fontaine_Lettre_de_motivation_Acme.pdf". */
export function pdfName(
  doc: Doc,
  profile: Profile,
  application: Application | null,
  lang: Lang = doc.lang,
) {
  const stem = ascii(profile.name);
  if (doc.kind === "cv") return `${stem}_CV_${lang.toUpperCase()}.pdf`;
  const company = application ? ascii(application.company) : "";
  const kind = lang === "fr" ? "Lettre" : "Cover_Letter";
  if (company) return `${stem}_${kind}_${company}.pdf`;
  return `${stem}_${lang === "fr" ? "Lettre_de_motivation" : "Cover_Letter"}.pdf`;
}

export function docTitle(
  kind: "cv" | "letter",
  application: Application | null,
) {
  const what = kind === "cv" ? "CV" : "Lettre";
  return application
    ? `${what} – ${application.company}`
    : what === "CV"
      ? "Nouveau CV"
      : "Nouvelle lettre";
}

export function isCv(doc: Doc): doc is CvDoc {
  return doc.kind === "cv";
}
