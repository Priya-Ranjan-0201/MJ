"use strict";

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const { EventEmitter } = require("node:events");
const {
  CONFIRM_CARD_COLOR,
  validateLoopbackUrl,
  validateArgArray,
  validateModuleName,
  createPythonSecurityBridge,
} = require("../app/agent/python-security-bridge");

describe("Python Security Bridge (v3.0)", () => {
  it("accepts loopback-only http URLs", () => {
    assert.deepEqual(validateLoopbackUrl("http://127.0.0.1:11434"), {
      ok: true,
      url: "http://127.0.0.1:11434",
    });
    assert.deepEqual(validateLoopbackUrl("http://localhost:11434/api/tags"), {
      ok: true,
      url: "http://localhost:11434",
    });
    assert.deepEqual(validateLoopbackUrl("http://[::1]:11434"), {
      ok: true,
      url: "http://[::1]:11434",
    });
  });

  it("rejects non-loopback hosts, non-http schemes, embedded credentials, and control chars", () => {
    assert.equal(validateLoopbackUrl("http://192.168.1.50:11434").error, "non_loopback_host_rejected");
    assert.equal(validateLoopbackUrl("http://evil.example:11434").error, "non_loopback_host_rejected");
    assert.equal(validateLoopbackUrl("https://127.0.0.1:11434").error, "non_http_scheme_rejected");
    assert.equal(validateLoopbackUrl("file:///C:/Windows/System32/cmd.exe").error, "non_http_scheme_rejected");
    assert.equal(validateLoopbackUrl("http://user:pass@127.0.0.1:11434").error, "embedded_credentials_rejected");
    assert.equal(validateLoopbackUrl("http://127.0.0.1:11434\r\nX-Test: 1").error, "control_char_rejected");
    assert.equal(validateLoopbackUrl("not-a-url").error, "invalid_url");
    assert.equal(validateLoopbackUrl("").error, "empty_url");
  });

  it("rejects shell metacharacters and non-string entries in arg arrays", () => {
    assert.deepEqual(validateArgArray(["--port", "11434"]), { ok: true, args: ["--port", "11434"] });
    const badArgs = [
      ["--cmd; rm -rf /"],
      ["foo && whoami"],
      ["bar | calc"],
      ["`id`"],
      ["$(whoami)"],
      ["a > out.txt"],
      ["a < in.txt"],
      ["line1\nline2"],
      ["null\0byte"],
      [123],
    ];
    for (const args of badArgs) {
      assert.equal(validateArgArray(args).ok, false, `Expected rejection for ${JSON.stringify(args)}`);
    }
    assert.equal(validateArgArray("not-an-array").error, "args_must_be_array");
  });

  it("validates mj.* module namespace strictly", () => {
    assert.equal(validateModuleName("mj.safety.permission_gate").ok, true);
    assert.equal(validateModuleName("os").ok, false);
    assert.equal(validateModuleName("mj.safety;import os").ok, false);
    assert.equal(validateModuleName("../evil").ok, false);
  });

  it("spawns Python with shell: false and explicit argument arrays", () => {
    let captured = null;
    const fakeSpawn = (cmd, args, opts) => {
      captured = { cmd, args, opts };
      const ee = new EventEmitter();
      ee.kill = () => {};
      return ee;
    };
    const bridge = createPythonSecurityBridge({ pythonBin: "python", spawnFn: fakeSpawn });
    bridge.spawnPythonModule("mj.safety.permission_gate", ["--check"]);
    assert.equal(captured.cmd, "python");
    assert.deepEqual(captured.args, ["-m", "mj.safety.permission_gate", "--check"]);
    assert.equal(captured.opts.shell, false);
    assert.equal(captured.opts.windowsHide, true);
    assert.throws(() => bridge.spawnPythonModule("mj.safety.permission_gate", ["--x && calc"]));
  });

  it("hard-stops TIER_2 without exact boolean true and returns amber #F59E0B confirmation card", async () => {
    const bridge = createPythonSecurityBridge();
    const res = await bridge.evaluatePermissionGate({
      tool: "delete_file",
      tier: 2,
      confirmed: "true", // string must NOT pass
      summary: "Delete temp.txt",
    });
    assert.equal(res.ok, false);
    assert.equal(res.state, "AWAITING_CONFIRMATION");
    assert.equal(res.accent, CONFIRM_CARD_COLOR);
    assert.equal(res.accent, "#F59E0B");
    assert.equal(typeof res.token, "string");

    const badConfirm = bridge.confirmPendingAction(res.token, "true");
    assert.equal(badConfirm.ok, false);
    assert.equal(badConfirm.error, "explicit_boolean_true_required");

    const res2 = await bridge.evaluatePermissionGate({
      tool: "delete_file",
      tier: 2,
      confirmed: false,
      summary: "Delete temp2.txt",
    });
    const goodConfirm = bridge.confirmPendingAction(res2.token, true);
    assert.equal(goodConfirm.ok, true);
    assert.equal(goodConfirm.state, "CONFIRMED");
  });

  it("triggers kill switch and clears pending confirmations and active processes", async () => {
    const bridge = createPythonSecurityBridge();
    await bridge.evaluatePermissionGate({ tool: "delete_file", tier: 2, confirmed: false });
    const killed = bridge.triggerKillSwitch();
    assert.equal(killed.ok, true);
    assert.equal(killed.aborted, true);
    assert.equal(killed.cancelledConfirmations, 1);
  });
});
