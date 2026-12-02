/**
 * PDFs are printed by the Chrome (or Edge) installed on this computer, from
 * the hub's own /print pages: the very markup shown in the editor. The browser
 * stays open for two minutes after the last PDF, so the next one is quick.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { type Browser, chromium } from "playwright-core";
import type { Profile } from "@/content/types";
import { repoDir } from "./paths";
import type { Doc, Lang } from "./types";

type Global = typeof globalThis & {
  carnetBrowser?: Promise<Browser>;
  carnetBrowserTimer?: ReturnType<typeof setTimeout>;
};
const g = globalThis as Global;

async function launch(): Promise<Browser> {
  const errors: string[] = [];
  for (const channel of ["chrome", "msedge", "chromium"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch (error) {
      errors.push(`${channel}: ${(error as Error).message.split("\n")[0]}`);
    }
  }
  throw new Error(
    `Impossible d'ouvrir Chrome ou Edge pour créer le PDF. ${errors.join(" · ")}`,
  );
}

async function getBrowser(): Promise<Browser> {
  if (!g.carnetBrowser) {
    g.carnetBrowser = launch();
    g.carnetBrowser.catch(() => {
      g.carnetBrowser = undefined;
    });
  }
  const browser = await g.carnetBrowser;
  if (!browser.isConnected()) {
    g.carnetBrowser = undefined;
    return getBrowser();
  }
  clearTimeout(g.carnetBrowserTimer);
  g.carnetBrowserTimer = setTimeout(() => {
    g.carnetBrowser = undefined;
    browser.close().catch(() => undefined);
  }, 120_000);
  return browser;
}

export async function printPdf(
  url: string,
  { lang, footer }: { lang?: Lang; footer?: string } = {},
): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    const response = await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 90_000,
    });
    if (!response?.ok())
      throw new Error(`Page d'impression en erreur (${response?.status()}).`);
    await page.emulateMedia({ media: "print", colorScheme: "light" });
    await page.evaluate(async (language) => {
      if (language) document.documentElement.lang = language;
      document.documentElement.classList.remove("dark");
      await document.fonts.ready;
    }, lang ?? null);
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
      tagged: true,
      displayHeaderFooter: Boolean(footer),
      headerTemplate: "<span></span>",
      footerTemplate: footer ?? "<span></span>",
    });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
}

/** Pages of a PDF (to warn when a one-page document is not). */
export function pageCount(pdf: Buffer) {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
}

/** The page's look: a change of styles or markup gives other PDFs. */
function templateHash() {
  const files = [
    "hub/app/globals.css",
    "hub/components/paper.tsx",
    "hub/lib/cv.ts",
  ];
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(path.join(repoDir, file)));
  return hash.digest("hex");
}

/** Identifies what a PDF would contain: same hash, same PDF. */
export function contentHash(
  doc: Doc,
  profile: Profile,
  phone: string,
  lang: Lang,
) {
  const {
    updatedAt: _u,
    createdAt: _c,
    lastExport: _l,
    title: _t,
    ...content
  } = doc;
  return createHash("sha256")
    .update(
      JSON.stringify({
        content,
        profile,
        phone,
        lang,
        template: templateHash(),
      }),
    )
    .digest("hex");
}
