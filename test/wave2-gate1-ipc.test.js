"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
  toOverlayCoords,
  createCursorController,
  LLMHF_INJECTED,
  LLKHF_INJECTED,
} = require("../app/controls/mj-cursor");
const { createCloudBrain } = require("../app/router/cloud-brain");
const { createConnectors } = require("../app/agent/connectors");

const ROOT = path.resolve(__dirname, "..");

test("Wave 2 Gate 1: preload exposes cursor, cloud, connectors and mj.js validates all 3 IPC channels", () => {
  const preload = fs.readFileSync(path.join(ROOT, "app", "mj-preload.js"), "utf8");
  assert.match(preload, /MJ:cursor/);
  assert.match(preload, /MJ:cloud/);
  assert.match(preload, /MJ:connectors/);

  const mj = fs.readFileSync(path.join(ROOT, "app", "mj.js"), "utf8");
  assert.match(mj, /ipcMain\.handle\("MJ:cursor"/);
  assert.match(mj, /ipcMain\.handle\("MJ:cloud"/);
  assert.match(mj, /ipcMain\.handle\("MJ:connectors"/);
  assert.match(mj, /setIgnoreMouseEvents\(true,\s*\{\s*forward:\s*true\s*\}\)/);
  assert.match(mj, /setContentProtection\(true\)/);
  assert.match(mj, /ipcMain\.removeHandler\("MJ:cursor"\)/);
  assert.match(mj, /ipcMain\.removeHandler\("MJ:cloud"\)/);
  assert.match(mj, /ipcMain\.removeHandler\("MJ:connectors"\)/);
  assert.match(mj, /if \(!isTrustedSender\(e\) \|\| typeof op !== "string"\)/);
  assert.match(mj, /invalid_cursor_state/);
  assert.match(mj, /invalid_privacy_mode/);
  assert.match(mj, /invalid_connector/);
});

test("Wave 2 Gate 1: cursor truth test — drawn coordinates match injected coordinates within <= 1 px across DPI & multi-monitor", () => {
  const layouts = [
    { name: "100% primary", display: { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, scaleFactor: 1 }, pt: { x: 640, y: 420, space: "physical" } },
    { name: "125% primary", display: { bounds: { x: 0, y: 0, width: 1536, height: 864 }, scaleFactor: 1.25 }, pt: { x: 750, y: 500, space: "physical" } },
    { name: "150% primary", display: { bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 }, pt: { x: 900, y: 450, space: "physical" } },
    { name: "200% primary", display: { bounds: { x: 0, y: 0, width: 960, height: 540 }, scaleFactor: 2 }, pt: { x: 1000, y: 600, space: "physical" } },
    { name: "150% left negative monitor", display: { bounds: { x: -1280, y: 0, width: 1280, height: 720 }, scaleFactor: 1.5 }, pt: { x: -1200, y: 300, space: "physical" } },
  ];

  const events = [];
  const ctrl = createCursorController({ send: (p) => events.push(p), excludeCapture: "content_protection" });
  assert.equal(ctrl.getCapturePolicy().mode, "content_protection");

  for (const c of layouts) {
    const expected = toOverlayCoords(c.pt, c.display);
    const mv = ctrl.moveTo(c.pt, c.display, { state: "clicking", text: c.name });
    assert.ok(Math.abs(mv.x - expected.x) <= 1, `${c.name}: x mismatch`);
    assert.ok(Math.abs(mv.y - expected.y) <= 1, `${c.name}: y mismatch`);
  }

  // Injected events never pause MJ; real human input fades & pauses immediately.
  assert.equal(ctrl.handleHumanInput({ flags: LLMHF_INJECTED }).ignored, true);
  assert.equal(ctrl.handleHumanInput({ flags: LLKHF_INJECTED }).ignored, true);
  assert.equal(ctrl.getSnapshot().paused, false);
  assert.equal(ctrl.handleHumanInput({ flags: 0 }).paused, true);
  assert.equal(ctrl.getSnapshot().visible, false);

  // Capture exclusion fallback hides during capture & restores after.
  const fb = createCursorController({ contentProtectionSupported: false });
  assert.equal(fb.getCapturePolicy().mode, "hide_fallback");
  fb.moveTo({ x: 100, y: 100 });
  fb.prepareForCapture();
  assert.equal(fb.getSnapshot().visible, false);
  fb.restoreAfterCapture();
  assert.equal(fb.getSnapshot().visible, true);
});

test("Wave 2 Gate 1: cloud-brain local-only blocks fetch & connectors default OFF", async () => {
  let fetchCalled = 0;
  const cb = createCloudBrain({
    privacyMode: "local-only",
    fetchFn: async () => { fetchCalled++; throw new Error("must not call network"); },
    rulesFn: async () => "local-rule-reply",
  });
  const res = await cb.complete({ prompt: "hello" });
  assert.equal(fetchCalled, 0);
  assert.equal(res.provider, "rules");

  const ch = createConnectors();
  assert.equal(ch.getStatus().telegram.enabled, false);
  assert.equal(ch.getStatus().gmail.enabled, false);
  assert.equal(ch.getStatus().calendar.enabled, false);
  ch.enableTelegram({ token: "tok", pairingCode: "1234" });
  assert.equal(ch.handleTelegramMessage({ chatId: "owner", text: "1234" }).paired, true);
  assert.equal(ch.handleTelegramMessage({ chatId: "stranger", text: "hi" }).ignored, true);
  assert.equal(ch.disconnect("telegram").hasCredential, false);
});
