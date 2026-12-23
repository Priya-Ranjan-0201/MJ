#!/usr/bin/env node
"use strict";

/**
 * Honest performance budget checker for MJ.
 *
 * Default mode: fast local Node micro-budget check (module load, heap, screenState, safety+intent).
 * Live mode (`--live`): launches real Electron MJ with isolated temp userData, measures:
 *   - real cold start (ms)               [budget < 2500 ms]
 *   - real idle CPU (%) across app tree  [budget < 3 %]
 *   - real idle RAM (MB working set)     [budget < 550 MB]
 *   - real action-route latency p50/p95  [reported honestly, sub-ms never rounded to 0.00 ms]
 *   - speech-end -> action-start p95     [budget < 1500 ms — PENDING owner audio clips]
 */

const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");

const BUDGETS = {
  moduleLoadMs: 250,
  heapUsedMb: 128,
  screenStateMs: 15,
  safetyReviewMs: 5,
  coldStartMs: 2500,
  idleCpuPct: 3,
  idleRamMb: 550,
  speechEndToActionP95Ms: 1500,
};

const ROUTE_SAMPLES = [
  "open notepad",
  "notepad kholo",
  "scroll down",
  "niche scroll karo",
  "show numbers",
  "number dikhao",
  "close tab",
  "tab band karo",
  "stop",
  "ruko",
];

function percentile(values, q) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function measureBudgets() {
  const loadStart = performance.now();
  const screen = require("../app/agent/screen-state");
  const grounding = require("../app/agent/click-grounding");
  const safety = require("../app/agent/safety-monitor");
  const realtime = require("../app/agent/realtime");
  const loadMs = performance.now() - loadStart;

  const stateStart = performance.now();
  const state = screen.buildScreenState({
    uia: [
      { name: "Save", role: "button", rect: { left: 10, top: 10, width: 80, height: 32 } },
      { name: "Cancel", role: "button", rect: { left: 100, top: 10, width: 80, height: 32 } },
    ],
    ocr: [{ text: "Export", rect: { left: 200, top: 10, width: 70, height: 30 }, confidence: 0.9 }],
  });
  const stateMs = performance.now() - stateStart;

  const monitor = safety.createSafetyMonitor({ mode: "smooth" });
  const safetyStart = performance.now();
  for (let i = 0; i < 100; i++) {
    monitor.reviewAction({ tool: "fs.delete_permanent", risk: "low", approved: true });
    realtime.detectStreamingIntent("open notepad");
  }
  const safetyMs = (performance.now() - safetyStart) / 100;

  const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);

  const checks = [
    { name: "Agent modules load", actual: Number(loadMs.toFixed(2)), budget: BUDGETS.moduleLoadMs, unit: "ms" },
    { name: "Heap used (CLI slice)", actual: Number(heapMb.toFixed(2)), budget: BUDGETS.heapUsedMb, unit: "MB" },
    { name: "buildScreenState()", actual: Number(stateMs.toFixed(2)), budget: BUDGETS.screenStateMs, unit: "ms" },
    { name: "Safety+intent avg", actual: Number(safetyMs.toFixed(3)), budget: BUDGETS.safetyReviewMs, unit: "ms" },
  ].map((c) => ({ ...c, pass: c.actual <= c.budget }));

  return { checks, elementCount: state.elements.length, groundingReady: typeof grounding.groundTarget === "function" };
}

function measureActionRouteLatency() {
  const { local } = require("../app/commands");
  const { search } = require("../app/mj-commands");
  const safety = require("../app/agent/safety-monitor");
  const monitor = safety.createSafetyMonitor({ mode: "careful" });

  const timings = [];
  for (let round = 0; round < 5; round++) {
    for (const phrase of ROUTE_SAMPLES) {
      const t0 = performance.now();
      const s = search(phrase);
      if (!s || s === "query") {
        local(phrase, "auto", "win32");
      }
      monitor.reviewAction({ tool: "app.route", text: phrase });
      timings.push(performance.now() - t0);
    }
  }
  return {
    samples: timings.length,
    p50Ms: Number(percentile(timings, 0.5).toFixed(3)),
    p95Ms: Number(percentile(timings, 0.95).toFixed(3)),
  };
}

function validateProcessSample(sample) {
  if (!sample || typeof sample !== "object") {
    return { ok: false, reason: "missing_sample" };
  }
  const count = Number(sample.count);
  const ws = Number(sample.workingSetBytes);
  if (!Number.isFinite(count) || count <= 0) {
    return { ok: false, reason: "zero_process_count" };
  }
  if (!Number.isFinite(ws) || ws <= 0) {
    return { ok: false, reason: "zero_working_set" };
  }
  return { ok: true };
}

function getProcessTreeStatsWin32(rootPid) {
  const psScript = `
    $root = ${rootPid}
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $ids = New-Object System.Collections.Generic.HashSet[int]
    $queue = New-Object System.Collections.Generic.Queue[int]
    [void]$ids.Add($root)
    $queue.Enqueue($root)
    while ($queue.Count -gt 0) {
      $cur = $queue.Dequeue()
      foreach ($p in $all) {
        if ($p.ParentProcessId -eq $cur -and $ids.Add([int]$p.ProcessId)) {
          $queue.Enqueue([int]$p.ProcessId)
        }
      }
    }
    $cpu = 0.0
    $ws = 0.0
    $count = 0
    foreach ($id in $ids) {
      $proc = Get-Process -Id $id -ErrorAction SilentlyContinue
      if ($proc) {
        $count++
        if ($null -ne $proc.CPU) { $cpu += [double]$proc.CPU }
        $ws += [double]$proc.WorkingSet64
      }
    }
    [pscustomobject]@{ count = $count; cpuSec = $cpu; workingSetBytes = $ws } | ConvertTo-Json -Compress
  `;
  const raw = execFileSync("powershell.exe", ["-NoProfile", "-Command", psScript], {
    encoding: "utf8",
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  return JSON.parse(raw);
}

async function measureLiveElectron() {
  if (process.platform !== "win32") {
    throw new Error("--live process tree measurement currently implements Win32 sampling only.");
  }

  const electronBin = require("electron");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-perf-live-"));
  const userDataDir = path.join(tmpDir, "userdata");
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(
    path.join(userDataDir, "preferences.json"),
    JSON.stringify({ onboarded: true, reviewMode: "matters", localVoice: true }),
    "utf8",
  );

  // Tiny Electron harness that records real time from process launch until mj.html finishes loading.
  const harnessFile = path.join(tmpDir, "perf-harness.js");
  fs.writeFileSync(
    harnessFile,
    `
const { app, BrowserWindow, shell } = require("electron");
const path = require("node:path");
const LAUNCH_TS = Number(process.env.MJ_LAUNCH_TS || Date.now());
app.setPath("userData", ${JSON.stringify(userDataDir)});
app.setVersion(require(${JSON.stringify(path.join(ROOT, "package.json"))}).version);
shell.openExternal = async () => {};
require(${JSON.stringify(path.join(ROOT, "app", "main.js"))});
let reported = false;
function reportIfReady() {
  if (reported) return;
  const win = BrowserWindow.getAllWindows().find((w) => {
    const u = w.webContents.getURL();
    return u.endsWith("/ui/index.html") || u.endsWith("/mj.html");
  });
  if (!win) return;
  const emit = () => {
    if (reported) return;
    reported = true;
    process.stdout.write("MJ_READY_MS=" + (Date.now() - LAUNCH_TS) + "\\n");
  };
  if (!win.webContents.isLoading()) emit();
  else win.webContents.once("did-finish-load", emit);
}
app.whenReady().then(() => {
  const timer = setInterval(reportIfReady, 40);
  setTimeout(() => { clearInterval(timer); if (!reported) process.stdout.write("MJ_READY_TIMEOUT=1\\n"); }, 12000);
});
process.stdin.resume();
process.stdin.on("data", (d) => {
  if (String(d).includes("MJ_STOP")) app.exit(0);
});
`,
    "utf8",
  );

  const env = { ...process.env, MJ_LAUNCH_TS: String(Date.now()) };
  delete env.ELECTRON_RUN_AS_NODE;

  const child = spawn(electronBin, [harnessFile], {
    cwd: ROOT,
    env,
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdoutBuf = "";
  let coldStartMs = null;
  let readyResolve;
  const readyPromise = new Promise((resolve) => {
    readyResolve = resolve;
  });

  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    const m = /MJ_READY_MS=(\d+)/.exec(stdoutBuf);
    if (m && coldStartMs === null) {
      coldStartMs = Number(m[1]);
      readyResolve(true);
    } else if (/MJ_READY_TIMEOUT=1/.test(stdoutBuf) && coldStartMs === null) {
      readyResolve(false);
    }
  });

  try {
    const ready = await Promise.race([readyPromise, wait(15000).then(() => false)]);
    if (!ready || coldStartMs === null) {
      throw new Error("Electron MJ dashboard did not report ready within 15 s.");
    }

    // Wait briefly so initial paint/layout settles before measuring idle CPU & RAM.
    await wait(1500);
    const sample1 = getProcessTreeStatsWin32(child.pid);
    const t1 = Date.now();
    await wait(2000);
    const sample2 = getProcessTreeStatsWin32(child.pid);
    if (!validateProcessSample(sample1).ok || !validateProcessSample(sample2).ok) {
      throw new Error(`Invalid process sample (count=${sample2.count}, ws=${sample2.workingSetBytes})`);
    }
    const elapsedSec = Math.max(0.001, (Date.now() - t1) / 1000);
    const logicalCores = Math.max(1, os.cpus().length);
    const cpuDeltaSec = Math.max(0, sample2.cpuSec - sample1.cpuSec);
    const idleCpuPct = Number(((cpuDeltaSec / (elapsedSec * logicalCores)) * 100).toFixed(2));
    const idleRamMb = Number((sample2.workingSetBytes / (1024 * 1024)).toFixed(1));
    const routeLatency = measureActionRouteLatency();

    return {
      mode: "live-electron",
      hardware: {
        os: `${os.type()} ${os.release()} (${os.platform()} ${os.arch()})`,
        cpu: os.cpus().length ? os.cpus()[0].model.trim() : "Unknown",
        logicalCores,
        ramTotalGb: Number((os.totalmem() / (1024 * 1024 * 1024)).toFixed(1)),
      },
      processCount: sample2.count,
      checks: [
        {
          name: "Cold start (launch -> mj.html ready)",
          actual: coldStartMs,
          budget: BUDGETS.coldStartMs,
          unit: "ms",
          status: coldStartMs <= BUDGETS.coldStartMs ? "PASS" : "MISS",
        },
        {
          name: "Idle CPU (2 s window, all processes)",
          actual: idleCpuPct,
          budget: BUDGETS.idleCpuPct,
          unit: "%",
          status: idleCpuPct <= BUDGETS.idleCpuPct ? "PASS" : "MISS",
        },
        {
          name: "Idle RAM (working set, all processes)",
          actual: idleRamMb,
          budget: BUDGETS.idleRamMb,
          unit: "MB",
          status: idleRamMb <= BUDGETS.idleRamMb ? "PASS" : "MISS",
        },
        {
          name: "Speech-end -> action-start p95",
          actual: null,
          budget: BUDGETS.speechEndToActionP95Ms,
          unit: "ms",
          status: "PENDING",
          note: "Awaits owner's 30 recorded clips + live mic benchmark (npm run bench:wer)",
        },
      ],
      routeLatency,
    };
  } finally {
    try {
      child.stdin.write("MJ_STOP\n");
    } catch {
      // Process may already have exited.
    }
    await wait(300);
    if (child.exitCode === null) {
      try {
        child.kill();
      } catch {
        // Ignore kill race.
      }
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup race.
    }
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const live = argv.includes("--live");
  const json = argv.includes("--json");

  if (live) {
    const result = await measureLiveElectron();
    if (json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log("MJ Live Electron Performance Budget Check");
      console.log("-----------------------------------------");
      console.log(
        `Host: ${result.hardware.os} | ${result.hardware.cpu} (${result.hardware.logicalCores} cores) | ${result.hardware.ramTotalGb} GB RAM`,
      );
      console.log(`Processes sampled: ${result.processCount}`);
      for (const c of result.checks) {
        const actualText = c.actual === null ? "PENDING (awaiting clips)" : `${c.actual} ${c.unit}`;
        console.log(`  [${c.status}] ${c.name.padEnd(40)} ${actualText} (budget < ${c.budget} ${c.unit})`);
      }
      const p50Text = result.routeLatency.p50Ms < 0.1 ? `${result.routeLatency.p50Ms.toFixed(3)} ms (< 0.1 ms)` : `${result.routeLatency.p50Ms.toFixed(2)} ms`;
      const p95Text = result.routeLatency.p95Ms < 0.1 ? `${result.routeLatency.p95Ms.toFixed(3)} ms (< 0.1 ms)` : `${result.routeLatency.p95Ms.toFixed(2)} ms`;
      console.log(
        `  [INFO] Action-route latency (${result.routeLatency.samples} samples)       p50=${p50Text}  p95=${p95Text}`,
      );
    }
    if (result.checks.some((c) => c.status === "MISS")) process.exitCode = 1;
    return;
  }

  const { checks } = measureBudgets();
  if (json) {
    console.log(JSON.stringify({ mode: "cli-micro-budget", checks }, null, 2));
  } else {
    console.log("MJ Performance Budget Check (honest local Node measurement)");
    console.log("------------------------------------------------------------");
    for (const c of checks) {
      console.log(
        `  ${c.pass ? "[PASS]" : "[OVER]"} ${c.name.padEnd(24)} ${c.actual} ${c.unit} (budget <= ${c.budget} ${c.unit})`,
      );
    }
  }
  if (checks.some((c) => !c.pass)) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Perf budget check failed:", err.message || err);
    process.exit(1);
  });
}

module.exports = { BUDGETS, measureBudgets, measureActionRouteLatency, measureLiveElectron, validateProcessSample };
