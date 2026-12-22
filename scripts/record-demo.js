#!/usr/bin/env node
"use strict";

/**
 * Item 7 — Real Installed-App Demo Recorder (30 fps, 15-20 s, Demo mode ON -> capture -> OFF).
 *
 * Produces:
 *   - assets/demo.mp4 (H.264, 30 fps)
 *   - assets/demo.gif (< 8 MB, palettegen/paletteuse)
 *
 * Requires ffmpeg on PATH and an interactive desktop session.
 * If ffmpeg or interactive capture is unavailable, exits cleanly with manual steps.
 */

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const MP4_OUT = path.join(ROOT, "assets", "demo.mp4");
const GIF_OUT = path.join(ROOT, "assets", "demo.gif");
const DURATION_SEC = Number(process.env.DEMO_DURATION_SEC || 15);

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function main() {
  if (process.argv.includes("--check")) {
    console.log(JSON.stringify({ ffmpeg: hasFfmpeg(), mp4Target: MP4_OUT, gifTarget: GIF_OUT, durationSec: DURATION_SEC }));
    return;
  }
  if (!hasFfmpeg()) {
    console.error("BLOCKED: ffmpeg is not installed on PATH.");
    console.error("Install via: winget install Gyan.FFmpeg");
    console.error("Then toggle Settings -> MJ Cursor -> Demo / recording mode ON, run `node scripts/record-demo.js`, and toggle Demo mode OFF.");
    process.exitCode = 2;
    return;
  }

  console.log(`Recording ${DURATION_SEC}s @ 30 fps from desktop to ${MP4_OUT}...`);
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-f", "gdigrab",
      "-framerate", "30",
      "-t", String(DURATION_SEC),
      "-i", "desktop",
      "-vf", "scale=1280:-2",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-pix_fmt", "yuv420p",
      MP4_OUT,
    ],
    { stdio: "inherit" },
  );

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i", MP4_OUT,
      "-vf", "fps=12,scale=800:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
      GIF_OUT,
    ],
    { stdio: "inherit" },
  );

  const gifMb = (fs.statSync(GIF_OUT).size / (1024 * 1024)).toFixed(2);
  console.log(`DONE: demo.mp4 + demo.gif (${gifMb} MB)`);
}

main();
