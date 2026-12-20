"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const mic = require("../app/voice/mic-pipeline");
const { PreRollRingBuffer, AdaptiveVAD } = require("../app/voice/vad");
const stt = require("../app/voice/stt-engine");
const tts = require("../app/voice/tts");
const hinglish = require("../app/voice/hinglish-norm");
const { HandsFreeLoop, STATES } = require("../app/voice/hands-free-loop");
const recorder = require("../scripts/record-wer-clips");
const benchWer = require("../scripts/bench-wer");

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

// =========================================================================
// 1. mic-pipeline.js
// =========================================================================

test("resampleLinear downsamples 48 kHz and 44.1 kHz to 16 kHz mono and passes through 16 kHz", () => {
  const s48 = makeSine(48000, 100, 440, 0.5);
  const r16 = mic.resampleLinear(s48, 48000, 16000);
  assert.equal(r16.length, 1600);
  const lvl = mic.computeLevel(r16);
  assert.ok(lvl.rms > 0.3 && lvl.rms < 0.4, `expected ~0.35 RMS, got ${lvl.rms}`);

  const s44 = makeSine(44100, 100, 440, 0.5);
  const r44to16 = mic.resampleLinear(s44, 44100, 16000);
  assert.equal(r44to16.length, 1600);

  const s16 = makeSine(16000, 50, 440, 0.25);
  const passthrough = mic.resampleLinear(s16, 16000, 16000);
  assert.equal(passthrough.length, s16.length);
  assert.equal(passthrough[10], s16[10]);

  // Stereo planar -> mono average
  const left = new Float32Array([1, 1, 1, 1]);
  const right = new Float32Array([0, 0, 0, 0]);
  const mono = mic.resampleLinear([left, right], 16000, 16000);
  assert.equal(mono.length, 4);
  assert.equal(mono[0], 0.5);

  // Interleaved stereo -> mono average
  const interleaved = new Float32Array([0.8, 0.2, 0.4, 0.6]);
  const monoInter = mic.resampleLinear(interleaved, 16000, 16000, 2);
  assert.equal(monoInter.length, 2);
  assert.ok(Math.abs(monoInter[0] - 0.5) < 1e-6);
  assert.ok(Math.abs(monoInter[1] - 0.5) < 1e-6);

  // PCM16 round-trip
  const pcmBuf = mic.float32ToInt16Buffer(s16);
  assert.equal(pcmBuf.length, s16.length * 2);
  const back = mic.toFloat32Samples(pcmBuf);
  assert.equal(back.length, s16.length);
  assert.ok(Math.abs(back[25] - s16[25]) < 0.001);
});

test("computeLevel and LevelMeter report accurate RMS, dBFS, silence, and clipping", () => {
  const silent = mic.computeLevel(makeConstant(16000, 20, 0));
  assert.equal(silent.silent, true);
  assert.equal(silent.dbfs, -120);
  assert.equal(silent.clipped, false);

  const tone = mic.computeLevel(makeSine(16000, 100, 440, 0.1));
  assert.equal(tone.silent, false);
  assert.ok(tone.dbfs > -24 && tone.dbfs < -22, `got dbfs=${tone.dbfs}`);

  const clipped = mic.computeLevel(makeConstant(16000, 20, 1.0));
  assert.equal(clipped.clipped, true);
  assert.equal(clipped.clippedRatio, 1);

  const meter = new mic.LevelMeter({ windowSize: 4 });
  meter.push(makeConstant(16000, 20, 0));
  const loud = meter.push(makeSine(16000, 20, 440, 0.3));
  assert.ok(loud.normalizedMeter > 50);
  assert.ok(meter.summary().maxDbfs > -20);
});

test("normalizeGain and AutoGain boost quiet speech and limit peaks safely", () => {
  const quiet = makeSine(16000, 100, 440, 0.015);
  const before = mic.computeLevel(quiet);
  const norm = mic.normalizeGain(quiet, { targetDbfs: -20, maxGain: 12 });
  const after = mic.computeLevel(norm);
  assert.ok(after.dbfs > before.dbfs + 10);
  assert.ok(after.peak <= 0.9501);

  // Very loud input gets attenuated rather than clipped.
  const hot = makeSine(16000, 100, 440, 0.99);
  const agc = new mic.AutoGain({ targetDbfs: -20, limiterCeiling: 0.9 });
  const out = agc.process(hot);
  assert.ok(mic.computeLevel(out).peak <= 0.9001);
});

test("detectBluetoothHfp flags hands-free Bluetooth profiles and spares wired mics", () => {
  const bt = mic.detectBluetoothHfp({
    label: "Headset (WH-1000XM5 Hands-Free AG Audio)",
    sampleRate: 16000,
  });
  assert.equal(bt.isBluetoothHfp, true);
  assert.match(bt.warning, /Hands-Free/i);
  assert.ok(bt.fix);

  const wired = mic.detectBluetoothHfp({
    label: "HyperX SoloCast USB Microphone",
    sampleRate: 48000,
  });
  assert.equal(wired.isBluetoothHfp, false);
  assert.equal(wired.warning, null);
});

test("autoPickActiveMic skips silent/muted mics and warns on Bluetooth HFP", async () => {
  const adapter = mic.createDeviceAdapter({
    enumerateDevices: async () => [
      {
        deviceId: "bt1",
        kind: "audioinput",
        label: "Earbuds Hands-Free AG Audio",
        isDefault: true,
        sampleRate: 16000,
      },
      {
        deviceId: "muted1",
        kind: "audioinput",
        label: "Desk Mic (muted)",
        muted: true,
        sampleRate: 48000,
      },
      {
        deviceId: "usb1",
        kind: "audioinput",
        label: "USB Condenser Mic",
        sampleRate: 48000,
      },
    ],
    captureSample: async (id) => {
      if (id === "usb1") return makeSine(48000, 100, 440, 0.25);
      return makeConstant(16000, 100, 0);
    },
  });

  const picked = await mic.autoPickActiveMic(adapter);
  assert.equal(picked.device.id, "usb1");
  assert.equal(picked.diagnosis, null);

  const btTest = await mic.testDevice(
    {
      id: "bt1",
      label: "Earbuds Hands-Free AG Audio",
      sampleRate: 16000,
      connected: true,
      muted: false,
    },
    { captureSample: async () => makeSine(16000, 100, 440, 0.2) },
  );
  assert.equal(btTest.active, true);
  assert.equal(btTest.bluetooth.isBluetoothHfp, true);
});

test("diagnoseNoSpeech returns all 6 plain-language causes plus null when healthy", () => {
  assert.equal(
    mic.diagnoseNoSpeech({ permissionDenied: true }).cause,
    "permission_denied",
  );
  assert.equal(
    mic.diagnoseNoSpeech({ disconnected: true }).cause,
    "disconnected",
  );
  assert.equal(mic.diagnoseNoSpeech({ muted: true }).cause, "muted");
  assert.equal(
    mic.diagnoseNoSpeech({ dbfs: -80 }).cause,
    "muted",
  );
  assert.equal(
    mic.diagnoseNoSpeech({ otherActiveDevice: true, dbfs: -75 }).cause,
    "wrong_device",
  );
  assert.equal(
    mic.diagnoseNoSpeech({ wrongDevice: true, dbfs: -25 }).cause,
    "wrong_device",
  );
  assert.equal(mic.diagnoseNoSpeech({ dbfs: -45 }).cause, "too_quiet");
  assert.equal(
    mic.diagnoseNoSpeech({ clippedRatio: 0.1, dbfs: -5 }).cause,
    "clipped",
  );
  assert.equal(mic.diagnoseNoSpeech({ dbfs: -22 }), null);
});

// =========================================================================
// 2. vad.js
// =========================================================================

test("PreRollRingBuffer retains exactly 300 ms of oldest-to-newest samples", () => {
  const ring = new PreRollRingBuffer(16000, 300);
  assert.equal(ring.capacity, 4800);

  // Push 6000 samples (0..5999); should retain 1200..5999.
  const data = new Float32Array(6000);
  for (let i = 0; i < data.length; i++) data[i] = i;
  ring.push(data);

  const out = ring.read();
  assert.equal(out.length, 4800);
  assert.equal(out[0], 1200);
  assert.equal(out[4799], 5999);
});

test("AdaptiveVAD preserves 300 ms pre-roll, applies hangover, and detects clipping", () => {
  const vad = new AdaptiveVAD({
    sampleRate: 16000,
    preRollMs: 300,
    hangoverMs: 200,
    minSpeechMs: 40,
    initialNoiseFloorDbfs: -50,
  });

  // Feed 400 ms of quiet ambient noise so pre-roll fills completely.
  const noiseFrame = makeConstant(16000, 20, 0.002);
  for (let i = 0; i < 20; i++) {
    const r = vad.processFrame(noiseFrame);
    assert.equal(r.speaking, false);
  }

  // Feed loud speech frames -> speech_start should include 300 ms (4800 samples) pre-roll.
  const speechFrame = makeSine(16000, 20, 440, 0.25);
  let started = null;
  for (let i = 0; i < 5; i++) {
    const r = vad.processFrame(speechFrame);
    const ev = r.events.find((e) => e.type === "speech_start");
    if (ev) started = ev;
  }
  assert.ok(started, "expected speech_start event");
  assert.ok(
    started.preRollSamples >= 4400 && started.preRollSamples <= 4800,
    `expected ~4800 pre-roll samples, got ${started.preRollSamples}`,
  );

  // Feed a clipped frame during speech.
  const clipRes = vad.processFrame(makeConstant(16000, 20, 1.0));
  assert.equal(clipRes.clipped, true);
  assert.ok(clipRes.events.some((e) => e.type === "clip"));

  // Feed silence longer than hangover (200 ms) -> speech_end.
  let ended = null;
  for (let i = 0; i < 15; i++) {
    const r = vad.processFrame(noiseFrame);
    const ev = r.events.find((e) => e.type === "speech_end");
    if (ev) ended = ev;
  }
  assert.ok(ended, "expected speech_end event after hangover");
  assert.equal(ended.reason, "hangover");
  assert.equal(ended.clipped, true);
  assert.ok(ended.audio.length > 4800);
});

test("AdaptiveVAD barge-in rejects weak TTS echo and triggers on strong user speech", () => {
  const vad = new AdaptiveVAD({
    sampleRate: 16000,
    bargeInMarginDb: 14,
    bargeInOnsetMs: 60,
    initialNoiseFloorDbfs: -52,
  });
  const playbackState = {
    playing: true,
    inEchoTail: false,
    estimatedEchoDbfs: -30,
  };

  // Echo-level signal (-28 dBFS) is below -30 + 14 = -16 dBFS -> rejected.
  const echo = makeSine(16000, 20, 440, 0.055);
  for (let i = 0; i < 6; i++) {
    const res = vad.processFrame(echo, { playbackState });
    assert.equal(
      res.events.some((e) => e.type === "barge_in"),
      false,
    );
  }

  // Strong user barge-in (~-9 dBFS) above threshold for >= 60 ms -> triggered!
  const loudUser = makeSine(16000, 20, 440, 0.5);
  let triggered = false;
  for (let i = 0; i < 5; i++) {
    const res = vad.processFrame(loudUser, { playbackState });
    if (res.events.some((e) => e.type === "barge_in")) {
      triggered = true;
      break;
    }
  }
  assert.equal(triggered, true);
});

// =========================================================================
// 3. stt-engine.js
// =========================================================================

test("resolveExecutionPlan falls back cleanly from CUDA to CPU int8", () => {
  const cudaPlan = stt.resolveExecutionPlan({
    backend: "faster-whisper",
    preferCuda: true,
    hasCuda: true,
  });
  assert.equal(cudaPlan.device, "cuda");
  assert.equal(cudaPlan.fallback, false);

  const cpuPlan = stt.resolveExecutionPlan({
    backend: "whisper.cpp",
    preferCuda: true,
    hasCuda: false,
  });
  assert.equal(cpuPlan.backend, "whisper.cpp");
  assert.equal(cpuPlan.device, "cpu");
  assert.equal(cpuPlan.computeType, "int8");
  assert.equal(cpuPlan.fallback, true);
  assert.match(cpuPlan.fallbackReason, /CUDA unavailable/i);
});

test("detectLanguage distinguishes en, hi, and hinglish", () => {
  assert.equal(stt.detectLanguage("Open Chrome and scroll down"), "en");
  assert.equal(stt.detectLanguage("क्रोम खोलो"), "hi");
  assert.equal(stt.detectLanguage("WhatsApp khol do"), "hinglish");
  assert.equal(stt.detectLanguage("Chrome बंद करो"), "hinglish");
});

test("buildVocabularyPrompt biases apps and contacts safely", () => {
  const prompt = stt.buildVocabularyPrompt({
    apps: ["Chrome", "WhatsApp", "chrome"],
    contacts: [{ name: "Rahul", hindiName: "राहुल" }, "Priya"],
  });
  assert.match(prompt, /Chrome/);
  assert.match(prompt, /WhatsApp/);
  assert.match(prompt, /Rahul/);
  assert.match(prompt, /राहुल/);
  assert.match(prompt, /Priya/);
  // Deduplicated "chrome"
  assert.equal((prompt.match(/chrome/gi) || []).length, 1);
});

test("needsClarification returns 'Did you say ...?' below threshold", () => {
  const low = stt.needsClarification({ text: "call Rahul", confidence: 0.42 });
  assert.equal(low.needed, true);
  assert.equal(low.prompt, 'Did you say "call Rahul"?');
  assert.equal(low.reason, "low_confidence");

  const high = stt.needsClarification({ text: "open Chrome", confidence: 0.91 });
  assert.equal(high.needed, false);
  assert.equal(high.prompt, null);

  const empty = stt.needsClarification({ text: "   ", confidence: 0.1 });
  assert.equal(empty.needed, true);
  assert.equal(empty.reason, "empty_transcript");
});

test("SttEngine emits partials, normalizes confidence, and respects CUDA fallback", async () => {
  const partials = [];
  const engine = new stt.SttEngine({
    backend: "faster-whisper",
    preferCuda: true,
    detectCuda: async () => false,
    vocabulary: { apps: ["WhatsApp"], contacts: ["Rahul"] },
    transcribeFn: async (_audio, ctx) => {
      assert.equal(ctx.plan.device, "cpu");
      assert.equal(ctx.plan.computeType, "int8");
      assert.match(ctx.initialPrompt, /WhatsApp/);
      ctx.onPartial("WhatsApp khol");
      return {
        text: "WhatsApp khol do",
        avgLogprob: -0.2,
        noSpeechProb: 0.05,
      };
    },
  });
  engine.on("partial", (p) => partials.push(p));

  const plan = await engine.init();
  assert.equal(plan.fallback, true);
  const res = await engine.transcribe(new Float32Array(1600));
  assert.equal(partials.length, 1);
  assert.equal(partials[0].text, "WhatsApp khol");
  assert.equal(res.language, "hinglish");
  assert.ok(res.confidence > 0.7 && res.confidence <= 1);
  assert.equal(res.clarification.needed, false);
});

// =========================================================================
// 4. tts.js
// =========================================================================

test("selectVoice picks appropriate English, Hindi, and Hinglish voices", () => {
  const voices = [
    { name: "Microsoft David", lang: "en-US", local: true },
    { name: "Microsoft Heera", lang: "en-IN", local: true },
    { name: "Microsoft Kalpana", lang: "hi-IN", local: true },
  ];
  assert.equal(tts.selectVoice(voices, "hi").lang, "hi-IN");
  assert.equal(tts.selectVoice(voices, "hinglish").lang, "en-IN");
  assert.equal(tts.selectVoice(voices, "en-US").lang, "en-US");
});

test("TtsController tracks echo-gate playback clock and cancels instantly on stop()", async () => {
  let fakeNow = 1000;
  const controller = new tts.TtsController({
    backend: "sapi",
    echoTailMs: 300,
    nowFn: () => fakeNow,
    voices: [{ name: "Microsoft Kalpana", lang: "hi-IN" }],
    synthesizeFn: ({ signal }) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 5000);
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

  const speakPromise = controller.speak("नमस्ते");
  assert.equal(controller.getPlaybackState().playing, true);
  assert.equal(controller.getPlaybackState().inEchoTail, false);

  const stopRes = controller.stop("barge_in");
  assert.equal(stopRes.stopped, true);
  assert.ok(stopRes.elapsedMs < 200);

  const speakRes = await speakPromise;
  assert.equal(speakRes.cancelled, true);
  assert.equal(speakRes.spoken, false);
  assert.equal(speakRes.language, "hi");

  // Echo tail active immediately after stopping, gone after tail expires.
  fakeNow = 1150;
  assert.equal(controller.getPlaybackState().inEchoTail, true);
  fakeNow = 1400;
  assert.equal(controller.getPlaybackState().inEchoTail, false);

  // Command builders never use shell execution.
  const sapiSpec = tts.buildSapiCommandSpec({ voiceName: "Heera", rate: 2 });
  assert.equal(sapiSpec.shell, false);
  const piperSpec = tts.buildPiperCommandSpec({
    modelPath: "models/en_US.onnx",
  });
  assert.equal(piperSpec.shell, false);
});

// =========================================================================
// 5. hinglish-norm.js
// =========================================================================

test("hinglish-norm handles Roman <-> Devanagari transliteration and Hindi numerals/words", () => {
  assert.equal(hinglish.normalizeDevanagariDigits("०१२३४५६७८९"), "0123456789");
  assert.equal(hinglish.toRoman("रुको"), "ruko");
  assert.equal(hinglish.toRoman("क्रोम खोलो"), "Chrome kholo");
  assert.equal(hinglish.toDevanagari("ruko bas karo"), "रुको बस करो");

  assert.equal(hinglish.parseNumberWord("ek"), 1);
  assert.equal(hinglish.parseNumberWord("एक"), 1);
  assert.equal(hinglish.parseNumberWord("पचास"), 50);
  assert.equal(hinglish.parseNumberWord("sau"), 100);
  assert.equal(hinglish.parseNumberWord("सौ"), 100);
  assert.equal(hinglish.parseNumberWord("२५"), 25);

  assert.equal(
    hinglish.normalizeNumbers("volume pachas par karo"),
    "volume 50 par karo",
  );
});

test("hinglish-norm normalizes code-switching phrases and matches bilingual contacts", () => {
  assert.equal(
    hinglish.normalizePhrase("WhatsApp khol do").normalized,
    "open whatsapp",
  );
  assert.equal(
    hinglish.normalizePhrase("Chrome band karo").normalized,
    "close chrome",
  );
  assert.equal(
    hinglish.normalizePhrase("volume kam karo").intent,
    "volume_down",
  );
  assert.equal(
    hinglish.normalizePhrase("Rahul ko message bhejo").normalized,
    "send message to rahul",
  );
  assert.equal(
    hinglish.normalizePhrase("राहुल को मैसेज भेजो").intent,
    "send_message",
  );

  const contacts = [
    { name: "Rahul Sharma", hindiName: "राहुल शर्मा", aliases: ["Rahul"] },
    { name: "Priya Verma", hindiName: "प्रिया वर्मा", aliases: ["Priya"] },
  ];
  assert.equal(hinglish.matchContact("राहुल", contacts).match.name, "Rahul Sharma");
  assert.equal(hinglish.matchContact("rahuul", contacts).match.name, "Rahul Sharma");
  assert.equal(hinglish.matchContact("Priya", contacts).match.name, "Priya Verma");
});

test("hinglish-norm kill phrases trigger immediately without false positives", () => {
  for (const phrase of [
    "stop",
    "STOP!",
    "ruko",
    "रुको",
    "bas karo",
    "बस करो",
    "band karo",
    "ruko na",
    "hey mj stop",
    "chup",
    "चुप",
  ]) {
    assert.equal(hinglish.isKillPhrase(phrase), true, `expected kill: ${phrase}`);
  }
  for (const safe of [
    "don't stop the music",
    "bus stop near me",
    "open Chrome",
    "WhatsApp khol do",
  ]) {
    assert.equal(hinglish.isKillPhrase(safe), false, `false positive: ${safe}`);
  }
});

// =========================================================================
// 6. hands-free-loop.js
// =========================================================================

test("HandsFreeLoop walks full state cycle and handles confirmation denial", () => {
  const loop = new HandsFreeLoop();
  assert.equal(loop.getState(), "idle");

  loop.wake();
  assert.equal(loop.getState(), "wake");
  loop.startListening();
  assert.equal(loop.getState(), "listening");
  loop.startPlanning();
  assert.equal(loop.getState(), "planning");
  loop.startActing();
  assert.equal(loop.getState(), "acting");
  loop.requestConfirmation("Send email?", { to: "rahul@example.com" });
  assert.equal(loop.getState(), "confirming");
  const confirmed = loop.resolveConfirmation(true);
  assert.equal(confirmed.approved, true);
  assert.equal(loop.getState(), "acting");
  loop.startSpeaking();
  assert.equal(loop.getState(), "speaking");
  loop.finishTurn();
  assert.equal(loop.getState(), "idle");

  // Denial skips acting and goes to speaking.
  loop.wake();
  loop.startListening();
  loop.startPlanning();
  loop.requestConfirmation("Delete file?");
  const denied = loop.resolveConfirmation(false);
  assert.equal(denied.approved, false);
  assert.equal(loop.getState(), "speaking");
  loop.finishTurn();
  assert.equal(loop.getState(), "idle");

  // Invalid transition throws.
  assert.throws(() => loop.startActing());
});

test("HandsFreeLoop supports barge-in from every active state and < 200 ms stop with hanging hooks", () => {
  let ttsStopped = 0;
  let sttCancelled = 0;
  let actionCancelled = 0;

  const loop = new HandsFreeLoop({
    // Simulate a slow/hanging async teardown hook; stop() must still finish in < 200 ms.
    onStopTts: () =>
      new Promise(() => {
        ttsStopped++;
      }),
    onCancelStt: () => {
      sttCancelled++;
    },
    onCancelAction: () => {
      actionCancelled++;
    },
  });

  // Barge-in from each active state
  for (const activeState of STATES.filter((s) => s !== "idle")) {
    loop.state = activeState;
    const report = loop.bargeIn({ preRollAudio: new Float32Array(4800) });
    assert.equal(report.previousState, activeState);
    assert.equal(report.state, "listening");
    assert.equal(report.withinBudget, true);
    assert.ok(report.elapsedMs < 200);
  }
  assert.ok(ttsStopped >= 6 && sttCancelled >= 6 && actionCancelled >= 6);

  // Instant kill phrase stops from acting state in < 200 ms.
  loop.startPlanning();
  loop.startActing();
  const kill = loop.handleTranscript("रुको");
  assert.equal(kill.killed, true);
  assert.equal(loop.getState(), "idle");
  assert.equal(kill.stopReport.withinBudget, true);
  assert.ok(kill.stopReport.elapsedMs < 200);
});

// =========================================================================
// 7. record-wer-clips.js & bench-wer.js
// =========================================================================

test("record-wer-clips defines 30 balanced clips (10 EN, 10 HI, 10 Hinglish) and writes manifest", () => {
  assert.equal(recorder.DEFAULT_CLIPS.length, 30);
  const byLang = {};
  for (const c of recorder.DEFAULT_CLIPS) {
    byLang[c.language] = (byLang[c.language] || 0) + 1;
  }
  assert.equal(byLang.en, 10);
  assert.equal(byLang.hi, 10);
  assert.equal(byLang.hinglish, 10);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-wer-"));
  const manifestPath = path.join(tmpDir, "manifest.json");
  try {
    const manifest = recorder.initManifest(manifestPath);
    assert.equal(manifest.clips.length, 30);
    const status = recorder.inspectManifestStatus(manifestPath);
    assert.equal(status.exists, true);
    assert.equal(status.recorded, 0);
    assert.equal(status.missing.length, 30);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("bench-wer computes exact WER, CER, and command accuracy without fabricating missing clips", () => {
  const exact = benchWer.wordErrorRate("WhatsApp khol do", "whatsapp khol do!");
  assert.equal(exact.wer, 0);

  const sub = benchWer.wordErrorRate("open chrome now", "open edge now");
  assert.equal(sub.substitutions, 1);
  assert.equal(sub.wer, 0.3333);

  const insDel = benchWer.wordErrorRate("turn volume down", "volume down please");
  assert.equal(insDel.deletions, 1);
  assert.equal(insDel.insertions, 1);

  const cer = benchWer.charErrorRate("ruko", "ruka");
  assert.equal(cer.distance, 1);
  assert.equal(cer.cer, 0.25);

  const report = benchWer.evaluateClips(
    [
      {
        id: "en-01",
        language: "en",
        condition: "quiet",
        text: "Take a screenshot now",
        expectedIntent: "screenshot",
      },
      {
        id: "hi-01",
        language: "hi",
        condition: "noisy",
        text: "रुको",
        expectedIntent: "stop",
      },
      {
        id: "hx-01",
        language: "hinglish",
        condition: "quiet",
        text: "WhatsApp khol do",
        expectedIntent: "open",
      },
    ],
    {
      "en-01": "Take a screenshot now",
      "hi-01": "रुको",
      // hx-01 intentionally omitted -> must show in missing, never fabricated.
    },
  );
  assert.equal(report.overall.clips, 2);
  assert.equal(report.overall.wer, 0);
  assert.equal(report.overall.cer, 0);
  assert.equal(report.overall.commandAccuracy, 1);
  assert.deepEqual(report.missing, ["hx-01"]);
  assert.equal(report.byLanguage.en.clips, 1);
  assert.equal(report.byLanguage.hi.clips, 1);
  assert.equal(report.byCondition.quiet.clips, 1);
  assert.equal(report.byCondition.noisy.clips, 1);
});
