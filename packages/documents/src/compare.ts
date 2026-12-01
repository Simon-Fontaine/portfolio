/**
 * Gate #2 PDF Comparison Generator (`npm run doc:compare`).
 *
 * Renders EVERY CV variant (generic + cybersecurity, FR + EN, with and without
 * phone), all 7 cover letters (+ example letter), and the Forem report PDF
 * side by side (Old `@react-pdf/renderer` baseline vs. New HTML + Tailwind CSS
 * + Playwright PDF) at 150 DPI, computing:
 *   - Per-page pixel difference percentage + directional red/blue heatmap PNG
 *   - Interactive Overlay (onion-skin slider) + Heatmap + Side-by-Side modes
 *   - Word-for-word extracted text diff (missing, added, or merged words)
 *   - Structural, ATS, metadata, tagging, outline, font, and privacy checks
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { formatDate } from "../../../tracker/dates";
import {
  buildReport,
  defaultPeriod,
  periodLabel,
  UNCERTAIN_NOTE,
} from "../../../tracker/report";
import { Store } from "../../../tracker/store";
import { EXAMPLES_DIR, loadLetterFile, loadLetters } from "./engine/letter";
import type { PrivateDetails } from "./engine/types";
import { loadVariants } from "./engine/variant";
import {
  closePdfBrowser,
  inspectPdf,
  type PdfInspection,
  renderCv,
  renderForemReportHtmlPdf,
  renderLetter,
} from "./index";
import { getPdfBrowser } from "./pdf/browser";
import { REPO_ROOT } from "./pdf/stamp";
import type { ForemReportData } from "./templates/forem-report-template";

const require = createRequire(import.meta.url);
const OUT_DIR = path.join(REPO_ROOT, "out", "pdf-comparison");
const PAGES_DIR = path.join(OUT_DIR, "pages");
const PDFS_DIR = path.join(OUT_DIR, "pdfs");
const BASELINE_DIR = path.join(REPO_ROOT, "private", "baseline", "pdfs");
const RASTER_DPI = 150;

function readPrivateDetails(): PrivateDetails {
  const env = path.join(REPO_ROOT, ".env.local");
  if (existsSync(env)) process.loadEnvFile(env);
  return { phone: process.env.CV_PHONE?.trim() || undefined };
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

interface RasterPage {
  src: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  rasterWidth: number;
  rasterHeight: number;
}

interface PageDiffResult {
  pageNumber: number;
  heatmapSrc: string;
  widthPx: number;
  heightPx: number;
  diffPercent: number;
  diffPixels: number;
  totalPixels: number;
}

interface WordDiffOp {
  type: "equal" | "removed" | "added";
  words: string[];
}

interface WordDiffSummary {
  ops: WordDiffOp[];
  removedCount: number;
  addedCount: number;
  oldWordCount: number;
  newWordCount: number;
  removedSnippets: string[];
  addedSnippets: string[];
}

interface ComparisonEntry {
  id: string;
  category: "CV" | "Cover Letter" | "Forem Report";
  title: string;
  expectSinglePage: boolean;
  expectPhone: boolean;
  oldPdf: Buffer;
  newPdf: Buffer;
  oldInfo: PdfInspection;
  newInfo: PdfInspection;
  oldImages: RasterPage[];
  newImages: RasterPage[];
  pageDiffs: PageDiffResult[];
  maxDiffPercent: number;
  avgDiffPercent: number;
  wordDiff: WordDiffSummary;
}

/**
 * Compute an exact LCS word-for-word diff between two extracted text strings.
 */
function diffWords(oldText: string, newText: string): WordDiffSummary {
  const a = oldText.split(/\s+/).filter(Boolean);
  const b = newText.split(/\s+/).filter(Boolean);
  const m = a.length;
  const n = b.length;

  // Flat Uint32 DP table for fast LCS even on multi-page Forem reports.
  const stride = n + 1;
  const dp = new Uint32Array((m + 1) * stride);
  for (let i = m - 1; i >= 0; i--) {
    const rowOffset = i * stride;
    const nextRowOffset = (i + 1) * stride;
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
      } else {
        const down = dp[nextRowOffset + j];
        const right = dp[rowOffset + j + 1];
        dp[rowOffset + j] = Math.max(down, right);
      }
    }
  }

  const ops: WordDiffOp[] = [];
  const pushOp = (type: WordDiffOp["type"], word: string) => {
    const last = ops[ops.length - 1];
    if (last && last.type === type) {
      last.words.push(word);
    } else {
      ops.push({ type, words: [word] });
    }
  };

  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      pushOp("equal", a[i]);
      i++;
      j++;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
      pushOp("removed", a[i]);
      i++;
    } else {
      pushOp("added", b[j]);
      j++;
    }
  }
  while (i < m) {
    pushOp("removed", a[i]);
    i++;
  }
  while (j < n) {
    pushOp("added", b[j]);
    j++;
  }

  const removedSnippets = ops
    .filter((op) => op.type === "removed")
    .map((op) => op.words.join(" "));
  const addedSnippets = ops
    .filter((op) => op.type === "added")
    .map((op) => op.words.join(" "));
  const removedCount = ops
    .filter((op) => op.type === "removed")
    .reduce((acc, op) => acc + op.words.length, 0);
  const addedCount = ops
    .filter((op) => op.type === "added")
    .reduce((acc, op) => acc + op.words.length, 0);

  return {
    ops,
    removedCount,
    addedCount,
    oldWordCount: m,
    newWordCount: n,
    removedSnippets,
    addedSnippets,
  };
}

let rasterPagePromise: Promise<import("playwright-core").Page> | null = null;

async function getRasterPage(): Promise<import("playwright-core").Page> {
  if (!rasterPagePromise) {
    rasterPagePromise = (async () => {
      const browser = await getPdfBrowser();
      const pdfjsDir = path.dirname(require.resolve("pdfjs-dist/package.json"));
      const pdfjsScript = readFileSync(
        path.join(pdfjsDir, "legacy", "build", "pdf.min.mjs"),
        "utf8",
      );
      const workerScript = readFileSync(
        path.join(pdfjsDir, "legacy", "build", "pdf.worker.min.mjs"),
        "utf8",
      );

      const page = await browser.newPage({
        viewport: { width: 1800, height: 1400 },
        deviceScaleFactor: 1,
      });
      await page.setContent(
        `<!doctype html><html><body style="margin:0;background:white;"><canvas id="c"></canvas><canvas id="d1"></canvas><canvas id="d2"></canvas><canvas id="dh"></canvas></body></html>`,
      );
      await page.addScriptTag({
        type: "module",
        content: `
          const workerBlob = new Blob([${JSON.stringify(workerScript)}], { type: "text/javascript" });
          const workerUrl = URL.createObjectURL(workerBlob);
          const modBlob = new Blob([${JSON.stringify(pdfjsScript)}], { type: "text/javascript" });
          const pdfjsLib = await import(URL.createObjectURL(modBlob));
          pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

          window.__renderPdf = async (base64, dpi) => {
            const binary = atob(base64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const loadingTask = pdfjsLib.getDocument({ data: bytes });
            const doc = await loadingTask.promise;
            try {
              const out = [];
              const canvas = document.getElementById("c");
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              for (let num = 1; num <= doc.numPages; num++) {
                const p = await doc.getPage(num);
                const cssViewport = p.getViewport({ scale: 96 / 72 });
                const renderViewport = p.getViewport({ scale: dpi / 72 });
                canvas.width = Math.ceil(renderViewport.width);
                canvas.height = Math.ceil(renderViewport.height);
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                await p.render({ canvasContext: ctx, viewport: renderViewport }).promise;
                out.push({
                  dataUrl: canvas.toDataURL("image/png"),
                  widthPx: Math.round(cssViewport.width),
                  heightPx: Math.round(cssViewport.height),
                  rasterWidth: canvas.width,
                  rasterHeight: canvas.height,
                });
              }
              return out;
            } finally {
              await loadingTask.destroy();
            }
          };

          const loadImg = (src) => new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
          });

          // Compare two 150-DPI page renders pixel by pixel and emit a directional heatmap:
          // blue = old ink only, red = new ink only, amber = intensity shift, faint gray = matched ink.
          window.__diffImages = async (oldSrc, newSrc) => {
            const [img1, img2] = await Promise.all([
              oldSrc ? loadImg(oldSrc) : Promise.resolve(null),
              newSrc ? loadImg(newSrc) : Promise.resolve(null),
            ]);
            const w = Math.max(img1 ? img1.width : 0, img2 ? img2.width : 0, 1);
            const h = Math.max(img1 ? img1.height : 0, img2 ? img2.height : 0, 1);

            const c1 = document.getElementById("d1");
            const c2 = document.getElementById("d2");
            const ch = document.getElementById("dh");
            c1.width = c2.width = ch.width = w;
            c1.height = c2.height = ch.height = h;
            const ctx1 = c1.getContext("2d", { willReadFrequently: true });
            const ctx2 = c2.getContext("2d", { willReadFrequently: true });
            const ctxh = ch.getContext("2d", { willReadFrequently: true });

            ctx1.fillStyle = "#ffffff";
            ctx1.fillRect(0, 0, w, h);
            if (img1) ctx1.drawImage(img1, 0, 0);

            ctx2.fillStyle = "#ffffff";
            ctx2.fillRect(0, 0, w, h);
            if (img2) ctx2.drawImage(img2, 0, 0);

            const d1 = ctx1.getImageData(0, 0, w, h).data;
            const d2 = ctx2.getImageData(0, 0, w, h).data;
            const out = ctxh.createImageData(w, h);
            const dh = out.data;

            const THRESHOLD = 24;
            let diffPixels = 0;
            const totalPixels = w * h;

            for (let i = 0; i < d1.length; i += 4) {
              const l1 = (d1[i] * 299 + d1[i + 1] * 587 + d1[i + 2] * 114) / 1000;
              const l2 = (d2[i] * 299 + d2[i + 1] * 587 + d2[i + 2] * 114) / 1000;
              const maxDelta = Math.max(
                Math.abs(d1[i] - d2[i]),
                Math.abs(d1[i + 1] - d2[i + 1]),
                Math.abs(d1[i + 2] - d2[i + 2]),
              );
              if (maxDelta > THRESHOLD) {
                diffPixels++;
                if (l1 + THRESHOLD < l2) {
                  // Ink present in OLD only → Blue
                  dh[i] = 37;
                  dh[i + 1] = 99;
                  dh[i + 2] = 235;
                  dh[i + 3] = 255;
                } else if (l2 + THRESHOLD < l1) {
                  // Ink present in NEW only → Red
                  dh[i] = 220;
                  dh[i + 1] = 38;
                  dh[i + 2] = 38;
                  dh[i + 3] = 255;
                } else {
                  // Both have ink with different weight/tint → Amber
                  dh[i] = 217;
                  dh[i + 1] = 119;
                  dh[i + 2] = 6;
                  dh[i + 3] = 255;
                }
              } else {
                // Matched pixel: white stays near-white, matched ink fades to light cool gray for spatial context.
                const gray = Math.round(252 - (255 - l2) * 0.2);
                dh[i] = gray;
                dh[i + 1] = gray;
                dh[i + 2] = gray;
                dh[i + 3] = 255;
              }
            }
            ctxh.putImageData(out, 0, 0);
            return {
              heatmapDataUrl: ch.toDataURL("image/png"),
              diffPixels,
              totalPixels,
              diffPercent: Math.round((diffPixels / totalPixels) * 10000) / 100,
            };
          };
        `,
      });
      await page.waitForFunction(
        () =>
          typeof (window as unknown as { __renderPdf?: unknown })
            .__renderPdf === "function" &&
          typeof (window as unknown as { __diffImages?: unknown })
            .__diffImages === "function",
      );
      return page;
    })();
  }
  return rasterPagePromise;
}

async function rasterizePdfPages(
  pdf: Buffer,
  prefix: string,
): Promise<RasterPage[]> {
  const page = await getRasterPage();
  const rendered = await page.evaluate(
    async ({ b64, dpi }: { b64: string; dpi: number }) => {
      const fn = (
        window as unknown as {
          __renderPdf: (
            s: string,
            d: number,
          ) => Promise<
            {
              dataUrl: string;
              widthPx: number;
              heightPx: number;
              rasterWidth: number;
              rasterHeight: number;
            }[]
          >;
        }
      ).__renderPdf;
      return fn(b64, dpi);
    },
    { b64: pdf.toString("base64"), dpi: RASTER_DPI },
  );

  return rendered.map((item, idx) => {
    const fileName = `${prefix}-p${idx + 1}.png`;
    const base64 = item.dataUrl.replace(/^data:image\/png;base64,/, "");
    writeFileSync(
      path.join(PAGES_DIR, fileName),
      Buffer.from(base64, "base64"),
    );
    return {
      src: `pages/${fileName}`,
      dataUrl: item.dataUrl,
      widthPx: item.widthPx,
      heightPx: item.heightPx,
      rasterWidth: item.rasterWidth,
      rasterHeight: item.rasterHeight,
    };
  });
}

async function computePageDiffs(
  id: string,
  oldPages: RasterPage[],
  newPages: RasterPage[],
): Promise<PageDiffResult[]> {
  const page = await getRasterPage();
  const pageCount = Math.max(oldPages.length, newPages.length);
  const results: PageDiffResult[] = [];

  for (let i = 0; i < pageCount; i++) {
    const oldP = oldPages[i];
    const newP = newPages[i];
    const diff = await page.evaluate(
      async ({ o, n }: { o: string | null; n: string | null }) => {
        const fn = (
          window as unknown as {
            __diffImages: (
              a: string | null,
              b: string | null,
            ) => Promise<{
              heatmapDataUrl: string;
              diffPixels: number;
              totalPixels: number;
              diffPercent: number;
            }>;
          }
        ).__diffImages;
        return fn(o, n);
      },
      { o: oldP?.dataUrl ?? null, n: newP?.dataUrl ?? null },
    );
    const fileName = `${id}-diff-p${i + 1}.png`;
    const base64 = diff.heatmapDataUrl.replace(/^data:image\/png;base64,/, "");
    writeFileSync(
      path.join(PAGES_DIR, fileName),
      Buffer.from(base64, "base64"),
    );
    results.push({
      pageNumber: i + 1,
      heatmapSrc: `pages/${fileName}`,
      widthPx: Math.max(oldP?.widthPx ?? 0, newP?.widthPx ?? 0),
      heightPx: Math.max(oldP?.heightPx ?? 0, newP?.heightPx ?? 0),
      diffPercent: diff.diffPercent,
      diffPixels: diff.diffPixels,
      totalPixels: diff.totalPixels,
    });
  }
  return results;
}

async function closeRasterPage() {
  if (!rasterPagePromise) return;
  const pending = rasterPagePromise;
  rasterPagePromise = null;
  const page = await pending.catch(() => null);
  await page?.close();
}

function buildForemDataFromTracker(): ForemReportData {
  const store = new Store();
  const data = store.read();
  const period = defaultPeriod(data, "2026-12-01");
  const report = buildReport(data, period, "2026-12-01");
  return {
    owner: report.owner,
    periodText: periodLabel(report.period),
    generatedFormatted: formatDate(report.generated),
    summary: report.summary,
    applications: report.applications.map((r) => ({
      number: r.number,
      date: r.date,
      dateFormatted: formatDate(r.date),
      company: r.company,
      location: r.location,
      contact: r.contact,
      position: r.position,
      kind: r.kind,
      channel: r.channel,
      reference: r.reference,
      acknowledgedFormatted: formatDate(r.acknowledged) || undefined,
      respondedFormatted: formatDate(r.responded) || undefined,
      status: r.status,
      timeline: r.timeline,
    })),
    activities: report.activities.map((r) => ({
      dateFormatted: formatDate(r.date),
      kind: r.kind,
      organisation: r.organisation,
      title: r.title,
      detail: r.detail,
      outcome: r.outcome,
    })),
    uncertainNote: report.hasUncertainDates ? UNCERTAIN_NOTE : undefined,
  };
}

function checkSummary(entry: ComparisonEntry) {
  const pageOk = entry.expectSinglePage
    ? entry.newInfo.pageCount === 1
    : entry.newInfo.pageCount >= 1;
  const fontOk = entry.newInfo.fonts.some((f) => /SourceSans3/i.test(f));
  const linksOk =
    entry.oldInfo.links.length === 0 ||
    entry.newInfo.links.length >= entry.oldInfo.links.length;
  const phoneOk = entry.expectPhone
    ? entry.newInfo.hasPhone === entry.oldInfo.hasPhone
    : !entry.newInfo.hasPhone;
  const metaOk = Boolean(
    entry.newInfo.metadata.title &&
      entry.newInfo.metadata.author &&
      entry.newInfo.metadata.language &&
      entry.newInfo.metadata.isTagged,
  );
  return {
    pageOk,
    fontOk,
    linksOk,
    phoneOk,
    metaOk,
    allOk: pageOk && fontOk && linksOk && phoneOk && metaOk,
  };
}

function renderWordDiffHtml(diff: WordDiffSummary): string {
  if (diff.removedCount === 0 && diff.addedCount === 0) {
    return `<p class="word-exact">Exact word-for-word match (${diff.oldWordCount} words).</p>`;
  }
  const tokens = diff.ops
    .map((op) => {
      const text = escapeHtml(op.words.join(" "));
      if (op.type === "equal") return `<span>${text}</span>`;
      if (op.type === "removed") return `<del>${text}</del>`;
      return `<ins>${text}</ins>`;
    })
    .join(" ");
  return `<p class="word-stats">Removed: <strong>${diff.removedCount}</strong> · Added: <strong>${diff.addedCount}</strong> (Old ${diff.oldWordCount} words → New ${diff.newWordCount} words)</p><div class="word-diff">${tokens}</div>`;
}

async function main() {
  mkdirSync(PAGES_DIR, { recursive: true });
  mkdirSync(PDFS_DIR, { recursive: true });

  const details = readPrivateDetails();
  const hasLocalPhone = Boolean(details.phone);
  const variants = loadVariants();
  const entries: ComparisonEntry[] = [];

  async function addEntry(item: {
    id: string;
    category: ComparisonEntry["category"];
    title: string;
    expectSinglePage: boolean;
    expectPhone: boolean;
    oldPdf: Buffer;
    newPdf: Buffer;
  }) {
    writeFileSync(path.join(PDFS_DIR, `${item.id}-old.pdf`), item.oldPdf);
    writeFileSync(path.join(PDFS_DIR, `${item.id}-new.pdf`), item.newPdf);
    const [oldInfo, newInfo] = await Promise.all([
      inspectPdf(item.oldPdf),
      inspectPdf(item.newPdf),
    ]);
    const oldImages = await rasterizePdfPages(item.oldPdf, `${item.id}-old`);
    const newImages = await rasterizePdfPages(item.newPdf, `${item.id}-new`);
    const pageDiffs = await computePageDiffs(item.id, oldImages, newImages);
    const maxDiffPercent = Math.max(...pageDiffs.map((p) => p.diffPercent));
    const avgDiffPercent =
      Math.round(
        (pageDiffs.reduce((s, p) => s + p.diffPercent, 0) / pageDiffs.length) *
          100,
      ) / 100;
    const wordDiff = diffWords(oldInfo.text, newInfo.text);

    entries.push({
      ...item,
      oldInfo,
      newInfo,
      oldImages,
      newImages,
      pageDiffs,
      maxDiffPercent,
      avgDiffPercent,
      wordDiff,
    });
    const status = checkSummary(entries[entries.length - 1]);
    const perPageStr = pageDiffs
      .map((p) => `p${p.pageNumber}:${p.diffPercent.toFixed(2)}%`)
      .join(" ");
    console.log(
      `${status.allOk ? "✓" : "✗"} ${item.title} | ${oldInfo.pageCount}p→${newInfo.pageCount}p | pxDiff=[${perPageStr}] | wordDiff=-${wordDiff.removedCount}/+${wordDiff.addedCount}`,
    );
    if (wordDiff.removedCount > 0 || wordDiff.addedCount > 0) {
      console.log(
        `    removed: ${JSON.stringify(wordDiff.removedSnippets.slice(0, 6))}`,
      );
      console.log(
        `    added:   ${JSON.stringify(wordDiff.addedSnippets.slice(0, 6))}`,
      );
    }
  }

  // 1. All CV variants (generic & cybersecurity) × FR/EN × without phone & with phone
  for (const variant of variants) {
    for (const locale of variant.languages) {
      const langUpper = locale.toUpperCase();
      const publicBaselinePath = path.join(
        BASELINE_DIR,
        "public",
        `${variant.name}_${langUpper}.pdf`,
      );
      if (existsSync(publicBaselinePath)) {
        const oldNoPhone = readFileSync(publicBaselinePath);
        const newNoPhone = await renderCv(variant, locale, {});
        await addEntry({
          id: `cv-${variant.id}-${locale}-nophone`,
          category: "CV",
          title: `CV ${variant.id} (${langUpper}) — without phone`,
          expectSinglePage: true,
          expectPhone: false,
          oldPdf: oldNoPhone,
          newPdf: newNoPhone,
        });
      }

      const oldWithPhone = readFileSync(
        path.join(BASELINE_DIR, "cvs", `${variant.name}_${langUpper}.pdf`),
      );
      const newWithPhone = await renderCv(variant, locale, details);
      await addEntry({
        id: `cv-${variant.id}-${locale}-phone`,
        category: "CV",
        title: `CV ${variant.id} (${langUpper}) — with phone`,
        expectSinglePage: true,
        expectPhone: hasLocalPhone,
        oldPdf: oldWithPhone,
        newPdf: newWithPhone,
      });
    }
  }

  // 2. All 7 private cover letters + example letter
  const letters = [
    ...loadLetters(),
    loadLetterFile(path.join(EXAMPLES_DIR, "letter.example.md")),
  ];
  for (const letter of letters) {
    const baselineFile = path.join(
      BASELINE_DIR,
      "letters",
      `${letter.name}.pdf`,
    );
    if (!existsSync(baselineFile)) continue;
    const isExample = letter.id === "letter.example";
    const oldPdf = readFileSync(baselineFile);
    const newPdf = await renderLetter(
      letter,
      variants,
      isExample ? {} : details,
    );
    await addEntry({
      id: `letter-${letter.id.replace(/[^a-z0-9_-]/gi, "-")}`,
      category: "Cover Letter",
      title: `Cover Letter: ${letter.name} (${letter.lang.toUpperCase()})`,
      expectSinglePage: true,
      expectPhone: !isExample && hasLocalPhone,
      oldPdf,
      newPdf,
    });
  }

  // 3. Forem report PDF
  const foremBaseline = path.join(
    BASELINE_DIR,
    "forem",
    "Releve_demarches.pdf",
  );
  if (existsSync(foremBaseline)) {
    const oldPdf = readFileSync(foremBaseline);
    const newPdf = await renderForemReportHtmlPdf(buildForemDataFromTracker());
    await addEntry({
      id: "forem-report",
      category: "Forem Report",
      title: "Forem Report (Relevé des démarches, A4 landscape)",
      expectSinglePage: false,
      expectPhone: false,
      oldPdf,
      newPdf,
    });
  }

  const badge = (ok: boolean, label: string) =>
    `<span class="badge ${ok ? "pass" : "fail"}">${ok ? "PASS" : "FAIL"} · ${escapeHtml(label)}</span>`;

  const diffBadge = (pct: number) => {
    const cls = pct <= 2 ? "pass" : pct <= 6 ? "warn" : "fail";
    return `<span class="badge ${cls}">${pct.toFixed(2)}%</span>`;
  };

  const summaryRows = entries
    .map((e) => {
      const s = checkSummary(e);
      const wordOk =
        e.wordDiff.removedCount === 0 && e.wordDiff.addedCount === 0;
      return `<tr>
        <td><a href="#${e.id}">${escapeHtml(e.title)}</a></td>
        <td>${e.category}</td>
        <td>${badge(s.pageOk, `${e.oldInfo.pageCount}p → ${e.newInfo.pageCount}p`)}</td>
        <td>${e.pageDiffs.map((p) => `p${p.pageNumber}: ${diffBadge(p.diffPercent)}`).join(" ")}</td>
        <td>${badge(wordOk, wordOk ? "exact" : `-${e.wordDiff.removedCount}/+${e.wordDiff.addedCount}`)}</td>
        <td>${badge(s.linksOk, `${e.oldInfo.links.length} → ${e.newInfo.links.length}`)}</td>
        <td>${badge(s.phoneOk, e.expectPhone ? (e.newInfo.hasPhone ? "present" : "missing") : e.newInfo.hasPhone ? "LEAKED" : "absent")}</td>
        <td>${badge(s.metaOk, `${e.newInfo.metadata.language ?? "?"} · ${e.newInfo.metadata.isTagged ? "tagged" : "untagged"}`)}</td>
      </tr>`;
    })
    .join("\n");

  const sections = entries
    .map((e) => {
      const s = checkSummary(e);
      const renderStack = (
        label: string,
        pdfHref: string,
        imgs: RasterPage[],
        info: PdfInspection,
      ) => `<div class="col">
        <div class="col-head">
          <strong>${label}</strong>
          <span>${info.pageCount} page(s) · ${Math.round(readFileSync(path.join(OUT_DIR, pdfHref)).length / 1024)} KB · <a href="${pdfHref}" target="_blank">Open PDF</a></span>
        </div>
        <div class="pages">
          ${imgs
            .map(
              (img, idx) =>
                `<figure class="sheet"><figcaption>Page ${idx + 1} (${img.widthPx}×${img.heightPx}px @ 100%, rasterized ${RASTER_DPI} DPI)</figcaption><img src="${img.src}" width="${img.widthPx}" height="${img.heightPx}" alt="${escapeHtml(label)} page ${idx + 1}" /></figure>`,
            )
            .join("")}
        </div>
      </div>`;

      const overlayPages = e.pageDiffs
        .map((pd, idx) => {
          const oldImg = e.oldImages[idx];
          const newImg = e.newImages[idx];
          return `<div class="diff-page-row">
            <figure class="sheet">
              <figcaption>Page ${pd.pageNumber} — Interactive Overlay (slider blends Old → New)</figcaption>
              <div class="overlay-stage" style="width:${pd.widthPx}px;height:${pd.heightPx}px">
                ${oldImg ? `<img class="layer-old" src="${oldImg.src}" width="${oldImg.widthPx}" height="${oldImg.heightPx}" alt="Old page ${pd.pageNumber}" />` : ""}
                ${newImg ? `<img class="layer-new" src="${newImg.src}" width="${newImg.widthPx}" height="${newImg.heightPx}" alt="New page ${pd.pageNumber}" />` : ""}
              </div>
            </figure>
            <figure class="sheet">
              <figcaption>Page ${pd.pageNumber} — Pixel Diff Heatmap (${pd.diffPercent.toFixed(2)}% diff · ${pd.diffPixels.toLocaleString()} / ${pd.totalPixels.toLocaleString()} px @ ${RASTER_DPI} DPI · <span style="color:#2563eb">blue=old only</span>, <span style="color:#dc2626">red=new only</span>)</figcaption>
              <img src="${pd.heatmapSrc}" width="${pd.widthPx}" height="${pd.heightPx}" alt="Diff heatmap page ${pd.pageNumber}" />
            </figure>
          </div>`;
        })
        .join("\n");

      return `<section id="${e.id}" class="doc-card">
        <div class="doc-head">
          <div>
            <h2>${escapeHtml(e.title)}</h2>
            <div class="badges">
              ${badge(s.pageOk, `Pages: ${e.newInfo.pageCount}`)}
              ${diffBadge(e.maxDiffPercent)}
              ${badge(e.wordDiff.removedCount === 0 && e.wordDiff.addedCount === 0, e.wordDiff.removedCount === 0 && e.wordDiff.addedCount === 0 ? "Words: exact" : `Words: -${e.wordDiff.removedCount}/+${e.wordDiff.addedCount}`)}
              ${badge(s.fontOk, `Fonts: ${e.newInfo.fonts.join(", ")}`)}
              ${badge(s.linksOk, `Links: ${e.newInfo.links.length}`)}
              ${badge(s.phoneOk, e.expectPhone ? "Phone present" : "No phone")}
              ${badge(s.metaOk, `Meta: lang=${e.newInfo.metadata.language ?? "?"} tagged=${e.newInfo.metadata.isTagged} outline=${e.newInfo.metadata.hasOutline}`)}
            </div>
          </div>
          <a class="top-link" href="#summary">↑ Summary</a>
        </div>

        <div class="view-side-by-side">
          <div class="side-by-side">
            ${renderStack("OLD (@react-pdf/renderer baseline)", `pdfs/${e.id}-old.pdf`, e.oldImages, e.oldInfo)}
            ${renderStack("NEW (HTML + Tailwind print + Playwright)", `pdfs/${e.id}-new.pdf`, e.newImages, e.newInfo)}
          </div>
        </div>

        <div class="view-diff-mode">
          ${overlayPages}
        </div>

        <details class="details-box" ${e.wordDiff.removedCount > 0 || e.wordDiff.addedCount > 0 ? "open" : ""}>
          <summary>Word-for-word extracted text diff &amp; clickable links (ATS check)</summary>
          ${renderWordDiffHtml(e.wordDiff)}
          <div class="text-grid">
            <div>
              <h3>OLD extracted text</h3>
              <pre>${escapeHtml(e.oldInfo.text)}</pre>
              <h4>OLD links (${e.oldInfo.links.length})</h4>
              <ul>${e.oldInfo.links.map((u) => `<li><code>${escapeHtml(u)}</code></li>`).join("")}</ul>
            </div>
            <div>
              <h3>NEW extracted text</h3>
              <pre>${escapeHtml(e.newInfo.text)}</pre>
              <h4>NEW links (${e.newInfo.links.length})</h4>
              <ul>${e.newInfo.links.map((u) => `<li><code>${escapeHtml(u)}</code></li>`).join("")}</ul>
            </div>
          </div>
        </details>
      </section>`;
    })
    .join("\n");

  const allPassCount = entries.filter((e) => checkSummary(e).allOk).length;
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Review Gate #2 — PDF Visual &amp; Text Comparison (150 DPI)</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, sans-serif; --overlay-opacity: 0.5; }
  body { margin: 0; padding: 24px; background: #f6f4f0; color: #1f1a17; }
  header.hero { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; position: sticky; top: 0; background: #f6f4f0; padding: 12px 0; z-index: 20; border-bottom: 1px solid #e2dbd0; }
  h1 { margin: 0; font-size: 22px; }
  .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .controls button { padding: 7px 13px; border-radius: 999px; border: 1px solid #d5cec4; background: white; font-weight: 600; cursor: pointer; font-size: 13px; }
  .controls button.active { background: #b4532a; color: white; border-color: #b4532a; }
  .slider-wrap { display: none; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; background: white; padding: 6px 12px; border-radius: 999px; border: 1px solid #d5cec4; }
  body.diff-mode .slider-wrap { display: inline-flex; }
  table.summary { width: 100%; border-collapse: collapse; background: white; border-radius: 12px; overflow: hidden; margin-bottom: 32px; font-size: 13px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
  table.summary th, table.summary td { padding: 9px 11px; text-align: left; border-bottom: 1px solid #ebe6de; }
  table.summary th { background: #efebe4; font-weight: 700; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
  .badge.pass { background: #dcfce7; color: #166534; }
  .badge.warn { background: #fef3c7; color: #92400e; }
  .badge.fail { background: #fee2e2; color: #991b1b; }
  .doc-card { background: white; border-radius: 16px; padding: 20px; margin-bottom: 32px; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
  .doc-head h2 { margin: 0 0 8px; font-size: 19px; }
  .badges { display: flex; flex-wrap: wrap; gap: 6px; }
  .top-link { font-size: 13px; color: #b4532a; text-decoration: none; font-weight: 600; }
  .view-diff-mode { display: none; }
  body.diff-mode .view-side-by-side { display: none; }
  body.diff-mode .view-diff-mode { display: block; }
  .side-by-side, .diff-page-row { display: flex; gap: 24px; overflow-x: auto; padding-bottom: 8px; align-items: flex-start; }
  .diff-page-row { margin-bottom: 20px; }
  .col { flex: 0 0 auto; }
  body.fit-mode .side-by-side, body.fit-mode .diff-page-row { display: grid; grid-template-columns: 1fr 1fr; overflow-x: visible; }
  body.fit-mode .col { min-width: 0; }
  body.fit-mode .sheet img { width: 100%; height: auto; }
  body.fit-mode .overlay-stage { width: 100% !important; height: auto !important; aspect-ratio: 210 / 297; }
  .overlay-stage { position: relative; border: 1px solid #d4cfc7; box-shadow: 0 2px 10px rgba(0,0,0,.08); background: white; }
  .overlay-stage img { position: absolute; inset: 0; width: 100%; height: 100%; border: none; box-shadow: none; }
  .overlay-stage .layer-new { opacity: var(--overlay-opacity); mix-blend-mode: multiply; }
  .col-head { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; margin-bottom: 8px; padding: 6px 10px; background: #f3efe9; border-radius: 8px; }
  .pages { display: flex; flex-direction: column; gap: 16px; }
  figure.sheet { margin: 0; }
  figure.sheet figcaption { font-size: 11px; color: #555; margin-bottom: 4px; }
  figure.sheet img { display: block; border: 1px solid #d4cfc7; box-shadow: 0 2px 10px rgba(0,0,0,.08); background: white; }
  .details-box { margin-top: 16px; border: 1px solid #e5dfd7; border-radius: 10px; padding: 10px 14px; background: #faf8f5; }
  .details-box summary { cursor: pointer; font-weight: 650; font-size: 13px; }
  .word-exact { color: #166534; font-size: 13px; font-weight: 600; margin: 10px 0 6px; }
  .word-stats { font-size: 13px; margin: 10px 0 6px; }
  .word-diff { background: white; border: 1px solid #e5dfd7; border-radius: 8px; padding: 10px; font-size: 12px; line-height: 1.5; max-height: 240px; overflow: auto; }
  .word-diff del { background: #fee2e2; color: #991b1b; text-decoration: line-through; padding: 0 2px; border-radius: 3px; }
  .word-diff ins { background: #dcfce7; color: #166534; text-decoration: none; padding: 0 2px; border-radius: 3px; font-weight: 600; }
  .text-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
  .text-grid pre { margin: 0; padding: 10px; background: white; border: 1px solid #e5dfd7; border-radius: 8px; font-size: 11.5px; line-height: 1.4; white-space: pre-wrap; max-height: 360px; overflow: auto; }
  .text-grid ul { margin: 4px 0 0; padding-left: 18px; font-size: 12px; }
</style>
</head>
<body>
  <header id="summary" class="hero">
    <div>
      <h1>Review Gate #2 — PDF Visual &amp; Text Comparison (${allPassCount}/${entries.length} structural PASS · ${RASTER_DPI} DPI)</h1>
      <p style="margin:4px 0 0;color:#555;font-size:13px;">Old (@react-pdf/renderer baseline) vs. New (HTML + Tailwind CSS @media print + Playwright) — pixel diff heatmap, onion-skin overlay, and word-for-word ATS diff.</p>
    </div>
    <div class="controls">
      <button type="button" id="btn-100" class="active" onclick="setMode('side-100')">Side-by-Side 100%</button>
      <button type="button" id="btn-fit" onclick="setMode('side-fit')">Side-by-Side Fit</button>
      <button type="button" id="btn-diff" onclick="setMode('diff')">Overlay + Heatmap</button>
      <label class="slider-wrap">
        <span>Old</span>
        <input type="range" min="0" max="100" value="50" oninput="document.documentElement.style.setProperty('--overlay-opacity', this.value / 100)" />
        <span>New</span>
      </label>
    </div>
  </header>

  <table class="summary">
    <thead>
      <tr>
        <th>Document</th>
        <th>Kind</th>
        <th>Pages</th>
        <th>Pixel Diff (${RASTER_DPI} DPI)</th>
        <th>Word Diff</th>
        <th>Links</th>
        <th>Phone</th>
        <th>Metadata &amp; Tags</th>
      </tr>
    </thead>
    <tbody>
      ${summaryRows}
    </tbody>
  </table>

  ${sections}

  <script>
    function setMode(mode) {
      document.body.classList.remove('fit-mode', 'diff-mode');
      document.querySelectorAll('.controls button').forEach((b) => b.classList.remove('active'));
      if (mode === 'side-100') {
        document.getElementById('btn-100').classList.add('active');
      } else if (mode === 'side-fit') {
        document.body.classList.add('fit-mode');
        document.getElementById('btn-fit').classList.add('active');
      } else {
        document.body.classList.add('diff-mode');
        document.getElementById('btn-diff').classList.add('active');
      }
    }
  </script>
</body>
</html>`;

  const indexPath = path.join(OUT_DIR, "index.html");
  writeFileSync(indexPath, html);
  console.log(
    `\n✓ Comparison page ready (${allPassCount}/${entries.length} PASS): ${path.relative(REPO_ROOT, indexPath)}`,
  );
}

try {
  await main();
} finally {
  await closeRasterPage();
  await closePdfBrowser();
}
