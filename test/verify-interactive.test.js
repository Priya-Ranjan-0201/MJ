"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { STEPS, buildDryRunPlan } = require("../scripts/verify-interactive");

describe("verify:interactive runner", () => {
  it("defines all 4 interactive verification steps", () => {
    const ids = STEPS.map((s) => s.id);
    assert.deepEqual(ids, [
      "cursor-truth-interactive",
      "first-command-latency-interactive",
      "calibrate-screenshot",
      "demo-recording",
    ]);
    for (const s of STEPS) {
      assert.equal(s.label, "live");
      assert.ok(s.cmd && s.artifact);
    }
  });

  it("never auto-edits README in dry-run plan", () => {
    const plan = buildDryRunPlan();
    assert.equal(plan.readmeAutoEdit, false);
    assert.equal(plan.steps.length, 4);
  });
});
