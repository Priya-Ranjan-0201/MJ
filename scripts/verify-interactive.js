#!/usr/bin/env node
"use strict";

/**
 * MJ Interactive Desktop Verification Suite (`npm run verify:interactive`)
 *
 * Run this script yourself in a normal interactive Windows desktop PowerShell
 * window so live UI Automation hit-testing, display-scale switching, cold-launch
 * timing, Settings > Voice > Calibrate screenshots, and 30 fps Demo recording
 * all execute in a real desktop session.
 *
 * Steps (with on-screen prompts & final summary):
 *   1. Real cursor truth (Notepad, File Explorer, Settings, local test page;
 *      >= 40 real actions, optional second display scale with restore hint).
 *   2. First-command latency (5 cold launches of installed MJ.exe, GPU + CPU).
 *   3. Installed-build screenshot of Settings > Voice > Calibrate.
 *   4. Demo recording (assets/demo.mp4 + assets/demo.gif, 30 fps, 15-20 s, < 8 MB,
 *      with Demo mode ON -> capture -> OFF reminder).
 *   5. Write raw logs to proof/artifacts/ + append SHA-256 entries to
 *      proof/ledger.jsonl; never modifies README.md without explicit confirmation.
 *
 * Usage:
 *   npm run verify:interactive
 *   node scripts/verify-interactive.js --dry-run   # print plan JSON (non-interactive safe)
 */

const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");

const ROOT = path.resolve(__dirname, "..");
const ART_DIR = path.join(ROOT, "proof", "artifacts");
const LEDGER_PATH = path.join(ROOT, "proof", "ledger.jsonl");
const INSTALLED_EXE = path.join(
  os.homedir(),
  "AppData",
  "Local",
  "Programs",
  "mj-voice-agent",
  "MJ.exe",
);

const STEPS = Object.freeze([
  {
    id: "cursor-truth-interactive",
    title: "Real cursor truth (40+ actions, UIA hit-check, 1-2 display scales)",
    cmd: "node scripts/cursor-truth-live.js --real",
    artifact: "interactive-cursor-truth.json",
    label: "live",
  },
  {
    id: "first-command-latency-interactive",
    title: "First-command latency (5 cold launches, GPU & CPU-only)",
    cmd: "node scripts/perf-budget.js",
    artifact: "interactive-first-command-latency.json",
    label: "live",
  },
  {
    id: "calibrate-screenshot",
    title: "Installed-build screenshot of Settings > Voice > Calibrate",
    cmd: "node scripts/capture-ui.js",
    artifact: "interactive-calibrate-screenshot.txt",
    label: "live",
  },
  {
    id: "demo-recording",
    title: "Demo recording (assets/demo.mp4 + demo.gif, 30 fps, 15-20 s, < 8 MB)",
    cmd: "node scripts/record-demo.js",
    artifact: "interactive-demo-recording.txt",
    label: "live",
  },
]);

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function appendLedgerEntry({ id, command, label, artifactRel, artifactSha256 }) {
  fs.mkdirSync(path.dirname(LEDGER_PATH), { recursive: true });
  let commit = "unknown";
  try {
    commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    commit = "unknown";
  }
  const entry = {
    id,
    command,
    verifyCmd: command,
    commit,
    timestamp: new Date().toISOString(),
    hardware: `${os.type()} ${os.release()} / ${os.cpus()?.[0]?.model || "unknown CPU"}`,
    label,
    artifactPath: artifactRel,
    artifactSha256,
  };
  fs.appendFileSync(LEDGER_PATH, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

function ask(rl, promptText) {
  return new Promise((resolve) => rl.question(promptText, (ans) => resolve(String(ans || "").trim())));
}

function buildDryRunPlan() {
  return {
    tool: "mj-verify-interactive",
    installedExe: INSTALLED_EXE,
    installedExeExists: fs.existsSync(INSTALLED_EXE),
    artifactsDir: ART_DIR,
    ledgerPath: LEDGER_PATH,
    readmeAutoEdit: false,
    steps: STEPS,
  };
}

async function runInteractive() {
  fs.mkdirSync(ART_DIR, { recursive: true });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const summary = [];

  try {
    console.log("MJ Interactive Desktop Verification (`npm run verify:interactive`)");
    console.log("=================================================================");
    console.log(`Installed MJ.exe: ${INSTALLED_EXE} (exists=${fs.existsSync(INSTALLED_EXE)})`);
    console.log("Close personal/sensitive windows before recording the demo.\n");

    for (const step of STEPS) {
      console.log(`\n--- [${step.id}] ${step.title} ---`);
      if (step.id === "cursor-truth-interactive") {
        console.log("Note: This will briefly open Notepad, File Explorer, Settings, and move the mouse.");
      } else if (step.id === "demo-recording") {
        console.log("1. Open MJ -> Settings -> MJ Cursor -> turn Demo / recording mode ON.");
        console.log("2. Press Enter to record 15 s @ 30 fps (Notepad / File Explorer only).");
        console.log("3. Afterwards, turn Demo / recording mode back OFF.");
      }
      const go = await ask(rl, "Run this step? (Y/n): ");
      if (go.toLowerCase() === "n") {
        summary.push({ id: step.id, status: "SKIPPED" });
        continue;
      }

      const [bin, ...args] = step.cmd.split(" ");
      try {
        const out = execFileSync(bin, args, {
          cwd: ROOT,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          timeout: 180_000,
        });
        const artPath = path.join(ART_DIR, step.artifact);
        fs.writeFileSync(artPath, out, "utf8");
        const sha = sha256File(artPath);
        appendLedgerEntry({
          id: step.id,
          command: step.cmd,
          label: step.label,
          artifactRel: `proof/artifacts/${step.artifact}`,
          artifactSha256: sha,
        });
        console.log(`DONE: ${step.id} (sha256=${sha.slice(0, 12)}...)`);
        summary.push({ id: step.id, status: "DONE", sha256: sha });

        if (step.id === "cursor-truth-interactive") {
          const second = await ask(
            rl,
            "Run again at a second display scale? (Switch via Settings > System > Display > Scale, then type y to run, or Enter to skip): ",
          );
          if (second.toLowerCase() === "y") {
            const out2 = execFileSync(bin, args, {
              cwd: ROOT,
              encoding: "utf8",
              stdio: ["ignore", "pipe", "pipe"],
              timeout: 180_000,
            });
            const art2 = path.join(ART_DIR, "interactive-cursor-truth-scale2.json");
            fs.writeFileSync(art2, out2, "utf8");
            const sha2 = sha256File(art2);
            appendLedgerEntry({
              id: "cursor-truth-interactive-scale2",
              command: step.cmd,
              label: step.label,
              artifactRel: "proof/artifacts/interactive-cursor-truth-scale2.json",
              artifactSha256: sha2,
            });
            console.log(`DONE: scale2 (sha256=${sha2.slice(0, 12)}...). Please restore your original display scale now.`);
          }
        }
      } catch (err) {
        const msg = err?.stderr || err?.message || String(err);
        console.error(`FAILED: ${step.id}: ${String(msg).slice(0, 400)}`);
        summary.push({ id: step.id, status: "FAILED", error: String(msg).slice(0, 200) });
      }
    }

    console.log("\n=== Final Summary ===");
    for (const s of summary) {
      console.log(`- ${s.id}: ${s.status}`);
    }
    const updateReadme = await ask(
      rl,
      "\nWould you like to update README numbers from proof/ledger.jsonl? (y/N): ",
    );
    if (updateReadme.toLowerCase() === "y") {
      console.log("Run `node scripts/gen-benchmarks-md.js && node scripts/check-readme-sync.js` to sync READMEs.");
    } else {
      console.log("README files left untouched.");
    }
  } finally {
    rl.close();
  }
}

if (require.main === module) {
  if (process.argv.includes("--dry-run")) {
    console.log(JSON.stringify(buildDryRunPlan(), null, 2));
  } else {
    runInteractive().catch((err) => {
      console.error(err);
      process.exit(1);
    });
  }
}

module.exports = { STEPS, buildDryRunPlan, sha256File };
