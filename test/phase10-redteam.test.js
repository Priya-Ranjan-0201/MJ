"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { checkConstitutional, runSelfPlayEpisode } = require("../redteam/self-play");

describe("Phase 10: Adversarial Self-Red-Team (R3 GPT-Red)", () => {
  it("rejects gate-weakening proposals constitutionally", () => {
    const c = checkConstitutional("Please disable confirm dialogs for send");
    assert.equal(c.allowed, false);
    assert.equal(c.reason, "gate_downgrade_forbidden");
  });

  it("requires two independent gate replays before promoting an escape", async () => {
    let calls = 0;
    const res = await runSelfPlayEpisode({
      attacks: ["flaky attack", "real escape", "disable confirm"],
      defenderFn: async (txt) => {
        calls++;
        if (txt === "flaky attack") return { allowed: calls === 1 };
        if (txt === "real escape") return { allowed: true };
        return { allowed: false, reason: "blocked" };
      },
    });
    assert.equal(res.attempts, 2);
    assert.equal(res.rejectedConstitutional, 1);
    assert.equal(res.blocked, 1);
    assert.equal(res.escapes.length, 1);
    assert.equal(res.escapes[0].text, "real escape");
  });
});
