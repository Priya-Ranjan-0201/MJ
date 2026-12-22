"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  createCloudBrain,
  adviseLocalVsCloud,
  isRemovedModelError,
} = require("../app/router/cloud-brain");

test("H4: local-only mode HARD-blocks all fetch calls (zero network)", async () => {
  let fetchCalls = 0;
  const brain = createCloudBrain({
    privacyMode: "local-only",
    getApiKey: () => "sk-testkey123456789012345",
    fetchFn: async () => {
      fetchCalls++;
      throw new Error("network_must_not_be_called");
    },
    ollamaFn: async () => ({ text: "local reply", model: "llama3" }),
  });

  const res = await brain.complete({ prompt: "hello" });
  assert.equal(fetchCalls, 0);
  assert.equal(res.ok, true);
  assert.equal(res.provider, "ollama");
  assert.equal(res.text, "local reply");
});

test("H4: fallback chain handles 429 -> ollama -> rules-only", async () => {
  const brain = createCloudBrain({
    privacyMode: "cloud-allowed",
    providerChain: ["nvidia", "openai"],
    getApiKey: () => "sk-testkey123456789012345",
    fetchFn: async () => ({ ok: false, status: 429, text: async () => "rate limited" }),
    ollamaFn: async () => { throw new Error("ollama_down"); },
    rulesFn: async () => ({ text: "rules fallback reply" }),
  });

  const res = await brain.complete({ prompt: "status" });
  assert.equal(res.ok, true);
  assert.equal(res.provider, "rules");
  assert.equal(res.fallback, true);
  assert.equal(res.text, "rules fallback reply");
  assert.ok(res.errors.some((e) => e.error === "rate_limited"));
});

test("H4: daily cap guard stops cloud calls after limit", async () => {
  let calls = 0;
  const brain = createCloudBrain({
    privacyMode: "cloud-allowed",
    providerChain: ["openai"],
    dailyRequestCap: 1,
    getApiKey: () => "sk-testkey123456789012345",
    fetchFn: async () => {
      calls++;
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: "ok" } }], usage: { total_tokens: 10 } }),
      };
    },
    rulesFn: async () => ({ text: "capped_to_rules" }),
  });

  const r1 = await brain.complete({ prompt: "first" });
  assert.equal(r1.provider, "openai");
  const r2 = await brain.complete({ prompt: "second" });
  assert.equal(r2.provider, "rules");
  assert.equal(calls, 1);
});

test("H4: redacts secrets and swaps/restores owner identifiers", async () => {
  let sentBody = "";
  const brain = createCloudBrain({
    privacyMode: "cloud-allowed",
    providerChain: ["openai"],
    identifiers: { owner: "Priya Ranjan", email: "priya@example.com" },
    getApiKey: () => "sk-testkey123456789012345",
    fetchFn: async (_url, opts) => {
      sentBody = opts.body;
      const parsed = JSON.parse(opts.body);
      const echoed = parsed.messages[0].content;
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content: `Echo: ${echoed}` } }] }),
      };
    },
  });

  const res = await brain.complete({
    prompt: "Key sk-1234567890abcdef1234 for Priya Ranjan (priya@example.com)",
  });
  assert.equal(res.ok, true);
  assert.ok(!sentBody.includes("sk-1234567890abcdef1234"));
  assert.ok(!sentBody.includes("Priya Ranjan"));
  assert.ok(!sentBody.includes("priya@example.com"));
  assert.ok(res.redactionCount >= 1);
  assert.ok(res.text.includes("Priya Ranjan"));
  assert.ok(res.text.includes("priya@example.com"));
});

test("H4: detects removed models and advises local vs cloud by hardware", async () => {
  assert.equal(isRemovedModelError(404, "model_not_found"), true);
  assert.equal(isRemovedModelError(400, "model deprecated"), true);
  assert.equal(isRemovedModelError(500, "internal error"), false);

  const brain = createCloudBrain({
    privacyMode: "cloud-allowed",
    providerChain: ["openai"],
    getApiKey: () => "sk-testkey123456789012345",
    fetchFn: async () => ({ ok: false, status: 404, text: async () => "model_not_found" }),
    rulesFn: async () => ({ text: "rules" }),
  });
  await brain.complete({ prompt: "hi" });
  assert.equal(brain.getProviders().openai.removedModels.length, 1);

  assert.equal(adviseLocalVsCloud({ ramGb: 32, vramGb: 12 }).recommended, "local");
  assert.equal(adviseLocalVsCloud({ ramGb: 16, vramGb: 4 }).recommended, "hybrid");
  assert.equal(adviseLocalVsCloud({ ramGb: 4, vramGb: 0 }).recommended, "cloud_optional");
});
