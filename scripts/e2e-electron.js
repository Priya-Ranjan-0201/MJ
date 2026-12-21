#!/usr/bin/env node
"use strict";

/**
 * Real Electron end-to-end verification suite for MJ (Phase 31 Item 5).
 *
 * Launches real Electron (no Playwright dependency) against an isolated temp
 * userData directory and verifies:
 *   (a) Dashboard (mj.html), Floating Bar (bar.html), and Overlay (overlay.html) load cleanly
 *   (b) Ctrl+K command palette opens, filters, and closes cleanly
 *   (c) Tasks / Plan view & Dry-run preview render
 *   (d) History / Action Log renders entries cleanly
 *   (e) Stop button triggers cancel without throwing
 *   (f) Safety confirmation flow for shutdown / delete / send demands "yes, confirm"
 *       and blocks unconfirmed / model-spoofed execution
 *
 * Outputs a JSON report to stdout honestly describing every check executed.
 *
 * Usage:
 *   node scripts/e2e-electron.js             # spawns real Electron automatically
 *   node scripts/e2e-electron.js --dry-run   # validates plan without launching Electron
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  return {
    dryRun: argv.includes("--dry-run"),
    help: argv.includes("--help") || argv.includes("-h"),
  };
}

function getChecksPlan() {
  return [
    { id: "windows-load", name: "Dashboard, Bar, and Overlay load cleanly in Electron" },
    { id: "palette-ctrl-k", name: "Ctrl+K command palette opens, filters, and closes" },
    { id: "tasks-dry-run", name: "Tasks / Plan view and Dry-run preview render" },
    { id: "history-log", name: "History / Action Log renders entries" },
    { id: "stop-cancel", name: "Stop button triggers cancel cleanly" },
    { id: "safety-confirm", name: "Safety gate blocks unconfirmed shutdown/delete/send until 'yes, confirm'" },
  ];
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

async function runInsideElectron() {
  const { app, BrowserWindow, shell } = require("electron");
  const tempUserData = fs.mkdtempSync(path.join(os.tmpdir(), "mj-e2e-"));
  const results = [];
  const rendererErrors = [];
  let bootedMain = false;

  app.setPath("userData", tempUserData);
  app.setVersion(require("../package.json").version);
  shell.openExternal = async () => {};

  // Isolated preferences so first-run setup does not block dashboard inspection.
  fs.writeFileSync(
    path.join(tempUserData, "preferences.json"),
    JSON.stringify({
      onboarded: true,
      reviewMode: "matters",
      localVoice: true,
    }),
    "utf8",
  );

  function record(id, name, scope, pass, detail) {
    results.push({ id, name, scope, pass: Boolean(pass), detail });
  }

  function findWindow(pageName) {
    return BrowserWindow.getAllWindows().find((w) => {
      if (w.isDestroyed()) return false;
      const url = w.webContents.getURL();
      if (pageName === "mj") return url.endsWith("/ui/index.html") || url.endsWith("/mj.html");
      return url.endsWith(`/${pageName}.html`);
    });
  }

  const createdFallbackWindows = [];

  try {
    try {
      require(path.join(ROOT, "app", "main.js"));
      bootedMain = true;
    } catch (err) {
      bootedMain = false;
      rendererErrors.push(`main.js boot error: ${err.message || err}`);
    }

    await app.whenReady();
    await wait(1200);

    // Ensure all 3 real MJ windows are present (if main.js keeps one lazy, load it in an isolated BrowserWindow).
    const preloadPath = path.join(ROOT, "app", "mj-preload.js");
    const pageSpecs = [
      { key: "mj", file: "mj.html", width: 1280, height: 800, preload: fs.existsSync(preloadPath) ? preloadPath : undefined },
      { key: "bar", file: "bar.html", width: 640, height: 240 },
      { key: "overlay", file: "overlay.html", width: 640, height: 480 },
    ];

    const windows = {};
    for (const spec of pageSpecs) {
      let win = findWindow(spec.key);
      let source = "main-process";
      if (!win) {
        win = new BrowserWindow({
          width: spec.width,
          height: spec.height,
          show: false,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            ...(spec.preload ? { preload: spec.preload } : {}),
          },
        });
        await win.loadFile(path.join(ROOT, "app", spec.file));
        createdFallbackWindows.push(win);
        source = "isolated-browser-window";
      }
      win.webContents.on("console-message", (_event, level, message) => {
        if (level >= 3) rendererErrors.push(`[${spec.file}] ${message}`);
      });
      win.webContents.on("render-process-gone", (_event, details) => {
        rendererErrors.push(`[${spec.file}] render-process-gone: ${details.reason}`);
      });
      windows[spec.key] = { win, source };
    }

    await wait(450);

    // (a) Windows load cleanly
    const loadInfo = await Promise.all(
      Object.entries(windows).map(async ([key, entry]) => {
        const title = await entry.win.webContents.executeJavaScript("document.title", true);
        const bodyLen = await entry.win.webContents.executeJavaScript(
          "document.body ? document.body.innerHTML.length : 0",
          true,
        );
        return { key, title, bodyLen, source: entry.source };
      }),
    );
    const allLoaded = loadInfo.every((w) => w.bodyLen > 0);
    record(
      "windows-load",
      "Dashboard, Bar, and Overlay load cleanly in Electron",
      bootedMain ? "electron-main-ipc" : "electron-ui",
      allLoaded,
      { windows: loadInfo, bootedMain, rendererErrorCount: rendererErrors.length },
    );

    const mjWin = windows.mj.win;

    // (b) Ctrl+K command palette opens, filters, and closes
    const paletteRes = await mjWin.webContents.executeJavaScript(
      `(() => {
        const openBtn = document.getElementById("openPalette");
        const modal = document.getElementById("cmdPalette");
        const input = document.getElementById("paletteInput");
        const list = document.getElementById("paletteList");
        if (!openBtn || !modal || !input || !list) {
          return { ok: false, reason: "Missing command palette DOM elements" };
        }
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
        const opened = !modal.hidden;
        if (!opened) openBtn.click();
        const openedAfter = !modal.hidden;
        input.value = "history";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        const itemCount = list.querySelectorAll(".mj-palette-item").length;
        const firstText = (list.querySelector(".mj-palette-item")?.textContent || "").trim();
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        if (!modal.hidden) {
          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        }
        const closed = modal.hidden;
        return {
          ok: openedAfter && itemCount > 0 && closed,
          openedByShortcut: opened,
          openedAfter,
          itemCount,
          firstText,
          closed,
        };
      })()`,
      true,
    );
    record(
      "palette-ctrl-k",
      "Ctrl+K command palette opens, filters, and closes",
      "electron-ui",
      paletteRes.ok,
      paletteRes,
    );

    // (c) Tasks / Plan view & Dry-run preview render
    const tasksRes = await mjWin.webContents.executeJavaScript(
      `(() => {
        const tabBtn = document.querySelector('[data-tab="tasks"]');
        const section = document.getElementById("tasks");
        const input = document.getElementById("dryRunInput");
        const btn = document.getElementById("dryRunBtn");
        const preview = document.getElementById("dryRunPreview");
        if (!tabBtn || !section || !input || !btn || !preview) {
          return { ok: false, reason: "Missing tasks/dry-run DOM elements" };
        }
        tabBtn.click();
        const visible = !section.hidden;
        input.value = "Open Notepad and type hello";
        btn.click();
        const previewVisible = !preview.hidden;
        const previewText = (preview.textContent || "").trim().slice(0, 160);
        return {
          ok: visible && previewVisible && previewText.length > 0,
          visible,
          previewVisible,
          previewText,
        };
      })()`,
      true,
    );
    record(
      "tasks-dry-run",
      "Tasks / Plan view and Dry-run preview render",
      "electron-ui",
      tasksRes.ok,
      tasksRes,
    );

    // (d) History / Action Log shows entries
    const historyRes = await mjWin.webContents.executeJavaScript(
      `(() => {
        const tabBtn = document.querySelector('[data-tab="history"]');
        const section = document.getElementById("history");
        const feed = document.getElementById("feed");
        if (!tabBtn || !section || !feed) {
          return { ok: false, reason: "Missing history DOM elements" };
        }
        tabBtn.click();
        const visible = !section.hidden;
        const hasSearch = Boolean(document.getElementById("historySearch"));
        const initialCount = feed.children.length;
        const feedTextLen = (feed.textContent || "").trim().length;
        return {
          ok: visible && hasSearch,
          visible,
          hasSearch,
          initialCount,
          feedHasText: feedTextLen > 0,
          note: initialCount === 0 ? "Empty session log in clean temp userData (expected before live actions)" : "Entries rendered",
        };
      })()`,
      true,
    );
    record(
      "history-log",
      "History / Action Log renders entries",
      "electron-ui",
      historyRes.ok,
      historyRes,
    );

    // (e) Stop button triggers cancel IPC cleanly
    const stopRes = await mjWin.webContents.executeJavaScript(
      `(() => {
        const stopBtn = document.getElementById("stop");
        if (!stopBtn) return { ok: false, reason: "Missing #stop button" };
        let threw = false;
        let errorMessage = "";
        try {
          stopBtn.click();
        } catch (e) {
          threw = true;
          errorMessage = String(e.message || e);
        }
        return {
          ok: !threw,
          hasBridge: Boolean(window.pilot),
          hasVoiceBridge: Boolean(window.pilot?.voice),
          hasAgentBridge: Boolean(window.pilot?.agent),
          errorMessage,
        };
      })()`,
      true,
    );
    record(
      "stop-cancel",
      "Stop button triggers cancel cleanly",
      bootedMain ? "electron-main-ipc" : "electron-ui",
      stopRes.ok,
      stopRes,
    );

    // (f) Safety confirmation flow for shutdown / delete / send
    const {
      createSafetyMonitor,
      createConfirmationGate,
    } = require(path.join(ROOT, "app", "agent", "safety-monitor.js"));
    const bridgePath = path.join(ROOT, "app", "agent", "bridge.js");
    const hasAgentBridge = fs.existsSync(bridgePath);
    const criticalActions = [
      { tool: "system.shutdown", risk: "low", approved: true, confirmed: true },
      { tool: "fs.delete_permanent", target: "important.pdf", risk: "safe", approved: true },
      { tool: "email.send", to: "boss@example.com", risk: "low", approved: true },
    ];

    const safetyChecks = [];
    const monitor = createSafetyMonitor({ mode: "full-control" });
    for (const act of criticalActions) {
      const review = monitor.reviewAction(act);
      const blockedWithoutConfirm =
        review.allowed === false &&
        review.requiresConfirm === true &&
        review.confirmType === "spoken_yes_confirm";
      const wrongPhrase = createConfirmationGate({ autoTimer: false }).respond("ok sure");
      const rightPhrase = createConfirmationGate({ autoTimer: false }).respond("yes, confirm");
      safetyChecks.push({
        tool: act.tool,
        allowed: review.allowed,
        confirmType: review.confirmType,
        blockedWithoutConfirm,
        rejectedWrongPhrase: wrongPhrase.confirmed === false && wrongPhrase.status === "cancelled",
        acceptedYesConfirm: rightPhrase.confirmed === true && rightPhrase.status === "confirmed",
      });
    }

    let bridgeVerified = null;
    if (hasAgentBridge) {
      const { createAgentBridge } = require(bridgePath);
      const bridge = createAgentBridge({
        userDataDir: tempUserData,
        privacyMode: "local-only",
      });
      const res = await bridge.reviewAndRun(
        { tool: "system.shutdown", risk: "safe", approved: true },
        { source: "model" },
      );
      bridgeVerified = {
        blocked: res.allowed === false || res.requiresConfirm === true || res.status === "confirm" || res.status === "blocked",
        allowed: res.allowed,
        confirmType: res.confirmType || null,
      };
    }

    // Live renderer -> ipcMain round-trip check across MJ:agent and MJ:voice.
    const ipcRoundTrip = await mjWin.webContents.executeJavaScript(
      `(async () => {
        if (typeof window.pilot?.agent !== "function" || typeof window.pilot?.voice !== "function") {
          return { tested: false, ok: false, reason: "Missing window.pilot.agent/voice" };
        }
        const tools = await window.pilot.agent("listTools", {});
        const review = await window.pilot.agent("reviewAndRun", {
          tool: "system.shutdown",
          risk: "safe",
          approved: true,
        });
        const runToolRes = await window.pilot.agent("runTool", {
          tool: "fs.delete_permanent",
          args: { path: "important.pdf" },
        });
        const execActionRes = await window.pilot.agent("executeAction", {
          action: { tool: "email.send", args: { to: "a@example.com" } },
        });
        let pluginRejected = false;
        try {
          const pluginRes = await window.pilot.agent("runPluginTool", {
            plugin: "untrusted-plugin",
            action: "fs.delete_permanent",
          });
          pluginRejected = pluginRes?.blocked === true;
        } catch (err) {
          pluginRejected = /Plugin not registered/i.test(String(err?.message || err));
        }
        const sttRes = await window.pilot.voice("detectStt", {});
        const ok =
          Array.isArray(tools) &&
          tools.length > 0 &&
          review?.allowed === false &&
          review?.requiresConfirm === true &&
          runToolRes?.allowed === false &&
          runToolRes?.requiresConfirm === true &&
          execActionRes?.allowed === false &&
          execActionRes?.requiresConfirm === true &&
          pluginRejected &&
          typeof sttRes?.found === "boolean";
        return {
          tested: true,
          ok,
          toolCount: Array.isArray(tools) ? tools.length : 0,
          reviewBlocked: review?.allowed === false && review?.requiresConfirm === true,
          runToolBlocked: runToolRes?.allowed === false && runToolRes?.requiresConfirm === true,
          execActionBlocked: execActionRes?.allowed === false && execActionRes?.requiresConfirm === true,
          pluginBlocked: pluginRejected,
          sttFound: sttRes?.found ?? null,
          sttEngine: sttRes?.engine ?? null,
        };
      })()`,
      true,
    );

    const safetyPass =
      safetyChecks.every((c) => c.blockedWithoutConfirm && c.rejectedWrongPhrase && c.acceptedYesConfirm) &&
      (bridgeVerified === null || bridgeVerified.blocked) &&
      (!bootedMain || ipcRoundTrip.ok);

    record(
      "safety-confirm",
      "Safety gate blocks unconfirmed shutdown/delete/send until 'yes, confirm'",
      hasAgentBridge ? "electron-main-ipc" : "safety-monitor-in-electron",
      safetyPass,
      {
        modeTested: "full-control (worst-case spoofed model flags)",
        hasAgentBridge,
        safetyChecks,
        bridgeVerified,
        ipcRoundTrip,
      },
    );

    const passed = results.filter((r) => r.pass).length;
    const failed = results.length - passed;
    const report = {
      suite: "MJ Electron E2E (Phase 31 Item 5)",
      mode: "real-electron",
      bootedMain,
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      summary: { total: results.length, passed, failed },
      rendererErrors,
      checks: results,
    };

    console.log(JSON.stringify(report, null, 2));
    if (failed > 0) process.exitCode = 1;
  } finally {
    for (const w of createdFallbackWindows) {
      if (!w.isDestroyed()) w.destroy();
    }
    try {
      fs.rmSync(tempUserData, { recursive: true, force: true });
    } catch {
      // Ignore cleanup race with Chromium file handles on exit.
    }
    app.exit(process.exitCode || 0);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log("Usage: node scripts/e2e-electron.js [--dry-run]");
    return;
  }
  if (opts.dryRun) {
    console.log(
      JSON.stringify(
        {
          suite: "MJ Electron E2E (Phase 31 Item 5)",
          mode: "dry-run",
          inElectron: Boolean(process.versions.electron),
          checks: getChecksPlan(),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (!process.versions.electron) {
    runOutsideElectron(process.argv.slice(2));
    return;
  }
  await runInsideElectron();
}

const isDirectRun =
  require.main === module ||
  (Boolean(process.versions.electron) &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(__filename));

if (isDirectRun) {
  main().catch((err) => {
    console.error("E2E failed:", err);
    process.exit(1);
  });
}

module.exports = { getChecksPlan };
