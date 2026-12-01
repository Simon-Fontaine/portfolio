import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

export interface PdfPageInspection {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  text: string;
  lines: string[];
  links: string[];
  fonts: string[];
}

export interface PdfInspection {
  pageCount: number;
  pages: PdfPageInspection[];
  text: string;
  links: string[];
  fonts: string[];
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    language?: string;
    isTagged: boolean;
    hasOutline: boolean;
  };
  hasPhone: boolean;
}

const PHONE_PATTERN =
  /(?:\+|\b00)\d{2}[\s.]?\d{3}(?:[\s.]?\d{2}){3}|\btel:\+?\d/;

/**
 * Inspect a PDF using `pdfjs-dist`: extracts reading-order text, embedded
 * font names, clickable URI annotations, metadata, tagged/outline markers,
 * and checks for phone numbers.
 */
export async function inspectPdf(pdf: Buffer): Promise<PdfInspection> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pkgDir = path.dirname(require.resolve("pdfjs-dist/package.json"));
  const standardFontDataUrl = `${pathToFileURL(path.join(pkgDir, "standard_fonts")).href}/`;

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdf),
    standardFontDataUrl,
    useSystemFonts: false,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  const doc = await loadingTask.promise;
  try {
    const rawLatin = pdf.toString("latin1");
    const infoResult = await doc.getMetadata();
    const info = (infoResult.info ?? {}) as Record<string, unknown>;
    const outline = await doc.getOutline();

    // Extract BaseFont names directly from PDF objects too (reliable across subset prefixes like ABCDEF+SourceSans3-Regular).
    const baseFonts = [
      ...new Set(
        [...rawLatin.matchAll(/\/BaseFont\s*\/([^\s/<>()[\]]+)/g)].map((m) =>
          m[1].replace(/^[A-Z]{6}\+/, ""),
        ),
      ),
    ];

    const pages: PdfPageInspection[] = [];
    const allLinks = new Set<string>();
    const allFonts = new Set<string>(baseFonts);

    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const annotations = await page.getAnnotations();

      // Group text items by vertical line (Y descending in PDF space, then X ascending).
      type PositionedItem = { str: string; x: number; y: number };
      const items: PositionedItem[] = [];
      for (const item of textContent.items) {
        if ("str" in item && item.str.length > 0) {
          items.push({
            str: item.str,
            x: item.transform[4],
            y: item.transform[5],
          });
        }
      }
      items.sort((a, b) => {
        if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
        return a.x - b.x;
      });

      const lines: string[] = [];
      let currentY: number | null = null;
      let currentParts: string[] = [];
      const flush = () => {
        const line = currentParts.join("").replace(/\s+/g, " ").trim();
        if (line) lines.push(line);
        currentParts = [];
      };
      for (const item of items) {
        if (currentY !== null && Math.abs(item.y - currentY) > 2.5) {
          flush();
        }
        currentY = item.y;
        if (
          currentParts.length > 0 &&
          !currentParts[currentParts.length - 1].endsWith(" ") &&
          !item.str.startsWith(" ")
        ) {
          currentParts.push(" ");
        }
        currentParts.push(item.str);
      }
      flush();

      const pageLinks: string[] = [];
      for (const ann of annotations) {
        if (typeof ann.url === "string" && ann.url.length > 0) {
          pageLinks.push(ann.url);
          allLinks.add(ann.url);
        }
      }

      const pageFonts = new Set<string>(baseFonts);
      for (const style of Object.values(textContent.styles ?? {})) {
        if (style?.fontFamily) pageFonts.add(style.fontFamily);
      }

      pages.push({
        pageNumber,
        widthPt: Math.round(viewport.width * 100) / 100,
        heightPt: Math.round(viewport.height * 100) / 100,
        text: lines.join("\n"),
        lines,
        links: pageLinks,
        fonts: [...pageFonts],
      });
    }

    const langMatch = rawLatin.match(/\/Lang\s*\(([^)]+)\)/);
    const fullText = pages.map((p) => p.text).join("\n\n");
    const links = [...allLinks];
    const hasPhone =
      links.some((url) => url.toLowerCase().startsWith("tel:")) ||
      PHONE_PATTERN.test(fullText) ||
      PHONE_PATTERN.test(rawLatin);

    return {
      pageCount: doc.numPages,
      pages,
      text: fullText,
      links,
      fonts: [...allFonts].sort(),
      metadata: {
        title: typeof info.Title === "string" ? info.Title : undefined,
        author: typeof info.Author === "string" ? info.Author : undefined,
        subject: typeof info.Subject === "string" ? info.Subject : undefined,
        keywords: typeof info.Keywords === "string" ? info.Keywords : undefined,
        language: langMatch?.[1],
        isTagged: rawLatin.includes("/StructTreeRoot"),
        hasOutline:
          Boolean(outline && outline.length > 0) ||
          rawLatin.includes("/Outlines"),
      },
      hasPhone,
    };
  } finally {
    await loadingTask.destroy();
  }
}
