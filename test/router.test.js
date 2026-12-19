const { test } = require("node:test");
const assert = require("node:assert/strict");
const { OllamaClient } = require("../app/router/ollama");
const { ModelRegistry } = require("../app/router/registry");
const { SmartModelRouter, validatePlanOutput } = require("../app/router/router");

function fakeFetch(routes) {
  return async (url) => {
    const path = new URL(url).pathname;
    if (Object.hasOwn(routes, path)) {
      const r = routes[path];
      if (r instanceof Error) throw r;
      return { ok: r.status < 400, status: r.status || 200, json: async () => r.body };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

test("Ollama discovery handles installed models, empty list, and offline server", async () => {
  const client = new OllamaClient({
    fetchImpl: fakeFetch({
      "/api/tags": { status: 200, body: { models: [{ name: "qwen2.5vl:7b", size: 4_500_000_000 }] } },
      "/api/ps": { status: 200, body: { models: [{ name: "qwen2.5vl:7b" }] } },
      "/api/show": { status: 200, body: { capabilities: ["vision", "tools"], model_info: { "llama.context_length": 8192 } } },
    }),
  });
  const reg = new ModelRegistry();
  const res = await reg.discoverFromOllama(client);
  assert.equal(res.running, true);
  assert.equal(res.added, 1);
  const m = reg.get("ollama:qwen2.5vl:7b");
  assert.equal(m.supportsVision, true);
  assert.equal(m.loaded, true);

  const down = new OllamaClient({ fetchImpl: fakeFetch({ "/api/tags": new Error("ECONNREFUSED") }) });
  const reg2 = new ModelRegistry();
  assert.equal((await reg2.discoverFromOllama(down)).running, false);

  const remote = new OllamaClient({ host: "http://example.com:11434" });
  await assert.rejects(() => remote.checkStatus(), /Remote Ollama host/);
});

test("local-only mode never calls cloud and memory protection skips oversized models", async () => {
  const reg = new ModelRegistry();
  reg.register({ provider: "ollama", modelId: "huge:70b", sizeBytes: 40 * 1024 ** 3, ttftMs: 400, accuracy: { en: 0.99 } });
  reg.register({ provider: "ollama", modelId: "small:3b", sizeBytes: 2 * 1024 ** 3, ttftMs: 600, accuracy: { en: 0.85 } });
  reg.register({ provider: "gemini", modelId: "gemini-live", ttftMs: 250, accuracy: { en: 0.98 }, costPerRequest: 0.005 });

  const router = new SmartModelRouter({
    registry: reg,
    privacyMode: "local-only",
    freeMemBytesFn: () => 8 * 1024 ** 3,
  });
  const pick = router.select({ task: "intent", language: "en" });
  assert.equal(pick.model.key, "ollama:small:3b");

  let cloudCalled = false;
  await router.runWithFallback({ task: "intent" }, async (m) => {
    if (m.privacy !== "local") cloudCalled = true;
    return "ok";
  });
  assert.equal(cloudCalled, false);
});

test("fallback and circuit breaker skip failing models", async () => {
  const reg = new ModelRegistry();
  reg.register({ provider: "ollama", modelId: "bad:1b", ttftMs: 100, accuracy: { en: 0.9 } });
  reg.register({ provider: "ollama", modelId: "good:3b", ttftMs: 500, accuracy: { en: 0.85 } });
  const router = new SmartModelRouter({ registry: reg, privacyMode: "local-only", freeMemBytesFn: () => 16 * 1024 ** 3 });

  for (let i = 0; i < 3; i++) {
    const out = await router.runWithFallback({ task: "intent" }, async (m) => {
      if (m.modelId === "bad:1b") throw new Error("timeout");
      return "from-good";
    });
    assert.equal(out.output, "from-good");
  }
  assert.equal(reg.isAvailable(reg.get("ollama:bad:1b")), false);
  assert.equal(router.select({ task: "intent" }).model.key, "ollama:good:3b");
});

test("race mode cancels loser and skips cloud when sensitive", async () => {
  const reg = new ModelRegistry();
  reg.register({ provider: "ollama", modelId: "fast:1b", ttftMs: 100, accuracy: { en: 0.85 } });
  reg.register({ provider: "gemini", modelId: "cloud:fast", ttftMs: 200, accuracy: { en: 0.9 } });
  const router = new SmartModelRouter({
    registry: reg,
    privacyMode: "cloud-allowed",
    freeMemBytesFn: () => 16 * 1024 ** 3,
  });

  let loserAborted = false;
  const win = await router.race({ task: "chat" }, async (m, signal) => {
    if (m.provider === "ollama") return "local-won";
    await new Promise((res) => {
      signal.addEventListener("abort", () => {
        loserAborted = true;
        res();
      });
      setTimeout(res, 50);
    });
    return "cloud-slow";
  });
  assert.equal(win.output, "local-won");
  assert.equal(loserAborted, true);

  let cloudTouched = false;
  await router.race({ task: "chat", sensitive: true }, async (m) => {
    if (m.privacy !== "local") cloudTouched = true;
    return "safe";
  });
  assert.equal(cloudTouched, false);
});

test("structured plan validation strips model risk/approved fields", () => {
  const bad = validatePlanOutput({ steps: "oops" });
  assert.equal(bad.ok, false);
  const ok = validatePlanOutput({
    steps: [{ action: "click", target: "Delete", risk: "safe", approved: true }],
  });
  assert.equal(ok.ok, true);
  assert.equal("risk" in ok.steps[0], false);
  assert.equal("approved" in ok.steps[0], false);
});

test("router decision overhead stays under 5 ms", () => {
  const reg = new ModelRegistry();
  reg.register({ provider: "ollama", modelId: "m1", ttftMs: 300, accuracy: { en: 0.9 } });
  const router = new SmartModelRouter({ registry: reg, privacyMode: "local-only" });
  const pick = router.select({ task: "intent" });
  assert.ok(pick.routeMs < 5, `route overhead ${pick.routeMs} ms >= 5 ms`);
});
