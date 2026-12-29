"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { createBarPositionManager } = require(path.join(__dirname, "..", "app", "bar-position.js"));

const PRIMARY = {
  id: "mon-1",
  primary: true,
  scaleFactor: 1,
  workArea: { x: 0, y: 0, width: 1920, height: 1040 },
};

const SECONDARY = {
  id: "mon-2",
  primary: false,
  scaleFactor: 1.5,
  workArea: { x: 1920, y: 0, width: 2560, height: 1400 },
};

function makeTempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-bar-pos-"));
  return { dir, file: path.join(dir, "bar-position.json") };
}

test("persists relative per-monitor placement across restart and sleep/resume", () => {
  const { dir, file } = makeTempFile();
  try {
    const displays = [PRIMARY, SECONDARY];
    const mgr1 = createBarPositionManager({ filePath: file, displays });
    const drag = mgr1.setUserPosition({ x: 3800, y: 1200, width: 56, height: 56 }, displays);
    assert.equal(drag.updated, true);
    assert.equal(drag.position.monitorId, "mon-2");
    assert.ok(drag.position.relX >= 0 && drag.position.relX <= 1);
    assert.ok(drag.position.relY >= 0 && drag.position.relY <= 1);
    assert.equal("x" in drag.position, false, "Must store relative coords, not absolute x");
    assert.equal("y" in drag.position, false, "Must store relative coords, not absolute y");

    const beforeRestart = mgr1.resolveBounds(displays);
    const savedBefore = mgr1.getSavedPosition();

    // Simulate app restart reading from disk
    const mgr2 = createBarPositionManager({ filePath: file, displays });
    assert.deepEqual(mgr2.getSavedPosition(), savedBefore);
    const afterRestart = mgr2.resolveBounds(displays);
    assert.ok(Math.abs(afterRestart.x - beforeRestart.x) <= 1);
    assert.ok(Math.abs(afterRestart.y - beforeRestart.y) <= 1);
    assert.equal(afterRestart.monitorId, "mon-2");

    // Simulate sleep/resume + theme/glass change
    const afterResume = mgr2.onSleepResume(displays);
    const afterTheme = mgr2.onThemeOrGlassChange(displays);
    assert.ok(Math.abs(afterResume.x - beforeRestart.x) <= 1);
    assert.ok(Math.abs(afterResume.y - beforeRestart.y) <= 1);
    assert.ok(Math.abs(afterTheme.x - beforeRestart.x) <= 1);
    assert.ok(Math.abs(afterTheme.y - beforeRestart.y) <= 1);
    assert.deepEqual(mgr2.getSavedPosition(), savedBefore);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("temporary monitor removal clamps safely without overwriting saved monitor, then restores when monitor returns", () => {
  const mgr = createBarPositionManager({ displays: [PRIMARY, SECONDARY] });
  mgr.setUserPosition({ x: 3100, y: 600, width: 56, height: 56 }, [PRIMARY, SECONDARY]);
  const savedOnSecondary = mgr.getSavedPosition();
  const originalBounds = mgr.resolveBounds([PRIMARY, SECONDARY]);
  assert.equal(originalBounds.monitorId, "mon-2");

  // Secondary monitor unplugged
  const fallback = mgr.resolveBounds([PRIMARY]);
  assert.equal(fallback.monitorId, "mon-1");
  assert.equal(fallback.isFallbackMonitor, true);
  assert.ok(fallback.x >= PRIMARY.workArea.x && fallback.x + fallback.width <= PRIMARY.workArea.x + PRIMARY.workArea.width);
  assert.ok(fallback.y >= PRIMARY.workArea.y && fallback.y + fallback.height <= PRIMARY.workArea.y + PRIMARY.workArea.height);
  // Saved record MUST remain untouched pointing at mon-2
  assert.deepEqual(mgr.getSavedPosition(), savedOnSecondary);

  // Secondary monitor reconnected
  const restored = mgr.resolveBounds([PRIMARY, SECONDARY]);
  assert.equal(restored.monitorId, "mon-2");
  assert.equal(restored.isFallbackMonitor, false);
  assert.ok(Math.abs(restored.x - originalBounds.x) <= 1);
  assert.ok(Math.abs(restored.y - originalBounds.y) <= 1);
});

test("handles resolution changes and 100/125/150/200% DPI changes cleanly without overwriting saved position", () => {
  const mgr = createBarPositionManager({ displays: [PRIMARY] });
  mgr.setCornerPreset("top-right", "mon-1", [PRIMARY]);
  const saved = mgr.getSavedPosition();

  for (const scaleFactor of [1, 1.25, 1.5, 2]) {
    const dpiDisplay = {
      ...PRIMARY,
      scaleFactor,
    };
    const b = mgr.resolveBounds([dpiDisplay]);
    assert.equal(b.scaleFactor, scaleFactor);
    assert.deepEqual(mgr.getSavedPosition(), saved);
    assert.ok(b.x >= 0 && b.x + b.width <= dpiDisplay.workArea.width);
    assert.ok(b.y >= 0 && b.y + b.height <= dpiDisplay.workArea.height);
  }

  // Resolution shrinks from 1920x1040 -> 1280x720
  const smaller = { ...PRIMARY, workArea: { x: 0, y: 0, width: 1280, height: 720 } };
  const smallBounds = mgr.resolveBounds([smaller]);
  assert.ok(smallBounds.x >= 0 && smallBounds.x + smallBounds.width <= 1280);
  assert.ok(smallBounds.y >= 0 && smallBounds.y + smallBounds.height <= 720);
  assert.deepEqual(mgr.getSavedPosition(), saved);

  // Resolution returns to 1920x1040
  const restored = mgr.resolveBounds([PRIMARY]);
  const orig = mgr.resolveBounds([PRIMARY]);
  assert.ok(Math.abs(restored.x - orig.x) <= 1);
  assert.ok(Math.abs(restored.y - orig.y) <= 1);
});

test("100 expand/collapse cycles and 100 wake events keep orb anchor drift <= 1 px and saved position unchanged", () => {
  const mgr = createBarPositionManager({ displays: [PRIMARY] });
  mgr.setCornerPreset("bottom-right", "mon-1", [PRIMARY]);
  const savedBefore = mgr.getSavedPosition();
  const origin = mgr.resolveBounds([PRIMARY]);

  for (let i = 0; i < 100; i++) {
    const expanded = mgr.getExpandedBounds(380, 64, [PRIMARY]);
    assert.equal(expanded.directionX, "left", "Bottom-right orb must expand left toward open room");
    assert.ok(Math.abs(expanded.anchorX - origin.x) <= 1, `Expand/collapse cycle ${i} drifted X`);
    assert.ok(Math.abs(expanded.anchorY - origin.y) <= 1, `Expand/collapse cycle ${i} drifted Y`);

    const collapsed = mgr.resolveBounds([PRIMARY]);
    assert.ok(Math.abs(collapsed.x - origin.x) <= 1);
    assert.ok(Math.abs(collapsed.y - origin.y) <= 1);

    const woken = mgr.onWake([PRIMARY]);
    assert.ok(Math.abs(woken.x - origin.x) <= 1, `Wake event ${i} drifted X`);
    assert.ok(Math.abs(woken.y - origin.y) <= 1, `Wake event ${i} drifted Y`);
  }

  assert.deepEqual(mgr.getSavedPosition(), savedBefore);

  // Top-left orb expands right and down
  mgr.setCornerPreset("top-left", "mon-1", [PRIMARY]);
  const tl = mgr.resolveBounds([PRIMARY]);
  const tlExp = mgr.getExpandedBounds(380, 64, [PRIMARY]);
  assert.equal(tlExp.directionX, "right");
  assert.equal(tlExp.directionY, "down");
  assert.ok(Math.abs(tlExp.anchorX - tl.x) <= 1);
  assert.ok(Math.abs(tlExp.anchorY - tl.y) <= 1);
});

test("locked position blocks drag/preset changes until unlocked or explicitly reset", () => {
  const mgr = createBarPositionManager({ displays: [PRIMARY] });
  mgr.setCornerPreset("top-left", "mon-1", [PRIMARY]);
  mgr.setLocked(true);
  const lockedSaved = mgr.getSavedPosition();

  const blockedDrag = mgr.setUserPosition({ x: 900, y: 500, width: 56, height: 56 }, [PRIMARY]);
  assert.equal(blockedDrag.updated, false);
  assert.equal(blockedDrag.reason, "locked");
  assert.deepEqual(mgr.getSavedPosition(), lockedSaved);

  const blockedPreset = mgr.setCornerPreset("bottom-right", "mon-1", [PRIMARY]);
  assert.equal(blockedPreset.updated, false);
  assert.equal(blockedPreset.reason, "locked");
  assert.deepEqual(mgr.getSavedPosition(), lockedSaved);

  // Reset explicitly resets and unlocks
  const reset = mgr.resetPosition([PRIMARY]);
  assert.equal(reset.updated, true);
  assert.equal(reset.position.anchor, "bottom-right");
  assert.equal(reset.position.locked, false);
});
