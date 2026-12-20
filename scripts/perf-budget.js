#!/usr/bin/env node
"use strict";

/**
 * Honest micro-budget check for module load time, heap usage, and hot-path latency.
 * Measures only real local execution inside this Node process.
 */

const { performance } = require("node:perf_hooks");

const BUDGETS = {
  moduleLoadMs: 250,
  heapUsedMb: 128,
  screenStateMs: 15,
  safetyReviewMs: 5,
};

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

if (require.main === module) {
  const { checks } = measureBudgets();
  console.log("MJ Performance Budget Check (honest local Node measurement)");
  console.log("------------------------------------------------------------");
  for (const c of checks) {
    console.log(
      `  ${c.pass ? "[PASS]" : "[OVER]"} ${c.name.padEnd(24)} ${c.actual} ${c.unit} (budget <= ${c.budget} ${c.unit})`,
    );
  }
  if (checks.some((c) => !c.pass)) process.exitCode = 1;
}

module.exports = { BUDGETS, measureBudgets };
