"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { appendActivityLog, verifyActivityLog } = require("../app/agent/activity-log");

describe("FIX-20: Local hash-chain activity log (zero cloud)", () => {
  it("appends chained entries, verifies cleanly, and detects 1-char tamper", () => {
    const tmp = path.join(os.tmpdir(), `mj-act-${Date.now()}.log`);
    appendActivityLog({ action: "click", payload: { x: 10, y: 20 }, logFile: tmp });
    appendActivityLog({ action: "type", payload: { text: "hello" }, logFile: tmp });
    appendActivityLog({ action: "scroll", payload: { dir: "down" }, logFile: tmp });

    const ok = verifyActivityLog(tmp);
    assert.equal(ok.ok, true);
    assert.equal(ok.count, 3);

    // Tamper middle entry
    const lines = fs.readFileSync(tmp, "utf8").trim().split("\n");
    const tampered = JSON.parse(lines[1]);
    tampered.action = "delete";
    lines[1] = JSON.stringify(tampered);
    fs.writeFileSync(tmp, lines.join("\n") + "\n", "utf8");

    const bad = verifyActivityLog(tmp);
    assert.equal(bad.ok, false);
    assert.equal(bad.brokenAt, 1);
    assert.equal(bad.reason, "entry_hash_mismatch");
    fs.unlinkSync(tmp);
  });
});
