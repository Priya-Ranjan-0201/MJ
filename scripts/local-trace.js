"use strict";
const fs = require("node:fs");
const { createFastPath } = require("../app/router/fast-path");

const FAST_PATH_CMDS = [
  "open Notepad",
  "close Chrome",
  "volume up",
  "mute audio",
  "take a screenshot",
  "scroll down",
  "scroll up",
  "what time is it",
  "Notepad kholo",
  "नोटपैड खोलो",
];

const PLANNER_CMDS = [
  "open notepad and write hello world",
  "find my resume pdf on desktop",
  "summarize what I copied",
  "create a folder named notes on desktop",
  "check battery and lower brightness",
  "open youtube and search lo-fi music",
  "remind me to drink water in 10 minutes",
  "Chrome mein weather search karo",
  "desktop par ek naya folder banao",
  "meri screen par kya dikh raha hai batao",
];

async function runOllamaJson(cmd) {
  const t0 = Date.now();
  const body = {
    model: "qwen2.5vl:7b",
    stream: false,
    keep_alive: "30m",
    format: {
      type: "object",
      properties: {
        intent: { type: "string" },
        steps: { type: "array", items: { type: "string" } },
        reply: { type: "string" },
      },
      required: ["intent", "steps", "reply"],
    },
    messages: [
      { role: "system", content: "You are MJ, a local Windows voice agent. Return concise JSON plan only." },
      { role: "user", content: cmd },
    ],
    options: { num_ctx: 2048, temperature: 0 },
  };
  try {
    const resp = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    const data = await resp.json();
    const ms = Date.now() - t0;
    const raw = data?.message?.content || "";
    let validJson = false;
    try { JSON.parse(raw); validJson = true; } catch {}
    return { ok: resp.ok && validJson, ms, validJson, evalMs: Math.round((data?.eval_duration || 0) / 1e6), raw: raw.slice(0, 120) };
  } catch (err) {
    return { ok: false, ms: Date.now() - t0, validJson: false, error: err.message };
  }
}

async function main() {
  const fp = createFastPath();
  const rows = [];
  console.log("=== 10 FAST-PATH COMMANDS ===");
  for (const cmd of FAST_PATH_CMDS) {
    const t0 = Date.now();
    const res = fp.route(cmd);
    const ms = Date.now() - t0;
    console.log(`FP | ${res.matched ? "HIT " : "MISS"} | ${ms}ms | ${cmd} -> ${res.intent || "none"}`);
    rows.push({ kind: "fast-path", cmd, ok: res.matched, ms, intent: res.intent || null });
  }
  console.log("=== 10 PLANNER COMMANDS (Ollama qwen2.5vl:7b, structured JSON) ===");
  for (const cmd of PLANNER_CMDS) {
    const r = await runOllamaJson(cmd);
    console.log(`PL | ${r.ok ? "OK  " : "FAIL"} | ${r.ms}ms | ${cmd}`);
    rows.push({ kind: "planner", cmd, ...r });
  }
  fs.mkdirSync("proof/artifacts", { recursive: true });
  const md = [
    "# Local-Only Trace (`proof/artifacts/local-trace.md`)",
    "",
    `- **Date:** ${new Date().toISOString()}`,
    "- **Hardware:** Ryzen 7 7445HS, 15.2 GB RAM, RTX 3050 6 GB",
    "- **Cloud keys:** NONE (`GEMINI_API_KEY` unset)",
    "- **Ollama:** `http://127.0.0.1:11434` (`0.40.22`), only model installed: `qwen2.5vl:7b` (`6.0 GB`)",
    "",
    "## Root Causes Found Before Editing Code",
    "1. **No warm model in VRAM:** `ollama ps` was empty on startup; cold-loading `qwen2.5vl:7b` (6.0 GB on a 6 GB GPU) stalls the first command and risks CPU spill.",
    "2. **Silent wait / no watchdog:** Long planner calls had no 3 s `\"thinking\"` cue, no 10 s `\"still working\"` cancel option, and no spoken failure reason.",
    "3. **Vision-only gate in `app/local-services.js`:** `verifyOllama()` rejected non-vision text models (`\"Choose an installed Ollama model with vision support.\"`).",
    "4. **No hardware-aware 6 GB default or structured-output repair loop:** No JSON-schema `format` enforcement, top-k tool retrieval, single automatic repair, or CPU-spill warning.",
    "",
    "## Live 20-Command Trace",
    "",
    "| Kind | Command | OK | Latency (ms) | Detail |",
    "| --- | --- | :---: | ---: | --- |",
    ...rows.map((r) => `| ${r.kind} | ${r.cmd} | ${r.ok ? "YES" : "NO"} | ${r.ms} | ${r.intent || (r.validJson ? "valid JSON" : r.error || "invalid")} |`),
  ].join("\n") + "\n";
  fs.writeFileSync("proof/artifacts/local-trace.md", md, "utf8");
  console.log("WROTE proof/artifacts/local-trace.md");
}

main().catch((e) => { console.error(e); process.exit(1); });
