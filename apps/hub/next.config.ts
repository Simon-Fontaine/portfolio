import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

if (process.env.VERCEL || process.env.VERCEL_ENV)
  throw new Error("The hub is local-only and refuses to run on Vercel.");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,
  // Native modules and the PDF toolchain run in Node, unbundled.
  serverExternalPackages: [
    "better-sqlite3",
    "playwright-core",
    "pdf-lib",
    "pdfjs-dist",
    "@fontsource/source-sans-3",
    "postcss",
    "@tailwindcss/postcss",
    "@tailwindcss/oxide",
    "lightningcss",
  ],
  transpilePackages: ["@portfolio/content", "@portfolio/ui"],
  turbopack: {
    root: path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
      "..",
    ),
  },
  experimental: {
    // Uploads (proofs, originals, backups) go through Server Actions.
    serverActions: { bodySizeLimit: "30mb" },
  },
};

export default nextConfig;
