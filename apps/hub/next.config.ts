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

const isDev = process.env.NODE_ENV === "development";

const globalHubSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(), microphone=(), geolocation=(), payment=(), browsing-topics=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-src 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const snapshotSandboxHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Content-Security-Policy",
    value:
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  serverExternalPackages: [
    "better-sqlite3",
    "playwright-core",
    "pdf-lib",
    "@fontsource/source-sans-3",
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
  async headers() {
    return [
      { source: "/:path*", headers: globalHubSecurityHeaders },
      {
        source: "/api/applications/:id/snapshot",
        headers: snapshotSandboxHeaders,
      },
    ];
  },
};

export default nextConfig;
