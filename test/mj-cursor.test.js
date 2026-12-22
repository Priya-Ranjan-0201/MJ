"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const {
  CURSOR_STATES,
  LLMHF_INJECTED,
  LLKHF_INJECTED,
  toOverlayCoords,
  bezierPath,
  createCursorController,
} = require(path.join(ROOT, "app", "controls", "mj-cursor.js"));

const EXPECTED_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'";

const EXPECTED_STATES = [
  "idle",
  "moving",
  "hovering",
  "clicking",
  "double_click",
  "right_click",
  "typing",
  "dragging",
  "scrolling",
  "waiting",
  "thinking",
  "success",
  "error",
  "low_confidence",
  "confirming",
];

test("mj-cursor defines all 15 required cursor states", () => {
  assert.deepEqual([...CURSOR_STATES], EXPECTED_STATES);
  const events = [];
  const ctl = createCursorController({ send: (e) => events.push(e) });
  for (const st of EXPECTED_STATES) {
    ctl.setState(st);
    assert.equal(ctl.getSnapshot().state, st);
  }
  assert.equal(events.length, 15);
  assert.equal(ctl.getSnapshot().followRealPointer, false);
});

test("toOverlayCoords and bezierPath stay within <= 1 px across 100/125/150/200% DPI and negative offsets", () => {
  const scales = [1, 1.25, 1.5, 2];
  const offsets = [
    { x: 0, y: 0 },
    { x: -1920, y: -120 },
    { x: 1920, y: 0 },
  ];

  for (const scaleFactor of scales) {
    for (const off of offsets) {
      const display = { bounds: { x: off.x, y: off.y, width: 1920, height: 1080 }, scaleFactor };
      const dipPt = { x: off.x + 640, y: off.y + 360, space: "dip" };
      const mappedDip = toOverlayCoords(dipPt, display);
      assert.ok(Math.abs(mappedDip.x - 640) <= 1);
      assert.ok(Math.abs(mappedDip.y - 360) <= 1);
      assert.equal(mappedDip.inBounds, true);

      const physPt = {
        x: (off.x + 640) * scaleFactor,
        y: (off.y + 360) * scaleFactor,
        space: "physical",
      };
      const mappedPhys = toOverlayCoords(physPt, display);
      assert.ok(Math.abs(mappedPhys.x - 640) <= 1);
      assert.ok(Math.abs(mappedPhys.y - 360) <= 1);
      assert.equal(mappedPhys.inBounds, true);
    }
  }

  const pts = bezierPath({ x: 100, y: 200 }, { x: 900, y: 650 }, 16);
  assert.equal(pts.length, 17);
  assert.ok(Math.abs(pts[0].x - 100) <= 1 && Math.abs(pts[0].y - 200) <= 1);
  assert.ok(Math.abs(pts[pts.length - 1].x - 900) <= 1 && Math.abs(pts[pts.length - 1].y - 650) <= 1);
});

test("handleHumanInput ignores injected MJ events and pauses immediately on real user input", () => {
  const events = [];
  const ctl = createCursorController({ send: (e) => events.push(e) });
  ctl.setState("moving", { visible: true });

  const injMouse = ctl.handleHumanInput({ type: "mouse", flags: LLMHF_INJECTED });
  assert.equal(injMouse.ignored, true);
  assert.equal(ctl.getSnapshot().paused, false);

  const injKey = ctl.handleHumanInput({ type: "key", flags: LLKHF_INJECTED });
  assert.equal(injKey.ignored, true);
  assert.equal(ctl.getSnapshot().paused, false);

  const realMove = ctl.handleHumanInput({ type: "mouse", flags: 0 });
  assert.equal(realMove.ignored, false);
  assert.equal(ctl.getSnapshot().paused, true);
  assert.equal(ctl.getSnapshot().visible, false);
  assert.equal(events.at(-1).type, "human_override");

  ctl.resume();
  assert.equal(ctl.getSnapshot().paused, false);
});

test("capture exclusion uses content_protection when supported and hide_fallback otherwise", () => {
  const events = [];
  const nativeCtl = createCursorController({ send: (e) => events.push(e), excludeCapture: "content_protection" });
  assert.equal(nativeCtl.getCapturePolicy().mode, "content_protection");
  assert.equal(nativeCtl.getCapturePolicy().setContentProtection, true);
  nativeCtl.prepareForCapture();
  assert.equal(nativeCtl.getSnapshot().hiddenForCapture, false);

  const fallbackCtl = createCursorController({
    send: (e) => events.push(e),
    excludeCapture: "content_protection",
    contentProtectionSupported: false,
  });
  fallbackCtl.setState("clicking", { visible: true });
  assert.equal(fallbackCtl.getCapturePolicy().mode, "hide_fallback");
  fallbackCtl.prepareForCapture();
  assert.equal(fallbackCtl.getSnapshot().hiddenForCapture, true);
  assert.equal(fallbackCtl.getSnapshot().visible, false);
  fallbackCtl.restoreAfterCapture();
  assert.equal(fallbackCtl.getSnapshot().hiddenForCapture, false);
  assert.equal(fallbackCtl.getSnapshot().visible, true);
});

test("cursor overlay enforces strict CSP, zero remote URLs, zero inline scripts, and zero forbidden names", () => {
  const files = [
    "app/controls/mj-cursor.js",
    "app/ui/cursor-overlay.html",
    "app/ui/cursor-overlay.js",
  ];
  const forbidden = [
    /https?:\/\//i,
    /\bultron\b/i,
    /\bjarvis\b/i,
    /\bskydive\b/i,
    /\bfreefall\b/i,
    /\bdoom doom\b/i,
    /\bask opensky\b/i,
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(content), false, `Forbidden pattern ${re} found in ${rel}`);
    }
  }
  const html = fs.readFileSync(path.join(ROOT, "app/ui/cursor-overlay.html"), "utf8");
  assert.ok(html.includes(EXPECTED_CSP));
  assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false);
});
