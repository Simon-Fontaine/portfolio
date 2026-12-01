import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

if (process.env.VERCEL || process.env.VERCEL_ENV) {
  throw new Error(
    "@portfolio/hub is a local-only application and refuses to run on Vercel.",
  );
}

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  serverExternalPackages: [
    "better-sqlite3",
    "playwright-core",
    "pdfjs-dist",
    "postcss",
    "@tailwindcss/postcss",
    "@tailwindcss/oxide",
    "lightningcss",
  ],
  transpilePackages: [
    "@portfolio/content",
    "@portfolio/ui",
    "@portfolio/core",
    "@portfolio/documents",
  ],
  turbopack: {
    root: repoRoot,
  },
};

export default nextConfig;
