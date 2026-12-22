"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createCursorController } = require("../app/controls/mj-cursor");

test("A: cursor defaults to content_protection exclusion ON", () => {
  const events = [];
  const ctrl = createCursorController({ send: (e) => events.push(e) });
  const policy = ctrl.getCapturePolicy();
  assert.equal(policy.demoMode, false);
  assert.equal(policy.mode, "content_protection");
  assert.equal(policy.setContentProtection, true);
  assert.equal(policy.mustHideBeforeCapture, false);

  ctrl.setState("clicking", { visible: true, text: "Save" });
  ctrl.prepareForCapture();
  assert.equal(ctrl.getSnapshot().hiddenForCapture, false);
  assert.equal(ctrl.getSnapshot().visible, true);
});

test("A: demo / recording mode disables exclusion and uses hide_fallback around captures", () => {
  const events = [];
  const ctrl = createCursorController({ send: (e) => events.push(e) });

  // Enable Demo / recording mode
  const cfg = ctrl.configure({ demoMode: true });
  assert.equal(cfg.demoMode, true);
  assert.equal(cfg.captureMode, "hide_fallback");

  const policy = ctrl.getCapturePolicy();
  assert.equal(policy.demoMode, true);
  assert.equal(policy.mode, "hide_fallback");
  assert.equal(policy.setContentProtection, false);
  assert.equal(policy.mustHideBeforeCapture, true);

  ctrl.setState("moving", { visible: true, text: "Demo move" });
  assert.equal(ctrl.getSnapshot().visible, true);

  // MJ briefly hides cursor during its own screenshot
  ctrl.prepareForCapture();
  assert.equal(ctrl.getSnapshot().hiddenForCapture, true);
  assert.equal(ctrl.getSnapshot().visible, false);
  assert.ok(events.some((e) => e.type === "capture_hide"));

  // Restores after screenshot
  ctrl.restoreAfterCapture();
  assert.equal(ctrl.getSnapshot().hiddenForCapture, false);
  assert.equal(ctrl.getSnapshot().visible, true);
  assert.ok(events.some((e) => e.type === "capture_restore"));

  // Turning Demo mode off restores capture exclusion
  const off = ctrl.configure({ demoMode: false });
  assert.equal(off.demoMode, false);
  assert.equal(off.captureMode, "content_protection");
  assert.equal(ctrl.getCapturePolicy().setContentProtection, true);
});
