#!/usr/bin/env node
"use strict";

/**
 * Deterministic replay viewer for JSONL step logs produced by app/agent/realtime.js.
 */

const fs = require("node:fs");

function parseReplayLog(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => {
      try {
        return JSON.parse(line);
      } catch (err) {
        throw new Error(`Invalid JSONL on line ${i + 1}: ${err.message}`);
      }
    });
}

function summarizeReplay(steps) {
  const total = steps.length;
  const ok = steps.filter((s) => s.result === "ok").length;
  const failed = steps.filter((s) => s.result === "failed" || s.result === "error").length;
  const totalDurationMs = steps.reduce((sum, s) => sum + (Number(s.durationMs) || 0), 0);
  const byTier = {};
  for (const s of steps) {
    if (!s.tier) continue;
    byTier[s.tier] = (byTier[s.tier] || 0) + 1;
  }
  return { total, ok, failed, totalDurationMs, byTier };
}

function formatReplay(steps) {
  const s = summarizeReplay(steps);
  const lines = [
    `MJ Replay Summary (${s.total} steps, ${s.ok} ok, ${s.failed} failed, ${s.totalDurationMs} ms)`,
    "-------------------------------------------------------------------",
  ];
  for (const step of steps) {
    const tier = step.tier ? ` [${step.tier}]` : "";
    lines.push(
      `#${String(step.seq ?? "?").padStart(3)} ${step.type || "step"}: ${step.action || "-"}${step.target ? ` -> ${step.target}` : ""}${tier} (${step.result || "ok"}, ${step.durationMs || 0} ms)`,
    );
  }
  return lines.join("\n");
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.log("Usage: node scripts/replay.js <path-to-session.jsonl>");
    process.exit(0);
  }
  const raw = fs.readFileSync(file, "utf8");
  const steps = parseReplayLog(raw);
  console.log(formatReplay(steps));
}

module.exports = { parseReplayLog, summarizeReplay, formatReplay };
