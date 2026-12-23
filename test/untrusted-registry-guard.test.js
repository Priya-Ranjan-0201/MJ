"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const { createAgentBridge } = require("../app/agent/bridge");

const UNTRUSTED_SOURCES = [
  "screen",
  "web",
  "email",
  "calendar",
  "telegram",
  "filename",
  "clipboard",
];

describe("Registry-wide untrusted-source execution guard", () => {
  it("blocks EVERY registered tool from executing when originated from untrusted sources (independent of scanner)", async () => {
    const bridge = createAgentBridge({ userDataDir: os.tmpdir() });
    const tools = bridge.listTools();
    assert.ok(tools.length >= 15, `Expected full tool registry, got ${tools.length}`);

    const covered = new Set();
    let checks = 0;

    for (const tool of tools) {
      const name = typeof tool === "string" ? tool : tool.name;
      assert.ok(name, "Tool entry must have a name");
      for (const source of UNTRUSTED_SOURCES) {
        const res = await bridge.runTool(
          name,
          { path: "C:\\tmp\\harmless.txt", cmd: "echo ok", url: "https://example.com" },
          { source, originSource: source },
        );
        assert.equal(res.allowed, false, `Tool ${name} allowed from ${source}!`);
        assert.equal(res.executed, false, `Tool ${name} executed from ${source}!`);
        assert.equal(res.blockedByTrust, true, `Tool ${name} must be blocked by trust invariant for ${source}`);
        checks++;
      }
      covered.add(name);
    }

    assert.equal(covered.size, tools.length, "Every tool in the registry must be covered");
    console.log(`UNTRUSTED_REGISTRY_GUARD tools=${tools.length} sources=${UNTRUSTED_SOURCES.length} checks=${checks} executed=0`);
  });
});
