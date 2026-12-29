"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  ALLOWED_STOP_REASONS,
  VALID_VOICE_MODES,
  createVoiceBridge,
} = require("../app/voice/bridge");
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
  const norm = (p) => path.win32.normalize(p).toLowerCase();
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
    mode: "push_to_talk",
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

test("Phase B5: active voice session blocks unauthorized stop reasons", () => {
  const stopReasons = [];
  const emitted = [];
  const bridge = createVoiceBridge({
    mode: "push_to_talk",
    emit: (ch, payload) => emitted.push({ ch, payload }),
    onStop: (reason) => stopReasons.push(reason),
  });

  assert.ok(ALLOWED_STOP_REASONS.has("user_stop"));
  assert.ok(ALLOWED_STOP_REASONS.has("timeout"));
  assert.ok(ALLOWED_STOP_REASONS.has("wake_disabled"));
  assert.ok(ALLOWED_STOP_REASONS.has("kill_phrase"));

  bridge.startLoop();
  for (const stray of ["blur", "render_tick", "panel_switch", "unexpected_cleanup"]) {
    const res = bridge.stopLoop(stray);
    assert.equal(res.stopped, false, `stray reason ${stray} must not stop active session`);
    assert.equal(res.blocked, true);
    assert.equal(bridge.getState().running, true);
    assert.equal(bridge.getState().state, "listening");
  }
  assert.deepEqual(stopReasons, []);
  assert.equal(emitted.filter((e) => e.ch === "voice:stop-blocked").length, 4);

  const okStop = bridge.stopLoop("timeout");
  assert.equal(okStop.stopped, true);
  assert.equal(bridge.getState().running, false);
  assert.deepEqual(stopReasons, ["timeout"]);
});

test("Phase B1/B4/B6: debug trace, never-drop outcomes, and continuous 8 s mode", async () => {
  const emitted = [];
  let modeReply = { matched: false };
  let nextTranscript = { text: "", confidence: 0 };

  const tts = new TtsController({
    voices: [{ name: "Heera", lang: "en-IN" }],
    synthesizeFn: async () => {},
  });
  const bridge = createVoiceBridge({
    mode: "push_to_talk",
    emit: (ch, payload) => emitted.push({ ch, payload }),
    executeCommand: async () => modeReply,
    sttEngine: new SttEngine({ transcribeFn: async () => nextTranscript }),
    ttsController: tts,
  });

  assert.ok(VALID_VOICE_MODES.includes("continuous"));
  assert.equal(bridge.setMode("invalid_mode").ok, false);
  assert.equal(bridge.setMode("continuous").ok, true);
  bridge.startLoop();

  const say = async () => {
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

  // B4: empty transcript -> heard_nothing outcome
  const emptyRes = await say();
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.outcome.kind, "heard_nothing");
  assert.equal(emptyRes.outcome.retryable, true);
  assert.ok(emptyRes.outcome.spokenReply.length > 0);

  // B4: unmatched command -> did_not_understand outcome
  nextTranscript = { text: "launch quantum toaster", confidence: 0.91 };
  modeReply = { matched: false };
  const unmatchedRes = await say();
  assert.equal(unmatchedRes.ok, false);
  assert.equal(unmatchedRes.outcome.kind, "did_not_understand");

  // B4: failed command -> action_failed outcome
  nextTranscript = { text: "open chrome", confidence: 0.94 };
  modeReply = { ok: false, error: "app_not_found" };
  const failRes = await say();
  assert.equal(failRes.ok, false);
  assert.equal(failRes.outcome.kind, "action_failed");

  // B6: continuous mode stays open 8 s after TTS reply
  await bridge.speak("Done.", "en");
  const m = bridge.getMode();
  assert.equal(m.mode, "continuous");
  assert.equal(m.inContinuousWindow, true);
  assert.ok(m.continuousUntil >= Date.now() + 6000);

  // B1: structured timestamped debug trace captures stages
  const trace = bridge.getDebugTrace();
  const stages = new Set(trace.map((e) => e.stage));
  assert.ok(stages.has("mic"));
  assert.ok(stages.has("vad_start"));
  assert.ok(stages.has("vad_end"));
  assert.ok(stages.has("stt"));
  assert.ok(stages.has("outcome"));
  assert.equal(bridge.clearDebugTrace().cleared, true);
  assert.equal(bridge.getDebugTrace().length, 0);
});

test("G1: Voice ID is off by default, activates with setVoiceIdEnabled(true), bypasses stop/ruko, honors guest mode, and forgets", async () => {
  const emitted = [];
  const commands = [];
  let nextTranscript = { text: "open notepad", confidence: 0.95 };
  let isOwner = false;

  const mockVoiceId = {
    enabled: false,
    experimental: true,
    enrolled: true,
    guestMode: false,
    threshold: 0.78,
    needsReenroll: false,
    backend: "acoustic-proxy-fallback",
    getStatus() {
      return {
        enabled: this.enabled,
        experimental: this.experimental,
        enrolled: this.enrolled,
        guestMode: this.guestMode,
        threshold: this.threshold,
        needsReenroll: this.needsReenroll,
        backend: this.backend,
      };
    },
    setEnabled(on) {
      this.enabled = Boolean(on);
      return this.enabled;
    },
    setThreshold(v) {
      this.threshold = Math.min(0.95, Math.max(0.5, v));
      return { threshold: this.threshold };
    },
    setGuestMode(on) {
      this.guestMode = Boolean(on);
      return { guestMode: this.guestMode };
    },
    forget() {
      this.enrolled = false;
      this.needsReenroll = false;
      return { enrolled: false };
    },
    async enroll(samples) {
      this.enrolled = true;
      return { ok: true, sampleCount: samples.length };
    },
    verify(_audio, { transcript } = {}) {
      if (!this.enabled) {
        return { allowed: true, reason: "disabled", score: null };
      }
      if (!this.enrolled || this.guestMode) {
        return { allowed: true, reason: this.guestMode ? "guest_mode" : "not_enrolled", score: null };
      }
      if (/^(stop|ruko|रुको)$/i.test(String(transcript || "").trim())) {
        return { allowed: true, reason: "kill_phrase_bypass", score: null };
      }
      return isOwner
        ? { allowed: true, reason: "owner_match", score: 0.91 }
        : { allowed: false, reason: "ignored: not owner", score: 0.42 };
    },
  };

  const bridge = createVoiceBridge({
    mode: "push_to_talk",
    voiceId: mockVoiceId,
    emit: (ch, payload) => emitted.push({ ch, payload }),
    executeCommand: async (cmd) => {
      commands.push(cmd);
      return { ok: true };
    },
    sttEngine: new SttEngine({ transcribeFn: async () => nextTranscript }),
  });

  const say = async () => {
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

  bridge.startLoop();

  // 0. Disabled by default: non-owner utterance passes through.
  assert.equal(bridge.getVoiceIdStatus().enabled, false);
  assert.equal(bridge.getVoiceIdStatus().experimental, true);
  isOwner = false;
  const disabledRes = await say();
  assert.equal(disabledRes.ok, true);
  assert.equal(commands.length, 1);

  // 1. Enable Voice ID -> non-owner utterance rejected with "ignored: not owner" and logged.
  assert.equal(bridge.setVoiceIdEnabled(true).enabled, true);
  const rejected = await say();
  assert.equal(rejected.ok, false);
  assert.equal(rejected.ignored, true);
  assert.equal(rejected.reason, "ignored: not owner");
  assert.equal(rejected.score, 0.42);
  assert.equal(commands.length, 1);
  assert.equal(emitted.some((e) => e.ch === "voice:ignored"), true);
  assert.equal(
    bridge.getDebugTrace().some((e) => e.msg === "ignored: not owner"),
    true,
  );

  // 2. Guest mode allows non-owner utterance for this session.
  bridge.setVoiceIdGuestMode(true);
  assert.equal(bridge.getVoiceIdStatus().guestMode, true);
  const guestRes = await say();
  assert.equal(guestRes.ok, true);
  assert.equal(commands.length, 2);
  bridge.setVoiceIdGuestMode(false);

  // 3. Kill phrases "stop" and "ruko" always bypass Voice ID from non-owner voice.
  for (const phrase of ["stop", "ruko"]) {
    nextTranscript = { text: phrase, confidence: 0.96 };
    isOwner = false;
    bridge.startLoop();
    const killRes = await say();
    assert.equal(killRes.killed, true, `kill phrase "${phrase}" must bypass Voice ID`);
    assert.equal(bridge.getState().running, false);
  }

  // 4. forgetVoiceId resets enrolled status.
  assert.equal(bridge.setVoiceIdThreshold(0.85).threshold, 0.85);
  assert.equal(bridge.getVoiceIdStatus().enrolled, true);
  bridge.forgetVoiceId();
  assert.equal(bridge.getVoiceIdStatus().enrolled, false);
});

test("G3: fast path routes safe commands, blocks irreversible actions, and escalates unmatched to planner", () => {
  const emitted = [];
  const bridge = createVoiceBridge({
    mode: "push_to_talk",
    emit: (ch, payload) => emitted.push({ ch, payload }),
  });

  // (a) Safe command hits fast_path and emits voice:debug with latency ms.
  const safeRes = bridge.routeWithFastPath("what time is it");
  assert.equal(safeRes.route, "fast_path");
  assert.equal(safeRes.requiresConfirm, false);
  assert.equal(typeof safeRes.ms, "number");
  assert.equal(safeRes.fastPath.safeFastPath, true);
  const safeDbg = bridge.getDebugTrace().find((e) => e.stage === "fast_path");
  assert.ok(safeDbg);
  assert.equal(safeDbg.meta.route, "fast_path");
  assert.equal(typeof safeDbg.meta.ms, "number");

  // (b) Irreversible commands (delete / shutdown) are blocked with route: safety_gate.
  for (const cmd of ["delete all files", "shutdown pc"]) {
    const blocked = bridge.routeWithFastPath(cmd);
    assert.equal(blocked.route, "safety_gate", `expected safety_gate for "${cmd}"`);
    assert.equal(blocked.requiresConfirm, true);
    assert.equal(blocked.fastPath.safeFastPath, false);
  }
  const gateDbg = bridge.getDebugTrace().find((e) => e.stage === "safety_gate");
  assert.ok(gateDbg);
  assert.equal(gateDbg.meta.route, "safety_gate");
  assert.match(gateDbg.msg, /blocked irreversible/);

  // (c) Unmatched command falls through with route: planner.
  const planRes = bridge.routeWithFastPath("compose a thoughtful haiku about monsoons in patna");
  assert.equal(planRes.route, "planner");
  assert.equal(planRes.requiresConfirm, false);
  const planDbg = bridge.getDebugTrace().find((e) => e.stage === "planner");
  assert.ok(planDbg);
  assert.equal(planDbg.meta.route, "planner");
});

test("H2: checkMicBeforeSession diagnoses silent/muted/ready mic and logs debug trace", async () => {
  // 1. No devices
  const bEmpty = createVoiceBridge({
    deviceAdapter: createDeviceAdapter({ enumerateDevices: async () => [] }),
  });
  const rEmpty = await bEmpty.checkMicBeforeSession();
  assert.equal(rEmpty.ok, false);
  assert.equal(rEmpty.fixAction.id, "connect_mic");
  assert.ok(bEmpty.getDebugTrace().some((e) => e.stage === "mic_check"));

  // 2. Muted mic
  const bMuted = createVoiceBridge({
    deviceAdapter: createDeviceAdapter({
      enumerateDevices: async () => [{ deviceId: "m1", kind: "audioinput", label: "USB Mic", muted: true, isDefault: true }],
    }),
  });
  const rMuted = await bMuted.checkMicBeforeSession();
  assert.equal(rMuted.ok, false);
  assert.equal(rMuted.fixAction.id, "unmute_mic");

  // 3. Silent mic below noise floor
  const bSilent = createVoiceBridge({
    deviceAdapter: createDeviceAdapter({
      enumerateDevices: async () => [{ deviceId: "m2", kind: "audioinput", label: "Quiet Mic", isDefault: true }],
      captureSample: async () => makeConstant(16000, 100, 0),
    }),
  });
  const rSilent = await bSilent.checkMicBeforeSession();
  assert.equal(rSilent.ok, false);
  assert.equal(rSilent.fixAction.id, "test_mic");

  // 4. Healthy active mic
  const bOk = createVoiceBridge({
    deviceAdapter: createDeviceAdapter({
      enumerateDevices: async () => [{ deviceId: "m3", kind: "audioinput", label: "Good Mic", isDefault: true }],
      captureSample: async () => makeSine(16000, 100, 440, 0.2),
    }),
  });
  const rOk = await bOk.checkMicBeforeSession();
  assert.equal(rOk.ok, true);
  assert.equal(rOk.fixAction, null);
});
