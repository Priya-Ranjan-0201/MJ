#!/usr/bin/env node
"use strict";

/**
 * 4-Hour Idle RSS Soak Harness (`scripts/soak-4h.js`, Section 2.6 [2.6-01]).
 *
 * Samples live MJ.exe total & per-process RSS every 30 s for 4 hours (480 samples)
 * and writes `.mj/diag/soak-4h.jsonl`. Computes t=0, t=240, drift, and linear
 * slope (MB/hr). Exits non-zero if drift > 20 MB.
 *
 * Usage:
 *   node scripts/soak-4h.js               # full 4-hour soak (480 samples x 30s)
 *   MJ_SOAK_SAMPLES=4 MJ_SOAK_INTERVAL_S=2 node scripts/soak-4h.js   # quick smoke test
 */

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const TOTAL_SAMPLES = Number(process.env.MJ_SOAK_SAMPLES || 480);
const INTERVAL_MS = Number(process.env.MJ_SOAK_INTERVAL_S || 30) * 1000;
const OUT_FILE = path.resolve(".mj/diag/soak-4h.jsonl");

function sampleMjProcesses() {
  const raw = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "$p = @(Get-Process MJ -ErrorAction SilentlyContinue | ForEach-Object { @{ pid=$_.Id; rssKB=[math]::Round($_.WorkingSet64/1KB) } }); $p | ConvertTo-Json -Compress",
    ],
    { encoding: "utf8", windowsHide: true },
  ).trim();
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function linearSlopeMbPerHr(points) {
  if (points.length < 2) return 0;
  const n = points.length;
  const sumX = points.reduce((s, p) => s + p.hr, 0);
  const sumY = points.reduce((s, p) => s + p.mb, 0);
  const sumXY = points.reduce((s, p) => s + p.hr * p.mb, 0);
  const sumX2 = points.reduce((s, p) => s + p.hr * p.hr, 0);
  const denom = n * sumX2 - sumX * sumX;
  return denom === 0 ? 0 : (n * sumXY - sumX * sumY) / denom;
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const t0 = Date.now();
  const points = [];

  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const perProcess = sampleMjProcesses();
    const totalRssKB = perProcess.reduce((s, p) => s + p.rssKB, 0);
    const elapsedSec = Math.round((Date.now() - t0) / 1000);
    const entry = {
      timestamp: new Date().toISOString(),
      elapsedSec,
      totalRssKB,
      perProcess,
    };
    fs.appendFileSync(OUT_FILE, JSON.stringify(entry) + "\n", "utf8");
    points.push({ hr: elapsedSec / 3600, mb: totalRssKB / 1024 });
    if (i < TOTAL_SAMPLES - 1) {
      await new Promise((r) => setTimeout(r, INTERVAL_MS));
    }
  }

  const startMb = points[0]?.mb || 0;
  const endMb = points[points.length - 1]?.mb || 0;
  const driftMb = endMb - startMb;
  const slope = linearSlopeMbPerHr(points);
  const summary = {
    samples: points.length,
    t0Mb: Number(startMb.toFixed(2)),
    tEndMb: Number(endMb.toFixed(2)),
    driftMb: Number(driftMb.toFixed(2)),
    slopeMbPerHr: Number(slope.toFixed(2)),
    verdict: driftMb > 20 ? "leak_found" : "stable",
  };
  console.log(JSON.stringify(summary, null, 2));
  if (driftMb > 20) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
