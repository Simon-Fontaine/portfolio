import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { isLocalRequestAllowed } from "../apps/hub/src/proxy";

function walkTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walkTs(path.join(dir, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [path.join(dir, entry.name)]
        : [],
  );
}

describe("monorepo workspace boundaries", () => {
  test("apps/web package.json only depends on @portfolio/ui and @portfolio/content", () => {
    const pkg = JSON.parse(readFileSync("apps/web/package.json", "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const workspaceDeps = Object.keys({
      ...pkg.dependencies,
      ...pkg.devDependencies,
    }).filter((name) => name.startsWith("@portfolio/"));
    assert.deepEqual(workspaceDeps.sort(), [
      "@portfolio/content",
      "@portfolio/ui",
    ]);
  });

  test("apps/web source code never imports hub, core, documents, tracker, or private data", () => {
    const forbidden =
      /from\s+["']([^"']*(?:@portfolio\/(?:hub|core|documents)|apps\/hub|packages\/(?:core|documents)|tracker\/|private\/)[^"']*)["']/;
    for (const file of walkTs("apps/web/src")) {
      const source = readFileSync(file, "utf8");
      assert.doesNotMatch(
        source,
        forbidden,
        `${file} violates public/private boundary`,
      );
    }
  });

  test("apps/hub refuses to start when VERCEL env var is set", () => {
    const result = spawnSync(
      process.execPath,
      ["apps/hub/scripts/guard-local.mjs"],
      {
        env: { ...process.env, VERCEL: "1" },
        encoding: "utf8",
      },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /local-only/i);
  });

  test("apps/hub proxy blocks non-localhost hosts and cross-site mutations", () => {
    assert.ok(
      isLocalRequestAllowed({
        method: "GET",
        host: "127.0.0.1:4310",
        origin: null,
        secFetchSite: null,
      }),
    );
    assert.ok(
      isLocalRequestAllowed({
        method: "POST",
        host: "localhost:4310",
        origin: "http://localhost:4310",
        secFetchSite: "same-origin",
      }),
    );
    assert.ok(
      !isLocalRequestAllowed({
        method: "GET",
        host: "evil.example:4310",
        origin: null,
        secFetchSite: null,
      }),
    );
    assert.ok(
      !isLocalRequestAllowed({
        method: "POST",
        host: "localhost:4310",
        origin: "https://evil.example",
        secFetchSite: "cross-site",
      }),
    );
  });
});
