"use strict";

const { EventEmitter } = require("node:events");
const { DEVANAGARI_RE } = require("./hinglish-norm");

/**
 * Select best matching local voice for English, Hindi, or Hinglish.
 */
function selectVoice(voices = [], language = "en") {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const lang = String(language || "en").toLowerCase();

  const wantsHindi = lang === "hi" || lang.startsWith("hi-");
  const wantsHinglish = lang === "hinglish";

  const scoreVoice = (v) => {
    const vLang = String(v.lang || v.locale || "").toLowerCase();
    const name = String(v.name || v.id || "").toLowerCase();
    let score = 0;

    if (wantsHindi) {
      if (vLang === "hi-in" || vLang === "hi_in") score += 100;
      else if (vLang.startsWith("hi")) score += 85;
      else if (/hindi|kalpana|hemant|swara|madhur|pratham/.test(name)) score += 75;
      else if (vLang === "en-in" || vLang === "en_in") score += 30;
    } else if (wantsHinglish) {
      if (vLang === "en-in" || vLang === "en_in") score += 100;
      else if (vLang === "hi-in" || vLang === "hi_in") score += 90;
      else if (/india|neerja|prabhat|heera|ravi|kalpana/.test(name)) score += 80;
      else if (vLang.startsWith("en")) score += 50;
    } else {
      if (vLang === lang || vLang === lang.replace("-", "_")) score += 100;
      else if (vLang === "en-in" || vLang === "en_in") score += 85;
      else if (vLang === "en-us" || vLang === "en_us") score += 80;
      else if (vLang.startsWith("en")) score += 70;
    }
    if (v.local !== false) score += 10;
    if (v.default) score += 5;
    return score;
  };

  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  return ranked[0] || null;
}

function resolveSpeechLanguage(text, requested = "auto") {
  if (requested && requested !== "auto") return requested;
  const raw = String(text || "");
  if (DEVANAGARI_RE.test(raw)) {
    return /[a-zA-Z]{2,}/.test(raw) ? "hinglish" : "hi";
  }
  return "en";
}

/**
 * Local TTS controller supporting Windows SAPI & Piper adapters,
 * instant barge-in cancel (`stop()`), and echo-gate playback clock state.
 */
class TtsController extends EventEmitter {
  constructor({
    backend = "sapi",
    voices = [],
    synthesizeFn = null,
    echoTailMs = 350,
    estimatedEchoDbfs = -28,
    nowFn = () => Date.now(),
  } = {}) {
    super();
    this.backend = backend === "piper" ? "piper" : "sapi";
    this.voices = Array.isArray(voices) ? [...voices] : [];
    this.synthesizeFn = synthesizeFn;
    this.echoTailMs = echoTailMs;
    this.estimatedEchoDbfs = estimatedEchoDbfs;
    this.nowFn = nowFn;

    this.playing = false;
    this.startedAt = 0;
    this.endedAt = 0;
    this.activeController = null;
    this.activeVoice = null;
    this.currentText = "";
  }

  setVoices(voices = []) {
    this.voices = Array.isArray(voices) ? [...voices] : [];
  }

  getPlaybackState(now = this.nowFn()) {
    const sinceEnd = this.endedAt > 0 ? Math.max(0, now - this.endedAt) : Infinity;
    const inEchoTail = !this.playing && sinceEnd < this.echoTailMs;
    return {
      playing: this.playing,
      inEchoTail,
      startedAt: this.startedAt,
      endedAt: this.endedAt,
      tailMs: this.echoTailMs,
      estimatedEchoDbfs: this.playing || inEchoTail ? this.estimatedEchoDbfs : -120,
      voice: this.activeVoice,
      backend: this.backend,
    };
  }

  _notifyPlaybackState() {
    this.emit("playback_state", this.getPlaybackState());
  }

  /**
   * Immediately cancel active TTS playback for instant barge-in / kill switch.
   */
  stop(reason = "barge_in") {
    const start = performance.now();
    const wasPlaying = this.playing || Boolean(this.activeController);
    if (this.activeController) {
      this.activeController.abort(reason);
      this.activeController = null;
    }
    if (this.playing) {
      this.playing = false;
      this.endedAt = this.nowFn();
      this.currentText = "";
      this._notifyPlaybackState();
    }
    const elapsedMs = performance.now() - start;
    if (wasPlaying) {
      this.emit("stopped", { reason, elapsedMs });
    }
    return { stopped: wasPlaying, reason, elapsedMs };
  }

  async speak(text, { language = "auto", rate = 1.0, signal = null } = {}) {
    const spokenText = String(text || "").trim();
    if (!spokenText) {
      return { spoken: false, cancelled: false, voice: null, backend: this.backend };
    }
    if (typeof this.synthesizeFn !== "function") {
      throw new Error(
        `No local TTS runner configured for backend "${this.backend}".`,
      );
    }

    // Cancel any overlapping speech first.
    if (this.playing || this.activeController) {
      this.stop("superseded");
    }

    const lang = resolveSpeechLanguage(spokenText, language);
    const voice = selectVoice(this.voices, lang);
    const controller = new AbortController();
    this.activeController = controller;
    this.activeVoice = voice;
    this.currentText = spokenText;
    this.playing = true;
    this.startedAt = this.nowFn();
    this._notifyPlaybackState();

    if (signal) {
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        signal.addEventListener(
          "abort",
          () => controller.abort(signal.reason),
          { once: true },
        );
      }
    }

    try {
      await this.synthesizeFn({
        text: spokenText,
        language: lang,
        voice,
        rate,
        backend: this.backend,
        signal: controller.signal,
      });
      const cancelled = controller.signal.aborted;
      return {
        spoken: !cancelled,
        cancelled,
        language: lang,
        voice,
        backend: this.backend,
      };
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") {
        return {
          spoken: false,
          cancelled: true,
          language: lang,
          voice,
          backend: this.backend,
        };
      }
      throw error;
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
      }
      if (this.playing) {
        this.playing = false;
        this.endedAt = this.nowFn();
        this.currentText = "";
        this._notifyPlaybackState();
      }
    }
  }
}

/**
 * Helper to build safe Windows SAPI PowerShell args (no shell string concat).
 */
function buildSapiCommandSpec({ voiceName = null, rate = 0 } = {}) {
  const clampedRate = Math.max(-10, Math.min(10, Math.round(rate)));
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)",
    "Add-Type -AssemblyName System.Speech",
    "$s = [System.Speech.Synthesis.SpeechSynthesizer]::new()",
    `$s.Rate = ${clampedRate}`,
    voiceName ? `$s.SelectVoice('${String(voiceName).replace(/'/g, "''")}')` : "",
    "try { $s.Speak([Console]::In.ReadToEnd()) } finally { $s.Dispose() }",
  ]
    .filter(Boolean)
    .join("; ");
  return {
    executable: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-Command", script],
    shell: false,
  };
}

/**
 * Helper to build safe Piper TTS args (text passed via stdin, shell: false).
 */
function buildPiperCommandSpec({
  executable = "piper",
  modelPath,
  outputRaw = true,
} = {}) {
  if (!modelPath) {
    throw new Error("Piper modelPath is required.");
  }
  const args = ["--model", String(modelPath)];
  if (outputRaw) args.push("--output_raw");
  else args.push("--output_file", "-");
  return {
    executable,
    args,
    shell: false,
  };
}

module.exports = {
  selectVoice,
  resolveSpeechLanguage,
  TtsController,
  buildSapiCommandSpec,
  buildPiperCommandSpec,
};
