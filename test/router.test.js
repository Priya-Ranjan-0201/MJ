const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { OllamaClient, friendlyOllamaError } = require("../app/router/ollama");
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

function startMockOllama(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, host: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test("fake Ollama HTTP server verifies all 4 states, streaming chat, pull progress/cancel, and errors", async (t) => {
  // 1. running_with_models + streaming + keep_alive + vision + pull progress
  const { server, host } = await startMockOllama((req, res) => {
    if (req.url === "/api/version") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ version: "0.40.22" }));
    }
    if (req.url === "/api/tags") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          models: [
            { name: "qwen2.5vl:7b", size: 6_000_000_000, details: { family: "qwen25vl" } },
          ],
        }),
      );
    }
    if (req.url === "/api/ps") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ models: [{ name: "qwen2.5vl:7b" }] }));
    }
    if (req.url === "/api/show") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ capabilities: ["vision", "tools"], details: { family: "qwen25vl" } }));
    }
    if (req.url === "/api/chat") {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = JSON.parse(raw || "{}");
        if (body.model === "missing:9b") {
          res.writeHead(404, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "model 'missing:9b' not found" }));
        }
        if (body.model === "oom:70b") {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "model requires more system memory (40 GB)" }));
        }
        if (body.stream) {
          res.writeHead(200, { "Content-Type": "application/x-ndjson" });
          res.write(JSON.stringify({ message: { content: "O" }, done: false }) + "\n");
          res.write(JSON.stringify({ message: { content: "K" }, done: true, eval_count: 2 }) + "\n");
          return res.end();
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ message: { content: "OK" }, done: true }));
      });
      return;
    }
    if (req.url === "/api/pull") {
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.write(JSON.stringify({ status: "pulling manifest", total: 100, completed: 25 }) + "\n");
      res.write(JSON.stringify({ status: "downloading", total: 100, completed: 100 }) + "\n");
      res.end(JSON.stringify({ status: "success" }) + "\n");
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => server.close());

  const client = new OllamaClient({ host, timeoutMs: 5000 });
  const detailed = await client.checkDetailedStatus();
  assert.equal(detailed.state, "running_with_models");
  assert.equal(detailed.version, "0.40.22");
  assert.equal(detailed.models[0].supportsVision, true);
  assert.equal(detailed.models[0].loaded, true);

  // Streaming test + TTFT
  const tc = await client.testConnection("qwen2.5vl:7b");
  assert.equal(tc.ok, true);
  assert.equal(tc.reply, "OK");
  assert.ok(typeof tc.ttftMs === "number" && tc.ttftMs >= 0);

  // Model not found & out of memory errors
  await assert.rejects(() => client.chat("missing:9b", []), (err) => err.code === "model_not_found");
  await assert.rejects(() => client.chat("oom:70b", []), (err) => err.code === "out_of_memory");

  // Pull progress
  const seen = [];
  const pullRes = await client.pullModel("qwen2.5:3b", { onProgress: (p) => seen.push(p.percent) });
  assert.equal(pullRes.ok, true);
  assert.deepEqual(seen, [25, 100, null]);

  // 2. running_no_models
  const emptySrv = await startMockOllama((req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(req.url === "/api/version" ? { version: "0.40.22" } : { models: [] }));
  });
  t.after(() => emptySrv.server.close());
  const emptyStatus = await new OllamaClient({ host: emptySrv.host }).checkDetailedStatus();
  assert.equal(emptyStatus.state, "running_no_models");

  // 3. bad_response
  const badSrv = await startMockOllama((_, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html>not ollama</html>");
  });
  t.after(() => badSrv.server.close());
  const badStatus = await new OllamaClient({ host: badSrv.host }).checkDetailedStatus();
  assert.equal(badStatus.running, false);
  assert.equal(badStatus.errorCode, "bad_response");

  // 4. not_installed vs installed_not_running
  const deadClient = new OllamaClient({ host: "http://127.0.0.1:1" });
  const notInstalled = await deadClient.checkDetailedStatus({ detectInstall: () => ({ installed: false, path: null }) });
  assert.equal(notInstalled.state, "not_installed");
  const notRunning = await deadClient.checkDetailedStatus({ detectInstall: () => ({ installed: true, path: "D:\\Ollama\\ollama.exe" }) });
  assert.equal(notRunning.state, "installed_not_running");

  // 5. friendly errors: port_in_use, timeout, remote_blocked
  assert.equal(friendlyOllamaError(Object.assign(new Error("listen EADDRINUSE"), { code: "EADDRINUSE" })).code, "port_in_use");
  assert.equal(friendlyOllamaError(Object.assign(new Error("aborted"), { name: "TimeoutError" })).code, "timeout");
  assert.equal(friendlyOllamaError(new Error("Remote Ollama host blocked")).code, "remote_blocked");
});
