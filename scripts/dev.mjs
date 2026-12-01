import { spawn } from "node:child_process";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const children = [
  spawn(npm, ["-w", "@portfolio/web", "run", "dev"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  }),
  spawn(npm, ["-w", "@portfolio/hub", "run", "dev"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  }),
];

function shutdown(signal) {
  for (const child of children) {
    if (!child.killed) child.kill(signal);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

for (const child of children) {
  child.on("exit", (code) => {
    if (code && code !== 0) {
      shutdown("SIGTERM");
      process.exitCode = code;
    }
  });
}
