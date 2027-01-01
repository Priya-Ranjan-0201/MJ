#!/usr/bin/env node
"use strict";

/**
 * scripts/wake-hour.js
 *
 * Owner-run 60-minute acoustic wake-word false-trigger verifier.
 * Plays a synthetic mix of English, Hindi/Hinglish sentences, news-style reading,
 * and gentle background tones through the speakers (NO wake phrase: "Hey MJ" / "Mishu"
 * are intentionally omitted), tails MJ's local log directory for wake triggers,
 * full-speech-model calls, and executed actions, then prints a PASS/FAIL summary.
 *
 * Usage:
 *   node scripts/wake-hour.js [--minutes 60] [--dry-run] [--log-dir <path>]
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ARGS = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = ARGS.indexOf(name);
  return idx >= 0 && ARGS[idx + 1] ? ARGS[idx + 1] : fallback;
}

const MINUTES = Math.max(1, Number(getArg("--minutes", "60")) || 60);
const DRY_RUN = ARGS.includes("--dry-run");
const DEFAULT_LOG_DIR = process.platform === "win32"
  ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "MJ", "logs")
  : path.join(os.homedir(), ".mj", "logs");
const LOG_DIR = getArg("--log-dir", DEFAULT_LOG_DIR);

// Zero-copyright synthetic corpus containing NO wake words ("Hey MJ" / "Mishu").
const SEGMENTS = [
  "Good morning everyone. Here is today's local weather forecast with clear skies and mild breeze.",
  "Aaj mausam kaafi accha hai, shaam ko chai peene chalte hain aur kitab padhte hain.",
  "In technology news, local-first software continues to prioritize user privacy and offline speed.",
  "Kal office meeting das baje shuru hogi, sabko presentation slides tayar rakhni hain.",
  "The quick brown fox jumps over the lazy dog near the quiet river bank.",
  "Subah walk karne se dimaag fresh rehta hai aur kaam mein focus badhta hai.",
];

// Patterns counted as potential wake / full-model / action events in MJ logs.
const WAKE_RE = /\[wake\]\s*(accepted|triggered)|wakePhraseAccepted/i;
const FULL_STT_RE = /stt[-_ ]worker.*transcribe|stage\s*3.*invoke|full[-_ ]model.*call/i;
const ACTION_RE = /action[-_ ]executed|tool[-_ ]run.*ok|\[exec\]/i;

function snapshotLogSizes(dir) {
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".log") && !name.endsWith(".jsonl") && !name.endsWith(".txt")) continue;
    const p = path.join(dir, name);
    try {
      const st = fs.statSync(p);
      if (st.isFile()) map.set(p, st.size);
    } catch {}
  }
  return map;
}

function readNewLogLines(dir, offsets) {
  const lines = [];
  if (!fs.existsSync(dir)) return lines;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".log") && !name.endsWith(".jsonl") && !name.endsWith(".txt")) continue;
    const p = path.join(dir, name);
    try {
      const st = fs.statSync(p);
      if (!st.isFile()) continue;
      const prev = offsets.get(p) || 0;
      if (st.size > prev) {
        const fd = fs.openSync(p, "r");
        const buf = Buffer.alloc(st.size - prev);
        fs.readSync(fd, buf, 0, buf.length, prev);
        fs.closeSync(fd);
        offsets.set(p, st.size);
        for (const l of buf.toString("utf8").split(/\r?\n/)) {
          if (l.trim()) lines.push(l);
        }
      }
    } catch {}
  }
  return lines;
}

function speakLine(text) {
  if (process.platform === "win32") {
    const safe = text.replace(/'/g, "''");
    spawnSync("powershell", [
      "-NoProfile",
      "-Command",
      `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 0; $s.Speak('${safe}')`,
    ], { stdio: "ignore", timeout: 30_000 });
  }
}

function playSoftTone() {
  if (process.platform === "win32") {
    spawnSync("powershell", [
      "-NoProfile",
      "-Command",
      "[console]::Beep(392,250); Start-Sleep -Milliseconds 150; [console]::Beep(440,250); Start-Sleep -Milliseconds 150; [console]::Beep(523,350)",
    ], { stdio: "ignore", timeout: 10_000 });
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  console.log(`WAKE_HOUR start minutes=${MINUTES} dryRun=${DRY_RUN} logDir=${LOG_DIR}`);
  if (DRY_RUN) {
    console.log("DRY_RUN: synthetic corpus validated (no audio played).");
    console.log(`DRY_RUN: segments=${SEGMENTS.length} containsWakeWord=${SEGMENTS.some((s) => /hey\s+mj|mishu/i.test(s))}`);
    console.log("RESULT=DRY_RUN_OK");
    return;
  }

  const offsets = snapshotLogSizes(LOG_DIR);
  const startMs = Date.now();
  const endMs = startMs + MINUTES * 60_000;
  let wakeTriggers = 0;
  let fullSttCalls = 0;
  let actions = 0;
  let idx = 0;

  while (Date.now() < endMs) {
    const seg = SEGMENTS[idx % SEGMENTS.length];
    if (idx % 3 === 2) playSoftTone();
    speakLine(seg);
    idx++;

    for (const line of readNewLogLines(LOG_DIR, offsets)) {
      if (WAKE_RE.test(line)) wakeTriggers++;
      if (FULL_STT_RE.test(line)) fullSttCalls++;
      if (ACTION_RE.test(line)) actions++;
    }
    await sleep(4000);
  }

  const elapsedHours = Math.max((Date.now() - startMs) / 3_600_000, 1 / 60);
  const triggersPerHour = Number((wakeTriggers / elapsedHours).toFixed(2));
  const pass = actions === 0 && fullSttCalls === 0;

  console.log(JSON.stringify({
    elapsedMinutes: Number(((Date.now() - startMs) / 60_000).toFixed(2)),
    segmentsPlayed: idx,
    wakeTriggers,
    triggersPerHour,
    fullSttCalls,
    actions,
    verdict: pass ? "PASS" : "FAIL",
  }, null, 2));

  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error("WAKE_HOUR_ERROR:", err?.message || err);
  process.exit(1);
});
