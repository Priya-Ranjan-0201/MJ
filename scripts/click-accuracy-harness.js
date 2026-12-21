#!/usr/bin/env node
"use strict";

/**
 * Automated click-grounding accuracy harness across 100%, 125%, 150%, 200% DPI
 * and multi-monitor virtual desktop offsets (including negative left-monitor offset).
 */

const { buildScreenState } = require("../app/agent/screen-state");
const {
  groundTarget,
  logicalToPhysical,
} = require("../app/agent/click-grounding");

const DPI_CONFIGS = [
  { name: "100% primary", id: "m1", primary: true, originX: 0, originY: 0, width: 1920, height: 1080, scaleFactor: 1.0 },
  { name: "125% primary", id: "m1", primary: true, originX: 0, originY: 0, width: 1536, height: 864, scaleFactor: 1.25 },
  { name: "150% primary", id: "m1", primary: true, originX: 0, originY: 0, width: 1280, height: 720, scaleFactor: 1.5 },
  { name: "200% primary", id: "m1", primary: true, originX: 0, originY: 0, width: 960, height: 540, scaleFactor: 2.0 },
  { name: "125% right monitor", id: "m2", primary: false, originX: 1920, originY: 0, width: 1536, height: 864, scaleFactor: 1.25 },
  { name: "150% left monitor (-offset)", id: "m3", primary: false, originX: -1920, originY: -120, width: 1280, height: 720, scaleFactor: 1.5 },
];

const SYNTHETIC_TARGETS = [
  { name: "Save", role: "button", automationId: "btn_save", rect: { left: 40, top: 60, width: 96, height: 36 } },
  { name: "Cancel", role: "button", automationId: "btn_cancel", rect: { left: 160, top: 60, width: 100, height: 36 } },
  { name: "Search", role: "input", automationId: "txt_search", rect: { left: 300, top: 60, width: 280, height: 38 } },
  { name: "Settings", role: "tab", automationId: "tab_settings", rect: { left: 40, top: 140, width: 120, height: 34 } },
  { name: "Download", role: "link", automationId: "lnk_download", rect: { left: 200, top: 220, width: 110, height: 28 } },
  { name: "OK", role: "button", automationId: "btn_ok", rect: { left: 600, top: 420, width: 80, height: 36 } },
];

const OCR_ONLY_TARGETS = [
  { text: "Export", rect: { left: 420, top: 320, width: 90, height: 30 }, confidence: 0.92 },
  { text: "Refresh", rect: { left: 540, top: 320, width: 100, height: 30 }, confidence: 0.89 },
];

async function runHarness() {
  let total = 0;
  let hits = 0;
  const rows = [];

  for (const mon of DPI_CONFIGS) {
    const state = buildScreenState({
      uia: SYNTHETIC_TARGETS,
      ocr: OCR_ONLY_TARGETS,
      monitors: [mon],
      viewport: { width: mon.width, height: mon.height },
    });

    let monTotal = 0;
    let monHits = 0;

    for (const target of SYNTHETIC_TARGETS) {
      monTotal++;
      total++;
      const expectedLocal = {
        x: target.rect.left + target.rect.width / 2,
        y: target.rect.top + target.rect.height / 2,
      };
      const expected = logicalToPhysical(expectedLocal, mon);
      const res = await groundTarget(target.name, state, { monitor: mon });
      const errPx =
        res.status === "matched"
          ? Math.hypot(res.point.x - expected.x, res.point.y - expected.y)
          : Infinity;
      if (res.status === "matched" && res.tier === "uia" && errPx <= 1) {
        monHits++;
        hits++;
      }
    }

    for (const ocrTarget of OCR_ONLY_TARGETS) {
      monTotal++;
      total++;
      const expectedLocal = {
        x: ocrTarget.rect.left + ocrTarget.rect.width / 2,
        y: ocrTarget.rect.top + ocrTarget.rect.height / 2,
      };
      const expected = logicalToPhysical(expectedLocal, mon);
      const res = await groundTarget(ocrTarget.text, state, { monitor: mon });
      const errPx =
        res.status === "matched"
          ? Math.hypot(res.point.x - expected.x, res.point.y - expected.y)
          : Infinity;
      if (res.status === "matched" && res.tier === "ocr" && errPx <= 1) {
        monHits++;
        hits++;
      }
    }

    const pct = ((monHits / monTotal) * 100).toFixed(1);
    rows.push({ monitor: mon.name, hits: monHits, total: monTotal, pct });
  }

  const overallPct = ((hits / total) * 100).toFixed(1);
  console.log("MJ Click-Grounding Accuracy Harness (synthetic UIA + OCR targets)");
  console.log("-----------------------------------------------------------------");
  for (const r of rows) {
    console.log(`  ${r.monitor.padEnd(30)} ${r.hits}/${r.total}  (${r.pct}%)`);
  }
  console.log("-----------------------------------------------------------------");
  console.log(`Overall: ${hits}/${total} (${overallPct}%)`);

  if (hits !== total) process.exitCode = 1;
}

if (require.main === module) {
  runHarness().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = { DPI_CONFIGS, SYNTHETIC_TARGETS, OCR_ONLY_TARGETS, runHarness };
