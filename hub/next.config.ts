import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  devIndicators: false,
  // Do not let `next dev` write an AGENTS.md file into the repository.
  agentRules: false,
  // The hub imports the shared profile and its types from ../src.
  turbopack: { root: process.cwd() },
  serverExternalPackages: ["playwright-core"],
  experimental: {
    serverActions: { bodySizeLimit: "25mb" },
  },
};

export default nextConfig;
