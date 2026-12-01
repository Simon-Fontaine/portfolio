import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(
  readFileSync(
    path.join(root, "node_modules/@playwright/test/package.json"),
    "utf8",
  ),
);
const image = `mcr.microsoft.com/playwright:v${pkg.version}-noble`;
const port = Number(process.env.PLAYWRIGHT_WEB_PORT ?? 3100);
const extraArgs = process.argv.slice(2);

async function waitForServer(url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

// On Linux (including CI inside the Playwright container), run directly.
if (process.platform === "linux" && !process.env.FORCE_DOCKER_VISUAL) {
  const res = spawnSync(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...extraArgs],
    {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, PLAYWRIGHT_CHANNEL: "chromium" },
    },
  );
  process.exit(res.status ?? 1);
}

// Host server bound to 0.0.0.0 so the Linux Docker container can reach host.docker.internal.
const externalUrl = process.env.PLAYWRIGHT_BASE_URL;
let server;
if (!externalUrl) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  server = spawn(
    npm,
    [
      "-w",
      "@portfolio/web",
      "run",
      "start",
      "--",
      "-H",
      "0.0.0.0",
      "-p",
      String(port),
    ],
    {
      cwd: root,
      stdio: "pipe",
      shell: process.platform === "win32",
    },
  );
  server.stderr?.on("data", (chunk) => process.stderr.write(chunk));
}

try {
  if (!externalUrl) {
    await waitForServer(`http://127.0.0.1:${port}/fr`);
  }
  const containerBaseUrl = externalUrl ?? `http://host.docker.internal:${port}`;
  const dockerArgs = [
    "run",
    "--rm",
    "--ipc=host",
    "--add-host=host.docker.internal:host-gateway",
    "-v",
    `${root}:/work`,
    "-w",
    "/work",
    "-e",
    `PLAYWRIGHT_BASE_URL=${containerBaseUrl}`,
    "-e",
    "PLAYWRIGHT_CHANNEL=chromium",
    "-e",
    "PLAYWRIGHT_SNAPSHOT_PLATFORM=linux",
    image,
    "node",
    "node_modules/@playwright/test/cli.js",
    "test",
    ...extraArgs,
  ];
  const res = spawnSync("docker", dockerArgs, { stdio: "inherit" });
  process.exitCode = res.status ?? 1;
} finally {
  if (server && !server.killed) {
    if (process.platform === "win32" && server.pid) {
      spawnSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      server.kill("SIGTERM");
    }
  }
}
