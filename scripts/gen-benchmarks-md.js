#!/usr/bin/env node
"use strict";

/**
 * Generates benchmarks/RESULTS.md by actually executing:
 *   - scripts/check-heldout-freeze.js
 *   - scripts/click-accuracy-harness.js
 *   - scripts/perf-budget.js
 *
 * Never fabricates numbers and never prints rounded-to-zero values for sub-millisecond timings.
 */

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { measureBudgets } = require("./perf-budget");

const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "benchmarks", "RESULTS.md");
const ROUTER_SNAPSHOT = path.join(ROOT, "benchmarks", "mj_router_heldout_v2.json");

function runNodeScript(relPath) {
  const fullPath = path.join(ROOT, relPath);
  const start = Date.now();
  try {
    const stdout = execFileSync(process.execPath, [fullPath], {
      cwd: ROOT,
      encoding: "utf8",
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, code: 0, stdout: stdout.trim(), stderr: "", elapsedMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      code: typeof err.status === "number" ? err.status : 1,
      stdout: String(err.stdout || "").trim(),
      stderr: String(err.stderr || err.message || "").trim(),
      elapsedMs: Date.now() - start,
    };
  }
}

function formatMs(val) {
  if (typeof val !== "number" || !Number.isFinite(val)) return "n/a";
  if (val <= 0) return "< 0.1 ms";
  if (val < 0.1) return `${val.toFixed(3)} ms (< 0.1 ms)`;
  return `${val.toFixed(2)} ms`;
}

function formatBytesToGb(bytes) {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function parseClickHarness(stdout) {
  const rows = [];
  let overall = "unavailable";
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    const overallMatch = /^Overall:\s+(.+)$/.exec(line);
    if (overallMatch) {
      overall = overallMatch[1].trim();
      continue;
    }
    const rowMatch = /^(.+?)\s{2,}(\d+\/\d+)\s+\(([0-9.]+%)\)$/.exec(line);
    if (rowMatch) {
      rows.push({
        monitor: rowMatch[1].trim(),
        score: rowMatch[2],
        pct: rowMatch[3],
      });
    }
  }
  return { rows, overall };
}

function loadRouterSnapshot() {
  if (!fs.existsSync(ROUTER_SNAPSHOT)) return null;
  try {
    return JSON.parse(fs.readFileSync(ROUTER_SNAPSHOT, "utf8"));
  } catch {
    return null;
  }
}

function buildMarkdown() {
  const now = new Date();
  const isoDate = now.toISOString().slice(0, 10);
  const isoUtc = now.toISOString();
  const cpus = os.cpus();
  const cpuModel = cpus.length ? cpus[0].model.trim() : "Unknown CPU";
  const osInfo = `${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`;
  const ramTotal = formatBytesToGb(os.totalmem());
  const ramFree = formatBytesToGb(os.freemem());
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

  const freezeRes = runNodeScript("scripts/check-heldout-freeze.js");
  const clickRes = runNodeScript("scripts/click-accuracy-harness.js");
  const perfCliRes = runNodeScript("scripts/perf-budget.js");
  const perfData = measureBudgets();
  const clickData = parseClickHarness(clickRes.stdout);
  const routerSnap = loadRouterSnapshot();

  const lines = [];
  lines.push("# MJ Benchmark Results");
  lines.push("");
  lines.push(
    "> Generated directly by `node scripts/gen-benchmarks-md.js` (`npm run bench:results`). Every number below is measured on the host machine or read verbatim from a checked-in snapshot — no fabricated figures.",
  );
  lines.push("");
  lines.push("## Test Environment");
  lines.push("");
  lines.push("| Field | Value |");
  lines.push("| --- | --- |");
  lines.push(`| **Version** | \`v${pkg.version}\` |`);
  lines.push(`| **Date (UTC)** | \`${isoUtc}\` (${isoDate}) |`);
  lines.push(`| **OS** | ${osInfo} |`);
  lines.push(`| **CPU** | ${cpuModel} (${cpus.length} logical cores) |`);
  lines.push(`| **RAM** | ${ramTotal} total (${ramFree} free at run time) |`);
  lines.push(`| **Node.js** | \`${process.version}\` |`);
  lines.push("");
  lines.push("## Dev / Synthetic vs Held-Out Separation");
  lines.push("");
  lines.push("| Suite | Category | Source | Purpose |");
  lines.push("| --- | --- | --- | --- |");
  lines.push(
    "| **Click-grounding harness** | Dev / synthetic | `scripts/click-accuracy-harness.js` | Tests DPI scaling (100%–200%) & multi-monitor offset math on synthetic UIA + OCR targets. |",
  );
  lines.push(
    "| **Node micro-budget** | Dev / local runtime | `scripts/perf-budget.js` | Measures cold module load, CLI slice heap, `buildScreenState()`, and safety+intent loop latency. |",
  );
  lines.push(
    "| **Held-out v2 freeze guard** | Held-out (frozen) | `benchmarks/heldout_set_v2.json` | Verifies SHA-256 integrity of the 210 unseen phrases and ensures zero verbatim leakage into router code. |",
  );
  lines.push(
    "| **Real-speech WER** | Held-out (audio) | `npm run bench:wer` | **Pending** owner's 30 recorded English / Hindi / Hinglish clips (`scripts/record-wer-clips.js`). |",
  );
  lines.push("");
  lines.push("## 1. Held-Out Freeze Integrity (`scripts/check-heldout-freeze.js`)");
  lines.push("");
  lines.push(
    `- **Status:** ${freezeRes.ok ? "PASS" : "FAIL"} (exit \`${freezeRes.code}\`)`,
  );
  lines.push(
    `- **Output:** \`${freezeRes.stdout || freezeRes.stderr || "(no output)"}\``,
  );
  lines.push("");

  lines.push("## 2. Click-Grounding Accuracy Harness (`scripts/click-accuracy-harness.js`)");
  lines.push("");
  lines.push(
    `*Synthetic UIA + OCR targets verifying logical-to-physical DPI conversion within \`<= 1 px\`. Does not replace live desktop vision testing.*`,
  );
  lines.push("");
  lines.push(
    `- **Status:** ${clickRes.ok ? "PASS" : "FAIL"} (exit \`${clickRes.code}\`) · **Overall:** **${clickData.overall}**`,
  );
  lines.push("");
  if (clickData.rows.length) {
    lines.push("| Monitor Configuration | Hits / Total | Accuracy |");
    lines.push("| --- | ---: | ---: |");
    for (const r of clickData.rows) {
      lines.push(`| ${r.monitor} | ${r.score} | ${r.pct} |`);
    }
  } else {
    lines.push("```text");
    lines.push(clickRes.stdout || clickRes.stderr || "(no output)");
    lines.push("```");
  }
  lines.push("");

  lines.push("## 3. Performance Micro-Budgets (`scripts/perf-budget.js`)");
  lines.push("");
  lines.push(
    `*Measured inside local Node process (\`${process.version}\`). Sub-millisecond timings under \`0.1 ms\` are shown explicitly rather than rounded to zero.*`,
  );
  lines.push("");
  lines.push(
    `- **CLI Status:** ${perfCliRes.ok ? "PASS" : "OVER BUDGET"} (exit \`${perfCliRes.code}\`)`,
  );
  lines.push("");
  lines.push("| Metric | Measured | Budget | Status |");
  lines.push("| --- | ---: | ---: | --- |");
  for (const c of perfData.checks) {
    const actualStr = c.unit === "ms" ? formatMs(c.actual) : `${c.actual.toFixed(2)} ${c.unit}`;
    const budgetStr = `<= ${c.budget} ${c.unit}`;
    lines.push(`| ${c.name} | ${actualStr} | ${budgetStr} | ${c.pass ? "PASS" : "OVER"} |`);
  }
  lines.push("");

  lines.push("## 4. Checked-In Held-Out v2 Router Snapshot (`benchmarks/mj_router_heldout_v2.json`)");
  lines.push("");
  if (routerSnap) {
    const p50Str = formatMs(routerSnap.route_p50_ms);
    const p95Str = formatMs(routerSnap.route_p95_ms);
    lines.push(
      `*Snapshot recorded on \`${routerSnap.date}\` on \`${routerSnap.dataset}\`. ${routerSnap.note}*`,
    );
    lines.push("");
    lines.push("| Metric | Value |");
    lines.push("| --- | ---: |");
    lines.push(`| Total unseen phrases | ${routerSnap.total} |`);
    lines.push(
      `| Positive matched (trigger recall) | ${routerSnap.positive_matched} / ${routerSnap.positive_total} (${routerSnap.positive_recall_pct}%) |`,
    );
    lines.push(
      `| Negative false matches | ${routerSnap.negative_false_match} / ${routerSnap.negative_total} (${routerSnap.false_match_pct}%) |`,
    );
    lines.push(`| Route latency p50 | ${p50Str} |`);
    lines.push(`| Route latency p95 | ${p95Str} |`);
  } else {
    lines.push("_No checked-in router snapshot found at `benchmarks/mj_router_heldout_v2.json`._");
  }
  lines.push("");

  lines.push("## 5. Real-Speech WER (`npm run bench:wer`)");
  lines.push("");
  lines.push(
    "- **Status:** **PENDING** — real spoken English, Hindi, and Hinglish Word Error Rate has not yet been measured.",
  );
  lines.push(
    "- **How to run once recorded:** Record the 30 owner clips with `node scripts/record-wer-clips.js`, then execute `npm run bench:wer`.",
  );
  lines.push("");
  lines.push("## Platform Verification Status");
  lines.push("");
  lines.push("- **Windows 11 (x64):** Active development & local measurement host.");
  lines.push("- **Windows 10 (x64):** **Untested**.");
  lines.push("- **macOS (Apple Silicon / Intel):** **Untested**.");
  lines.push("- **Linux (x64):** **Untested**.");
  lines.push("");

  const md = lines.join("\n");
  fs.writeFileSync(OUT_FILE, md, "utf8");
  return {
    outFile: OUT_FILE,
    freezeOk: freezeRes.ok,
    clickOk: clickRes.ok,
    clickOverall: clickData.overall,
    perfOk: perfCliRes.ok && perfData.checks.every((c) => c.pass),
  };
}

if (require.main === module) {
  const result = buildMarkdown();
  console.log(`Generated ${path.relative(ROOT, result.outFile)}`);
  console.log(`  Held-out freeze: ${result.freezeOk ? "PASS" : "FAIL"}`);
  console.log(`  Click harness:   ${result.clickOk ? "PASS" : "FAIL"} (${result.clickOverall})`);
  console.log(`  Perf budget:     ${result.perfOk ? "PASS" : "OVER"}`);
  if (!result.freezeOk || !result.clickOk || !result.perfOk) {
    process.exitCode = 1;
  }
}

module.exports = { buildMarkdown, formatMs };
