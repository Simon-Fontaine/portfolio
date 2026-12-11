/**
 * Writes Cloudflare's `_headers` and `_redirects`, and the sitemap, next to
 * the built files.
 * https://developers.cloudflare.com/workers/static-assets/headers/
 */
import type { Plugin } from "vite";

import { pageCacheControl, securityHeaders } from "../src/lib/headers.ts";
import { locales } from "../src/lib/i18n.ts";
import { cvPdf, prerenderedPages, siteOrigin } from "../src/lib/site.ts";

const rule = (path: string, headers: Record<string, string>) =>
  [
    path,
    ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`),
  ].join("\n");

const headers = [
  rule("/*", securityHeaders),
  rule("/assets/*", {
    "Cache-Control": "public, max-age=31536000, immutable",
  }),
  ...locales.flatMap((locale) =>
    [`/${locale}`, `/${locale}/*`].map((path) =>
      rule(path, { "Cache-Control": pageCacheControl }),
    ),
  ),
  // The CVs are downloadable but stay out of search results.
  rule("/cv/*", { "X-Robots-Tag": "noindex, nofollow" }),
].join("\n\n");

// The CV addresses of the previous site keep working.
const redirects = locales
  .map((locale) => `/api/cv/${locale} ${cvPdf(locale)} 301`)
  .join("\n");

// The CV pages are kept out of search results.
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...prerenderedPages
    .filter(({ path }) => !path.endsWith("/cv"))
    .map(({ path }) => `  <url><loc>${siteOrigin}${path}</loc></url>`),
  "</urlset>",
].join("\n");

export function staticRules(): Plugin {
  return {
    name: "static-rules",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "_headers", source: headers });
      this.emitFile({
        type: "asset",
        fileName: "_redirects",
        source: redirects,
      });
      this.emitFile({
        type: "asset",
        fileName: "sitemap.xml",
        source: sitemap,
      });
    },
  };
}
