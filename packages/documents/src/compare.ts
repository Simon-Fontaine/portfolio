/**
 * Gate #2 PDF Comparison Generator (`npm run doc:compare`).
 *
 * Renders EVERY CV variant (generic + cybersecurity, FR + EN, with and without
 * phone), all 7 cover letters (+ example letter), and the Forem report PDF
 * side by side (Old `@react-pdf/renderer` baseline vs. New HTML + Tailwind CSS
 * + Playwright PDF) at 100% zoom, with reading-order extracted text and a full
 * pass/fail summary table.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { type Locale, localize } from "@portfolio/content";
import { profile } from "@portfolio/content/master";
import { renderToBuffer } from "@react-pdf/renderer";
import { createElement } from "react";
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
import { applyVariant, loadVariants } from "./engine/variant";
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
import { CvDocument as LegacyCvDocument } from "./render/cv";
import { getLabels } from "./render/labels";
import type { ForemReportData } from "./templates/forem-report-template";

const require = createRequire(import.meta.url);
const OUT_DIR = path.join(REPO_ROOT, "out", "pdf-comparison");
const PAGES_DIR = path.join(OUT_DIR, "pages");
const PDFS_DIR = path.join(OUT_DIR, "pdfs");
const BASELINE_DIR = path.join(REPO_ROOT, "private", "baseline", "pdfs");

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
  oldImages: { src: string; widthPx: number; heightPx: number }[];
  newImages: { src: string; widthPx: number; heightPx: number }[];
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
        viewport: { width: 1600, height: 1200 },
        deviceScaleFactor: 1,
      });
      await page.setContent(
        `<!doctype html><html><body style="margin:0;background:white;"><canvas id="c"></canvas></body></html>`,
      );
      await page.addScriptTag({
        type: "module",
        content: `
          const workerBlob = new Blob([${JSON.stringify(workerScript)}], { type: "text/javascript" });
          const workerUrl = URL.createObjectURL(workerBlob);
          const modBlob = new Blob([${JSON.stringify(pdfjsScript)}], { type: "text/javascript" });
          const pdfjsLib = await import(URL.createObjectURL(modBlob));
          pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
          window.__renderPdf = async (base64) => {
            const binary = atob(base64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const loadingTask = pdfjsLib.getDocument({ data: bytes });
            const doc = await loadingTask.promise;
            try {
              const out = [];
              const canvas = document.getElementById("c");
              const ctx = canvas.getContext("2d");
              for (let num = 1; num <= doc.numPages; num++) {
                const p = await doc.getPage(num);
                // 100% CSS zoom at 96dpi = 96/72 = 4/3; rasterize at 2x for crisp HiDPI text.
                const cssViewport = p.getViewport({ scale: 96 / 72 });
                const renderViewport = p.getViewport({ scale: (96 / 72) * 2 });
                canvas.width = Math.ceil(renderViewport.width);
                canvas.height = Math.ceil(renderViewport.height);
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                await p.render({ canvasContext: ctx, viewport: renderViewport }).promise;
                out.push({
                  dataUrl: canvas.toDataURL("image/png"),
                  widthPx: Math.round(cssViewport.width),
                  heightPx: Math.round(cssViewport.height),
                });
              }
              return out;
            } finally {
              await loadingTask.destroy();
            }
          };
        `,
      });
      await page.waitForFunction(
        () =>
          typeof (window as unknown as { __renderPdf?: unknown })
            .__renderPdf === "function",
      );
      return page;
    })();
  }
  return rasterPagePromise;
}

/**
 * Render each page of a PDF to crisp 2x PNG images displayed at exact 100% CSS
 * dimensions (96dpi: pt * 96 / 72) using `pdfjs-dist` inside Playwright Chrome.
 */
async function rasterizePdfPages(
  pdf: Buffer,
  prefix: string,
): Promise<{ src: string; widthPx: number; heightPx: number }[]> {
  const page = await getRasterPage();
  const rendered = await page.evaluate(async (b64: string) => {
    const fn = (
      window as unknown as {
        __renderPdf: (
          s: string,
        ) => Promise<{ dataUrl: string; widthPx: number; heightPx: number }[]>;
      }
    ).__renderPdf;
    return fn(b64);
  }, pdf.toString("base64"));

  return rendered.map((item, idx) => {
    const fileName = `${prefix}-p${idx + 1}.png`;
    const base64 = item.dataUrl.replace(/^data:image\/png;base64,/, "");
    writeFileSync(
      path.join(PAGES_DIR, fileName),
      Buffer.from(base64, "base64"),
    );
    return {
      src: `pages/${fileName}`,
      widthPx: item.widthPx,
      heightPx: item.heightPx,
    };
  });
}

async function closeRasterPage() {
  if (!rasterPagePromise) return;
  const pending = rasterPagePromise;
  rasterPagePromise = null;
  const page = await pending.catch(() => null);
  await page?.close();
}

async function legacyCvNoPhone(variantId: string, locale: Locale) {
  const variants = loadVariants();
  const variant = variants.find((v) => v.id === variantId);
  if (!variant) throw new Error(`Unknown variant ${variantId}`);
  const resolved = localize(applyVariant(profile, variant), locale);
  const element = createElement(LegacyCvDocument, {
    profile: resolved,
    locale,
    labels: getLabels(locale),
    details: {},
  }) as unknown as Parameters<typeof renderToBuffer>[0];
  return renderToBuffer(element);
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
    entries.push({
      ...item,
      oldInfo,
      newInfo,
      oldImages,
      newImages,
    });
    const status = checkSummary(entries[entries.length - 1]);
    console.log(
      `${status.allOk ? "✓" : "✗"} ${item.title} | old=${oldInfo.pageCount}p new=${newInfo.pageCount}p | links=${oldInfo.links.length}→${newInfo.links.length} | phone=${newInfo.hasPhone}`,
    );
  }

  // 1. All CV variants (generic & cybersecurity) × FR/EN × without phone & with phone
  for (const variant of variants) {
    for (const locale of variant.languages) {
      const langUpper = locale.toUpperCase();
      // Public / no phone
      const oldNoPhone = variant.publish
        ? readFileSync(
            path.join(
              BASELINE_DIR,
              "public",
              `${variant.name}_${langUpper}.pdf`,
            ),
          )
        : await legacyCvNoPhone(variant.id, locale);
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

      // Private / with phone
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

  const summaryRows = entries
    .map((e) => {
      const s = checkSummary(e);
      return `<tr>
        <td><a href="#${e.id}">${escapeHtml(e.title)}</a></td>
        <td>${e.category}</td>
        <td>${badge(s.pageOk, `${e.oldInfo.pageCount}p → ${e.newInfo.pageCount}p`)}</td>
        <td>${badge(s.fontOk, e.newInfo.fonts.join(", ") || "none")}</td>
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
        imgs: ComparisonEntry["oldImages"],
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
                `<figure class="sheet"><figcaption>Page ${idx + 1} (${img.widthPx}×${img.heightPx}px @ 100%)</figcaption><img src="${img.src}" width="${img.widthPx}" height="${img.heightPx}" alt="${escapeHtml(label)} page ${idx + 1}" /></figure>`,
            )
            .join("")}
        </div>
      </div>`;

      return `<section id="${e.id}" class="doc-card">
        <div class="doc-head">
          <div>
            <h2>${escapeHtml(e.title)}</h2>
            <div class="badges">
              ${badge(s.pageOk, `Pages: ${e.newInfo.pageCount}`)}
              ${badge(s.fontOk, `Fonts: ${e.newInfo.fonts.join(", ")}`)}
              ${badge(s.linksOk, `Links: ${e.newInfo.links.length}`)}
              ${badge(s.phoneOk, e.expectPhone ? "Phone present" : "No phone")}
              ${badge(s.metaOk, `Meta: lang=${e.newInfo.metadata.language ?? "?"} tagged=${e.newInfo.metadata.isTagged} outline=${e.newInfo.metadata.hasOutline}`)}
            </div>
          </div>
          <a class="top-link" href="#summary">↑ Summary</a>
        </div>
        <div class="side-by-side">
          ${renderStack("OLD (@react-pdf/renderer baseline)", `pdfs/${e.id}-old.pdf`, e.oldImages, e.oldInfo)}
          ${renderStack("NEW (HTML + Tailwind print + Playwright)", `pdfs/${e.id}-new.pdf`, e.newImages, e.newInfo)}
        </div>
        <details class="details-box">
          <summary>Extracted reading-order text &amp; clickable links (ATS check)</summary>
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
<title>Review Gate #2 — PDF Comparison (Old @react-pdf vs New Tailwind Print)</title>
<style>
  :root { color-scheme: light; font-family: system-ui, -apple-system, sans-serif; }
  body { margin: 0; padding: 24px; background: #f6f4f0; color: #1f1a17; }
  header.hero { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 24px; }
  h1 { margin: 0; font-size: 24px; }
  .controls { display: flex; gap: 8px; align-items: center; }
  .controls button { padding: 8px 14px; border-radius: 999px; border: 1px solid #d5cec4; background: white; font-weight: 600; cursor: pointer; }
  .controls button.active { background: #b4532a; color: white; border-color: #b4532a; }
  table.summary { width: 100%; border-collapse: collapse; background: white; border-radius: 12px; overflow: hidden; margin-bottom: 32px; font-size: 13px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
  table.summary th, table.summary td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #ebe6de; }
  table.summary th { background: #efebe4; font-weight: 700; }
  .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; white-space: nowrap; }
  .badge.pass { background: #dcfce7; color: #166534; }
  .badge.fail { background: #fee2e2; color: #991b1b; }
  .doc-card { background: white; border-radius: 16px; padding: 20px; margin-bottom: 32px; box-shadow: 0 1px 4px rgba(0,0,0,.06); }
  .doc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
  .doc-head h2 { margin: 0 0 8px; font-size: 19px; }
  .badges { display: flex; flex-wrap: wrap; gap: 6px; }
  .top-link { font-size: 13px; color: #b4532a; text-decoration: none; font-weight: 600; }
  .side-by-side { display: flex; gap: 24px; overflow-x: auto; padding-bottom: 8px; align-items: flex-start; }
  .col { flex: 0 0 auto; }
  body.fit-mode .side-by-side { display: grid; grid-template-columns: 1fr 1fr; overflow-x: visible; }
  body.fit-mode .col { min-width: 0; }
  body.fit-mode .sheet img { width: 100%; height: auto; }
  .col-head { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; margin-bottom: 8px; padding: 6px 10px; background: #f3efe9; border-radius: 8px; }
  .pages { display: flex; flex-direction: column; gap: 16px; }
  figure.sheet { margin: 0; }
  figure.sheet figcaption { font-size: 11px; color: #666; margin-bottom: 4px; }
  figure.sheet img { display: block; border: 1px solid #d4cfc7; box-shadow: 0 2px 10px rgba(0,0,0,.08); background: white; }
  .details-box { margin-top: 16px; border: 1px solid #e5dfd7; border-radius: 10px; padding: 10px 14px; background: #faf8f5; }
  .details-box summary { cursor: pointer; font-weight: 650; font-size: 13px; }
  .text-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; }
  .text-grid pre { margin: 0; padding: 10px; background: white; border: 1px solid #e5dfd7; border-radius: 8px; font-size: 11.5px; line-height: 1.4; white-space: pre-wrap; max-height: 420px; overflow: auto; }
  .text-grid ul { margin: 4px 0 0; padding-left: 18px; font-size: 12px; }
</style>
</head>
<body>
  <header id="summary" class="hero">
    <div>
      <h1>Review Gate #2 — PDF Comparison (${allPassCount}/${entries.length} passing)</h1>
      <p style="margin:4px 0 0;color:#555;font-size:14px;">Side-by-side comparison of Old (@react-pdf/renderer baseline) vs. New (HTML + Tailwind CSS @media print + Playwright) at 100% zoom.</p>
    </div>
    <div class="controls">
      <button type="button" id="btn-100" class="active" onclick="document.body.classList.remove('fit-mode');this.classList.add('active');document.getElementById('btn-fit').classList.remove('active');">100% Zoom (scroll)</button>
      <button type="button" id="btn-fit" onclick="document.body.classList.add('fit-mode');this.classList.add('active');document.getElementById('btn-100').classList.remove('active');">Fit Side-by-Side</button>
    </div>
  </header>

  <table class="summary">
    <thead>
      <tr>
        <th>Document</th>
        <th>Kind</th>
        <th>Pages</th>
        <th>Fonts</th>
        <th>Links</th>
        <th>Phone Check</th>
        <th>Metadata &amp; Tags</th>
      </tr>
    </thead>
    <tbody>
      ${summaryRows}
    </tbody>
  </table>

  ${sections}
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
