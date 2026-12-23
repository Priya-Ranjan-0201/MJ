"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { validateProcessSample, BUDGETS } = require("../scripts/perf-budget");

test("perf-budget sampler rejects 0 MB / 0 process samples and uses 550 MB budget", () => {
  assert.equal(BUDGETS.idleRamMb, 550);
  assert.equal(validateProcessSample(null).ok, false);
  assert.equal(validateProcessSample({ count: 0, workingSetBytes: 0 }).ok, false);
  assert.equal(validateProcessSample({ count: 5, workingSetBytes: 0 }).ok, false);
  assert.equal(validateProcessSample({ count: 0, workingSetBytes: 500_000_000 }).ok, false);
  assert.equal(validateProcessSample({ count: 5, workingSetBytes: 520_000_000 }).ok, true);
});
