"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  MAX_RING_ENTRIES,
  CapabilityRegistry,
  logMemorySample,
  getMemoryRingBuffer,
} = require("../app/agent/capability-registry");

describe("FIX-01 / B-01: CapabilityRegistry lazy loading, RSS log, dispose & ring buffer", () => {
  it("loads capabilities only once on first resolve, logs RSS delta, and supports dispose()", async () => {
    const tmpDiag = path.join(os.tmpdir(), `mj-reg-${Date.now()}.jsonl`);
    const reg = new CapabilityRegistry({ diagFile: tmpDiag });
    let loads = 0;
    reg.register("ocr", async () => {
      loads++;
      return { name: "ocr-engine" };
    });
    assert.equal(reg.isLoaded("ocr"), false);
    const [a, b] = await Promise.all([reg.resolve("ocr"), reg.resolve("ocr")]);
    assert.equal(loads, 1);
    assert.equal(a, b);
    assert.equal(reg.isLoaded("ocr"), true);

    const logLine = JSON.parse(fs.readFileSync(tmpDiag, "utf8").trim());
    assert.equal(logLine.name, "ocr");
    assert.equal(typeof logLine.loadTimeMs, "number");
    assert.equal(typeof logLine.rssBeforeMb, "number");
    assert.equal(typeof logLine.rssAfterMb, "number");
    assert.equal(typeof logLine.deltaMb, "number");
    fs.unlinkSync(tmpDiag);

    assert.equal(reg.dispose("ocr"), true);
    assert.equal(reg.isLoaded("ocr"), false);
  });

  it("evicts failed lazy-load promise so callers can retry", async () => {
    const reg = new CapabilityRegistry({ diagFile: null });
    let attempt = 0;
    reg.register("flaky", async () => {
      attempt++;
      if (attempt === 1) throw new Error("transient");
      return "ok";
    });
    await assert.rejects(() => reg.resolve("flaky"), /transient/);
    const res = await reg.resolve("flaky");
    assert.equal(res, "ok");
    assert.equal(attempt, 2);
  });

  it("caps in-memory diagnostics ring buffer at MAX_RING_ENTRIES (500)", () => {
    const tmpFile = path.join(os.tmpdir(), `mj-mem-${Date.now()}.jsonl`);
    for (let i = 0; i < MAX_RING_ENTRIES + 25; i++) {
      logMemorySample(`tick-${i}`, tmpFile);
    }
    assert.equal(getMemoryRingBuffer().length, MAX_RING_ENTRIES);
    fs.unlinkSync(tmpFile);
  });
});
