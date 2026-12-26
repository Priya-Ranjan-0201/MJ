"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  createVisualConsentReceipt,
  verifyVisualBinding,
} = require("../app/ledger/receipt");

describe("Phase 13 / D-03: Visual-State Consent Binding (R7, R8)", () => {
  it("accepts identical screen region, rejects drifted screen and changed crop", () => {
    const receipt = createVisualConsentReceipt({
      consentId: "cns_1",
      actionHash: "act_hash",
      targetRegion: Buffer.from("BTN:SEND:TO=alice:BODY=hello"),
    });

    // 1. Same screen -> accept
    const same = verifyVisualBinding(receipt, Buffer.from("BTN:SEND:TO=alice:BODY=hello"));
    assert.equal(same.valid, true);

    // 2. Drifted screen -> reject
    const drifted = verifyVisualBinding(receipt, Buffer.from("BTN:PAY:TO=mallory:AMOUNT=999"));
    assert.equal(drifted.valid, false);
    assert.equal(drifted.reason, "visual_state_changed");

    // 3. Cropped region changed -> reject
    const cropped = verifyVisualBinding(receipt, Buffer.from("BTN:SEND:TO=alice:BODY=hello!"));
    assert.equal(cropped.valid, false);
    assert.equal(cropped.reason, "visual_state_changed");
  });
});
