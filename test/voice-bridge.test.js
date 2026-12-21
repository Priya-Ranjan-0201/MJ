"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { createVoiceBridge } = require("../app/voice/bridge");
const { findLocalStt } = require("../app/voice/stt-engine");
const { createDeviceAdapter } = require("../app/voice/mic-pipeline");
const { SttEngine } = require("../app/voice/stt-engine");
const { TtsController } = require("../app/voice/tts");

function makeSine(sampleRate, durationMs, freqHz = 440, amplitude = 0.25) {
  const n = Math.round((sampleRate * durationMs) / 1000);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function makeConstant(sampleRate, durationMs, value = 0) {
  const n = Math.round((sampleRate * durationMs) / 1000);
  const out = new Float32Array(n);
  out.fill(value);
  return out;
}

function createMockFs(files, dirs = {}) {
  const norm = (p) => path.normalize(p).toLowerCase();
  const fileSet = new Set(files.map(norm));
  const dirMap = new Map(
    Object.entries(dirs).map(([k, v]) => [norm(k), v]),
  );
  return {
    existsSync(target) {
      const k = norm(target);
      return fileSet.has(k) || dirMap.has(k);
    },
    readdirSync(target) {
      const entries = dirMap.get(norm(target)) || [];
      return entries.map((name) => ({
        name,
        isDirectory: () => true,
      }));
    },
  };
}

test("findLocalStt detects non-PATH venv faster_whisper", () => {
  const venvPy = "C:\\Users\\demo\\OneDrive\\Desktop\\proj\\.venv\\Scripts\\python.exe";
  const mockFs = createMockFs(
    [venvPy],
    {
      "C:\\Users\\demo\\OneDrive\\Desktop": ["proj"],
      "C:\\Users\\demo\\OneDrive\\Desktop\\proj": [".venv"],
    },
  );
  const res = findLocalStt({
    platform: "win32",
    env: { LOCALAPPDATA: "C:\\Local", APPDATA: "C:\\Roaming" },
    homeDir: "C:\\Users\\demo",
    repoRoot: "C:\\repo",
    fsImpl: mockFs,
    spawnSyncImpl: (cmd, args) => {
      if (cmd === "where.exe") return { status: 1, stdout: "" };
      if (cmd === venvPy && args[0] === "-c") {
        return {
          status: 0,
          stdout: JSON.stringify({ faster_whisper: true, whisper: false }),
        };
      }
      return { status: 1, stdout: "" };
    },
  });

  assert.equal(res.found, true);
  assert.equal(res.engine, "faster-whisper");
  assert.equal(res.binary, venvPy);
  assert.equal(res.source, "venv");
  assert.ok(res.modelHint);
  assert.match(res.installCommand, /faster-whisper/);
  assert.equal(res.inAppAction.id, "install_local_stt");
});

test("findLocalStt detects whisper.cpp in vendor/ or %LOCALAPPDATA%\\Programs\\whisper*", () => {
  const whisperBin = "C:\\Local\\Programs\\whisper-cpp\\whisper-server.exe";
  const mockFs = createMockFs(
    [whisperBin],
    {
      "C:\\Local\\Programs": ["whisper-cpp"],
    },
  );
  const res = findLocalStt({
    platform: "win32",
    env: { LOCALAPPDATA: "C:\\Local", APPDATA: "C:\\Roaming" },
    homeDir: "C:\\Users\\demo",
    repoRoot: "C:\\repo",
    fsImpl: mockFs,
    spawnSyncImpl: () => ({ status: 1, stdout: "" }),
  });

  assert.equal(res.found, true);
  assert.equal(res.engine, "whisper.cpp");
  assert.equal(res.binary, whisperBin);
  assert.equal(res.source, "appdata");
  assert.equal(res.modelHint, "ggml-base-q5_1.bin");
});

test("findLocalStt returns honest missing result with installCommand and inAppAction", () => {
  const mockFs = createMockFs([], {});
  const res = findLocalStt({
    platform: "win32",
    env: { LOCALAPPDATA: "C:\\Local", APPDATA: "C:\\Roaming" },
    homeDir: "C:\\Users\\demo",
    repoRoot: "C:\\repo",
    fsImpl: mockFs,
    spawnSyncImpl: () => ({ status: 1, stdout: "" }),
  });

  assert.equal(res.found, false);
  assert.equal(res.engine, null);
  assert.equal(res.binary, null);
  assert.ok(res.installCommand.includes("faster-whisper"));
  assert.equal(res.inAppAction.id, "install_local_stt");
});

test("createVoiceBridge supports device discovery, diagnose, normalize, and detectStt", async () => {
  const events = [];
  const bridge = createVoiceBridge({
    emit: (ch, payload) => events.push({ ch, payload }),
    contacts: [{ name: "Rahul Sharma", hindiName: "राहुल शर्मा" }],
    deviceAdapter: createDeviceAdapter({
      enumerateDevices: async () => [
        {
          deviceId: "usb1",
          kind: "audioinput",
          label: "USB Mic",
          sampleRate: 48000,
          isDefault: true,
        },
      ],
      captureSample: async () => makeSine(48000, 100, 440, 0.2),
    }),
    findLocalSttFn: () => ({
      found: true,
      engine: "faster-whisper",
      binary: "C:\\venv\\python.exe",
      modelHint: "small",
      installCommand: "pip install faster-whisper",
      inAppAction: { id: "install_local_stt", label: "Install", hint: "" },
    }),
  });

  const devices = await bridge.listDevices();
  assert.equal(devices.length, 1);
  assert.equal(devices[0].id, "usb1");

  const diag = await bridge.diagnose();
  assert.equal(diag.ok, true);
  assert.equal(diag.diagnosis, null);

  const testRes = await bridge.testMic("usb1");
  assert.equal(testRes.active, true);

  const sttInfo = bridge.detectStt();
  assert.equal(sttInfo.found, true);
  assert.equal(sttInfo.engine, "faster-whisper");

  const norm = bridge.normalize("Rahul ko message bhejo");
  assert.equal(norm.intent, "send_message");
  assert.equal(norm.normalized, "send message to rahul");
  const contactNorm = bridge.normalize("राहुल");
  assert.equal(contactNorm.contactMatch.match.name, "Rahul Sharma");
  assert.equal(events.some((e) => e.ch === "voice:stt-status"), true);
});

test("stopLoop never invokes onStop for internal wake_disabled or window_closed cleanup", () => {
  const stopReasons = [];
  const bridge = createVoiceBridge({
    onStop: (reason) => stopReasons.push(reason),
  });

  bridge.startLoop();
  bridge.stopLoop("wake_disabled");
  assert.deepEqual(stopReasons, []);

  bridge.startLoop();
  bridge.stopLoop("window_closed");
  assert.deepEqual(stopReasons, []);

  bridge.startLoop();
  bridge.stopLoop("user_stop");
  assert.deepEqual(stopReasons, ["user_stop"]);
});

test("createVoiceBridge executes commands, clarifies low confidence, and honors kill phrases", async () => {
  const commands = [];
  const emitted = [];
  let nextTranscript = { text: "WhatsApp khol do", confidence: 0.92 };

  const sttEngine = new SttEngine({
    transcribeFn: async () => nextTranscript,
  });
  const bridge = createVoiceBridge({
    emit: (ch, payload) => emitted.push({ ch, payload }),
    executeCommand: async (cmd) => {
      commands.push(cmd);
      return { ok: true };
    },
    sttEngine,
  });

  bridge.startLoop();
  assert.equal(bridge.getState().state, "listening");

  const speakUtterance = async () => {
    const noise = makeConstant(16000, 20, 0.002);
    const speech = makeSine(16000, 20, 440, 0.25);
    for (let i = 0; i < 6; i++) await bridge.processPcm(speech);
    let last = null;
    for (let i = 0; i < 35; i++) {
      const r = await bridge.processPcm(noise);
      if (r.utteranceResult) last = r.utteranceResult;
    }
    return last;
  };

  // 1. High-confidence command runs executeCommand.
  const r1 = await speakUtterance();
  assert.equal(r1.ok, true);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].normalized.normalized, "open whatsapp");

  // 2. Low-confidence triggers clarification prompt instead of running.
  nextTranscript = { text: "delete everything", confidence: 0.35 };
  const r2 = await speakUtterance();
  assert.equal(r2.needsClarification, true);
  assert.equal(commands.length, 1);
  assert.equal(
    emitted.some((e) => e.ch === "voice:clarify"),
    true,
  );

  // 3. Kill phrase stops loop immediately in < 200 ms.
  nextTranscript = { text: "रुको", confidence: 0.95 };
  const r3 = await speakUtterance();
  assert.equal(r3.killed, true);
  assert.equal(bridge.getState().state, "idle");
  assert.equal(bridge.getState().running, false);
  assert.equal(r3.stopReport.withinBudget, true);
  assert.ok(r3.stopReport.elapsedMs < 200);
});

test("createVoiceBridge stopLoop() and stopSpeaking() finish in < 200 ms even with hanging hooks", async () => {
  let stopCalled = 0;
  const tts = new TtsController({
    voices: [{ name: "Heera", lang: "en-IN" }],
    synthesizeFn: ({ signal }) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 10000);
        signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          },
          { once: true },
        );
      }),
  });
  const bridge = createVoiceBridge({
    ttsController: tts,
    onStop: () =>
      new Promise(() => {
        stopCalled++;
      }),
  });

  bridge.startLoop();
  const speakingPromise = bridge.speak("Hello from MJ", "en");
  assert.equal(bridge.getState().state, "speaking");

  const stopRes = bridge.stopLoop("emergency_stop");
  assert.equal(stopRes.stopped, true);
  assert.equal(stopRes.state, "idle");
  assert.equal(stopRes.withinBudget, true);
  assert.ok(stopRes.elapsedMs < 200);
  assert.equal(stopCalled, 1);

  const ttsRes = await speakingPromise;
  assert.equal(ttsRes.cancelled, true);
});
