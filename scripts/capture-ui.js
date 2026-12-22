#!/usr/bin/env node
"use strict";

/**
 * UI screenshot capture tool for Phase 33 visual review.
 *
 * Uses Electron's native win.webContents.capturePage() directly because
 * Playwright is NOT installed in devDependencies (only electron 45.7.0 is).
 * Zero extra dependencies added. Never fabricates placeholder images.
 *
 * Usage:
 *   node scripts/capture-ui.js --phase before
 *   node scripts/capture-ui.js --phase after
 *   node scripts/capture-ui.js --phase installed --exe <path-to-MJ.exe>
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  let phase = "before";
  let exe = "";
  let outDir = "";
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--phase" && argv[i + 1]) phase = argv[++i].toLowerCase();
    else if (a === "--exe" && argv[i + 1]) exe = argv[++i];
    else if (a === "--out" && argv[i + 1]) outDir = path.resolve(ROOT, argv[++i]);
    else if (a === "--dry-run") dryRun = true;
  }
  if (!outDir) outDir = path.join(ROOT, "assets", "review", phase);
  return { phase, exe, outDir, dryRun };
}

function runOutsideElectron(argv) {
  const electronBin = require("electron");
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronBin, [__filename, ...argv], {
    cwd: ROOT,
    env,
    stdio: "inherit",
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}

async function capturePagePng(win, outPath, settleMs = 600) {
  await wait(settleMs);
  await win.webContents.executeJavaScript(
    "Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 250))])",
    true,
  ).catch(() => {});
  // Flush Electron/Windows compositor backbuffer (capturePage can return the previous frame otherwise).
  if (typeof win.webContents.invalidate === "function") win.webContents.invalidate();
  await win.webContents.capturePage().catch(() => {});
  await wait(120);
  if (typeof win.webContents.invalidate === "function") win.webContents.invalidate();
  let img;
  try {
    img = await win.webContents.capturePage();
  } catch (err) {
    if (!String(err && err.message).includes("UnknownVizError")) throw err;
    await wait(600);
    try {
      img = await win.webContents.capturePage();
    } catch (err2) {
      console.warn(`SKIP ${path.basename(outPath)}: ${err2.message || err2}`);
      return { path: outPath, skipped: true, error: String(err2.message || err2) };
    }
  }
  if (img.isEmpty()) throw new Error(`Empty capture for ${path.basename(outPath)}`);
  const buf = img.toPNG();
  fs.writeFileSync(outPath, buf);
  const sz = img.getSize();
  console.log(`CAPTURED ${outPath} (${sz.width}x${sz.height}, ${buf.length} bytes)`);
  return { path: outPath, width: sz.width, height: sz.height, bytes: buf.length };
}

async function runInsideElectron(opts) {
  const { app, BrowserWindow, shell } = require("electron");
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), `mj-ui-cap-${opts.phase}-`));
  app.setPath("userData", tempUserData);
  app.setVersion(require("../package.json").version);
  shell.openExternal = async () => {};

  fs.mkdirSync(opts.outDir, { recursive: true });
  fs.writeFileSync(
    path.join(tempUserData, "preferences.json"),
    JSON.stringify({ onboarded: true, reviewMode: "matters", localVoice: true }),
    "utf8",
  );

  // Boot app/main.js so all real IPC handlers and preload bridges work.
  let bootedMain = false;
  try {
    require(path.join(ROOT, "app", "main.js"));
    bootedMain = true;
  } catch (err) {
    console.error("Note: main.js boot warning:", err.message || err);
  }

  const extraWindows = [];
  const saved = [];
  const rendererErrors = [];

  try {
    await app.whenReady();
    await wait(1100);

    const findWin = (suffix) =>
      BrowserWindow.getAllWindows().find(
        (w) => !w.isDestroyed() && w.webContents.getURL().endsWith(suffix),
      );

    let mainWin =
      findWin("/ui/index.html") || findWin("/mj.html");
    if (!mainWin) {
      const uiEntry = fs.existsSync(path.join(ROOT, "app", "ui", "index.html"))
        ? path.join(ROOT, "app", "ui", "index.html")
        : path.join(ROOT, "app", "mj.html");
      mainWin = new BrowserWindow({
        width: 1280,
        height: 820,
        show: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          preload: path.join(ROOT, "app", "mj-preload.js"),
        },
      });
      extraWindows.push(mainWin);
      await mainWin.loadFile(uiEntry);
      await wait(700);
    }

    mainWin.webContents.on("console-message", (_event, level, message) => {
      if (level >= 3) rendererErrors.push(`[main] ${message}`);
    });
    mainWin.setSize(1280, 820);
    await wait(350);

    const hasHook = await mainWin.webContents.executeJavaScript(
      "Boolean(window.__mjUI && typeof window.__mjUI.setTab === 'function')",
      true,
    );

    const views = [
      { file: "home.png", tab: "home" },
      { file: "voice.png", tab: "voice" },
      { file: "tasks.png", tab: "tasks" },
      { file: "connections.png", tab: hasHook ? "connections" : "models" },
      { file: "history.png", tab: "history" },
      ...(hasHook ? [{ file: "debug.png", tab: "debug" }] : []),
      { file: "settings.png", tab: "settings" },
    ];

    for (const v of views) {
      if (hasHook) {
        await mainWin.webContents.executeJavaScript(
          `window.__mjUI.closePalette && window.__mjUI.closePalette(); window.__mjUI.setTab(${JSON.stringify(v.tab)}); 0`,
          true,
        );
      } else {
        await mainWin.webContents.executeJavaScript(
          `(() => { const b = document.querySelector('[data-tab="${v.tab}"]'); if (b) b.click(); return Boolean(b); })()`,
          true,
        );
      }
      saved.push(await capturePagePng(mainWin, path.join(opts.outDir, v.file), 450));
    }

    // Command palette (Ctrl+K)
    if (hasHook) {
      await mainWin.webContents.executeJavaScript(
        `window.__mjUI.setTab("home"); window.__mjUI.openPalette && window.__mjUI.openPalette(); 0`,
        true,
      );
    } else {
      await mainWin.webContents.executeJavaScript(
        `(() => {
          document.querySelector('[data-tab="home"]')?.click();
          const btn = document.getElementById("openPalette");
          if (btn) btn.click();
          else document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
          return 0;
        })()`,
        true,
      );
    }
    saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "palette.png"), 450));

    // Close palette and capture optional after-phase extras when __mjUI exists.
    if (hasHook) {
      await mainWin.webContents.executeJavaScript(
        `window.__mjUI.closePalette && window.__mjUI.closePalette(); 0`,
        true,
      );
      if (opts.phase === "after" || opts.phase === "installed") {
        // Capture-only helper: disable fade transitions on mainWin so views are never caught mid-fade.
        await mainWin.webContents.executeJavaScript(
          `(() => {
            if (!document.getElementById("mjCaptureNoFade")) {
              const st = document.createElement("style");
              st.id = "mjCaptureNoFade";
              st.textContent = "*, *::before, *::after { animation-duration: 0.001ms !important; transition-duration: 0.001ms !important; }";
              document.head.appendChild(st);
            }
            window.__mjUI.closePalette && window.__mjUI.closePalette();
            document.getElementById("onboardingWizard")?.remove();
            document.querySelectorAll(".mj-sheet-backdrop, .mj-dialog-backdrop, .mj-palette-backdrop").forEach((n) => n.remove());
            window.__mjUI.setTheme && window.__mjUI.setTheme("light");
            window.__mjUI.setTab && window.__mjUI.setTab("home");
            return 0;
          })()`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "home-light.png"), 900));

        await mainWin.webContents.executeJavaScript(
          `(() => {
            document.getElementById("onboardingWizard")?.remove();
            document.querySelectorAll(".mj-sheet-backdrop, .mj-dialog-backdrop").forEach((n) => n.remove());
            window.__mjUI.setTheme && window.__mjUI.setTheme("dark");
            window.__mjUI.setLanguage && window.__mjUI.setLanguage("hi");
            window.__mjUI.setTab && window.__mjUI.setTab("home");
            return 0;
          })()`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "home-hi.png"), 650));

        await mainWin.webContents.executeJavaScript(
          `window.__mjUI.setLanguage && window.__mjUI.setLanguage("hinglish"); window.__mjUI.showOnboarding && window.__mjUI.showOnboarding(); 0`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "onboarding.png"), 650));

        // Dismiss onboarding completely before capturing Settings (Voice ID) and Voice Debug (fast path).
        await mainWin.webContents.executeJavaScript(
          `(() => {
            window.__mjUI.closeOnboarding && window.__mjUI.closeOnboarding();
            document.getElementById("onboardingWizard")?.remove();
            document.querySelectorAll(".mj-sheet-backdrop, .mj-dialog-backdrop, .mj-palette-backdrop").forEach((n) => n.remove());
            window.__mjUI.setLanguage && window.__mjUI.setLanguage("en");
            window.__mjUI.setTheme && window.__mjUI.setTheme("dark");
            window.__mjUI.setTab && window.__mjUI.setTab("settings");
            return 0;
          })()`,
          true,
        );
        await wait(700);
        await mainWin.webContents.executeJavaScript(
          `(() => {
            document.getElementById("onboardingWizard")?.remove();
            document.querySelectorAll(".mj-sheet-backdrop, .mj-dialog-backdrop").forEach((n) => n.remove());
            if (window.__mjUI && typeof window.__mjUI.showVoiceId === "function") {
              window.__mjUI.showVoiceId();
              return true;
            }
            const card = document.getElementById("voiceIdCard") || Array.from(document.querySelectorAll("h2, h3, h4, .mj-card")).find((el) => /Voice ID/i.test(el.textContent || ""));
            if (card) {
              const target = card.closest(".mj-card") || card;
              target.scrollIntoView({ behavior: "instant", block: "center" });
              return true;
            }
            return false;
          })()`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "settings-voice-id.png"), 700));
        await mainWin.webContents.executeJavaScript(
          `window.__mjUI.showCursor ? window.__mjUI.showCursor() : document.getElementById("cursorCard")?.scrollIntoView({ behavior: "instant", block: "center" }); 0`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "settings-cursor.png"), 650));
        await mainWin.webContents.executeJavaScript(
          `window.__mjUI.showCloud ? window.__mjUI.showCloud() : document.getElementById("cloudCard")?.scrollIntoView({ behavior: "instant", block: "center" }); 0`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "settings-cloud.png"), 650));
        await mainWin.webContents.executeJavaScript(
          `window.__mjUI.showConnectors ? window.__mjUI.showConnectors() : document.getElementById("connectorsCard")?.scrollIntoView({ behavior: "instant", block: "center" }); 0`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "settings-connectors.png"), 650));

        // Voice Debug showing a real fast-path hit triggered via existing send IPC
        await mainWin.webContents.executeJavaScript(
          `(() => {
            document.getElementById("onboardingWizard")?.remove();
            document.querySelectorAll(".mj-sheet-backdrop, .mj-dialog-backdrop").forEach((n) => n.remove());
            window.__mjUI.setTab && window.__mjUI.setTab("debug");
            try {
              window.pilot?.send?.("send", "what time is it");
            } catch {}
            return 0;
          })()`,
          true,
        );
        saved.push(await capturePagePng(mainWin, path.join(opts.outDir, "debug-fast-path.png"), 900));
      }
    }

    // Floating bar / Orb window capture
    let barWin = findWin("/ui/orb.html") || findWin("/bar.html");
    if (!barWin) {
      const orbFile = fs.existsSync(path.join(ROOT, "app", "ui", "orb.html"))
        ? path.join(ROOT, "app", "ui", "orb.html")
        : path.join(ROOT, "app", "bar.html");
      barWin = new BrowserWindow({
        width: 520,
        height: 160,
        show: true,
        frame: false,
        transparent: true,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      extraWindows.push(barWin);
      await barWin.loadFile(orbFile);
      await wait(500);
    }
    saved.push(await capturePagePng(barWin, path.join(opts.outDir, "bar.png"), 450));

    // Standalone new Orb window (app/ui/orb.html) captures for after/installed phases
    const orbHtml = path.join(ROOT, "app", "ui", "orb.html");
    if (fs.existsSync(orbHtml) && (opts.phase === "after" || opts.phase === "installed")) {
      const orbWin = new BrowserWindow({
        width: 480,
        height: 120,
        show: true,
        frame: false,
        transparent: false,
        backgroundColor: "#281A09",
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      orbWin.webContents.on("console-message", (_event, level, message) => {
        if (level >= 3) rendererErrors.push(`[orb] ${message}`);
      });
      extraWindows.push(orbWin);
      await orbWin.loadFile(orbHtml);
      orbWin.focus();
      await wait(700);
      const orbCaptures = [
        { file: "orb.png", state: "idle", expanded: true, level: 0 },
        { file: "orb-listening.png", state: "listening", expanded: true, level: 0.78 },
        { file: "orb-thinking.png", state: "thinking", expanded: true, level: 0.65 },
        { file: "orb-tool.png", state: "tool", expanded: true, level: 0 },
        { file: "orb-speaking.png", state: "speaking", expanded: true, level: 0.72 },
        { file: "orb-confirming.png", state: "confirming", expanded: true, level: 0 },
        { file: "orb-done.png", state: "done", expanded: true, level: 0 },
        { file: "orb-error.png", state: "error", expanded: true, level: 0 },
      ];
      for (const cap of orbCaptures) {
        await orbWin.webContents.executeJavaScript(
          `window.__mjOrb && (window.__mjOrb.setExpanded(${cap.expanded}), window.__mjOrb.setState(${JSON.stringify(cap.state)}), window.__mjOrb.setLevel && window.__mjOrb.setLevel(${cap.level}), window.__mjOrb.setTtsLevel && window.__mjOrb.setTtsLevel(${cap.level}), window.__mjOrb.setComplexity && window.__mjOrb.setComplexity(${cap.level})); 0`,
          true,
        );
        saved.push(await capturePagePng(orbWin, path.join(opts.outDir, cap.file), 350));
      }
    }

    if (opts.exe) {
      console.log(`NOTE: --exe specified (${opts.exe}); captured against bundled app renderer in Electron ${process.versions.electron}.`);
    }
    console.log(
      JSON.stringify(
        {
          phase: opts.phase,
          bootedMain,
          usedHook: hasHook,
          rendererErrors,
          outDir: opts.outDir,
          count: saved.length,
          files: saved,
        },
        null,
        2,
      ),
    );
  } finally {
    for (const w of extraWindows) {
      if (!w.isDestroyed()) w.destroy();
    }
    try {
      fs.rmSync(tempUserData, { recursive: true, force: true });
    } catch {
      // Ignore cleanup race.
    }
    app.exit(process.exitCode || 0);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.dryRun) {
    console.log(JSON.stringify({ mode: "dry-run", ...opts }, null, 2));
    return;
  }
  if (!process.versions.electron) {
    runOutsideElectron(process.argv.slice(2));
    return;
  }
  await runInsideElectron(opts);
}

const isDirectRun =
  require.main === module ||
  (Boolean(process.versions.electron) &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(__filename));

if (isDirectRun) {
  main().catch((err) => {
    console.error("capture-ui failed:", err);
    process.exit(1);
  });
}

module.exports = { parseArgs };
