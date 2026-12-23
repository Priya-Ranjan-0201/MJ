#!/usr/bin/env node
"use strict";

/**
 * MJ Guided Calibration Wizard (`npm run calibrate`)
 *
 * One guided ~10-minute session with 4 stages:
 *   1. Record 30 short commands (10 EN, 10 HI, 10 Hinglish) with reference text.
 *   2. Voice ID enrollment, impostor/replay, and quiet/normal/loud test prompts.
 *   3. Speak/enter 40 natural commands + 10 plain questions -> benchmarks/owner_commands.txt
 *      (SHA-256 hashed; never tuned on).
 *   4. Immediate scoring summary: WER per language, Voice ID FAR/FRR, command accuracy.
 *
 * Real-speech results remain strictly PENDING until owner recordings exist.
 *
 * Usage:
 *   npm run calibrate              # interactive wizard
 *   node scripts/calibrate.js --dry-run   # check readiness & print plan (JSON)
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const WER_DIR = path.join(ROOT, "benchmarks", "wer-clips");
const OWNER_CMDS = path.join(ROOT, "benchmarks", "owner_commands.txt");
const REPORT_OUT = path.join(ROOT, "proof", "artifacts", "calibration-report.json");

const CALIBRATION_PROMPTS = Object.freeze({
  en: [
    "Open Notepad",
    "Close Chrome",
    "Turn volume up",
    "Mute audio",
    "Take a screenshot",
    "Scroll down",
    "Scroll up",
    "What time is it",
    "Find my resume file",
    "Stop listening",
  ],
  hi: [
    "नोटपैड खोलो",
    "क्रोम बंद करो",
    "आवाज बढ़ाओ",
    "आवाज कम करो",
    "स्क्रीनशॉट लो",
    "नीचे स्क्रॉल करो",
    "ऊपर स्क्रॉल करो",
    "समय क्या हुआ है",
    "मेरी फाइल ढूंढो",
    "रुको",
  ],
  hinglish: [
    "Notepad kholo",
    "Chrome band karo",
    "Volume thoda badhao",
    "Audio mute karo",
    "Screenshot le lo",
    "Neeche scroll karo",
    "Upar scroll karo",
    "Time kya hua hai",
    "Meri report file dhundo",
    "Ruko MJ",
  ],
});

function sha256File(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function inspectCalibrationState() {
  let werClips = 0;
  try {
    if (fs.existsSync(WER_DIR)) {
      werClips = fs.readdirSync(WER_DIR).filter((f) => /\.wav$/i.test(f)).length;
    }
  } catch {
    werClips = 0;
  }
  const hasOwnerCmds = fs.existsSync(OWNER_CMDS);
  const ownerCmdsHash = hasOwnerCmds ? sha256File(OWNER_CMDS) : null;

  return {
    tool: "mj-calibrate",
    generatedAt: new Date().toISOString(),
    stages: [
      {
        id: "wer-clips",
        title: "Record 30 short commands (10 EN, 10 HI, 10 Hinglish)",
        command: "node scripts/record-wer-clips.js",
        clipsFound: werClips,
        clipsTarget: 30,
        status: werClips >= 30 ? "READY_TO_SCORE" : "PENDING",
      },
      {
        id: "voice-id",
        title: "Voice ID enrollment, impostor/replay & quiet/normal/loud test",
        command: "node scripts/bench-voice-id.js --record",
        status: "PENDING",
      },
      {
        id: "owner-commands",
        title: "40 natural commands + 10 plain questions -> benchmarks/owner_commands.txt",
        path: OWNER_CMDS,
        exists: hasOwnerCmds,
        sha256: ownerCmdsHash,
        status: hasOwnerCmds ? "READY_TO_SCORE" : "PENDING",
      },
      {
        id: "score",
        title: "Score WER (tiny/base/small/medium), Voice ID FAR/FRR, and command accuracy",
        label: "real speech",
        status: werClips >= 30 || hasOwnerCmds ? "PARTIAL" : "PENDING",
      },
    ],
    promptsCount:
      CALIBRATION_PROMPTS.en.length +
      CALIBRATION_PROMPTS.hi.length +
      CALIBRATION_PROMPTS.hinglish.length,
    autoApply: false,
    note: "Recommended model and Voice ID threshold are only applied after explicit owner confirmation.",
  };
}

function main() {
  const dryRun = process.argv.includes("--dry-run") || process.argv.includes("--synthetic");
  const state = inspectCalibrationState();

  fs.mkdirSync(path.dirname(REPORT_OUT), { recursive: true });
  fs.writeFileSync(REPORT_OUT, JSON.stringify(state, null, 2) + "\n", "utf8");

  if (dryRun) {
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  console.log("MJ Guided Calibration Wizard (~10 minutes)");
  console.log("==========================================");
  for (const s of state.stages) {
    console.log(`[${s.status}] ${s.id}: ${s.title}`);
    if (s.command) console.log(`         Run: ${s.command}`);
  }
  console.log(`\nReport written to: ${REPORT_OUT}`);
  console.log("Real-speech rows stay PENDING until your recordings exist.");
}

if (require.main === module) {
  main();
}

module.exports = {
  CALIBRATION_PROMPTS,
  inspectCalibrationState,
  sha256File,
};
