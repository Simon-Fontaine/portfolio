/**
 * The compiled hub must not depend on the directory it is started from: it
 * finds the repository (content, migrations, fonts) on its own, opens and
 * migrates its database, serves pages with the local-only headers, and
 * renders PDFs.
 */
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createApplication, openHub } from "../apps/hub/src/server";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const HUB_DIR = path.join(REPO_ROOT, "apps", "hub");
const NEXT_BIN = path.join(
  REPO_ROOT,
  "node_modules",
  "next",
  "dist",
  "bin",
  "next",
);

describe("hub runtime independence", () => {
  test("starts the compiled hub from an unrelated directory, serves local-only headers, and renders the Forem PDF", async () => {
    if (!existsSync(path.join(HUB_DIR, ".next", "BUILD_ID"))) {
      const build = spawnSync("npm", ["-w", "@portfolio/hub", "run", "build"], {
        cwd: REPO_ROOT,
        stdio: "pipe",
        shell: process.platform === "win32",
      });
      assert.equal(
        build.status,
        0,
        `hub build failed: ${build.stderr?.toString() ?? ""}`,
      );
    }
    const otherCwd = mkdtempSync(path.join(tmpdir(), "hub-other-cwd-"));
    const dataDir = mkdtempSync(path.join(tmpdir(), "hub-cwd-data-"));
    const seed = openHub(dataDir);
    createApplication(seed, {
      company: "CwdTestCorp",
      position: "Software Engineer",
      date: "2026-11-20",
      status: "sent",
    });
    seed.close();

    const port = 4318;
    const base = `http://127.0.0.1:${port}`;
    const child = spawn(
      process.execPath,
      [
        NEXT_BIN,
        "start",
        HUB_DIR,
        "--hostname",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: otherCwd,
        env: { ...process.env, HUB_DATA_DIR: dataDir },
        stdio: "ignore",
      },
    );
    try {
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) {
        try {
          ready = (await fetch(`${base}/applications`)).ok;
        } catch {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      assert.ok(ready, "hub did not start from an unrelated directory");

      const list = await fetch(`${base}/applications`);
      assert.equal(list.headers.get("x-frame-options"), "DENY");
      assert.equal(list.headers.get("x-content-type-options"), "nosniff");
      assert.ok((await list.text()).includes("CwdTestCorp"));

      // DNS rebinding: another host name pointing at 127.0.0.1 is refused.
      const status = await new Promise<number>((resolve, reject) => {
        http
          .get(
            {
              host: "127.0.0.1",
              port,
              path: "/applications",
              headers: { host: "evil.example" },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            },
          )
          .on("error", reject);
      });
      assert.equal(status, 403);

      const pdf = await fetch(
        `${base}/api/forem?format=pdf&from=2026-11-01&to=2026-11-30`,
      );
      assert.equal(pdf.status, 200);
      const bytes = Buffer.from(await pdf.arrayBuffer());
      assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
    } finally {
      child.kill();
      await new Promise((r) => setTimeout(r, 500));
      rmSync(otherCwd, { recursive: true, force: true });
      try {
        rmSync(dataDir, { recursive: true, force: true });
      } catch {
        // Windows may hold the database file briefly after the server exits.
      }
    }
  });
});
