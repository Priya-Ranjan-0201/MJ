"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { publishGistAnchor } = require("../app/ledger/anchor");

describe("Phase 13: External GitHub Gist Witness Anchor (R7, R8)", () => {
  it("records anchored gistUrl on HTTP 201", async () => {
    const tmp = path.join(os.tmpdir(), `mj-anchors-${Date.now()}.jsonl`);
    const res = await publishGistAnchor({
      root: "abc123",
      ledgerSize: 42,
      token: "dummy-token",
      anchorsFile: tmp,
      fetchFn: async () => ({
        ok: true,
        status: 201,
        json: async () => ({ id: "g1", html_url: "https://gist.github.com/u/g1" }),
      }),
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, "anchored");
    assert.equal(res.anchor.gistUrl, "https://gist.github.com/u/g1");
    const saved = JSON.parse(fs.readFileSync(tmp, "utf8").trim());
    assert.equal(saved.root, "abc123");
    assert.equal(saved.status, "anchored");
    fs.unlinkSync(tmp);
  });

  it("queues as pending_anchor when token missing or network fails (never fakes anchored)", async () => {
    const tmp = path.join(os.tmpdir(), `mj-anchors-fail-${Date.now()}.jsonl`);
    const noTok = await publishGistAnchor({ root: "r1", ledgerSize: 1, token: "", anchorsFile: tmp });
    assert.equal(noTok.ok, false);
    assert.equal(noTok.status, "pending_anchor");

    const netFail = await publishGistAnchor({
      root: "r2",
      ledgerSize: 2,
      token: "tok",
      anchorsFile: tmp,
      fetchFn: async () => { throw new Error("offline"); },
    });
    assert.equal(netFail.ok, false);
    assert.equal(netFail.status, "pending_anchor");
    fs.unlinkSync(tmp);
  });
});
