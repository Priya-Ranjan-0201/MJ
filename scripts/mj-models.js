/**
 * MJ Ollama live diagnostic check:
 *   node scripts/mj-models.js check [--host http://localhost:11434] [--model <name>]
 *
 * Prints a Markdown PASS / FAIL / SKIP table covering:
 *   1. Server reachable & version
 *   2. Models listed
 *   3. Single chat request works
 *   4. Streaming chat & TTFT works
 *   5. Vision works (if a vision model is installed)
 *   6. keep_alive loads model into memory (/api/ps)
 *   7. local-only privacy mode blocks cloud calls
 *   8. Fallback skips a failing model and succeeds
 */
"use strict";

const os = require("node:os");
const { OllamaClient, DEFAULT_HOST } = require("../app/router/ollama");
const { ModelRegistry } = require("../app/router/registry");
const { SmartModelRouter } = require("../app/router/router");

// Valid 64x64 solid caramel (#C05800) PNG (>=28x28 required by Qwen2.5-VL).
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeElEQVR4nO3PQQkAMAzAwMqc3EmriD2OQSACLnPPfJ0XNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWvDYAu8sgQA1oVXaAAAAAElFTkSuQmCC";

function parseArg(name, fallback = "") {
  const idx = process.argv.indexOf(name);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

function row(check, status, detail) {
  return `| ${check} | ${status} | ${String(detail).replace(/\|/g, "/")} |`;
}

async function main() {
  const host = parseArg("--host", process.env.OLLAMA_HOST || DEFAULT_HOST);
  const requestedModel = parseArg("--model", "");
  const client = new OllamaClient({ host, timeoutMs: 60_000, keepAlive: "5m" });
  const rows = [];

  console.log("# MJ Ollama Live Check");
  console.log("");
  console.log(`- Date: ${new Date().toISOString()}`);
  console.log(`- Host: \`${client.host}\``);
  console.log(`- OS: ${os.type()} ${os.release()} (${os.arch()})`);
  console.log(`- RAM: ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`);
  console.log(`- CPUs: ${os.cpus().length} × ${os.cpus()[0]?.model || "unknown"}`);
  console.log("");
  console.log("| Check | Status | Details |");
  console.log("|---|---|---|");

  const status = await client.checkDetailedStatus();
  if (!status.running) {
    rows.push(row("1. Server reachable", "FAIL", `${status.state}: ${status.nextStep}`));
    rows.push(row("2. Models listed", "SKIP", "Server not running"));
    rows.push(row("3. Chat works", "SKIP", "Server not running"));
    rows.push(row("4. Streaming works", "SKIP", "Server not running"));
    rows.push(row("5. Vision works", "SKIP", "Server not running"));
    rows.push(row("6. keep_alive works", "SKIP", "Server not running"));
    for (const r of rows) console.log(r);
    process.exitCode = 1;
    return;
  }

  rows.push(row("1. Server reachable", "PASS", `Ollama v${status.version || "unknown"} (${status.state})`));

  if (!status.models.length) {
    rows.push(row("2. Models listed", "FAIL", "0 models installed — run `ollama pull qwen2.5:3b`"));
    rows.push(row("3. Chat works", "SKIP", "No installed models"));
    rows.push(row("4. Streaming works", "SKIP", "No installed models"));
    rows.push(row("5. Vision works", "SKIP", "No installed models"));
    rows.push(row("6. keep_alive works", "SKIP", "No installed models"));
  } else {
    const summary = status.models
      .map((m) => `${m.name} (${m.sizeGB} GB, ${m.supportsVision ? "vision" : "text"}, family=${m.family})`)
      .join("; ");
    rows.push(row("2. Models listed", "PASS", summary));

    const chatModel =
      requestedModel ||
      status.models.find((m) => !m.supportsVision)?.name ||
      status.models[0].name;
    const visionModel = status.models.find((m) => m.supportsVision)?.name || "";

    // 3. Single non-streaming chat
    try {
      const t0 = performance.now();
      const res = await client.chat(
        chatModel,
        [{ role: "user", content: "Reply with exactly: OK" }],
        { stream: false, options: { num_predict: 12, temperature: 0 } },
      );
      const ms = Math.round(performance.now() - t0);
      const reply = String(res?.message?.content || "").trim().replace(/\s+/g, " ").slice(0, 60);
      rows.push(row("3. Chat works", reply ? "PASS" : "FAIL", `\`${chatModel}\` in ${ms} ms → "${reply}"`));
    } catch (err) {
      rows.push(row("3. Chat works", "FAIL", err.message));
    }

    // 4. Streaming chat & TTFT
    try {
      let chunks = 0;
      const res = await client.chatStream(
        chatModel,
        [{ role: "user", content: "Count: 1, 2, 3" }],
        {
          options: { num_predict: 20, temperature: 0 },
          onToken: () => chunks++,
        },
      );
      rows.push(
        row(
          "4. Streaming works",
          chunks > 0 ? "PASS" : "FAIL",
          `\`${chatModel}\` TTFT=${res.ttftMs} ms, total=${res.totalMs} ms, chunks=${chunks}`,
        ),
      );
    } catch (err) {
      rows.push(row("4. Streaming works", "FAIL", err.message));
    }

    // 5. Vision check
    if (!visionModel) {
      rows.push(row("5. Vision works", "SKIP", "No vision model installed"));
    } else {
      try {
        const res = await client.chatStream(
          visionModel,
          [
            {
              role: "user",
              content: "What single dominant color is this image? Reply in 1-3 words.",
              images: [TINY_PNG_BASE64],
            },
          ],
          { options: { num_predict: 16, temperature: 0 } },
        );
        const reply = res.text.trim().replace(/\s+/g, " ").slice(0, 50);
        rows.push(
          row(
            "5. Vision works",
            reply ? "PASS" : "FAIL",
            `\`${visionModel}\` TTFT=${res.ttftMs} ms → "${reply}"`,
          ),
        );
      } catch (err) {
        rows.push(row("5. Vision works", "FAIL", err.message));
      }
    }

    // 6. keep_alive check (/api/ps)
    try {
      const warmed = await client.warm(chatModel);
      const loaded = await client.listLoaded();
      const hit = loaded.find((m) => String(m.name || m.model || "") === chatModel);
      rows.push(
        row(
          "6. keep_alive works",
          warmed && hit ? "PASS" : "FAIL",
          hit
            ? `\`${chatModel}\` loaded in memory (expires_at=${hit.expires_at || "active"})`
            : `warm=${warmed}, loaded=${loaded.length}`,
        ),
      );
    } catch (err) {
      rows.push(row("6. keep_alive works", "FAIL", err.message));
    }
  }

  // 7. local-only privacy mode blocks cloud calls
  {
    const reg = new ModelRegistry();
    reg.register({ provider: "ollama", modelId: "local:fast", ttftMs: 500, accuracy: { en: 0.85 } });
    reg.register({ provider: "gemini", modelId: "cloud:fast", ttftMs: 120, accuracy: { en: 0.99 } });
    const router = new SmartModelRouter({
      registry: reg,
      privacyMode: "local-only",
      freeMemBytesFn: () => 16 * 1024 ** 3,
    });
    let cloudTouched = false;
    await router.runWithFallback({ task: "intent", language: "en" }, async (m) => {
      if (m.privacy !== "local") cloudTouched = true;
      return "ok";
    });
    rows.push(
      row(
        "7. local-only blocks cloud",
        !cloudTouched ? "PASS" : "FAIL",
        cloudTouched ? "Cloud provider was called!" : "0 cloud calls in local-only mode",
      ),
    );
  }

  // 8. Fallback skips failing model and succeeds
  {
    const reg = new ModelRegistry();
    reg.register({ provider: "ollama", modelId: "primary:broken", ttftMs: 100, accuracy: { en: 0.95 } });
    reg.register({ provider: "ollama", modelId: "backup:ok", ttftMs: 600, accuracy: { en: 0.85 } });
    const router = new SmartModelRouter({
      registry: reg,
      privacyMode: "local-only",
      freeMemBytesFn: () => 16 * 1024 ** 3,
    });
    const out = await router.runWithFallback({ task: "intent", language: "en" }, async (m) => {
      if (m.modelId === "primary:broken") throw new Error("simulated failure");
      return "recovered";
    });
    rows.push(
      row(
        "8. Fallback works",
        out.output === "recovered" && out.fallbackErrors?.length === 1 ? "PASS" : "FAIL",
        `Recovered via \`${out.model?.key}\` after 1 failure`,
      ),
    );
  }

  for (const r of rows) console.log(r);
  const failed = rows.some((r) => r.includes("| FAIL |"));
  console.log("");
  console.log(failed ? "Result: ONE OR MORE CHECKS FAILED" : "Result: ALL APPLICABLE CHECKS PASSED");
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error("mj-models check error:", err.message);
  process.exitCode = 1;
});
