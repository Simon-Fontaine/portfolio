import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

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
  test("starts compiled hub from an unrelated working directory, enforces CSP, writes DB, and renders a PDF", async () => {
    if (!existsSync(path.join(HUB_DIR, ".next", "BUILD_ID"))) {
      const build = spawnSync("npm", ["-w", "@portfolio/hub", "run", "build"], {
        cwd: REPO_ROOT,
        stdio: "pipe",
        shell: process.platform === "win32",
      });
      assert.equal(
        build.status,
        0,
        `@portfolio/hub build failed: ${build.stderr?.toString() ?? ""}`,
      );
    }

    const unrelatedCwd = mkdtempSync(path.join(tmpdir(), "hub-other-cwd-"));
    const tempDataDir = mkdtempSync(path.join(tmpdir(), "hub-cwd-data-"));
    const port = 4318;
    const baseUrl = `http://127.0.0.1:${port}`;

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
        cwd: unrelatedCwd,
        env: { ...process.env, HUB_DATA_DIR: tempDataDir },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    try {
      let ready = false;
      for (let i = 0; i < 80; i++) {
        try {
          const res = await fetch(`${baseUrl}/`);
          if (res.ok) {
            const csp = res.headers.get("content-security-policy") ?? "";
            assert.ok(
              csp.includes("default-src 'self'"),
              `missing CSP: ${csp}`,
            );
            assert.equal(res.headers.get("x-content-type-options"), "nosniff");
            assert.equal(res.headers.get("x-frame-options"), "DENY");
            ready = true;
            break;
          }
        } catch {
          // wait for server startup
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      assert.ok(ready, "hub server failed to start from unrelated cwd");

      // Run a write through the running hub into SQLite
      const now = new Date().toISOString();
      const seedRes = await fetch(`${baseUrl}/api/backup/import`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          schemaVersion: 2,
          exportedAt: now,
          settings: {
            ownerName: "Simon Fontaine",
            ownerIntro: "",
            ownerSince: "2026-08-01",
            staleAfterDays: 21,
            defaultLanguage: "fr",
            backupMirrorDir: null,
            lastBackupAt: null,
            lastMirrorBackupAt: null,
            updatedAt: now,
          },
          companies: [
            {
              id: 1,
              name: "CwdTestCorp",
              normalizedName: "cwdtestcorp",
              aliasesJson: "[]",
              website: null,
              notes: null,
              archivedAt: null,
              deletedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
          contacts: [],
          applications: [
            {
              id: 1,
              legacyId: null,
              companyId: 1,
              contactId: null,
              date: "2026-12-01",
              datePrecision: "day",
              dateUncertain: false,
              position: "Software Engineer",
              location: "Brussels",
              kind: "offer",
              language: "fr",
              channel: "Email",
              offerUrl: null,
              reference: null,
              offerText: null,
              offerSnapshotHtmlPath: null,
              offerSnapshotHtmlSha256: null,
              offerSnapshotPdfPath: null,
              offerSnapshotPdfSha256: null,
              status: "sent",
              statusManualOverride: false,
              nextActionAt: null,
              nextActionPrecision: null,
              nextActionUncertain: false,
              nextActionNote: null,
              notes: null,
              verify: null,
              archivedAt: null,
              deletedAt: null,
              createdAt: now,
              updatedAt: now,
            },
          ],
          events: [],
          documents: [],
          sentAttachments: [],
          activities: [],
          evidence: [],
        }),
      });
      assert.equal(
        seedRes.status,
        200,
        "hub DB write via backup import failed",
      );

      const listHtml = await (await fetch(`${baseUrl}/applications`)).text();
      assert.ok(
        listHtml.includes("CwdTestCorp"),
        "written record not visible in hub",
      );

      // Render a real PDF via the hub API from the unrelated CWD
      const pdfRes = await fetch(`${baseUrl}/api/export/forem.pdf`);
      assert.equal(
        pdfRes.status,
        200,
        `PDF export failed from unrelated cwd: ${pdfRes.status}`,
      );
      assert.ok(
        (pdfRes.headers.get("content-type") ?? "").includes("application/pdf"),
      );
      const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
      assert.equal(pdfBuf.subarray(0, 5).toString("latin1"), "%PDF-");
      assert.ok(
        pdfBuf.length > 5_000,
        "rendered PDF appears unexpectedly tiny",
      );
    } finally {
      child.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 400));
      try {
        rmSync(unrelatedCwd, { recursive: true, force: true });
      } catch {
        // ignore transient Windows handle cleanup
      }
      try {
        rmSync(tempDataDir, { recursive: true, force: true });
      } catch {
        // ignore transient Windows handle cleanup
      }
    }
  });
});
