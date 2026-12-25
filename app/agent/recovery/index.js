"use strict";

/**
 * Phase 9: Time-Travel Undo (R1 TaskVM, R2 ReTRACE)
 *
 * - Three-way action taxonomy: reversible / compensatable / irreversible.
 * - deriveCompensationPatch() derives strictly from committed action history (R1).
 * - Never silently undoes across an irreversible boundary.
 * - Detects concurrent statepoint divergence & aborts with conflict report.
 */

const crypto = require("node:crypto");

const REVERSIBLE_TYPES = new Set(["click", "navigate", "scroll", "focus"]);
const COMPENSATABLE_TYPES = new Set(["type", "write", "move"]);
const IRREVERSIBLE_TYPES = new Set(["delete_permanent", "send", "pay", "shutdown", "restart", "format", "shell"]);

function classifyReversibility(actionType) {
  const t = String(actionType || "").toLowerCase();
  if (IRREVERSIBLE_TYPES.has(t)) return "irreversible";
  if (COMPENSATABLE_TYPES.has(t)) return "compensatable";
  if (REVERSIBLE_TYPES.has(t)) return "reversible";
  // Safe default: unknown action types are treated as irreversible (fail closed).
  return "irreversible";
}

function makeAction({ type, params = {}, preStateRef = null, compensation = null } = {}) {
  const rev = classifyReversibility(type);
  return {
    id: `act_${crypto.randomUUID()}`,
    type,
    reversibility: rev,
    preStateRef: rev === "irreversible" ? null : preStateRef || `sp_${crypto.randomUUID()}`,
    compensation:
      rev === "compensatable"
        ? compensation || { strategy: "inverse_gesture", params: { ...params } }
        : null,
    params,
    committedAt: new Date().toISOString(),
  };
}

function deriveCompensationPatch(committedHistory = [], targetIndex = 0) {
  if (!Array.isArray(committedHistory)) {
    throw new Error("committedHistory must be an array.");
  }
  const actions = [];
  let irreversibleBoundary = false;
  let stoppedAtId = null;

  for (let i = committedHistory.length - 1; i >= targetIndex; i--) {
    const act = committedHistory[i];
    if (!act || act.reversibility === "irreversible") {
      irreversibleBoundary = true;
      stoppedAtId = act?.id || null;
      break;
    }
    actions.push({
      revertsActionId: act.id,
      preStateRef: act.preStateRef,
      strategy: act.compensation?.strategy || "inverse_gesture",
      params: act.compensation?.params || act.params || {},
    });
  }

  return { actions, irreversibleBoundary, stoppedAtId };
}

function detectStatepointDivergence(expected, observed) {
  if (!expected || !observed) return { diverged: true, reason: "missing_statepoint" };
  if (expected.clipboardHash && observed.clipboardHash && expected.clipboardHash !== observed.clipboardHash) {
    return { diverged: true, reason: "clipboard_changed" };
  }
  if (expected.window?.hwnd && observed.window?.hwnd && expected.window.hwnd !== observed.window.hwnd) {
    return { diverged: true, reason: "window_changed" };
  }
  if (
    expected.screenshotFingerprint &&
    observed.screenshotFingerprint &&
    expected.screenshotFingerprint !== observed.screenshotFingerprint
  ) {
    return { diverged: true, reason: "screen_changed" };
  }
  return { diverged: false, reason: null };
}

module.exports = {
  classifyReversibility,
  makeAction,
  deriveCompensationPatch,
  detectStatepointDivergence,
};
