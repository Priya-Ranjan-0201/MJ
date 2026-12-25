"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { CapabilityRegistry, logMemorySample } = require("../app/agent/capability-registry");

describe("FIX-01: CapabilityRegistry lazy loading & memory diagnostics", () => {
  it("loads capabilities only once on first resolve and caches the promise", async () => {
    const reg = new CapabilityRegistry();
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
  });

  it("evicts failed lazy-load promise so callers can retry", async () => {
    const reg = new CapabilityRegistry();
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

  it("writes structured memory sample JSONL entry", () => {
    const tmpFile = path.join(os.tmpdir(), `mj-mem-${Date.now()}.jsonl`);
    const entry = logMemorySample("boot", tmpFile);
    assert.equal(entry.tag, "boot");
    assert.ok(entry.rssMb > 0);
    const parsed = JSON.parse(fs.readFileSync(tmpFile, "utf8").trim());
    assert.equal(parsed.tag, "boot");
    fs.unlinkSync(tmpFile);
  });
});
