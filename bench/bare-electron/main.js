"use strict";

/**
 * Bare Electron Baseline Harness (`bench/bare-electron/main.js`, Section 2 [2-01]).
 * Creates ONE blank BrowserWindow with no preloads, no IPC, and no workers.
 * Reports exact per-process RSS via app.getAppMetrics() + exits cleanly.
 */

const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const WAIT_MS = Number(process.env.MJ_BARE_WAIT_MS || 5000);
const OUT_FILE = process.env.MJ_BARE_OUT || path.join(__dirname, "baseline.json");

app.whenReady().then(() => {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadURL("about:blank");

  setTimeout(async () => {
    const metrics = app.getAppMetrics();
    const mainInfo = await process.getProcessMemoryInfo();
    const nodeMem = process.memoryUsage();
    const processes = metrics.map((m) => ({
      pid: m.pid,
      type: m.type,
      name: m.name || "",
      rssKB: Math.round((m.memory?.workingSetSize || 0)),
      privateKB: Math.round((m.memory?.privateBytes || 0)),
    }));
    const totalRssKB = processes.reduce((s, p) => s + p.rssKB, 0);
    const out = {
      measuredAt: new Date().toISOString(),
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
      waitMs: WAIT_MS,
      processCount: processes.length,
      totalRssKB,
      totalRssMB: Number((totalRssKB / 1024).toFixed(2)),
      mainProcess: {
        privateKB: mainInfo.private || 0,
        residentSetKB: mainInfo.residentSet || 0,
        heapUsedKB: Math.round(nodeMem.heapUsed / 1024),
        heapTotalKB: Math.round(nodeMem.heapTotal / 1024),
        externalKB: Math.round(nodeMem.external / 1024),
      },
      processes,
    };
    fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(out, null, 2));
    app.quit();
  }, WAIT_MS);
});
