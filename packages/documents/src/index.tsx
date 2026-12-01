/**
 * Public API of the document generator: turn the master profile, a CV variant,
 * a cover letter, or a Forem report into tagged, deterministic, ATS-friendly
 * PDF bytes using Tailwind CSS `@media print` templates + Playwright.
 */

import { type Locale, localize } from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import { DocError } from "@portfolio/content/read";
import type {
  CvVariant,
  Letter,
  LocalizedProfile,
  PrivateDetails,
} from "./engine/types";
import { applyVariant, findVariant, loadVariants } from "./engine/variant";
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
  /** Override PDF CreationDate/ModDate (defaults to the latest modification date of inputs). */
  sourceDate?: Date;
}

function parseFrenchDateOrNow(formatted: string): Date {
  const m = formatted.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) {
    return new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00Z`);
  }
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}

/** Render an already-resolved localized profile into a CV PDF (used for frozen snapshots & stress tests). */
export async function renderCvFromProfile(
  resolved: LocalizedProfile,
  locale: Locale,
  details?: PrivateDetails,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  return renderHtmlToPdf({
    element: (
      <CvTemplate
        profile={resolved}
        locale={locale}
        labels={getLabels(locale)}
        details={details}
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

export async function renderCv(
  variant: CvVariant,
  locale: Locale,
  details?: PrivateDetails,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  if (!variant.languages.includes(locale))
    throw new DocError(variant.file, `has no ${locale.toUpperCase()} version`);
  const resolved = localize(applyVariant(profile, variant), locale);
  const sourceDate =
    options?.sourceDate ??
    computeLatestInputDate([...publicCvInputPaths(), variant.file]);
  return renderCvFromProfile(resolved, locale, details, { sourceDate });
}

export async function renderLetter(
  letter: Letter,
  variants: CvVariant[] = loadVariants(),
  details?: PrivateDetails,
  options?: RenderDocumentOptions,
): Promise<Buffer> {
  let source = profile;
  if (letter.cv) {
    const variant = findVariant(variants, letter.cv);
    if (!variant)
      throw new DocError(
        letter.file,
        `cv: unknown CV variant \`${letter.cv}\` (known: ${variants.map((v) => v.id).join(", ")})`,
      );
    source = applyVariant(profile, variant);
  }
  const resolved = localize(source, letter.lang);
  const labels = getLabels(letter.lang);
  const subject = letterSubject(letter, labels);
  const letterDate = /^\d{4}-\d{2}-\d{2}$/.test(letter.date)
    ? new Date(`${letter.date}T12:00:00Z`)
    : computeLatestInputDate([letter.file]);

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
    sourceDate: options?.sourceDate ?? letterDate,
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
