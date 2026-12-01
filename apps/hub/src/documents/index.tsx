/**
 * Server-side document rendering: master profile + CV spec, cover letter or
 * Forem report → tagged, deterministic, ATS-friendly PDF bytes (Tailwind print
 * templates printed by the local Chrome/Edge through Playwright).
 */

import {
  type CvSectionId,
  type CvSpec,
  type Locale,
  localize,
  resolveCv,
} from "@portfolio/content";
import { loadCvVariants, loadProfile } from "@portfolio/content/master";
import type { Letter, LocalizedProfile, PrivateDetails } from "./engine/types";
import {
  closePdfBrowser,
  detectPdfBrowser,
  PdfBrowserNotFoundError,
} from "./pdf/browser";
import {
  findForbiddenAtsChars,
  hasWholeWord,
  inspectPdf,
  type PdfInspection,
} from "./pdf/inspect";
import { buildPrintHtml, renderHtmlToPdf } from "./pdf/renderer";
import {
  CV_STAMP_FILE,
  computeLatestInputDate,
  computePublicCvInputHash,
  isPublicCvUpToDate,
  PUBLIC_CV_DIR,
  publicCvInputPaths,
  resolvePublicCvSourceDate,
} from "./pdf/stamp";
import { CV_PAGE_CSS, CvTemplate } from "./templates/cv-template";
import {
  type ForemReportData,
  ForemReportTemplate,
  foremPageCss,
} from "./templates/forem-report-template";
import { getLabels } from "./templates/labels";
import {
  LETTER_PAGE_CSS,
  LetterTemplate,
  letterSubject,
} from "./templates/letter-template";

export {
  buildPrintHtml,
  CV_STAMP_FILE,
  closePdfBrowser,
  computeLatestInputDate,
  computePublicCvInputHash,
  detectPdfBrowser,
  findForbiddenAtsChars,
  hasWholeWord,
  inspectPdf,
  isPublicCvUpToDate,
  PdfBrowserNotFoundError,
  type PdfInspection,
  PUBLIC_CV_DIR,
  resolvePublicCvSourceDate,
};

export interface RenderDocumentOptions {
  /** PDF CreationDate/ModDate. Same inputs + same date = byte-identical PDF. */
  sourceDate?: Date;
}

function parseFrenchDateOrNow(formatted: string): Date {
  const m = formatted.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00Z`);
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}

/** Resolve a CV spec against the current master profile, for one language. */
export function resolveCvForLocale(
  spec: CvSpec,
  locale: Locale,
): { profile: LocalizedProfile; sections: CvSectionId[] } {
  const { profile, sections } = resolveCv(loadProfile(), spec);
  return { profile: localize(profile, locale), sections };
}

/** Render an already-resolved CV (tailored, frozen, or a test fixture). */
export async function renderCvFromProfile(
  resolved: LocalizedProfile,
  locale: Locale,
  details?: PrivateDetails,
  options?: RenderDocumentOptions & { sections?: CvSectionId[] },
): Promise<Buffer> {
  return renderHtmlToPdf({
    element: (
      <CvTemplate
        profile={resolved}
        locale={locale}
        labels={getLabels(locale)}
        details={details}
        sections={options?.sections}
      />
    ),
    pageCss: CV_PAGE_CSS,
    metadata: {
      title: `${resolved.name} – CV`,
      author: resolved.name,
      subject: resolved.headline,
      keywords: resolved.skills.flatMap((group) => group.items),
      language: locale,
      creator: resolved.name,
      producer: resolved.name,
    },
    sourceDate:
      options?.sourceDate ?? computeLatestInputDate(publicCvInputPaths()),
  });
}

/** Render a CV spec (a git-tracked variant or a tailored CV). */
export async function renderCv(
  spec: CvSpec,
  locale: Locale,
  details?: PrivateDetails,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  const { profile, sections } = resolveCvForLocale(spec, locale);
  return renderCvFromProfile(profile, locale, details, {
    sourceDate: options?.sourceDate,
    sections,
  });
}

/** The profile a letter header shows: its CV variant's headline, if any. */
export function letterProfile(letter: Letter): LocalizedProfile {
  const master = loadProfile();
  const variant = letter.cv
    ? loadCvVariants(master).find((v) => v.id === letter.cv)
    : undefined;
  const source = variant ? resolveCv(master, variant).profile : master;
  return localize(source, letter.lang);
}

export async function renderLetter(
  letter: Letter,
  details?: PrivateDetails,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  const resolved = letterProfile(letter);
  const labels = getLabels(letter.lang);
  const subject = letterSubject(letter, labels);
  return renderHtmlToPdf({
    element: (
      <LetterTemplate
        profile={resolved}
        letter={letter}
        labels={labels}
        details={details}
      />
    ),
    pageCss: LETTER_PAGE_CSS,
    metadata: {
      title: `${resolved.name} – ${subject}`,
      author: resolved.name,
      subject,
      language: letter.lang,
      creator: resolved.name,
      producer: resolved.name,
    },
    sourceDate:
      options?.sourceDate ??
      (/^\d{4}-\d{2}-\d{2}$/.test(letter.date)
        ? new Date(`${letter.date}T12:00:00Z`)
        : undefined),
  });
}

export async function renderForemReportHtmlPdf(
  report: ForemReportData,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  const subtitle = `Période ${report.periodText} · établi le ${report.generatedFormatted}`;
  return renderHtmlToPdf({
    element: <ForemReportTemplate report={report} />,
    pageCss: foremPageCss(report),
    metadata: {
      title: `Relevé des démarches de recherche d'emploi – ${report.owner.name}`,
      author: report.owner.name,
      subject: subtitle,
      language: "fr",
      creator: report.owner.name,
      producer: report.owner.name,
    },
    sourceDate:
      options?.sourceDate ?? parseFrenchDateOrNow(report.generatedFormatted),
  });
}

/** Count pages without a full parser: each page object has `/Type /Page`. */
export function countPdfPages(pdf: Buffer) {
  return pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
}
