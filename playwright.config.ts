import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

function detectChannel(): "chrome" | "msedge" | undefined {
  if (
    process.env.PLAYWRIGHT_CHANNEL === "chromium" ||
    process.platform === "linux"
  ) {
    return undefined;
  }
  const chromePaths = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ];
  if (chromePaths.some((p) => existsSync(p))) return "chrome";
  const edgePaths = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/microsoft-edge",
  ];
  if (edgePaths.some((p) => existsSync(p))) return "msedge";
  return undefined;
}

const PORT = Number(process.env.PLAYWRIGHT_WEB_PORT ?? 3100);
const EXTERNAL_BASE_URL = process.env.PLAYWRIGHT_BASE_URL;
const BASE_URL = EXTERNAL_BASE_URL ?? `http://127.0.0.1:${PORT}`;
const channel = detectChannel();
const snapshotDir =
  process.env.PLAYWRIGHT_SNAPSHOT_PLATFORM ?? process.platform;

export default defineConfig({
  testDir: "./tests/visual",
  snapshotPathTemplate: `{testDir}/__snapshots__/${snapshotDir}/{arg}{ext}`,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  expect: {
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.002,
      animations: "disabled",
    },
  },
  use: {
    baseURL: BASE_URL,
    ...(channel ? { channel } : {}),
    locale: "fr-BE",
    timezoneId: "Europe/Brussels",
  },
  ...(EXTERNAL_BASE_URL
    ? {}
    : {
        webServer: {
          command: `npm -w @portfolio/web run start -- -H 127.0.0.1 -p ${PORT}`,
          url: `${BASE_URL}/fr`,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
});
