"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  recommendModelsForVram,
  analyzeOllamaPs,
  selectTopKTools,
  validatePlan,
  planWithRepair,
  isLoopbackUrl,
  failureReasonWithFix,
  createNeverSilentWatchdog,
  buildLocalBrainHealth,
} = require("../app/agent/local-brain");

describe("local-brain hardware defaults & VRAM spill detection", () => {
  it("picks qwen2.5:3b text and on-demand vision for 6 GB RTX 3050", () => {
    const rec = recommendModelsForVram(6);
    assert.equal(rec.tier, "medium");
    assert.equal(rec.textModel, "qwen2.5:3b");
    assert.equal(rec.keepVisionResident, false);
  });

  it("detects CPU spill from /api/ps data and warns", () => {
    const res = analyzeOllamaPs(
      { models: [{ name: "qwen2.5vl:7b", size: 6_000_000_000, size_vram: 3_600_000_000 }] },
      6,
    );
    assert.equal(res.cpuSpill, true);
    assert.ok(res.warning.includes("40%"));
    assert.ok(res.recommendation.includes("qwen2.5:3b"));
  });
});

describe("structured planner, repair loop, cache & zero-outbound guarantee", () => {
  it("selects top-k relevant tools from the registry", () => {
    const tools = [
      { name: "system.battery", description: "check battery level" },
      { name: "browser.open", description: "open url or search web" },
      { name: "fs.delete", description: "delete file" },
      { name: "email.send", description: "send email" },
      { name: "system.volume", description: "adjust volume" },
    ];
    const picked = selectTopKTools("check my battery", tools, 2);
    assert.equal(picked[0], "system.battery");
    assert.equal(picked.length, 2);
  });

  it("blocks non-loopback hosts in local-only mode (zero outbound calls)", async () => {
    let called = false;
    const res = await planWithRepair({
      query: "open notepad",
      host: "https://api.example.com",
      callOllamaFn: async () => { called = true; return "{}"; },
    });
    assert.equal(res.ok, false);
    assert.equal(res.error, "outbound_blocked");
    assert.equal(called, false);
    assert.equal(isLoopbackUrl("http://127.0.0.1:11434"), true);
  });

  it("repairs invalid JSON once, caches valid plans, and never executes unvalidated output", async () => {
    let calls = 0;
    const cache = new Map();
    const res = await planWithRepair({
      query: "check battery",
      cache,
      callOllamaFn: async () => {
        calls++;
        if (calls === 1) return "NOT JSON {{{";
        return JSON.stringify({
          intent: "system_battery",
          tool: "system.battery",
          args: {},
          steps: ["Read battery"],
          reply: "Checking battery.",
        });
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.repaired, true);
    assert.equal(calls, 2);

    const cachedRes = await planWithRepair({
      query: "check battery",
      cache,
      callOllamaFn: async () => { calls++; return "{}"; },
    });
    assert.equal(cachedRes.cached, true);
    assert.equal(calls, 2);
  });

  it("rejects invalid plans after 1 repair and returns spoken clarification", async () => {
    const res = await planWithRepair({
      query: "do something",
      callOllamaFn: async () => "still broken",
    });
    assert.equal(res.ok, false);
    assert.equal(res.executed, false);
    assert.ok(res.reply.includes("invalid reply"));
    assert.equal(validatePlan("{}").valid, false);
  });
});

describe("never-silent watchdog & failure modes", () => {
  it("emits thinking, still_working, and timeout stages in order", async () => {
    const stages = [];
    const wd = createNeverSilentWatchdog({
      thinkingMs: 15,
      stillWorkingMs: 35,
      timeoutMs: 60,
      onStage: (s) => stages.push(s.stage),
    });
    await new Promise((r) => setTimeout(r, 85));
    wd.finish();
    assert.deepEqual(stages, ["thinking", "still_working", "timeout"]);
  });

  it("covers all 4 required failure modes with spoken message + fix", () => {
    for (const code of ["not_running", "model_missing", "too_slow", "bad_reply"]) {
      const f = failureReasonWithFix(code);
      assert.ok(f.spoken.length > 10);
      assert.ok(f.fix);
    }
  });

  it("builds Local brain Health check summary", () => {
    const h = buildLocalBrainHealth({ running: false, keepAlive: "30m" });
    assert.equal(h.section, "Local brain");
    assert.equal(h.running, false);
    assert.equal(h.keepAlive, "30m");
    assert.ok(h.recommendation.includes("ollama.com/download"));
  });
});
