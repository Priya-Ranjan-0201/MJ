#!/usr/bin/env node
"use strict";

/**
 * Empirically verifies MJ Cursor overlay capture exclusion (WDA_EXCLUDEFROMCAPTURE)
 * on the real Windows desktop via Electron desktopCapturer.getSources({ types: ["screen"] }).
 *
 * Usage: node scripts/verify-cursor-capture.js
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");
const OUT_PROOF = path.join(ROOT, "assets", "review", "cursor-capture-proof.png");

function runOutsideElectron() {
  const electronBin = require("electron");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronBin, [__filename], { cwd: ROOT, env, stdio: "inherit" });
  child.on("exit", (code) => { process.exitCode = code ?? 1; });
}

function countMarkerPixels(nativeImg) {
  const sz = nativeImg.getSize();
  const buf = nativeImg.toBitmap(); // BGRA on Windows
  let hits = 0;
  for (let i = 0; i < buf.length; i += 4) {
    const b = buf[i];
    const g = buf[i + 1];
    const r = buf[i + 2];
    // Unique neon magenta marker (#FF00FF) used ONLY for this capture probe.
    if (r > 220 && g < 40 && b > 220) hits++;
  }
  return { hits, width: sz.width, height: sz.height };
}

async function runInsideElectron() {
  const { app, BrowserWindow, desktopCapturer, screen } = require("electron");
  await app.whenReady();
  const d = screen.getPrimaryDisplay();
  const b = d.bounds;
  const cx = b.x + Math.round(b.width / 2) - 50;
  const cy = b.y + Math.round(b.height / 2) - 50;

  const win = new BrowserWindow({
    x: cx,
    y: cy,
    width: 100,
    height: 100,
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    show: true,
    backgroundColor: "#FF00FF",
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.setAlwaysOnTop(true, "screen-saver");

  const captureScreen = async () => {
    const sources = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: Math.min(1280, b.width), height: Math.min(720, b.height) },
    });
    if (!sources.length) throw new Error("No screen source returned");
    return sources[0].thumbnail;
  };

  let contentProtectionOk = false;
  let unprotHits = 0;
  let protHits = 0;
  let shotW = 0;
  let shotH = 0;
  try {
    await win.loadURL("data:text/html,<body style='margin:0;background:%23ff00ff'></body>");
    win.showInactive();
    win.setAlwaysOnTop(true, "screen-saver");
    // Control frame: WITHOUT content protection (marker SHOULD appear); retry up to 3x for paint
    for (let attempt = 1; attempt <= 3; attempt++) {
      await wait(600 * attempt);
      const controlImg = await captureScreen();
      unprotHits = countMarkerPixels(controlImg).hits;
      if (unprotHits > 500) break;
    }

    // Protected frame: WITH setContentProtection(true) (marker MUST be absent)
    if (typeof win.setContentProtection === "function") {
      win.setContentProtection(true);
      contentProtectionOk = true;
    }
    await wait(600);
    const protImg = await captureScreen();
    const res = countMarkerPixels(protImg);
    protHits = res.hits;
    shotW = res.width;
    shotH = res.height;

    fs.mkdirSync(path.dirname(OUT_PROOF), { recursive: true });
    fs.writeFileSync(OUT_PROOF, protImg.toPNG());
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }

  const inconclusive = unprotHits <= 500;
  const excluded = !inconclusive && contentProtectionOk && protHits === 0;
  console.log(JSON.stringify({
    status: inconclusive ? "inconclusive" : excluded ? "pass" : "fail",
    method: excluded ? "content_protection (WDA_EXCLUDEFROMCAPTURE)" : "hide_fallback",
    contentProtectionSupported: contentProtectionOk,
    screenshot: OUT_PROOF,
    size: `${shotW}x${shotH}`,
    markerPixelsWithoutProtection: unprotHits,
    markerPixelsWithProtection: protHits,
    absentFromCapturedFrame: protHits === 0,
    pass: excluded,
  }, null, 2));
  app.exit(excluded ? 0 : inconclusive ? 2 : 1);
}

const isDirect = require.main === module || (Boolean(process.versions.electron) && process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename));
if (isDirect) {
  if (!process.versions.electron) runOutsideElectron();
  else runInsideElectron().catch((e) => { console.error(e); process.exit(1); });
}
