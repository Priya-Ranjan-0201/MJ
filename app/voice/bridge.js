"use strict";

const {
  DEFAULT_TARGET_RATE,
  createDeviceAdapter,
  autoPickActiveMic,
  testDevice,
  diagnoseNoSpeech,
  computeLevel,
  LevelMeter,
  normalizeGain,
  resampleLinear,
  detectBluetoothHfp,
} = require("./mic-pipeline");
const { AdaptiveVAD } = require("./vad");
const {
  SttEngine,
  findLocalStt,
  needsClarification,
  detectLanguage,
} = require("./stt-engine");
const { TtsController } = require("./tts");
const {
  toRoman,
  toDevanagari,
  normalizeNumbers,
  normalizePhrase,
  matchContact,
  isKillPhrase,
} = require("./hinglish-norm");
const { HandsFreeLoop } = require("./hands-free-loop");

/**
 * Unified IPC-safe bridge wiring mic-pipeline, vad, stt-engine, tts,
 * hinglish-norm, and hands-free-loop into one coordinated voice pipeline.
 */
function createVoiceBridge({
  emit = () => {},
  executeCommand = async () => ({ ok: true }),
  onStop = () => {},
  deviceAdapter = null,
  sttEngine = null,
  ttsController = null,
  vad = null,
  findLocalSttFn = findLocalStt,
  sampleRate = DEFAULT_TARGET_RATE,
  contacts = [],
  apps = [],
  clarificationThreshold = 0.65,
} = {}) {
  const adapter = deviceAdapter || createDeviceAdapter();
  const meter = new LevelMeter();
  const activeVad =
    vad ||
    new AdaptiveVAD({
      sampleRate,
      preRollMs: 300,
    });
  const activeTts = ttsController || new TtsController();
  const activeStt =
    sttEngine ||
    new SttEngine({
      clarificationThreshold,
      vocabulary: { apps, contacts },
    });

  let cachedStt = null;
  let running = false;
  let lastLevel = computeLevel(new Float32Array(0));

  const loop = new HandsFreeLoop({
    onStopTts: (reason) => activeTts.stop(reason),
    onCancelStt: () => activeStt.cancel(),
    onCancelAction: (reason) => {
      if (reason === "wake_disabled" || reason === "window_closed") return;
      onStop(reason);
    },
  });

  loop.on("state", (entry) => {
    emit("voice:state", {
      state: entry.to,
      from: entry.from,
      reason: entry.reason,
      at: entry.at,
      running,
    });
  });

  loop.on("barge_in", (report) => {
    emit("voice:barge-in", {
      previousState: report.previousState,
      state: report.state,
      elapsedMs: report.elapsedMs,
      withinBudget: report.withinBudget,
    });
  });

  loop.on("stopped", (report) => {
    emit("voice:stopped", {
      previousState: report.previousState,
      reason: report.reason,
      elapsedMs: report.elapsedMs,
      withinBudget: report.withinBudget,
    });
  });

  activeStt.on("partial", (p) => {
    emit("voice:partial", {
      text: p.text,
      language: p.language,
      timestamp: p.timestamp,
    });
  });

  activeTts.on("playback_state", (state) => {
    emit("voice:playback", state);
  });

  function getState() {
    return {
      running,
      state: loop.getState(),
      level: lastLevel,
      vad: activeVad.getStats(),
      playback: activeTts.getPlaybackState(),
      stt: cachedStt,
    };
  }

  async function listDevices() {
    const devices = await adapter.listInputDevices();
    return devices.map((d) => ({
      id: d.id,
      label: d.label,
      muted: d.muted,
      connected: d.connected,
      isDefault: d.isDefault,
      sampleRate: d.sampleRate,
      bluetooth: d.bluetooth || detectBluetoothHfp(d),
    }));
  }

  async function testMic(deviceId = null) {
    const devices = await adapter.listInputDevices();
    if (devices.length === 0) {
      return {
        deviceId: null,
        ok: false,
        active: false,
        diagnosis: diagnoseNoSpeech({ disconnected: true }),
        level: computeLevel(new Float32Array(0)),
        bluetooth: { isBluetoothHfp: false, warning: null, fix: null },
      };
    }
    const target =
      (deviceId && devices.find((d) => d.id === deviceId)) ||
      devices.find((d) => d.isDefault) ||
      devices[0];
    return testDevice(target, {
      captureSample: adapter.captureSample,
    });
  }

  async function diagnose(deviceId = null) {
    const devices = await adapter.listInputDevices();
    if (devices.length === 0) {
      return {
        ok: false,
        device: null,
        diagnosis: diagnoseNoSpeech({ disconnected: true }),
        warnings: [],
      };
    }
    if (deviceId) {
      const res = await testMic(deviceId);
      const warnings = res.bluetooth?.isBluetoothHfp
        ? [res.bluetooth.warning]
        : [];
      return {
        ok: res.ok,
        device: devices.find((d) => d.id === deviceId) || null,
        result: res,
        diagnosis: res.diagnosis,
        warnings,
      };
    }
    const picked = await autoPickActiveMic(adapter);
    return {
      ok: picked.diagnosis === null,
      device: picked.device,
      result: picked.result,
      diagnosis: picked.diagnosis,
      warnings: picked.warnings,
    };
  }

  function detectStt({ refresh = false } = {}) {
    if (!cachedStt || refresh) {
      cachedStt = findLocalSttFn();
      emit("voice:stt-status", cachedStt);
    }
    return cachedStt;
  }

  function startLoop() {
    running = true;
    activeVad.reset();
    meter.reset();
    if (loop.getState() === "idle") {
      loop.wake("start_loop");
      loop.startListening("loop_ready");
    } else if (loop.getState() === "wake") {
      loop.startListening("loop_ready");
    }
    return getState();
  }

  function stopLoop(reason = "user_stop") {
    running = false;
    activeVad.reset();
    const report = loop.stop(reason);
    return {
      stopped: true,
      running: false,
      state: loop.getState(),
      reason: report.reason,
      elapsedMs: report.elapsedMs,
      withinBudget: report.withinBudget,
    };
  }

  function normalize(text) {
    const raw = String(text || "");
    const phrase = normalizePhrase(raw);
    return {
      original: raw,
      roman: toRoman(raw),
      devanagari: toDevanagari(raw),
      numbersNormalized: normalizeNumbers(raw),
      normalized: phrase.normalized,
      intent: phrase.intent,
      language: detectLanguage(raw),
      killPhrase: isKillPhrase(raw),
      contactMatch:
        contacts.length > 0 ? matchContact(raw, contacts) : null,
    };
  }

  async function _handleUtterance(audio, meta = {}) {
    const state = loop.getState();
    if (state === "idle") return null;

    if (typeof activeStt.transcribeFn !== "function") {
      const sttStatus = detectStt();
      const missing = {
        ok: false,
        reason: "stt_unavailable",
        stt: sttStatus,
      };
      emit("voice:stt-unavailable", sttStatus);
      if (running) loop.bargeIn({ reason: "stt_unavailable" });
      return missing;
    }

    if (state === "listening") {
      loop.startPlanning("utterance_complete");
    }
    let transcript;
    try {
      transcript = await activeStt.transcribe(audio, {
        signal: loop.getSignal(),
      });
    } catch (error) {
      if (error?.name === "AbortError") {
        return { ok: false, cancelled: true };
      }
      emit("voice:error", { stage: "stt", message: error.message });
      if (running && loop.getState() !== "listening") {
        loop.bargeIn({ reason: "stt_error" });
      }
      return { ok: false, error: error.message };
    }

    // Instant kill-phrase check before any command execution.
    const killCheck = loop.handleTranscript(transcript);
    if (killCheck.killed) {
      running = false;
      activeVad.reset();
      return {
        ok: true,
        killed: true,
        transcript,
        stopReport: killCheck.stopReport,
      };
    }

    const clarification =
      transcript.clarification ||
      needsClarification(transcript, clarificationThreshold);
    if (clarification.needed) {
      emit("voice:clarify", {
        text: transcript.text,
        confidence: transcript.confidence,
        prompt: clarification.prompt,
        reason: clarification.reason,
      });
      if (running) loop.bargeIn({ reason: "await_clarification" });
      return {
        ok: false,
        needsClarification: true,
        clarification,
        transcript,
      };
    }

    const normalized = normalize(transcript.text);
    emit("voice:transcript", {
      text: transcript.text,
      language: transcript.language,
      confidence: transcript.confidence,
      normalized,
      clipped: Boolean(meta.clipped),
    });

    if (loop.getState() === "planning") {
      loop.startActing("execute_command");
    }
    const actionResult = await executeCommand({
      text: transcript.text,
      normalized,
      transcript,
      signal: loop.getSignal(),
    });
    if (running && loop.getState() !== "listening") {
      loop.bargeIn({ reason: "turn_complete" });
    } else if (!running && loop.getState() !== "idle") {
      loop.finishTurn("single_turn_complete");
    }
    return {
      ok: true,
      transcript,
      normalized,
      actionResult,
    };
  }

  async function processPcm(bytes, { inputSampleRate = sampleRate, channels = 1 } = {}) {
    const resampled = resampleLinear(bytes, inputSampleRate, sampleRate, channels);
    const frameLevel = meter.push(resampled);
    lastLevel = frameLevel;

    const playbackState = activeTts.getPlaybackState();
    const vadRes = activeVad.processFrame(resampled, { playbackState });

    const events = [];
    let utteranceResult = null;

    for (const ev of vadRes.events) {
      if (ev.type === "clip") {
        events.push({ type: "clip", ratio: ev.ratio, peak: ev.peak });
        emit("voice:clip", { ratio: ev.ratio, peak: ev.peak });
      } else if (ev.type === "barge_in") {
        activeTts.stop("barge_in");
        const report = loop.bargeIn({
          reason: "vad_barge_in",
          preRollAudio: ev.audio || null,
        });
        events.push({ type: "barge_in", elapsedMs: report.elapsedMs });
      } else if (ev.type === "speech_start") {
        if (loop.getState() === "idle") {
          loop.wake("speech_detected");
          loop.startListening("speech_detected");
        } else if (loop.getState() === "wake") {
          loop.startListening("speech_detected");
        }
        events.push({
          type: "speech_start",
          preRollSamples: ev.preRollSamples,
        });
        emit("voice:speech-start", { preRollSamples: ev.preRollSamples });
      } else if (ev.type === "speech_end") {
        events.push({
          type: "speech_end",
          durationMs: ev.durationMs,
          clipped: ev.clipped,
          reason: ev.reason,
        });
        emit("voice:speech-end", {
          durationMs: ev.durationMs,
          clipped: ev.clipped,
          reason: ev.reason,
        });
        utteranceResult = await _handleUtterance(normalizeGain(ev.audio), {
          clipped: ev.clipped,
          durationMs: ev.durationMs,
        });
      }
    }

    return {
      speaking: vadRes.speaking,
      level: frameLevel,
      state: loop.getState(),
      events,
      utteranceResult,
    };
  }

  async function speak(text, lang = "auto") {
    const clean = String(text || "").trim();
    if (!clean) {
      return { spoken: false, cancelled: false, language: lang };
    }
    if (loop.getState() === "idle") {
      loop.startListening("tts_prepare");
    }
    if (
      loop.getState() === "listening" ||
      loop.getState() === "planning" ||
      loop.getState() === "acting" ||
      loop.getState() === "confirming"
    ) {
      loop.startSpeaking("tts");
    }
    try {
      const res = await activeTts.speak(clean, { language: lang });
      if (running && loop.getState() === "speaking") {
        loop.transition("listening", { reason: "tts_done" });
      } else if (!running && loop.getState() === "speaking") {
        loop.finishTurn("tts_done");
      }
      return res;
    } catch (error) {
      if (running && loop.getState() === "speaking") {
        loop.transition("listening", { reason: "tts_error" });
      } else if (!running && loop.getState() === "speaking") {
        loop.finishTurn("tts_error");
      }
      throw error;
    }
  }

  function stopSpeaking(reason = "user_stop") {
    return activeTts.stop(reason);
  }

  return {
    listDevices,
    diagnose,
    testMic,
    detectStt,
    startLoop,
    stopLoop,
    processPcm,
    speak,
    stopSpeaking,
    normalize,
    getState,
    // Internal handle exposed only for diagnostics/tests.
    _loop: loop,
    _vad: activeVad,
    _stt: activeStt,
    _tts: activeTts,
  };
}

module.exports = {
  createVoiceBridge,
};
