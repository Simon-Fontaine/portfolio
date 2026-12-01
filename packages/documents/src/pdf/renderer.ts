import { createRequire } from "node:module";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import type { ReactElement } from "react";
import { getPdfBrowser } from "./browser";
import { REPO_ROOT } from "./stamp";
import { getDocumentFontsCss, getDocumentTailwindCss } from "./styles";

function renderElementToStaticMarkup(element: ReactElement): string {
  // Loaded via Node's native createRequire from the repo root so Next.js RSC
  // static analysis & Turbopack module-id rewriting never interfere.
  const req = createRequire(path.join(REPO_ROOT, "package.json"));
  const modId = ["react-dom", "server"].join("/");
  const serverDom = req(modId) as {
    renderToStaticMarkup: (el: ReactElement) => string;
  };
  return serverDom.renderToStaticMarkup(element);
}

export interface PdfMetadata {
  title: string;
  author: string;
  subject: string;
  keywords?: string[];
  language: string;
  creator?: string;
  producer?: string;
}

export interface RenderPdfOptions {
  element: ReactElement;
  pageCss: string;
  metadata: PdfMetadata;
  /**
   * Realistic timestamp (e.g. latest modification date of the document's inputs)
   * written to PDF CreationDate/ModDate so identical inputs produce byte-identical output.
   */
  sourceDate?: Date;
}

function defaultSourceDate(): Date {
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ATS_BASE_CSS = `
.print-document,
.print-document * {
  font-variant-ligatures: none;
  font-feature-settings: "liga" 0, "clig" 0, "dlig" 0;
  hyphens: manual;
  -webkit-hyphens: manual;
}
`;

/**
 * Assemble a complete, zero-network HTML document with self-hosted fonts,
 * compiled Tailwind v4 utilities from `@portfolio/ui/theme.css`, and `@page` CSS.
 */
export async function buildPrintHtml(
  element: ReactElement,
  pageCss: string,
  metadata: PdfMetadata,
): Promise<string> {
  const [tailwindCss, bodyMarkup] = await Promise.all([
    getDocumentTailwindCss(),
    Promise.resolve(renderElementToStaticMarkup(element)),
  ]);
  const fontsCss = getDocumentFontsCss();

  return [
    "<!doctype html>",
    `<html lang="${escapeHtml(metadata.language)}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<title>${escapeHtml(metadata.title)}</title>`,
    `<meta name="author" content="${escapeHtml(metadata.author)}">`,
    `<meta name="description" content="${escapeHtml(metadata.subject)}">`,
    `<style>${fontsCss}\n${tailwindCss}\n${ATS_BASE_CSS}\n${pageCss}</style>`,
    "</head>",
    '<body class="print-document m-0 bg-white text-doc-ink">',
    bodyMarkup,
    "</body>",
    "</html>",
  ].join("\n");
}

/**
 * Strip volatile PDF metadata (timestamps, random producer strings) and write
 * canonical Title / Author / Subject / Keywords / Lang while preserving
 * Chromium's `/StructTreeRoot` (tagged PDF), `/Outlines`, fonts, and `/URI` links.
 */
export async function normalizePdf(
  rawPdf: Buffer,
  metadata: PdfMetadata,
  sourceDate: Date = defaultSourceDate(),
): Promise<Buffer> {
  const doc = await PDFDocument.load(rawPdf, { updateMetadata: false });
  doc.setTitle(metadata.title, { showInWindowTitleBar: true });
  doc.setAuthor(metadata.author);
  doc.setSubject(metadata.subject);
  if (metadata.keywords?.length) {
    doc.setKeywords(metadata.keywords);
  }
  doc.setLanguage(metadata.language);
  doc.setCreator(metadata.creator ?? metadata.author);
  doc.setProducer(metadata.producer ?? metadata.author);
  doc.setCreationDate(sourceDate);
  doc.setModificationDate(sourceDate);
  const bytes = await doc.save({ useObjectStreams: false });
  return Buffer.from(bytes);
}

/**
 * Render a Tailwind-styled React document component into a deterministic,
 * tagged, ATS-friendly PDF using local Chrome/Edge/Chromium via `playwright-core`.
 */
export async function renderHtmlToPdf({
  element,
  pageCss,
  metadata,
  sourceDate = defaultSourceDate(),
}: RenderPdfOptions): Promise<Buffer> {
  const html = await buildPrintHtml(element, pageCss, metadata);
  const browser = await getPdfBrowser();
  const context = await browser.newContext({
    locale: metadata.language === "fr" ? "fr-BE" : "en-GB",
    timezoneId: "Europe/Brussels",
  });
  try {
    const page = await context.newPage();
    // Block all external network requests: documents must be 100% self-hosted.
    await page.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith("data:") || url.startsWith("about:")) {
        return route.continue();
      }
      return route.abort();
    });
    await page.setContent(html, { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    const fontLoaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return Array.from(document.fonts).some(
        (face) =>
          face.family.replace(/['"]/g, "") === "Source Sans 3" &&
          face.status === "loaded",
      );
    });
    if (!fontLoaded) {
      throw new Error(
        'Self-hosted "Source Sans 3" font failed to load before PDF generation.',
      );
    }
    const raw = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
      outline: true,
    });
    return await normalizePdf(Buffer.from(raw), metadata, sourceDate);
  } finally {
    await context.close();
  }
}
