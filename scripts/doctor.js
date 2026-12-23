#!/usr/bin/env node
"use strict";

/**
 * MJ Doctor — checks Node, OS, RAM, disk, Ollama, models, GPU, audio/STT/TTS,
 * and network availability with plain-language fixes.
 */

const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { findLocalStt } = require("../app/voice/stt-engine");

function safeExec(cmd, args, timeout = 3000) {
  try {
    return execFileSync(cmd, args, {
      encoding: "utf8",
      timeout,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

async function checkOllama(host = "http://127.0.0.1:11434") {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${host}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { running: false, models: [], error: `HTTP ${res.status}` };
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models.map((m) => m.name) : [];
    return { running: true, models };
  } catch {
    return { running: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function checkNetwork() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch("https://api.github.com", {
      method: "HEAD",
      signal: controller.signal,
    });
    return res.ok || res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function getDiskInfo(targetPath = process.cwd()) {
  try {
    if (typeof fs.statfsSync === "function") {
      const stat = fs.statfsSync(targetPath);
      const freeGb = (stat.bavail * stat.bsize) / 1024 ** 3;
      const totalGb = (stat.blocks * stat.bsize) / 1024 ** 3;
      return { freeGb: Number(freeGb.toFixed(1)), totalGb: Number(totalGb.toFixed(1)) };
    }
  } catch {
    // Fallback below.
  }
  return null;
}

async function runDoctor() {
  const checks = [];
  const add = (name, status, detail, fix = "") =>
    checks.push({ name, status, detail, fix });

  // Node
  const major = Number(process.versions.node.split(".")[0]);
  add(
    "Node.js",
    major >= 22 ? "ok" : "fail",
    `v${process.versions.node}`,
    major >= 22 ? "" : "Install Node.js 22.13+ from https://nodejs.org.",
  );

  // OS
  add(
    "OS",
    process.platform === "win32" ? "ok" : "warn",
    `${os.platform()} ${os.release()} (${os.arch()})`,
    process.platform === "win32"
      ? ""
      : "MJ targets Windows 11 first. macOS and Linux are currently untested.",
  );

  // RAM
  const totalRamGb = os.totalmem() / 1024 ** 3;
  const freeRamGb = os.freemem() / 1024 ** 3;
  add(
    "RAM",
    totalRamGb >= 8 ? "ok" : "warn",
    `${totalRamGb.toFixed(1)} GB total, ${freeRamGb.toFixed(1)} GB free`,
    totalRamGb >= 8 ? "" : "Use a small 1B-3B local model or close heavy apps.",
  );

  // Disk
  const disk = getDiskInfo();
  if (disk) {
    add(
      "Disk",
      disk.freeGb >= 10 ? "ok" : "warn",
      `${disk.freeGb} GB free of ${disk.totalGb} GB`,
      disk.freeGb >= 10 ? "" : "Free at least 10 GB for local voice and LLM models.",
    );
  } else {
    add("Disk", "warn", "Unable to inspect free disk space", "Check drive space manually.");
  }

  // GPU
  const gpuOut = safeExec("nvidia-smi", [
    "--query-gpu=name,memory.total",
    "--format=csv,noheader",
  ]);
  add(
    "GPU",
    gpuOut ? "ok" : "warn",
    gpuOut || "No NVIDIA GPU detected (CPU fallback will be used)",
    gpuOut ? "" : "CPU mode works with smaller quantized models (int8 / Q4).",
  );

  // Ollama & models
  const ollama = await checkOllama();
  add(
    "Ollama",
    ollama.running ? "ok" : "warn",
    ollama.running ? "Running at http://127.0.0.1:11434" : "Not reachable",
    ollama.running ? "" : "Start Ollama or install it from https://ollama.com.",
  );
  add(
    "Local models",
    ollama.models.length > 0 ? "ok" : "warn",
    ollama.models.length > 0
      ? ollama.models.join(", ")
      : "No Ollama models reported",
    ollama.models.length > 0
      ? ""
      : "Run `ollama pull qwen2.5:3b` (or a vision model) after starting Ollama.",
  );

  // Audio / STT / TTS
  const stt = findLocalStt();
  add(
    "STT (Local Whisper)",
    stt.found ? "ok" : "warn",
    stt.found
      ? `Found ${stt.engine} (${stt.source}): ${stt.binary}`
      : "Not found on PATH or local venvs",
    stt.found ? "" : stt.installCommand || "Install faster-whisper or whisper.cpp for offline STT.",
  );

  if (stt.found && stt.engine === "faster-whisper" && stt.binary) {
    const pyCheck = safeExec(
      stt.binary,
      [
        "-c",
        "import json, os, wave, numpy, faster_whisper, ctranslate2; dll=None; " +
          "cands=[os.path.join(os.environ.get('CUDA_PATH',''),'bin'), r'D:\\Ollama\\lib\\ollama\\cuda_v12', os.path.join(os.environ.get('LOCALAPPDATA',''),'Programs','Ollama','lib','ollama','cuda_v12')]; " +
          "dll=next((c for c in cands if c and os.path.isfile(os.path.join(c,'cublas64_12.dll'))), None); " +
          "print(json.dumps({'fw': faster_whisper.__version__, 'ct2': ctranslate2.__version__, 'cuda': ctranslate2.get_cuda_device_count(), 'cublas12': bool(dll), 'cublasDir': dll}))",
      ],
      5000,
    );
    let info = null;
    try { info = pyCheck ? JSON.parse(pyCheck) : null; } catch { info = null; }
    add(
      "STT Decode (PyAV-free)",
      info ? "ok" : "warn",
      info
        ? `wave+numpy PCM loader ready (fw ${info.fw}, ct2 ${info.ct2}, cuda=${info.cuda}, cublas12=${info.cublas12})`
        : "wave+numpy PCM loader check failed",
      info ? "" : "Ensure numpy and faster-whisper are installed in the STT venv.",
    );
  }

  const hasSapi = process.platform === "win32";
  const piperBin = safeExec(process.platform === "win32" ? "where" : "which", ["piper"]);
  add(
    "TTS",
    hasSapi || piperBin ? "ok" : "warn",
    piperBin
      ? `Piper found: ${piperBin.split(/\r?\n/)[0]}`
      : hasSapi
        ? "Windows SAPI available"
        : "No local TTS binary found",
    hasSapi || piperBin ? "" : "Install Piper TTS for offline speech output.",
  );

  add(
    "Microphone",
    "info",
    "Audio capture probe runs inside the Electron app (Voice -> Test Mic).",
    "Ensure Windows Settings -> Privacy -> Microphone allows desktop apps.",
  );

  // Native modules check (koffi & onnxruntime-node)
  for (const modName of ["koffi", "onnxruntime-node"]) {
    let ok = false;
    let detail = "";
    try {
      require(modName);
      ok = true;
      detail = "Loaded cleanly";
    } catch (err) {
      detail = `Load failed: ${err.message}`;
    }
    add(`Native: ${modName}`, ok ? "ok" : "warn", detail, ok ? "" : `Run npm rebuild ${modName} or check allowScripts.`);
  }

  // Network
  const online = await checkNetwork();
  add(
    "Network",
    online ? "ok" : "info",
    online ? "Internet reachable (optional for cloud models)" : "Offline (local-only mode works)",
    online ? "" : "Offline is fine; only optional cloud models/updates need internet.",
  );

  return checks;
}

function formatReport(checks) {
  const icons = { ok: "[OK]  ", warn: "[WARN]", fail: "[FAIL]", info: "[INFO]" };
  const lines = ["MJ Doctor — System & Local AI Check", "==================================="];
  for (const c of checks) {
    lines.push(`${icons[c.status] || "[INFO]"} ${c.name.padEnd(14)} ${c.detail}`);
    if (c.fix) lines.push(`       Fix: ${c.fix}`);
  }
  return lines.join("\n");
}

if (require.main === module) {
  const asJson = process.argv.includes("--json");
  runDoctor()
    .then((checks) => {
      if (asJson) {
        console.log(JSON.stringify({ generatedAt: new Date().toISOString(), checks }, null, 2));
      } else {
        console.log(formatReport(checks));
      }
      if (checks.some((c) => c.status === "fail")) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}

module.exports = { runDoctor, formatReport };
