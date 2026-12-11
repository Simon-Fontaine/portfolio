/**
 * The Worker, read by the Vite plugin and by `cf`. Which files are served as
 * they are comes from the build.
 */
import { defineConfig, defineWorker } from "cf/config";

import * as entrypoint from "./src/server.ts" with { type: "cf-worker" };

const worker = defineWorker({
  name: "portfolio",
  entrypoint,
  compatibilityDate: "2026-12-01",
  compatibilityFlags: ["nodejs_compat"],
  // The site has one address: no workers.dev copy, nor preview ones.
  domains: ["simonfontaine.com"],
  workersDev: false,
  previewUrls: false,
});

export default defineConfig({ worker });
