import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hubBuildId = path.join(root, "apps", "hub", ".next", "BUILD_ID");

if (!existsSync(hubBuildId)) {
  console.log("Building @portfolio/hub before E2E tests...");
  const build = spawnSync("npm", ["-w", "@portfolio/hub", "run", "build"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const tempDataDir = mkdtempSync(path.join(os.tmpdir(), "portfolio-hub-e2e-"));
// Profile and variant edits go to a copy of the git-tracked content.
const tempContentDir = mkdtempSync(
  path.join(os.tmpdir(), "portfolio-content-e2e-"),
);
cpSync(path.join(root, "packages", "content", "data"), tempContentDir, {
  recursive: true,
});
console.log(
  `Hub E2E: HUB_DATA_DIR=${tempDataDir} PORTFOLIO_CONTENT_DIR=${tempContentDir}`,
);

try {
  const result = spawnSync(
    "npx",
    [
      "playwright",
      "test",
      "--config=playwright.hub.config.ts",
      ...process.argv.slice(2),
    ],
    {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        HUB_DATA_DIR: tempDataDir,
        PORTFOLIO_CONTENT_DIR: tempContentDir,
      },
    },
  );
  process.exitCode = result.status ?? 1;
} finally {
  try {
    rmSync(tempDataDir, { recursive: true, force: true });
    rmSync(tempContentDir, { recursive: true, force: true });
  } catch {
    // Ignore transient file lock on Windows after server shutdown.
  }
}
