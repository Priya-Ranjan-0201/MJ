#!/usr/bin/env node
"use strict";

/**
 * Generates benchmarks/RESULTS.md by actually executing:
 *   - scripts/check-heldout-freeze.js
 *   - scripts/click-accuracy-real.js --json   (real Electron Chromium DOM + elementFromPoint)
 *   - scripts/click-accuracy-harness.js       (synthetic DPI & multi-monitor offset math)
 *   - scripts/perf-budget.js --live --json    (real running Electron cold start, idle CPU, idle RAM)
 *   - scripts/perf-budget.js                  (local Node micro-budget slice)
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

function runNodeScript(relPath, extraArgs = []) {
  const fullPath = path.join(ROOT, relPath);
  const start = Date.now();
  try {
    const stdout = execFileSync(process.execPath, [fullPath, ...extraArgs], {
      cwd: ROOT,
      encoding: "utf8",
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60000,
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

function parseTrailingJson(stdout) {
  const idx = stdout.indexOf("{");
  if (idx === -1) return null;
  try {
    return JSON.parse(stdout.slice(idx));
  } catch {
    return null;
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
  const realClickRes = runNodeScript("scripts/click-accuracy-real.js", ["--json"]);
  const realClickData = parseTrailingJson(realClickRes.stdout);
  const clickRes = runNodeScript("scripts/click-accuracy-harness.js");
  const clickData = parseClickHarness(clickRes.stdout);
  const livePerfRes = runNodeScript("scripts/perf-budget.js", ["--live", "--json"]);
  const livePerfData = parseTrailingJson(livePerfRes.stdout);
  const e2eRes = runNodeScript("scripts/e2e-electron.js");
  const e2eData = parseTrailingJson(e2eRes.stdout);
  const perfData = measureBudgets();
  const routerSnap = loadRouterSnapshot();

  const lines = [];
  lines.push("# MJ Benchmark Results");
  lines.push("");
  lines.push(
    "> Generated directly by `node scripts/gen-benchmarks-md.js` (`npm run bench:results`). Every number below is freshly measured on this host machine or read verbatim from a checked-in snapshot — no fabricated figures, and budgets that miss are honestly marked **MISS**.",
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
  if (livePerfData?.hardware) {
    lines.push(`| **Electron** | \`${e2eData?.versions?.electron || realClickData?.versions?.electron || "bundled"}\` |`);
  }
  lines.push("");

  lines.push("## 1. Live Electron Performance Budgets (`scripts/perf-budget.js --live`)");
  lines.push("");
  if (livePerfData) {
    lines.push(`*Measured across all **${livePerfData.processCount} live Electron processes** spawned for MJ with an isolated temp \`userData\` directory.*`);
    lines.push("");
    lines.push("| Metric | Measured | Budget | Status |");
    lines.push("| --- | ---: | ---: | --- |");
    for (const c of livePerfData.checks) {
      const actualStr =
        c.actual === null
          ? "Pending owner clips"
          : c.unit === "ms"
            ? formatMs(c.actual)
            : `${c.actual} ${c.unit}`;
      lines.push(`| ${c.name} | ${actualStr} | < ${c.budget} ${c.unit} | **${c.status}** |`);
    }
    lines.push("");
    if (livePerfData.routeLatency) {
      lines.push(
        `- **Action-route latency (${livePerfData.routeLatency.samples} EN/HI/Hinglish samples):** p50 = \`${formatMs(livePerfData.routeLatency.p50Ms)}\`, p95 = \`${formatMs(livePerfData.routeLatency.p95Ms)}\``,
      );
    }
  } else {
    lines.push(`_Live Electron measurement unavailable (exit \`${livePerfRes.code}\`)._`);
  }
  lines.push("");

  lines.push("## 2. Real Electron E2E Verification (`scripts/e2e-electron.js`)");
  lines.push("");
  if (e2eData) {
    lines.push(
      `- **Mode:** \`${e2eData.mode}\` (\`bootedMain: ${e2eData.bootedMain}\`, renderer errors: \`${e2eData.rendererErrors.length}\`) · **Summary:** **${e2eData.summary.passed}/${e2eData.summary.total} PASS**`,
    );
    lines.push("");
    lines.push("| Check | Scope | Status |");
    lines.push("| --- | --- | --- |");
    for (const ch of e2eData.checks) {
      lines.push(`| ${ch.name} | \`${ch.scope}\` | **${ch.pass ? "PASS" : "FAIL"}** |`);
    }
  } else {
    lines.push(`_Electron E2E output unavailable (exit \`${e2eRes.code}\`)._`);
  }
  lines.push("");

  lines.push("## 3. Real Electron Click-Grounding Accuracy (`scripts/click-accuracy-real.js`)");
  lines.push("");
  if (realClickData) {
    lines.push(
      `*Real Chromium \`BrowserWindow\` DOM \`getBoundingClientRect()\` + \`click-grounding\` round-trip + \`document.elementFromPoint()\` hit test across 12 target controls per scale factor.*`,
    );
    lines.push("");
    lines.push(
      `- **Overall:** **${realClickData.totalHits}/${realClickData.totalChecks} (${realClickData.overallPct.toFixed(1)}%)**`,
    );
    lines.push("");
    lines.push("| Scale Factor | Measured DPR | Hits / Total | Accuracy | Max Error |");
    lines.push("| ---: | ---: | ---: | ---: | ---: |");
    for (const r of realClickData.perScale) {
      lines.push(
        `| ${r.scaleFactor}× | ${r.measuredDpr} | ${r.hits}/${r.total} | ${r.accuracyPct.toFixed(1)}% | ${r.maxErrPx.toFixed(3)} px |`,
      );
    }
  } else {
    lines.push(`_Real click accuracy unavailable (exit \`${realClickRes.code}\`)._`);
  }
  lines.push("");

  lines.push("## 4. Synthetic Multi-Monitor Offset Harness (`scripts/click-accuracy-harness.js`)");
  lines.push("");
  lines.push(
    `*Synthetic UIA + OCR targets checking logical-to-physical DPI math including negative left-monitor offsets. Complements the real Chromium test above.*`,
  );
  lines.push("");
  lines.push(
    `- **Status:** ${clickRes.ok ? "PASS" : "FAIL"} · **Overall:** **${clickData.overall}**`,
  );
  if (clickData.rows.length) {
    lines.push("");
    lines.push("| Monitor Configuration | Hits / Total | Accuracy |");
    lines.push("| --- | ---: | ---: |");
    for (const r of clickData.rows) {
      lines.push(`| ${r.monitor} | ${r.score} | ${r.pct} |`);
    }
  }
  lines.push("");

  lines.push("## 5. CLI Micro-Budget Slice (`scripts/perf-budget.js`)");
  lines.push("");
  lines.push("| Metric | Measured | Budget | Status |");
  lines.push("| --- | ---: | ---: | --- |");
  for (const c of perfData.checks) {
    const actualStr = c.unit === "ms" ? formatMs(c.actual) : `${c.actual.toFixed(2)} ${c.unit}`;
    lines.push(`| ${c.name} | ${actualStr} | <= ${c.budget} ${c.unit} | **${c.pass ? "PASS" : "OVER"}** |`);
  }
  lines.push("");

  lines.push("## 6. Held-Out Freeze & Router Snapshot");
  lines.push("");
  lines.push(
    `- **Held-out freeze (\`scripts/check-heldout-freeze.js\`):** **${freezeRes.ok ? "PASS" : "FAIL"}** (\`${freezeRes.stdout || freezeRes.stderr}\`)`,
  );
  if (routerSnap) {
    lines.push(
      `- **Checked-in router snapshot (\`${routerSnap.date}\`, \`${routerSnap.dataset}\`):** ${routerSnap.positive_matched}/${routerSnap.positive_total} (${routerSnap.positive_recall_pct}%) trigger recall, ${routerSnap.negative_false_match}/${routerSnap.negative_total} (${routerSnap.false_match_pct}%) false match, p50 = \`${formatMs(routerSnap.route_p50_ms)}\`, p95 = \`${formatMs(routerSnap.route_p95_ms)}\`.`,
    );
  }
  lines.push("");

  lines.push("## 7. Real-Speech WER (`npm run bench:wer`)");
  lines.push("");
  lines.push(
    "- **Status:** **PENDING** — awaits owner's 30 recorded English / Hindi / Hinglish clips (`node scripts/record-wer-clips.js`).",
  );
  lines.push("");

  lines.push("## Platform Verification Status");
  lines.push("");
  lines.push("- **Windows 11 (x64):** Active development & live Electron measurement host.");
  lines.push("- **Windows 10 (x64):** **Untested**.");
  lines.push("- **macOS (Apple Silicon / Intel):** **Untested**.");
  lines.push("- **Linux (x64):** **Untested**.");
  lines.push("");

  const md = lines.join("\n");
  fs.writeFileSync(OUT_FILE, md, "utf8");
  return {
    outFile: OUT_FILE,
    freezeOk: freezeRes.ok,
    realClickOk: realClickRes.ok,
    realClickSummary: realClickData ? `${realClickData.totalHits}/${realClickData.totalChecks} (${realClickData.overallPct.toFixed(1)}%)` : "unavailable",
    e2eOk: e2eRes.ok,
    e2eSummary: e2eData ? `${e2eData.summary.passed}/${e2eData.summary.total}` : "unavailable",
    livePerfChecks: livePerfData?.checks || [],
  };
}

if (require.main === module) {
  const result = buildMarkdown();
  console.log(`Generated ${path.relative(ROOT, result.outFile)}`);
  console.log(`  Held-out freeze: ${result.freezeOk ? "PASS" : "FAIL"}`);
  console.log(`  Real click acc:  ${result.realClickOk ? "PASS" : "FAIL"} (${result.realClickSummary})`);
  console.log(`  Electron E2E:    ${result.e2eOk ? "PASS" : "FAIL"} (${result.e2eSummary})`);
  for (const c of result.livePerfChecks) {
    console.log(`  Live perf:       [${c.status}] ${c.name} = ${c.actual === null ? "PENDING" : `${c.actual} ${c.unit}`}`);
  }
}

module.exports = { buildMarkdown, formatMs };
