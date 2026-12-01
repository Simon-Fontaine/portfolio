import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

if (existsSync(path.join(repoRoot, ".git"))) {
  const current = spawnSync(
    "git",
    ["config", "--local", "--get", "core.hooksPath"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (current.stdout?.trim() !== ".githooks") {
    const res = spawnSync(
      "git",
      ["config", "--local", "core.hooksPath", ".githooks"],
      { cwd: repoRoot, stdio: "ignore" },
    );
    if (res.status === 0) {
      console.log("Configured git core.hooksPath = .githooks");
    }
  }
}
