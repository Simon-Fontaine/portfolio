import { type Locale, localize } from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import { renderCvFromProfile, renderLetter } from "@portfolio/documents";
import type {
  Letter,
  LocalizedProfile,
} from "@portfolio/documents/engine/types";
import {
  applyVariant,
  findVariant,
  loadVariants,
} from "@portfolio/documents/engine/variant";
import { getPrivateDetails } from "./db";

export interface CvDocumentContent {
  variant?: string;
  headline?: string;
  selectedProjects?: string[];
  selectedExperience?: string[];
  extraSummary?: string;
}

export interface LetterDocumentContent {
  name?: string;
  cv?: string;
  date?: string;
  place?: string;
  company?: string;
  contact?: string;
  address?: string[];
  role?: string;
  subject?: string;
  greeting?: string;
  closing?: string;
  paragraphs?: string[];
}

export function resolveCvProfileFromContent(
  contentJson: string,
  locale: Locale,
  frozenProfileJson?: string | null,
): LocalizedProfile {
  if (frozenProfileJson) {
    try {
      return JSON.parse(frozenProfileJson) as LocalizedProfile;
    } catch {
      // Fall through to live resolution.
    }
  }
  let parsed: CvDocumentContent = {};
  try {
    parsed = JSON.parse(contentJson) as CvDocumentContent;
  } catch {
    parsed = {};
  }
  const variants = loadVariants();
  const variant =
    (parsed.variant ? findVariant(variants, parsed.variant) : undefined) ??
    variants.find((v) => v.publish) ??
    variants[0];

  const narrowed = variant ? applyVariant(profile, variant) : profile;
  const resolved = localize(narrowed, locale);

  const filteredProjects = parsed.selectedProjects?.length
    ? resolved.projects.filter((p) => parsed.selectedProjects?.includes(p.id))
    : resolved.projects;

  const filteredExperience = parsed.selectedExperience?.length
    ? resolved.experience.filter((e) =>
        parsed.selectedExperience?.includes(e.id),
      )
    : resolved.experience;

  return {
    ...resolved,
    headline: parsed.headline?.trim() || resolved.headline,
    projects:
      filteredProjects.length > 0 ? filteredProjects : resolved.projects,
    experience:
      filteredExperience.length > 0 ? filteredExperience : resolved.experience,
  };
}

export function resolveLetterFromContent(
  contentJson: string,
  lang: Locale,
  fallbackTitle: string,
  fallbackDate: string,
): Letter {
  let parsed: LetterDocumentContent = {};
  try {
    parsed = JSON.parse(contentJson) as LetterDocumentContent;
  } catch {
    parsed = {};
  }
  const safeName = (parsed.name || fallbackTitle || "Simon_Fontaine_LM")
    .replace(/\.pdf$/i, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_");
  return {
    id: safeName.toLowerCase(),
    file: "hub-studio.md",
    name: safeName,
    lang,
    cv: parsed.cv || undefined,
    date: parsed.date || fallbackDate,
    place: parsed.place || undefined,
    company: parsed.company || undefined,
    contact: parsed.contact || undefined,
    address: Array.isArray(parsed.address)
      ? parsed.address.filter(Boolean)
      : [],
    role: parsed.role || undefined,
    subject: parsed.subject || undefined,
    greeting: parsed.greeting || undefined,
    closing: parsed.closing || undefined,
    paragraphs:
      Array.isArray(parsed.paragraphs) && parsed.paragraphs.length > 0
        ? parsed.paragraphs
        : [""],
  };
}

export async function renderHubDocumentPdf(doc: {
  kind: "cv" | "letter";
  lang: Locale;
  title: string;
  contentJson: string;
  frozenProfileJson?: string | null;
  sentAt?: string | null;
}): Promise<{ pdf: Buffer; filename: string; frozenProfileJson?: string }> {
  const details = getPrivateDetails();
  if (doc.kind === "cv") {
    const resolved = resolveCvProfileFromContent(
      doc.contentJson,
      doc.lang,
      doc.frozenProfileJson,
    );
    const pdf = await renderCvFromProfile(resolved, doc.lang, details);
    const base = doc.title
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_");
    return {
      pdf,
      filename: `${base || `Simon_Fontaine_CV_${doc.lang.toUpperCase()}`}.pdf`,
      frozenProfileJson: JSON.stringify(resolved),
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const letter = resolveLetterFromContent(
    doc.contentJson,
    doc.lang,
    doc.title,
    doc.sentAt ?? today,
  );
  const pdf = await renderLetter(letter, loadVariants(), details);
  return {
    pdf,
    filename: `${letter.name}.pdf`,
  };
}
