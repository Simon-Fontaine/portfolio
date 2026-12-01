import { existsSync } from "node:fs";
import { type Browser, chromium } from "playwright-core";

export class PdfBrowserNotFoundError extends Error {
  constructor() {
    super(
      [
        "No Chromium-based browser was found for PDF generation.",
        "Install Google Chrome or Microsoft Edge, or download Playwright's bundled Chromium by running:",
        "  npx playwright install chromium",
      ].join("\n"),
    );
    this.name = "PdfBrowserNotFoundError";
  }
}

export interface BrowserLaunchTarget {
  label: string;
  channel?: "chrome" | "msedge";
  executablePath?: string;
}

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/microsoft-edge",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];

/**
 * Resolve the browser used for headless PDF printing:
 * 1. Explicit PLAYWRIGHT_PDF_EXECUTABLE env override (if set)
 * 2. Local Google Chrome (`channel: "chrome"`)
 * 3. Local Microsoft Edge (`channel: "msedge"`)
 * 4. Playwright's downloaded Chromium binary
 * Fails loudly with installation instructions if none is found.
 */
export function detectPdfBrowser(
  checkExists: (p: string) => boolean = existsSync,
  playwrightExecutable: () => string = () => chromium.executablePath(),
): BrowserLaunchTarget {
  const override = process.env.PLAYWRIGHT_PDF_EXECUTABLE?.trim();
  if (override) {
    if (!checkExists(override)) {
      throw new Error(
        `PLAYWRIGHT_PDF_EXECUTABLE points to a missing file: ${override}`,
      );
    }
    return { label: `custom (${override})`, executablePath: override };
  }

  if (process.env.PLAYWRIGHT_CHANNEL !== "chromium") {
    if (CHROME_CANDIDATES.some(checkExists)) {
      return { label: "Google Chrome", channel: "chrome" };
    }
    if (EDGE_CANDIDATES.some(checkExists)) {
      return { label: "Microsoft Edge", channel: "msedge" };
    }
  }

  let bundled = "";
  try {
    bundled = playwrightExecutable();
  } catch {
    bundled = "";
  }
  if (bundled && checkExists(bundled)) {
    return { label: "Playwright Chromium", executablePath: bundled };
  }

  throw new PdfBrowserNotFoundError();
}

let sharedBrowserPromise: Promise<Browser> | null = null;
let exitHookRegistered = false;

export async function getPdfBrowser(): Promise<Browser> {
  if (!sharedBrowserPromise) {
    const target = detectPdfBrowser();
    sharedBrowserPromise = chromium.launch({
      headless: true,
      ...(target.channel ? { channel: target.channel } : {}),
      ...(target.executablePath
        ? { executablePath: target.executablePath }
        : {}),
      args: ["--font-render-hinting=none", "--disable-gpu"],
    });
    if (!exitHookRegistered) {
      exitHookRegistered = true;
      process.once("beforeExit", () => {
        void closePdfBrowser();
      });
    }
  }
  const browser = await sharedBrowserPromise;
  if (!browser.isConnected()) {
    sharedBrowserPromise = null;
    return getPdfBrowser();
  }
  return browser;
}

export async function closePdfBrowser(): Promise<void> {
  const pending = sharedBrowserPromise;
  sharedBrowserPromise = null;
  if (!pending) return;
  try {
    const browser = await pending;
    await browser.close();
  } catch {
    // Ignore shutdown errors.
  }
}
