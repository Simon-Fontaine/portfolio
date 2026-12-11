import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { staticRules } from "./scripts/static-rules.ts";
import { prerenderedPages } from "./src/lib/site.ts";

export default defineConfig({
  server: { port: 4319 },
  preview: { port: 4320, strictPort: true },
  plugins: [
    cloudflare(),
    tanstackStart({
      // One bundle: once a page has loaded, every other one opens without
      // fetching more code, even offline.
      router: { codeSplittingOptions: { defaultBehavior: [] } },
      prerender: {
        enabled: true,
        crawlLinks: true,
        // /fr is written to fr.html, which Cloudflare serves at /fr without
        // redirecting to /fr/.
        autoSubfolderIndex: false,
        // "/" is never a file: the Worker redirects it (src/server.ts).
        autoStaticPathsDiscovery: false,
        filter: ({ path }) =>
          prerenderedPages.some((page) => page.path === path),
        failOnError: true,
      },
      pages: prerenderedPages,
      // Written by staticRules(), without the in-page anchors crawling finds.
      sitemap: { enabled: false },
    }),
    react(),
    tailwindcss(),
    staticRules(),
  ],
});
