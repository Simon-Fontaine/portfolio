if (process.env.VERCEL || process.env.VERCEL_ENV) {
  console.error(
    "FATAL: @portfolio/hub is a local-only application and refuses to build or start on Vercel.",
  );
  process.exit(1);
}
