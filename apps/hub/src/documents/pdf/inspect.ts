import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PDFBool, PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";

const require = createRequire(import.meta.url);

export interface ForbiddenAtsChar {
  codePoint: string;
  char: string;
  context: string;
}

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
  embeddedFontCount: number;
  forbiddenAtsChars: ForbiddenAtsChar[];
  metadata: {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    language?: string;
    creationDate?: Date;
    modificationDate?: Date;
    isMarked: boolean;
    hasStructTree: boolean;
    isTagged: boolean;
    hasOutline: boolean;
    outlineCount: number;
  };
  hasPhone: boolean;
}

const PHONE_PATTERN =
  /(?:\+|\b00)\d{2}[\s.]?\d{3}(?:[\s.]?\d{2}){3}|\btel:\+?\d/;

/**
 * Characters that corrupt ATS extraction:
 * - U+FB00–U+FB06: Latin alphabetic ligature presentation forms (ﬀ ﬁ ﬂ ﬃ ﬄ ﬅ ﬆ)
 * - U+00AD: soft hyphen
 * - U+E000–U+F8FF: Unicode Private Use Area
 */
const FORBIDDEN_ATS_RE = /[\uFB00-\uFB06\u00AD\uE000-\uF8FF]/g;

export function findForbiddenAtsChars(text: string): ForbiddenAtsChar[] {
  const found: ForbiddenAtsChar[] = [];
  for (const match of text.matchAll(FORBIDDEN_ATS_RE)) {
    const char = match[0];
    const index = match.index ?? 0;
    const code = char
      .codePointAt(0)
      ?.toString(16)
      .toUpperCase()
      .padStart(4, "0");
    found.push({
      codePoint: `U+${code}`,
      char,
      context: text.slice(Math.max(0, index - 12), index + 13),
    });
  }
  return found;
}

/**
 * Exact whole-word search (Unicode-aware boundaries) for ATS keyword verification.
 */
export function hasWholeWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`,
    "u",
  );
  return pattern.test(text);
}

/**
 * Verify PDF structure directly on the final serialized PDF object graph via `pdf-lib`:
 * `/MarkInfo << /Marked true >>`, `/StructTreeRoot`, `/Outlines`, `/Lang`,
 * embedded font streams (`/FontFile`, `/FontFile2`, `/FontFile3`), and dates.
 */
async function inspectPdfCatalogStructure(pdf: Buffer) {
  const parsed = await PDFDocument.load(pdf, { updateMetadata: false });
  const catalog = parsed.catalog;

  const markInfoObj = catalog.lookupMaybe(PDFName.of("MarkInfo"), PDFDict);
  const markedVal = markInfoObj?.lookupMaybe(PDFName.of("Marked"), PDFBool);
  const isMarked = markedVal === PDFBool.True;

  const hasStructTree = catalog.has(PDFName.of("StructTreeRoot"));

  const langObj = catalog.lookupMaybe(PDFName.of("Lang"), PDFString);
  const catalogLang = langObj?.decodeText();

  const outlinesDict = catalog.lookupMaybe(PDFName.of("Outlines"), PDFDict);
  const hasCatalogOutline = Boolean(
    outlinesDict &&
      (outlinesDict.has(PDFName.of("First")) ||
        outlinesDict.has(PDFName.of("Count"))),
  );

  // Count FontDescriptor objects that actually embed a font program stream.
  let embeddedFontCount = 0;
  for (const [, obj] of parsed.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict) {
      const type = obj.get(PDFName.of("Type"));
      if (
        type === PDFName.of("FontDescriptor") &&
        (obj.has(PDFName.of("FontFile")) ||
          obj.has(PDFName.of("FontFile2")) ||
          obj.has(PDFName.of("FontFile3")))
      ) {
        embeddedFontCount++;
      }
    }
  }

  return {
    isMarked,
    hasStructTree,
    catalogLang,
    hasCatalogOutline,
    embeddedFontCount,
    creationDate: parsed.getCreationDate(),
    modificationDate: parsed.getModificationDate(),
  };
}

/**
 * Inspect a final PDF using both `pdf-lib` (object-graph catalog verification)
 * and `pdfjs-dist` (reading-order text extraction, clickable URI annotations,
 * outline entries, and font names).
 */
export async function inspectPdf(pdf: Buffer): Promise<PdfInspection> {
  const [pdfjs, struct] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    inspectPdfCatalogStructure(pdf),
  ]);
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

    // Extract BaseFont names from PDF objects (stripping 6-char subset prefix like ABCDEF+).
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
      type PositionedItem = {
        str: string;
        x: number;
        y: number;
        width: number;
      };
      const items: PositionedItem[] = [];
      for (const item of textContent.items) {
        if ("str" in item && item.str.length > 0) {
          items.push({
            str: item.str,
            x: item.transform[4],
            y: item.transform[5],
            width: typeof item.width === "number" ? item.width : 0,
          });
        }
      }
      items.sort((a, b) => {
        if (Math.abs(b.y - a.y) > 2.5) return b.y - a.y;
        return a.x - b.x;
      });

      const lines: string[] = [];
      let currentY: number | null = null;
      let prevEndX: number | null = null;
      let currentParts: string[] = [];
      const flush = () => {
        const line = currentParts.join("").replace(/\s+/g, " ").trim();
        if (line) lines.push(line);
        currentParts = [];
        prevEndX = null;
      };
      for (const item of items) {
        if (currentY !== null && Math.abs(item.y - currentY) > 2.5) {
          flush();
        }
        currentY = item.y;
        const gap = prevEndX !== null ? item.x - prevEndX : 0;
        const needsSpace =
          currentParts.length > 0 &&
          !currentParts[currentParts.length - 1].endsWith(" ") &&
          !item.str.startsWith(" ") &&
          gap > 1.2;
        if (needsSpace) {
          currentParts.push(" ");
        }
        currentParts.push(item.str);
        prevEndX = item.x + item.width;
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

    const fullText = pages.map((p) => p.text).join("\n\n");
    const links = [...allLinks];
    const hasPhone =
      links.some((url) => url.toLowerCase().startsWith("tel:")) ||
      PHONE_PATTERN.test(fullText) ||
      PHONE_PATTERN.test(rawLatin);

    const outlineCount = outline?.length ?? 0;

    return {
      pageCount: doc.numPages,
      pages,
      text: fullText,
      links,
      fonts: [...allFonts].sort(),
      embeddedFontCount: struct.embeddedFontCount,
      forbiddenAtsChars: findForbiddenAtsChars(fullText),
      metadata: {
        title: typeof info.Title === "string" ? info.Title : undefined,
        author: typeof info.Author === "string" ? info.Author : undefined,
        subject: typeof info.Subject === "string" ? info.Subject : undefined,
        keywords: typeof info.Keywords === "string" ? info.Keywords : undefined,
        language: struct.catalogLang,
        creationDate: struct.creationDate,
        modificationDate: struct.modificationDate,
        isMarked: struct.isMarked,
        hasStructTree: struct.hasStructTree,
        isTagged: struct.isMarked && struct.hasStructTree,
        hasOutline: outlineCount > 0 || struct.hasCatalogOutline,
        outlineCount,
      },
      hasPhone,
    };
  } finally {
    await loadingTask.destroy();
  }
}
