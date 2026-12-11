/**
 * Draws the 1200×630 previews shown when a link is shared, into public/og.
 * Run `npm run og` after changing the name, headline or availability.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

import { say } from "../src/cv/text.ts";
import { locales } from "../src/lib/i18n.ts";
import { siteOrigin } from "../src/lib/site.ts";
import { readContent, root } from "./cv-source.ts";

const { profile, site } = readContent();

const font = (family: string, file: string) => {
  const data = readFileSync(
    new URL(`node_modules/@fontsource-variable/${file}`, root),
  ).toString("base64");
  return `@font-face{font-family:${family};font-weight:200 900;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
};

const fonts = [
  font(
    "display",
    "bricolage-grotesque/files/bricolage-grotesque-latin-opsz-normal.woff2",
  ),
  font("text", "figtree/files/figtree-latin-wght-normal.woff2"),
].join("");

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

const out = new URL("public/og/", root);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });

for (const locale of locales) {
  const [role, field = ""] = say(profile.headline, locale).split("|");
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    ${fonts}
    body{margin:0;width:1200px;height:630px;box-sizing:border-box;padding:80px;
      display:flex;flex-direction:column;background:#fbf9f5;color:#221d19;
      font-family:text;border-bottom:18px solid #b54213}
    p{margin:0}
    .status{display:flex;align-items:center;gap:16px;font-size:30px;font-weight:600}
    .status::before{content:"";width:20px;height:20px;border-radius:50%;background:#147346}
    h1{margin:48px 0 24px;font:800 128px/1 display;letter-spacing:-0.025em}
    .role{font:600 46px/1.25 display;letter-spacing:-0.02em}
    .field{color:#5c534c}
    .address{margin-top:auto;font-size:30px;color:#5c534c}
  </style>
  <p class="status">${escape(site.availability[locale])}</p>
  <h1>${escape(profile.name)}</h1>
  <p class="role">${escape(role.trim())}</p>
  <p class="role field">${escape(field.trim())}</p>
  <p class="address">${new URL(siteOrigin).host.replace(/^www\./, "")}</p>`);
  await page.evaluate("document.fonts.ready");
  await page.screenshot({ path: fileURLToPath(new URL(`${locale}.png`, out)) });
  console.log(`Drew /og/${locale}.png`);
}

await browser.close();
