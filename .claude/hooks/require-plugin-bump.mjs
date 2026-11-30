#!/usr/bin/env node
// PreToolUse hook: blocks `gh pr create` and `git push` when a changed plugin's version
// was not bumped against origin/main. Exit 2 blocks the call and shows stderr to Claude.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const command = input.tool_input?.command ?? "";
if (!/\b(gh\s+pr\s+create|git\s+push)\b/.test(command)) process.exit(0);

let dir = input.cwd ?? process.cwd();
const cd = /^\s*cd\s+("[^"]+"|'[^']+'|\S+)\s*&&/.exec(command);
if (cd) {
  const target = cd[1].replace(/^["']|["']$/g, "").replace(/^~(?=\/|$)/, process.env.HOME);
  dir = isAbsolute(target) ? target : resolve(dir, target);
}

const run = (cmd, args) => execFileSync(cmd, args, { cwd: dir, encoding: "utf8", stdio: "pipe" });

let root;
try {
  root = run("git", ["rev-parse", "--show-toplevel"]).trim();
} catch {
  process.exit(0);
}
const check = join(root, "scripts/check-plugin-versions.mjs");
if (!existsSync(check)) process.exit(0);

try {
  run("git", ["fetch", "-q", "origin", "main"]);
} catch {}

try {
  execFileSync("node", [check], { cwd: root, encoding: "utf8", stdio: "pipe" });
} catch (e) {
  process.stderr.write(
    `Blocked: plugin version not bumped.\n${e.stdout ?? ""}${e.stderr ?? ""}` +
      `Bump the version against origin/main, commit it, then retry. See CLAUDE.md.\n`,
  );
  process.exit(2);
}
