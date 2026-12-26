"use strict";

/**
 * FIX-21: Quick Undo & Esc x3 Panic Hotkey Detector (R2 ReTRACE precursor)
 */

function createPanicHotkeyDetector({ requiredPresses = 3, windowMs = 1500, onPanic = () => {} } = {}) {
  const presses = [];
  return {
    press(key, now = Date.now()) {
      if (String(key || "").toLowerCase() !== "escape") {
        presses.length = 0;
        return { triggered: false, count: 0 };
      }
      while (presses.length > 0 && now - presses[0] > windowMs) presses.shift();
      presses.push(now);
      if (presses.length >= requiredPresses) {
        presses.length = 0;
        onPanic({ at: now, reason: "esc_triple_panic" });
        return { triggered: true, count: requiredPresses };
      }
      return { triggered: false, count: presses.length };
    },
    reset() {
      presses.length = 0;
    },
  };
}

function createLastActionUndo({ sendUndoFn = () => {}, restoreClipboardFn = () => {}, restoreFocusFn = () => {} } = {}) {
  let lastAction = null;
  return {
    record(action) {
      if (action && (action.type === "click" || action.type === "type")) {
        lastAction = { ...action, recordedAt: Date.now() };
      }
    },
    async undo() {
      if (!lastAction) return { undone: false, reason: "nothing_to_undo" };
      const act = lastAction;
      lastAction = null;
      if (act.type === "type") {
        await sendUndoFn("Ctrl+Z");
        if (act.previousClipboard !== undefined) await restoreClipboardFn(act.previousClipboard);
        return { undone: true, type: "type", method: "ctrl_z_and_clipboard" };
      }
      if (act.previousWindow !== undefined) await restoreFocusFn(act.previousWindow);
      return { undone: true, type: "click", method: "focus_restore" };
    },
    getLast: () => lastAction,
  };
}

module.exports = {
  createPanicHotkeyDetector,
  createLastActionUndo,
};
