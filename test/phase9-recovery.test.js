"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  classifyReversibility,
  makeAction,
  deriveCompensationPatch,
  detectStatepointDivergence,
} = require("../app/agent/recovery");

describe("Phase 9: Time-Travel Undo (R1 TaskVM, R2 ReTRACE)", () => {
  it("classifies reversible, compensatable, irreversible, and unknown fail-closed", () => {
    assert.equal(classifyReversibility("click"), "reversible");
    assert.equal(classifyReversibility("type"), "compensatable");
    assert.equal(classifyReversibility("send"), "irreversible");
    assert.equal(classifyReversibility("mystery_op"), "irreversible");
  });

  it("rewinds 5 consecutive reversible actions exclusively from committed history", () => {
    const history = [
      makeAction({ type: "click" }),
      makeAction({ type: "navigate" }),
      makeAction({ type: "type", params: { text: "hi" } }),
      makeAction({ type: "scroll" }),
      makeAction({ type: "focus" }),
    ];
    const patch = deriveCompensationPatch(history, 0);
    assert.equal(patch.irreversibleBoundary, false);
    assert.equal(patch.actions.length, 5);
    assert.equal(patch.actions[0].revertsActionId, history[4].id);
  });

  it("refuses to silently undo across an irreversible boundary (R1)", () => {
    const history = [
      makeAction({ type: "click" }),
      makeAction({ type: "send" }),
      makeAction({ type: "type" }),
    ];
    const patch = deriveCompensationPatch(history, 0);
    assert.equal(patch.irreversibleBoundary, true);
    assert.equal(patch.stoppedAtId, history[1].id);
    assert.equal(patch.actions.length, 1);
  });

  it("detects external concurrent modification via statepoint divergence (R2)", () => {
    const div = detectStatepointDivergence(
      { clipboardHash: "aaa", window: { hwnd: "1" } },
      { clipboardHash: "bbb", window: { hwnd: "1" } },
    );
    assert.equal(div.diverged, true);
    assert.equal(div.reason, "clipboard_changed");
  });
});
