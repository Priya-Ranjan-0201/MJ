"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { createPanicHotkeyDetector, createLastActionUndo } = require("../app/agent/recovery/quick-undo");

describe("FIX-21: Esc x3 panic hotkey & quick undo (R2)", () => {
  it("triggers panic only on 3 Escape presses inside the time window", () => {
    let panics = 0;
    const det = createPanicHotkeyDetector({ windowMs: 1000, onPanic: () => panics++ });
    assert.equal(det.press("Escape", 100).triggered, false);
    assert.equal(det.press("Escape", 300).triggered, false);
    assert.equal(det.press("Escape", 500).triggered, true);
    assert.equal(panics, 1);

    // Slow presses expire
    assert.equal(det.press("Escape", 2000).triggered, false);
    assert.equal(det.press("Escape", 3500).triggered, false);
    assert.equal(det.press("Escape", 4000).triggered, false);
    assert.equal(panics, 1);
  });

  it("undoes last type (Ctrl+Z + clipboard) and last click (focus restore)", async () => {
    const log = [];
    const undo = createLastActionUndo({
      sendUndoFn: (k) => log.push(`key:${k}`),
      restoreClipboardFn: (c) => log.push(`clip:${c}`),
      restoreFocusFn: (w) => log.push(`focus:${w}`),
    });

    undo.record({ type: "type", previousClipboard: "orig" });
    const r1 = await undo.undo();
    assert.equal(r1.undone, true);
    assert.deepEqual(log, ["key:Ctrl+Z", "clip:orig"]);

    undo.record({ type: "click", previousWindow: "Notepad" });
    const r2 = await undo.undo();
    assert.equal(r2.undone, true);
    assert.deepEqual(log, ["key:Ctrl+Z", "clip:orig", "focus:Notepad"]);

    const r3 = await undo.undo();
    assert.equal(r3.undone, false);
  });
});
