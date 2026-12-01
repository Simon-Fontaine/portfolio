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

const PORT = Number(process.env.PLAYWRIGHT_HUB_PORT ?? 4311);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const channel = detectChannel();

if (!process.env.HUB_DATA_DIR || !process.env.PORTFOLIO_CONTENT_DIR) {
  throw new Error(
    "HUB_DATA_DIR and PORTFOLIO_CONTENT_DIR must point to temp copies (use `npm run test:e2e`).",
  );
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    ...(channel ? { channel } : {}),
    locale: "fr-BE",
    timezoneId: "Europe/Brussels",
  },
  webServer: {
    command: `npm -w @portfolio/hub run start -- --hostname 127.0.0.1 --port ${PORT}`,
    url: `${BASE_URL}/`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ...process.env,
      HUB_DATA_DIR: process.env.HUB_DATA_DIR,
      PORTFOLIO_CONTENT_DIR: process.env.PORTFOLIO_CONTENT_DIR,
      CV_PHONE: "",
    },
  },
});
