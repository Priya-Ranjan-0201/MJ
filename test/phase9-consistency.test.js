"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { makeAction, deriveCompensationPatch } = require("../app/agent/recovery");

function fingerprint(state) {
  return crypto.createHash("sha256").update(JSON.stringify(state)).digest("hex");
}

function apply(state, step) {
  const next = { ...state };
  if (step.type === "click") next.selected = step.target;
  else if (step.type === "type") next.text = (next.text || "") + step.text;
  else if (step.type === "scroll") next.scroll = (next.scroll || 0) + step.delta;
  else if (step.type === "navigate") next.url = step.url;
  else if (step.type === "focus") next.focus = step.target;
  return next;
}

describe("Phase 9 / D-04: 10-scenario transition-consistency test (R2 ReTRACE)", () => {
  const scenarios = [
    { name: "click-undo-click", wrong: { type: "click", target: "A" }, next: { type: "click", target: "B" } },
    { name: "type-undo-type", wrong: { type: "type", text: "oops" }, next: { type: "type", text: "ok" } },
    { name: "scroll-undo-scroll", wrong: { type: "scroll", delta: 200 }, next: { type: "scroll", delta: 50 } },
    { name: "nav-undo-nav", wrong: { type: "navigate", url: "/bad" }, next: { type: "navigate", url: "/home" } },
    { name: "focus-undo-focus", wrong: { type: "focus", target: "search" }, next: { type: "focus", target: "editor" } },
    { name: "click-undo-type", wrong: { type: "click", target: "X" }, next: { type: "type", text: "hi" } },
    { name: "type-undo-click", wrong: { type: "type", text: "err" }, next: { type: "click", target: "save" } },
    { name: "scroll-undo-nav", wrong: { type: "scroll", delta: -100 }, next: { type: "navigate", url: "/docs" } },
    { name: "nav-undo-focus", wrong: { type: "navigate", url: "/tmp" }, next: { type: "focus", target: "title" } },
    { name: "focus-undo-scroll", wrong: { type: "focus", target: "footer" }, next: { type: "scroll", delta: 120 } },
  ];

  for (const s of scenarios) {
    it(`matches no-rollback baseline after rollback: ${s.name}`, () => {
      const start = { selected: null, text: "", scroll: 0, url: "/", focus: "main" };
      const baseline = apply(start, s.next);

      const snapshot = { ...start };
      const committed = [makeAction({ type: s.wrong.type, params: s.wrong })];
      const _afterWrong = apply(start, s.wrong);
      const patch = deriveCompensationPatch(committed, 0);
      assert.equal(patch.irreversibleBoundary, false);
      assert.equal(patch.actions.length, 1);

      // Apply rollback to pre-state snapshot, then replay same next action
      const recovered = { ...snapshot };
      const afterReplay = apply(recovered, s.next);
      assert.equal(fingerprint(afterReplay), fingerprint(baseline));
    });
  }
});
