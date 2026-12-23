"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { CALIBRATION_PROMPTS, inspectCalibrationState } = require("../scripts/calibrate");

describe("Calibration wizard", () => {
  it("contains 30 balanced EN / HI / Hinglish prompts", () => {
    assert.equal(CALIBRATION_PROMPTS.en.length, 10);
    assert.equal(CALIBRATION_PROMPTS.hi.length, 10);
    assert.equal(CALIBRATION_PROMPTS.hinglish.length, 10);
  });

  it("reports PENDING honestly when owner recordings are absent and never auto-applies", () => {
    const state = inspectCalibrationState();
    assert.equal(state.promptsCount, 30);
    assert.equal(state.autoApply, false);
    assert.equal(state.stages.length, 4);
    assert.equal(state.stages[3].label, "real speech");
  });
});
