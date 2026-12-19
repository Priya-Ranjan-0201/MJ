const { test } = require("node:test");
const assert = require("node:assert/strict");
const { detectHardwareTier } = require("../app/hw-tier");
const { StageTimer, STAGES } = require("../app/stage-timer");
const { checkFreeze } = require("../scripts/check-heldout-freeze");

test("hardware tier recommender picks low/medium/high accurately", () => {
  assert.equal(detectHardwareTier({ totalMemBytes: 8 * 1024 ** 3, cpus: 4, hasNvidiaGpu: false }).tier, "low");
  assert.equal(detectHardwareTier({ totalMemBytes: 16 * 1024 ** 3, cpus: 12, hasNvidiaGpu: false }).tier, "medium");
  assert.equal(detectHardwareTier({ totalMemBytes: 16 * 1024 ** 3, cpus: 12, hasNvidiaGpu: true }).tier, "high");
});

test("StageTimer records all 7 stages and measures async work", async () => {
  const timer = new StageTimer();
  assert.deepEqual(STAGES, [
    "wake",
    "endpoint",
    "stt",
    "route",
    "modelFirstToken",
    "action",
    "firstSound",
  ]);
  timer.mark("wake", 42.5);
  await timer.measure("route", async () => 1 + 1);
  const s = timer.summary();
  assert.equal(s.stages.wake, 42.5);
  assert.ok(typeof s.stages.route === "number" && s.stages.route >= 0);
  assert.ok(s.totalMs >= 0);
});

test("heldout_set_v2 freeze guard passes with zero leaks", () => {
  const problems = checkFreeze();
  assert.deepEqual(problems, []);
});
