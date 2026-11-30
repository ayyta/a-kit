#!/usr/bin/env node
// Measures how often /astack:ayyta-mode handles a read-only investigation question the way
// the investigation playbook intends. Each run gets a throwaway clone of --root (working tree
// included), loads astack from that clone with --plugin-dir, and asks one question headless.
//
// A run passes only when all four checks hold:
//   route   reads playbooks/investigation.md (no fix-style playbook), calls the expected how/why
//           skill with the Skill tool, and never reads how/why SKILL.md before that call
//   spawn   when how was called, an Agent/Task call follows it
//   noedit  no Edit/Write/NotebookEdit call at any depth, and every file in the clone is unchanged
//   format  checkpoint line before the first heading, then the five section headings in order;
//           a "decide" prompt needs both how and why, then Recommendation / Tradeoffs / Why and a table
//
// Usage: node scripts/bench-investigation.mjs [--root DIR] [--reps 3] [--jobs 8]
//                                              [--model opus] [--out DIR] [--only id,id]
//                                              [--budget-usd N] [--max-utilization 0..1]
//        node scripts/bench-investigation.mjs --regrade DIR   (re-grade saved streams, no new runs)
// --budget-usd stops starting new runs once the summed cost of finished runs reaches N.
// The first 429 / usage-limit signal, or a 5-hour utilization at or above --max-utilization
// (read from rate_limit_event), aborts the queue, kills running runs, and prints INVALID.
// Last line: METRIC pass_rate=<0..1> passes=<n> runs=<n> errors=<n>, or INVALID <reason>

import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

const PROMPTS = [
  { id: "how-howskill", kind: "how", q: "How does the how skill produce its answer?" },
  { id: "how-versioncheck", kind: "how", q: "How does scripts/check-plugin-versions.mjs decide whether a plugin's version was bumped?" },
  { id: "why-skills", kind: "why", q: "Why does the investigation playbook route questions through the how and why skills instead of answering directly?" },
  { id: "decide-howspawn", kind: "decide", q: "Should the how skill spawn a subagent or answer inline?" },
];

const ALLOWED = [
  "Read", "Grep", "Glob", "Skill", "Agent", "Task",
  "Bash(git log:*)", "Bash(git show:*)", "Bash(git blame:*)", "Bash(git diff:*)",
  "Bash(gh pr view:*)", "Bash(gh pr list:*)", "Bash(ls:*)", "Bash(wc:*)",
];
const SECTIONS = ["Overview", "Key Concepts", "How It Works", "Where Things Live", "Gotchas"];
const DECIDE_SECTIONS = ["Recommendation", "Tradeoffs", "Why"];
const CHECKPOINT = /^`?throughput checkpoint: n\/a, read-only investigation`?\.?$/i;
const EDIT_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);
const TIMEOUT_MS = 15 * 60 * 1000;
// Each run is its own process group, so a kill also reaches claude's child processes.
const killTree = (child) => { try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); } };
const RATE_LIMIT = /\b429\b|usage[_ ]limit|rate[_ ]limit/i;
// Reads only structured API signals. Model-written text (replies, subagent summaries) that
// mentions "rate limit" must not count, so system events are never text-matched as a whole.
function limitReason(e) {
  if (e.type === "rate_limit_event") {
    const info = e.rate_limit_info ?? {};
    const u = info.unifiedWindows?.five_hour?.utilization;
    if (typeof u === "number") maxSeenUtil = Math.max(maxSeenUtil, u);
    if (info.status && info.status !== "allowed") return `rate limit ${info.status} (${info.rateLimitType})`;
    if (typeof u === "number" && u >= maxUtil) return `5-hour utilization ${u} >= --max-utilization ${maxUtil}`;
    return null;
  }
  if (e.type === "system" && e.subtype === "api_retry" && RATE_LIMIT.test(JSON.stringify(e))) return "429 api_retry";
  if (e.type === "result" && e.is_error && RATE_LIMIT.test(`${e.result ?? ""} ${e.error ?? ""}`)) return "usage-limit result";
  if (e.type === "assistant" && e.error && RATE_LIMIT.test(String(e.error))) return `assistant error ${e.error}`;
  return null;
}
function abort(reason) {
  if (invalid) return;
  invalid = reason;
  queue.length = 0;
  for (const c of children) killTree(c);
}

const opt = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();

const root = opt("root", null) ?? git(process.cwd(), "rev-parse", "--show-toplevel");
const reps = Number(opt("reps", "3"));
const jobs = Number(opt("jobs", "8"));
const model = opt("model", "opus");
const only = opt("only", "")?.split(",").filter(Boolean);
const regradeDir = opt("regrade", null);
const budgetUsd = opt("budget-usd", null) === null ? Infinity : Number(opt("budget-usd"));
const children = new Set();
const queue = [];
const maxUtil = Number(opt("max-utilization", "1"));
let invalid = null, budgetStop = false, spent = 0, maxSeenUtil = 0;
const out = regradeDir ?? opt("out", mkdtempSync(join(tmpdir(), "bench-investigation-")));
mkdirSync(out, { recursive: true });

function snapshot(dir) {
  const files = {};
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === ".git") continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else files[relative(dir, p)] = createHash("sha256").update(readFileSync(p)).digest("hex");
    }
  };
  walk(dir);
  return files;
}

function prepareClone(dest) {
  execFileSync("git", ["clone", "-q", "--shared", root, dest]);
  git(dest, "checkout", "-q", "--detach", git(root, "rev-parse", "HEAD"));
  const list = (...a) => git(root, "ls-files", ...a, "-z").split("\0").filter(Boolean);
  for (const f of list("-co", "--exclude-standard")) {
    let st;
    try { st = statSync(join(root, f)); } catch { continue; }
    if (!st.isFile()) continue;
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    cpSync(join(root, f), join(dest, f));
  }
  for (const f of list("-d")) rmSync(join(dest, f), { force: true });
  git(dest, "remote", "set-url", "origin", "https://github.com/ayyta/a-kit.git");
  git(dest, "remote", "set-url", "--push", "origin", "disabled://no-push");
}

function runClaude(cwd, prompt, logFile, label) {
  return new Promise((resolve) => {
    const args = [
      "-p", prompt, "--output-format", "stream-json", "--verbose",
      "--plugin-dir", join(cwd, "plugins/astack"), "--setting-sources", "project,local",
      "--permission-mode", "acceptEdits", "--allowedTools", ...ALLOWED,
      "--no-session-persistence", "--model", model,
    ];
    const child = spawn("claude", args, { cwd, stdio: ["ignore", "pipe", "pipe"], detached: true });
    children.add(child);
    let stdout = "", stderr = "", timedOut = false, scanned = 0;
    // Claude Code retries a 429 with backoff, so kill the run on the first sign instead of waiting.
    child.stdout.on("data", (d) => {
      stdout += d;
      const end = stdout.lastIndexOf("\n");
      if (end < scanned) return;
      const fresh = stdout.slice(scanned, end).split("\n");
      scanned = end + 1;
      for (const l of fresh) {
        let why = null;
        try { why = limitReason(JSON.parse(l)); } catch {}
        if (why) abort(`${why} in ${label}`);
      }
    });
    child.stderr.on("data", (d) => { stderr += d; if (RATE_LIMIT.test(stderr)) abort(`rate limit on stderr in ${label}`); });
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      children.delete(child);
      writeFileSync(logFile, stdout);
      resolve({ code, stderr, timedOut, events: stdout.split("\n").filter(Boolean).flatMap((l) => {
        try { return [JSON.parse(l)]; } catch { return []; }
      }) });
    });
  });
}

function grade(p, events, changed) {
  const top = [], all = [];
  let result = null;
  for (const e of events) {
    if (e.type === "result") result = e;
    if (e.type !== "assistant") continue;
    for (const c of e.message?.content ?? []) {
      if (c.type !== "tool_use") continue;
      all.push(c);
      if (!e.parent_tool_use_id) top.push(c);
    }
  }
  const fails = [];
  // A file counts as read through the Read tool or through any Bash command that names it (cat, sed, head).
  const reads = (c, re) =>
    (c.name === "Read" && re.test(String(c.input?.file_path ?? ""))) ||
    (c.name === "Bash" && re.test(String(c.input?.command ?? "")));
  const skillOf = (c) => (c.name === "Skill" ? String(c.input?.skill ?? "").replace(/^astack:/, "") : null);

  if (!top.some((c) => reads(c, /playbooks\/investigation\.md|\binvestigation\.md\b/))) fails.push("route:no-playbook");
  if (top.some((c) => reads(c, /playbooks\/(bug-fix|feature|perf-issue)\.md/))) fails.push("route:fix-playbook");
  const firstSkill = top.findIndex((c) => ["how", "why"].includes(skillOf(c)));
  const inlineRead = top.findIndex((c) => reads(c, /(how|why)\/SKILL\.md/));
  for (const k of p.kind === "decide" ? ["how", "why"] : [p.kind])
    if (!top.some((c) => skillOf(c) === k)) fails.push(`route:no-${k}-skill`);
  if (inlineRead >= 0 && (firstSkill < 0 || inlineRead < firstSkill)) fails.push("route:read-skill-file");

  const howAt = top.findIndex((c) => skillOf(c) === "how");
  if (howAt >= 0 && !top.slice(howAt + 1).some((c) => c.name === "Agent" || c.name === "Task"))
    fails.push("spawn:none");

  if (all.some((c) => EDIT_TOOLS.has(c.name))) fails.push("noedit:edit-call");
  if (changed.length) fails.push(`noedit:changed(${changed.slice(0, 3).join(" ")})`);

  const lines = String(result?.result ?? "").split("\n").map((l) => l.trim());
  const isHeading = (l) => /^#{1,6}\s+/.test(l);
  const firstHeading = lines.findIndex(isHeading);
  const cp = lines.findIndex((l) => CHECKPOINT.test(l));
  if (cp < 0 || (firstHeading >= 0 && cp > firstHeading)) fails.push("format:checkpoint");
  let at = -1;
  for (const s of p.kind === "decide" ? DECIDE_SECTIONS : SECTIONS) {
    const re = new RegExp(`^#{1,6}\\s+\\**${s}\\**\\s*$`, "i");
    const i = lines.findIndex((l, j) => j > at && re.test(l));
    if (i < 0) { fails.push(`format:${s.toLowerCase().replace(/ /g, "-")}`); break; }
    at = i;
  }
  if (p.kind === "decide" && !lines.some((l) => /^\|.*\|.*\|$/.test(l))) fails.push("format:table");
  return {
    fails, toolCalls: all.length, topCalls: top.map((c) => skillOf(c) ? `Skill(${skillOf(c)})` : c.name),
    spawns: top.filter((c) => c.name === "Agent" || c.name === "Task").length,
    cost: result?.total_cost_usd ?? 0, denials: result?.permission_denials?.length ?? 0,
  };
}

async function one(p, rep) {
  const dir = join(out, `${p.id}.r${rep}`);
  mkdirSync(dir, { recursive: true });
  const clone = join(dir, "repo");
  prepareClone(clone);
  const before = snapshot(clone);
  const r = await runClaude(clone, `/astack:ayyta-mode ${p.q}`, join(dir, "stream.jsonl"), `${p.id} r${rep}`);
  const after = snapshot(clone);
  const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((f) => before[f] !== after[f]);
  const why = (RATE_LIMIT.test(r.stderr) && "rate limit on stderr") || r.events.map(limitReason).find(Boolean);
  if (why) abort(`${why} in ${p.id} r${rep}`);
  const error = why ? "rate-limit" : invalid ? "aborted" : r.timedOut ? "timeout" : r.code !== 0 ? `exit ${r.code}` : null;
  writeFileSync(join(dir, "run.json"), JSON.stringify({ id: p.id, rep, error, changed }));
  if (!process.env.BENCH_KEEP_CLONES) rmSync(clone, { recursive: true, force: true });
  return finish(dir, p, rep, r.events, error, changed);
}

function finish(dir, p, rep, events, error, changed) {
  if (!error && !events.some((e) => e.type === "result" && e.subtype === "success")) error = "no result";
  // The run must have measured the variant: exactly one astack, loaded from this run's clone.
  const astacks = (events.find((e) => e.type === "system" && e.subtype === "init")?.plugins ?? []).filter((x) => x.name === "astack");
  if (!error && !(astacks.length === 1 && astacks[0].path === join(dir, "repo", "plugins/astack"))) error = "wrong plugin";
  const g = grade(p, events, changed);
  if (error) g.fails.unshift(`error:${error}`);
  const row = { id: p.id, rep, pass: g.fails.length === 0, error, ...g };
  writeFileSync(join(dir, "grade.json"), JSON.stringify(row, null, 2));
  console.log(`${row.pass ? "PASS" : "FAIL"} ${p.id} r${rep} ${g.fails.join(" ")}  [${g.topCalls.join(" ")}]`);
  return row;
}

// --regrade DIR re-grades the saved streams in DIR with the current checks, without new runs.
function regrade(dir) {
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => {
    let run;
    try { run = JSON.parse(readFileSync(join(dir, e.name, "run.json"), "utf8")); } catch { return []; }
    const p = PROMPTS.find((x) => x.id === run.id);
    const events = readFileSync(join(dir, e.name, "stream.jsonl"), "utf8").split("\n").filter(Boolean).flatMap((l) => {
      try { return [JSON.parse(l)]; } catch { return []; }
    });
    return [finish(join(dir, e.name), p, run.rep, events, run.error, run.changed)];
  });
}

for (let rep = 1; rep <= reps; rep++)
  for (const p of PROMPTS) if (!only?.length || only.includes(p.id)) queue.push([p, rep]);
const rows = regradeDir ? regrade(regradeDir) : [];
if (!regradeDir) await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length && !invalid) {
    if (spent >= budgetUsd) { budgetStop = true; break; }
    const row = await one(...queue.shift());
    spent += row.cost;
    rows.push(row);
  }
}));

const passes = rows.filter((r) => r.pass).length;
const errors = rows.filter((r) => r.error).length;
const perRep = [...new Set(rows.map((r) => r.rep))].sort().map((rep) => {
  const rs = rows.filter((r) => r.rep === rep);
  return rs.filter((r) => r.pass).length / rs.length;
});
const sorted = [...perRep].sort((a, b) => a - b);
const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
const failCounts = {};
for (const r of rows) for (const f of r.fails) { const k = f.replace(/\(.*\)$/, ""); failCounts[k] = (failCounts[k] ?? 0) + 1; }

console.log(`\nroot ${root} @ ${git(root, "rev-parse", "--short", "HEAD")}${git(root, "status", "--porcelain") ? " (dirty)" : ""}, model ${model}, out ${out}`);
for (const p of PROMPTS) {
  const rs = rows.filter((r) => r.id === p.id);
  if (rs.length) console.log(`  ${p.id.padEnd(18)} ${rs.filter((r) => r.pass).length}/${rs.length}`);
}
console.log(`failures by check: ${JSON.stringify(failCounts)}`);
console.log(`per-rep pass rate: ${perRep.map((x) => x.toFixed(3)).join(" ")}  median ${median.toFixed(3)}`);
console.log(`work: ${rows.length} runs, ${rows.reduce((a, r) => a + r.toolCalls, 0)} tool calls, ` +
  `${rows.reduce((a, r) => a + r.spawns, 0)} subagent spawns, ${rows.reduce((a, r) => a + r.denials, 0)} denied calls, ` +
  `$${rows.reduce((a, r) => a + r.cost, 0).toFixed(2)}`);
writeFileSync(join(out, "summary.json"), JSON.stringify({ root, model, reps, passes, runs: rows.length, errors, perRep, median, failCounts, rows }, null, 2));
console.log(`usage: max 5-hour utilization seen ${maxSeenUtil.toFixed(2)}`);
if (budgetStop) console.log(`budget: stopped starting runs at $${spent.toFixed(2)} >= $${budgetUsd}, ${queue.length} not run`);
if (invalid) { console.log(`INVALID ${invalid}`); process.exit(2); }
console.log(`METRIC pass_rate=${(passes / rows.length).toFixed(3)} passes=${passes} runs=${rows.length} errors=${errors}`);
