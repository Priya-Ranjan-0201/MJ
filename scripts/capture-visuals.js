#!/usr/bin/env node
"use strict";

/**
 * Visual screenshot capture script for MJ Voice Agent (Phase 15).
 *
 * Captures light + dark screenshots of every main dashboard view
 * (Home, Voice, Tasks, Connections, History, Settings) into assets/screenshots/.
 * Never captures the user's desktop and never fabricates placeholder images.
 *
 * Usage:
 *   npm run visuals                                  # Run inside Electron
 *   node scripts/capture-visuals.js --dry-run        # Validate plan & print FFmpeg command
 *   npm run visuals -- --out assets/screenshots --themes light,dark
 *
 * Demo GIF (15-20 s, palette-optimized) using FFmpeg:
 *   ffmpeg -y -ss 0 -t 18 -i demo-recording.mp4 \
 *     -vf "fps=12,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer" \
 *     -loop 0 assets/screenshots/mj-demo.gif
 *
 * Or build a slideshow GIF from captured PNGs (3 s per slide):
 *   ffmpeg -y -framerate 1/3 -pattern_type glob -i "assets/screenshots/*-dark.png" \
 *     -vf "scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse" \
 *     -loop 0 assets/screenshots/mj-tour-dark.gif
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");
const DEFAULT_OUT = path.join(ROOT, "assets", "screenshots");

const VIEWS = [
  { id: "home", tab: "home", label: "Home" },
  { id: "voice", tab: "voice", label: "Voice" },
  { id: "tasks", tab: "tasks", label: "Tasks" },
  { id: "connections", tab: "models", label: "Connections" },
  { id: "history", tab: "history", label: "History" },
  { id: "settings", tab: "settings", label: "Settings" },
];

const DEFAULT_THEMES = ["light", "dark"];

const FFMPEG_DEMO_CMD =
  'ffmpeg -y -ss 0 -t 18 -i demo-recording.mp4 -vf "fps=12,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer" -loop 0 assets/screenshots/mj-demo.gif';

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    help: false,
    outDir: DEFAULT_OUT,
    views: VIEWS.map((v) => v.id),
    themes: [...DEFAULT_THEMES],
    width: 1280,
    height: 800,
    settleMs: 500,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--out" && argv[i + 1]) {
      opts.outDir = path.resolve(ROOT, argv[++i]);
    } else if (arg === "--views" && argv[i + 1]) {
      opts.views = argv[++i]
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    } else if (arg === "--themes" && argv[i + 1]) {
      opts.themes = argv[++i]
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((t) => t === "light" || t === "dark");
    } else if (arg === "--settle" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 100) opts.settleMs = n;
    }
  }
  return opts;
}

function buildPlan(opts) {
  const selectedViews = VIEWS.filter((v) => opts.views.includes(v.id));
  const shots = [];
  for (const theme of opts.themes) {
    for (const view of selectedViews) {
      shots.push({
        view: view.id,
        label: view.label,
        tab: view.tab,
        theme,
        filename: `${view.id}-${theme}.png`,
        outputPath: path.join(opts.outDir, `${view.id}-${theme}.png`),
      });
    }
  }
  return shots;
}

function printDryRun(opts, shots) {
  console.log("MJ Visual Capture — Dry Run");
  console.log("---------------------------");
  console.log(`Output dir: ${path.relative(ROOT, opts.outDir) || opts.outDir}`);
  console.log(`Viewport:   ${opts.width}x${opts.height}`);
  console.log(`Electron:   ${process.versions.electron ? process.versions.electron : "not running inside Electron (syntax/plan check only)"}`);
  console.log(`Captures (${shots.length}):`);
  for (const s of shots) {
    console.log(`  - ${s.filename}  (view="${s.label}", tab="${s.tab}", theme="${s.theme}")`);
  }
  console.log("");
  console.log("FFmpeg 15-20 s demo GIF command:");
  console.log(`  ${FFMPEG_DEMO_CMD}`);
  console.log("");
  console.log("To run live inside Electron:");
  console.log("  npm run visuals");
}

async function captureWithElectron(opts, shots) {
  const { app, BrowserWindow, shell } = require("electron");
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), "mj-visuals-"));
  app.setPath("userData", tempUserData);
  app.setVersion(require("../package.json").version);
  shell.openExternal = async () => {};

  const htmlPath = path.join(ROOT, "app", "mj.html");
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`Missing dashboard HTML: ${htmlPath}`);
  }

  fs.mkdirSync(opts.outDir, { recursive: true });
  await app.whenReady();

  const win = new BrowserWindow({
    width: opts.width,
    height: opts.height,
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  try {
    await win.loadFile(htmlPath);
    await wait(Math.max(opts.settleMs, 600));

    for (const shot of shots) {
      const js = `(() => {
        const themeBtn = document.querySelector('[data-theme="${shot.theme}"]');
        if (themeBtn) themeBtn.click();
        document.documentElement.dataset.theme = "${shot.theme}";
        const tabBtn = document.querySelector('[data-tab="${shot.tab}"]');
        if (tabBtn) tabBtn.click();
        return {
          hasTab: Boolean(tabBtn),
          theme: document.documentElement.dataset.theme,
        };
      })()`;
      const state = await win.webContents.executeJavaScript(js, true);
      if (!state || !state.hasTab) {
        throw new Error(`Tab button not found for view "${shot.view}" ([data-tab="${shot.tab}"])`);
      }
      await wait(opts.settleMs);
      const image = await win.webContents.capturePage();
      if (image.isEmpty()) {
        throw new Error(`Empty capture returned for ${shot.filename}`);
      }
      fs.writeFileSync(shot.outputPath, image.toPNG());
      const size = image.getSize();
      console.log(`captured ${shot.filename} (${size.width}x${size.height})`);
    }
  } finally {
    win.destroy();
    fs.rmSync(tempUserData, { recursive: true, force: true });
    app.exit(0);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log("Usage: npm run visuals [-- --dry-run] [--out DIR] [--views a,b] [--themes light,dark] [--settle MS]");
    console.log("\nFFmpeg 15-20 s demo GIF command:\n  " + FFMPEG_DEMO_CMD);
    return;
  }

  const shots = buildPlan(opts);
  if (!shots.length) {
    console.error("No matching views/themes selected.");
    process.exitCode = 1;
    return;
  }

  if (opts.dryRun) {
    printDryRun(opts, shots);
    return;
  }

  if (!process.versions.electron) {
    console.error("Live capture requires Electron. Run `npm run visuals` or pass `--dry-run` to inspect the capture plan.");
    process.exitCode = 1;
    return;
  }

  await captureWithElectron(opts, shots);
}

const isDirectRun =
  require.main === module ||
  (Boolean(process.versions.electron) &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(__filename));

if (isDirectRun) {
  main().catch((err) => {
    console.error("Visual capture failed:", err.message || err);
    process.exitCode = 1;
  });
}

module.exports = { VIEWS, DEFAULT_THEMES, FFMPEG_DEMO_CMD, parseArgs, buildPlan };
