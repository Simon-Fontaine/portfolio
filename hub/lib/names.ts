/**
 * File names: every file that leaves Carnet (download, sent copy, attachment,
 * backup) gets a clean, predictable name. Inside the data folder, files are
 * stored by their SHA-256; nobody sees those names.
 *
 *   Simon_Fontaine_CV_FR.pdf
 *   Simon_Fontaine_Lettre_de_motivation_Acme.pdf / …_Cover_Letter_Acme_Europe.pdf
 *   Simon_Fontaine_Evaluation_de_stage.pdf
 *   Simon_Fontaine_Releve_Forem_2026-08-04_2026-12-02.pdf
 */
import type { Lang } from "./types";

/** "Évaluation de stage" → "Evaluation_de_stage": no accents, "_" for spaces. */
export function ascii(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
}

const LEGAL_FORMS =
  /(^|\s)(s\.?\s?a\.?|s\.?r\.?l\.?|sprl|scrl|snc|nv|bv|bvba|vzw|a\.?s\.?b\.?l\.?|aisbl|ltd\.?|llc|inc\.?|gmbh|ag|sas|sarl|plc|s\.?p\.?a\.?)(?=\s|$)/gi;
const SMALL_WORDS = new Set([
  "de",
  "du",
  "des",
  "la",
  "le",
  "les",
  "aux",
  "au",
  "et",
  "en",
  "of",
  "the",
  "and",
  "for",
]);

/**
 * A short, readable organisation name for file names: without legal form,
 * at most about 24 characters, never ending on a small word.
 * "Association Européenne de Soutien aux Jeunes asbl" → "Association_Europeenne".
 */
export function shortOrganisation(name: string) {
  const words = name
    .replace(LEGAL_FORMS, " ")
    .replace(/[()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const kept: string[] = [];
  for (const word of words) {
    if (kept.length && [...kept, word].join(" ").length > 24) break;
    kept.push(word);
  }
  while (
    kept.length > 1 &&
    SMALL_WORDS.has(kept[kept.length - 1].toLowerCase())
  )
    kept.pop();
  return ascii(kept.join(" "));
}

const person = (name: string) => ascii(name);

export function cvFileName(name: string, lang: Lang) {
  return `${person(name)}_CV_${lang.toUpperCase()}.pdf`;
}

export function letterFileName(name: string, lang: Lang, organisation = "") {
  const kind = lang === "fr" ? "Lettre_de_motivation" : "Cover_Letter";
  const org = organisation ? `_${shortOrganisation(organisation)}` : "";
  return `${person(name)}_${kind}${org}.pdf`;
}

/** "Évaluation de stage" + ".pdf" → "Simon_Fontaine_Evaluation_de_stage.pdf". */
export function attachmentFileName(
  name: string,
  label: string,
  extension: string,
) {
  const ext = /^\.[a-z0-9]{1,8}$/i.test(extension)
    ? extension.toLowerCase()
    : "";
  return `${person(name)}_${ascii(label) || "Document"}${ext}`;
}

export function reportFileName(
  name: string,
  from: string,
  to: string,
  ext: "pdf" | "xlsx",
) {
  return `${person(name)}_Releve_Forem_${from}_${to}.${ext}`;
}

/** The name without its extension: also the PDF's title. */
export function stem(fileName: string) {
  return fileName.replace(/\.[a-z0-9]{1,8}$/i, "");
}

/** "Evaluation.PDF" → ".pdf"; "" when the name has no extension. */
export function extensionOf(fileName: string) {
  return /\.[a-z0-9]{1,8}$/i.exec(fileName)?.[0].toLowerCase() ?? "";
}

/** Content-Disposition with a plain fallback and the exact UTF-8 name. */
export function contentDisposition(
  kind: "inline" | "attachment",
  fileName: string,
) {
  const fallback = fileName
    .normalize("NFD")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/["\\]/g, "_");
  const exact = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${exact}`;
}
