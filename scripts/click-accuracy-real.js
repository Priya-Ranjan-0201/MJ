#!/usr/bin/env node
"use strict";

/**
 * Real Electron Chromium click-grounding accuracy test (Phase 31 Item 6).
 *
 * Loads a local HTML test page containing 12 target controls (buttons, inputs,
 * links, checkboxes) in a real Electron BrowserWindow, measures real DOM
 * getBoundingClientRect() boxes at scale factors 1, 1.25, 1.5, and 2, runs
 * app/agent/screen-state + app/agent/click-grounding (logical -> physical ->
 * logical round-trip), and verifies hit accuracy with document.elementFromPoint().
 *
 * Usage:
 *   node scripts/click-accuracy-real.js             # runs real Electron test
 *   node scripts/click-accuracy-real.js --json      # JSON output only
 *   node scripts/click-accuracy-real.js --dry-run   # plan check without Electron
 */

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");

const ROOT = path.resolve(__dirname, "..");
const SCALE_FACTORS = [1, 1.25, 1.5, 2];

const TARGET_SPECS = [
  { id: "btn-save", name: "Save", role: "button" },
  { id: "btn-cancel", name: "Cancel", role: "button" },
  { id: "btn-export", name: "Export", role: "button" },
  { id: "btn-refresh", name: "Refresh", role: "button" },
  { id: "inp-search", name: "Search", role: "input" },
  { id: "inp-email", name: "Email", role: "input" },
  { id: "chk-offline", name: "Offline mode", role: "checkbox" },
  { id: "chk-notify", name: "Notifications", role: "checkbox" },
  { id: "lnk-docs", name: "Documentation", role: "link" },
  { id: "lnk-privacy", name: "Privacy", role: "link" },
  { id: "btn-confirm", name: "Confirm", role: "button" },
  { id: "btn-stop", name: "Stop", role: "button" },
];

function buildTestHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'" />
    <title>MJ Click Accuracy Real Test</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; background: #f5f5f7; color: #1d1d1f; }
      header { display: flex; gap: 12px; align-items: center; padding: 14px 18px; background: #fff; border-bottom: 1px solid #d2d2d7; }
      main { display: grid; grid-template-columns: 220px 1fr; gap: 18px; padding: 18px; }
      .card { background: #fff; border: 1px solid #d2d2d7; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
      button { height: 34px; padding: 0 14px; border-radius: 8px; border: 1px solid #0066cc; background: #0066cc; color: #fff; font-size: 13px; }
      button.alt { background: #fff; color: #1d1d1f; border-color: #c7c7cc; }
      input[type="text"], input[type="email"] { height: 34px; padding: 0 10px; border-radius: 8px; border: 1px solid #c7c7cc; font-size: 13px; width: 220px; }
      label.chk { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; height: 28px; }
      a { color: #0055b3; font-size: 13px; display: inline-block; padding: 4px 6px; }
      .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    </style>
  </head>
  <body>
    <header>
      <input id="inp-search" type="text" placeholder="Search" aria-label="Search" />
      <button id="btn-save" type="button">Save</button>
      <button id="btn-cancel" type="button" class="alt">Cancel</button>
      <button id="btn-export" type="button" class="alt">Export</button>
      <button id="btn-refresh" type="button" class="alt">Refresh</button>
    </header>
    <main>
      <aside class="card">
        <a id="lnk-docs" href="#docs">Documentation</a>
        <a id="lnk-privacy" href="#privacy">Privacy</a>
        <label class="chk"><input id="chk-offline" type="checkbox" /> Offline mode</label>
        <label class="chk"><input id="chk-notify" type="checkbox" /> Notifications</label>
      </aside>
      <section class="card">
        <div class="row">
          <input id="inp-email" type="email" placeholder="Email" aria-label="Email" />
        </div>
        <div class="row">
          <button id="btn-confirm" type="button">Confirm</button>
          <button id="btn-stop" type="button" class="alt">Stop</button>
        </div>
      </section>
    </main>
  </body>
</html>`;
}

function parseArgs(argv) {
  return {
    dryRun: argv.includes("--dry-run"),
    json: argv.includes("--json"),
    help: argv.includes("--help") || argv.includes("-h"),
  };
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

async function runInsideElectron(opts) {
  const { app, BrowserWindow } = require("electron");
  const { buildScreenState } = require(path.join(ROOT, "app", "agent", "screen-state.js"));
  const { groundTarget, physicalToLogical } = require(
    path.join(ROOT, "app", "agent", "click-grounding.js"),
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-click-real-"));
  const htmlFile = path.join(tmpDir, "mj-click-test.html");
  fs.writeFileSync(htmlFile, buildTestHtml(), "utf8");
  app.setPath("userData", path.join(tmpDir, "userdata"));

  let win;
  try {
    await app.whenReady();
    win = new BrowserWindow({
      width: 1024,
      height: 640,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await win.loadFile(htmlFile);
    await wait(300);

    const perScale = [];
    let totalHits = 0;
    let totalChecks = 0;

    for (const scale of SCALE_FACTORS) {
      win.webContents.setZoomFactor(scale);
      await wait(250);

      const snapshot = await win.webContents.executeJavaScript(
        `(() => {
          const ids = ${JSON.stringify(TARGET_SPECS.map((t) => t.id))};
          const items = ids.map((id) => {
            const el = document.getElementById(id);
            const r = el.getBoundingClientRect();
            return { id, left: r.left, top: r.top, width: r.width, height: r.height };
          });
          return {
            viewport: { width: window.innerWidth, height: window.innerHeight },
            dpr: window.devicePixelRatio,
            items,
          };
        })()`,
        true,
      );

      const monitor = {
        id: `scale-${scale}`,
        primary: true,
        originX: 0,
        originY: 0,
        width: snapshot.viewport.width,
        height: snapshot.viewport.height,
        scaleFactor: scale,
      };

      const uia = snapshot.items.map((item) => {
        const spec = TARGET_SPECS.find((t) => t.id === item.id);
        return {
          name: spec.name,
          role: spec.role,
          automationId: item.id,
          rect: { left: item.left, top: item.top, width: item.width, height: item.height },
        };
      });

      const state = buildScreenState({
        uia,
        ocr: [],
        monitors: [monitor],
        viewport: snapshot.viewport,
      });

      let scaleHits = 0;
      let maxErrPx = 0;
      const misses = [];

      for (const spec of TARGET_SPECS) {
        totalChecks++;
        const realItem = snapshot.items.find((i) => i.id === spec.id);
        const res = await groundTarget(spec.name, state, { monitor });
        if (res.status !== "matched") {
          misses.push({ id: spec.id, reason: res.status });
          continue;
        }
        const logicalPt = physicalToLogical(res.point, monitor);
        const expectedCenter = {
          x: realItem.left + realItem.width / 2,
          y: realItem.top + realItem.height / 2,
        };
        const errPx = Math.hypot(logicalPt.x - expectedCenter.x, logicalPt.y - expectedCenter.y);
        if (errPx > maxErrPx) maxErrPx = errPx;

        const hitId = await win.webContents.executeJavaScript(
          `(() => {
            const el = document.elementFromPoint(${logicalPt.x}, ${logicalPt.y});
            return el ? (el.id || (el.closest('[id]') && el.closest('[id]').id) || el.tagName) : null;
          })()`,
          true,
        );
        if (hitId === spec.id) {
          scaleHits++;
          totalHits++;
        } else {
          misses.push({ id: spec.id, hitId, errPx: Number(errPx.toFixed(2)) });
        }
      }

      const pct = Number(((scaleHits / TARGET_SPECS.length) * 100).toFixed(1));
      perScale.push({
        scaleFactor: scale,
        measuredDpr: snapshot.dpr,
        viewport: snapshot.viewport,
        hits: scaleHits,
        total: TARGET_SPECS.length,
        accuracyPct: pct,
        maxErrPx: Number(maxErrPx.toFixed(3)),
        misses,
      });
    }

    const overallPct = Number(((totalHits / totalChecks) * 100).toFixed(1));
    const report = {
      suite: "MJ Real Electron Click-Grounding Accuracy (Phase 31 Item 6)",
      mode: "real-electron-chromium",
      versions: {
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
      },
      totalHits,
      totalChecks,
      overallPct,
      perScale,
    };

    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log("MJ Real Electron Click-Grounding Accuracy (Chromium DOM + elementFromPoint)");
      console.log("---------------------------------------------------------------------------");
      for (const row of perScale) {
        console.log(
          `  scale ${String(row.scaleFactor).padEnd(4)} (dpr ${String(row.measuredDpr).padEnd(4)})  ${row.hits}/${row.total}  (${row.accuracyPct.toFixed(1)}%)  maxErr=${row.maxErrPx}px`,
        );
      }
      console.log("---------------------------------------------------------------------------");
      console.log(`Overall: ${totalHits}/${totalChecks} (${overallPct.toFixed(1)}%)`);
    }

    if (totalHits !== totalChecks) process.exitCode = 1;
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup race.
    }
    app.exit(process.exitCode || 0);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log("Usage: node scripts/click-accuracy-real.js [--json] [--dry-run]");
    return;
  }
  if (opts.dryRun) {
    console.log(
      JSON.stringify(
        {
          suite: "MJ Real Electron Click-Grounding Accuracy (Phase 31 Item 6)",
          mode: "dry-run",
          scaleFactors: SCALE_FACTORS,
          targetCount: TARGET_SPECS.length,
          totalPlannedChecks: SCALE_FACTORS.length * TARGET_SPECS.length,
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
  await runInsideElectron(opts);
}

const isDirectRun =
  require.main === module ||
  (Boolean(process.versions.electron) &&
    Boolean(process.argv[1]) &&
    path.resolve(process.argv[1]) === path.resolve(__filename));

if (isDirectRun) {
  main().catch((err) => {
    console.error("Real click accuracy failed:", err);
    process.exit(1);
  });
}

module.exports = { SCALE_FACTORS, TARGET_SPECS, buildTestHtml };
