"use strict";

/**
 * Zero-network, two-stage wake-word gate for MJ ("Hey MJ" or "Mishu" ONLY).
 *
 * - Strictly accepts: "hey mj", "hey em jay", "हे एमजे", "mishu", "mishoo",
 *   "मिशु", "मीशू" (case-insensitive, punctuation/whitespace tolerant).
 * - Rejects bare "MJ" and unapproved prefixes ("hi mj", "hello mj", etc.).
 * - Keeps an in-memory-only pre-wake ring buffer capped at <= 3 s, zeroed on
 *   clear() and pause(). Never persisted or logged.
 * - Bypass rules ONLY for:
 *   (a) open question / confirmation window
 *   (b) "stop" / "ruko" / "रुको" while speaking or acting
 *   (c) optional follow-up window (default OFF, clamped 0..15000 ms)
 */

const WAKE_PHRASES = Object.freeze([
  "hey mj",
  "hey em jay",
  "हे एमजे",
  "mishu",
  "mishoo",
  "मिशु",
  "मीशू",
]);

const STOP_WORDS = Object.freeze(["stop", "ruko", "रुको"]);

const DEFAULT_LISTEN_WINDOW_MS = 5000;
const MAX_FOLLOW_UP_WINDOW_MS = 15000;
const MAX_PRE_WAKE_SECONDS = 3;
const DEFAULT_SAMPLE_RATE = 16000;
const DEFAULT_BYTES_PER_SAMPLE = 2;

const SENSITIVITY_THRESHOLDS = Object.freeze({
  low: 0.85,
  normal: 0.65,
  high: 0.45,
});

// Punctuation characters stripped between/around tokens (keeps Unicode letters,
// combining marks, and digits so Devanagari matras stay intact).
const NON_WORD_RE = /[^\p{L}\p{M}\p{N}]+/gu;
const LEADING_SEP_RE = /^[\s,.:;!?'"()[\]{}\-–—।॥]+/u;
const TRAILING_PUNCT_RE = /[\s,.:;!?'"()[\]{}\-–—।॥]+$/u;

// Build matchers longest-first so "hey em jay" matches cleanly before shorter ones.
const WAKE_REGEXES = Object.freeze(
  [...WAKE_PHRASES]
    .sort((a, b) => b.length - a.length)
    .map((phrase) => {
      const words = phrase.split(/\s+/).map(escapeRegExp);
      const body = words.join("[\\s,.:;!?\\-–—।॥]+");
      // Require start-of-string (ignoring leading whitespace/punct) and a
      // non-letter/mark/number boundary (or end-of-string) after the wake phrase.
      const re = new RegExp(
        `^[\\s,.:;!?'"()[\\]{}\\-–—।॥]*(${body})(?=$|[^\\p{L}\\p{M}\\p{N}])`,
        "iu",
      );
      return { phrase, re };
    }),
);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePhrase(text) {
  if (typeof text !== "string") return "";
  return text.replace(NON_WORD_RE, " ").trim().toLowerCase();
}

function matchWakePhrase(rawText) {
  if (typeof rawText !== "string") return null;
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  for (const { phrase, re } of WAKE_REGEXES) {
    const match = trimmed.match(re);
    if (match) {
      const remainder = trimmed
        .slice(match[0].length)
        .replace(LEADING_SEP_RE, "")
        .trim();
      return { phrase, command: remainder };
    }
  }
  return null;
}

function matchStopWord(rawText) {
  const norm = normalizePhrase(rawText);
  if (!norm) return null;
  const clean = norm.replace(TRAILING_PUNCT_RE, "").trim();
  return STOP_WORDS.includes(clean) ? clean : null;
}

/**
 * Fixed-size, in-memory-only circular buffer capped at <= 3 seconds of audio.
 * Zeroes all bytes on clear().
 */
class PreWakeRingBuffer {
  constructor(options = {}) {
    const requestedSeconds =
      typeof options.maxSeconds === "number"
        ? options.maxSeconds
        : MAX_PRE_WAKE_SECONDS;
    const maxSeconds = Math.max(
      0,
      Math.min(MAX_PRE_WAKE_SECONDS, requestedSeconds),
    );
    this.sampleRate =
      Number.isInteger(options.sampleRate) && options.sampleRate > 0
        ? options.sampleRate
        : DEFAULT_SAMPLE_RATE;
    this.bytesPerSample =
      Number.isInteger(options.bytesPerSample) && options.bytesPerSample > 0
        ? options.bytesPerSample
        : DEFAULT_BYTES_PER_SAMPLE;
    this.maxSeconds = maxSeconds;
    this.maxBytes = Math.floor(
      maxSeconds * this.sampleRate * this.bytesPerSample,
    );
    this._buffer = new Uint8Array(this.maxBytes);
    this._writePos = 0;
    this._length = 0;
  }

  get byteLength() {
    return this._length;
  }

  get durationMs() {
    const bytesPerSecond = this.sampleRate * this.bytesPerSample;
    if (bytesPerSecond <= 0) return 0;
    return (this._length / bytesPerSecond) * 1000;
  }

  push(chunk) {
    if (this.maxBytes === 0 || !chunk) return;
    const bytes =
      chunk instanceof Uint8Array
        ? chunk
        : new Uint8Array(chunk.buffer || chunk, chunk.byteOffset || 0, chunk.byteLength);
    if (bytes.byteLength === 0) return;

    if (bytes.byteLength >= this.maxBytes) {
      const start = bytes.byteLength - this.maxBytes;
      this._buffer.set(bytes.subarray(start), 0);
      this._writePos = 0;
      this._length = this.maxBytes;
      return;
    }

    const firstPart = Math.min(bytes.byteLength, this.maxBytes - this._writePos);
    this._buffer.set(bytes.subarray(0, firstPart), this._writePos);
    if (firstPart < bytes.byteLength) {
      this._buffer.set(bytes.subarray(firstPart), 0);
    }
    this._writePos = (this._writePos + bytes.byteLength) % this.maxBytes;
    this._length = Math.min(this.maxBytes, this._length + bytes.byteLength);
  }

  snapshot() {
    const out = new Uint8Array(this._length);
    if (this._length === 0) return out;
    if (this._length < this.maxBytes) {
      out.set(this._buffer.subarray(0, this._length), 0);
      return out;
    }
    const tail = this.maxBytes - this._writePos;
    out.set(this._buffer.subarray(this._writePos), 0);
    out.set(this._buffer.subarray(0, this._writePos), tail);
    return out;
  }

  clear() {
    this._buffer.fill(0);
    this._writePos = 0;
    this._length = 0;
  }
}

/**
 * Two-stage wake-word gate.
 */
class WakeDetector {
  constructor(options = {}) {
    this.listenWindowMs =
      typeof options.listenWindowMs === "number" && options.listenWindowMs > 0
        ? options.listenWindowMs
        : DEFAULT_LISTEN_WINDOW_MS;
    this.followUpWindowMs = 0;
    this.setFollowUpWindowMs(options.followUpWindowMs || 0);
    this.sensitivity = "normal";
    this.setSensitivity(options.sensitivity || "normal");

    this.pausedUntil = 0;
    this.awaitingResponseUntil = 0;
    this.confirmationOpen = false;
    this.followUpUntil = 0;
    this.speaking = false;
    this.acting = false;

    this.ringBuffer = new PreWakeRingBuffer({
      maxSeconds:
        typeof options.preWakeMaxSeconds === "number"
          ? options.preWakeMaxSeconds
          : MAX_PRE_WAKE_SECONDS,
      sampleRate: options.sampleRate,
      bytesPerSample: options.bytesPerSample,
    });
  }

  setSensitivity(level) {
    if (!Object.prototype.hasOwnProperty.call(SENSITIVITY_THRESHOLDS, level)) {
      throw new RangeError(
        `sensitivity must be one of low, normal, high (got ${String(level)})`,
      );
    }
    this.sensitivity = level;
    return this.sensitivity;
  }

  get threshold() {
    return SENSITIVITY_THRESHOLDS[this.sensitivity];
  }

  setFollowUpWindowMs(ms) {
    const val = typeof ms === "number" && Number.isFinite(ms) ? ms : 0;
    this.followUpWindowMs = Math.max(0, Math.min(MAX_FOLLOW_UP_WINDOW_MS, val));
    return this.followUpWindowMs;
  }

  pause(durationMs = Number.POSITIVE_INFINITY, now = Date.now()) {
    const dur =
      typeof durationMs === "number" && durationMs >= 0
        ? durationMs
        : Number.POSITIVE_INFINITY;
    this.pausedUntil = Number.isFinite(dur)
      ? now + dur
      : Number.POSITIVE_INFINITY;
    this.ringBuffer.clear();
    this.followUpUntil = 0;
    return this.pausedUntil;
  }

  resume() {
    this.pausedUntil = 0;
  }

  isPaused(now = Date.now()) {
    if (this.pausedUntil === 0) return false;
    if (now >= this.pausedUntil) {
      this.pausedUntil = 0;
      return false;
    }
    return true;
  }

  setAwaitingResponse(isOpen, windowMs = this.listenWindowMs, now = Date.now()) {
    this.confirmationOpen = Boolean(isOpen);
    this.awaitingResponseUntil = isOpen ? now + Math.max(0, windowMs) : 0;
  }

  setActivityState({ speaking, acting } = {}) {
    if (typeof speaking === "boolean") this.speaking = speaking;
    if (typeof acting === "boolean") this.acting = acting;
  }

  openFollowUpWindow(now = Date.now()) {
    if (this.followUpWindowMs <= 0) {
      this.followUpUntil = 0;
      return 0;
    }
    this.followUpUntil = now + this.followUpWindowMs;
    return this.followUpUntil;
  }

  pushAudio(chunk, now = Date.now()) {
    if (this.isPaused(now)) {
      this.ringBuffer.clear();
      return;
    }
    this.ringBuffer.push(chunk);
  }

  /**
   * Stage-1 gate check for an utterance transcript.
   * Never authorizes irreversible actions via bypass without explicit confirmation.
   */
  detect(transcript, options = {}) {
    const now = typeof options.now === "number" ? options.now : Date.now();
    const confidence =
      typeof options.confidence === "number" ? options.confidence : 1.0;
    const speaking =
      typeof options.speaking === "boolean" ? options.speaking : this.speaking;
    const acting =
      typeof options.acting === "boolean" ? options.acting : this.acting;
    const irreversible = Boolean(options.irreversible);
    const confirmed = options.confirmed === true;

    if (this.isPaused(now)) {
      this.ringBuffer.clear();
      return {
        triggered: false,
        phrase: null,
        command: "",
        bypass: false,
        reason: "paused",
      };
    }

    const raw = typeof transcript === "string" ? transcript.trim() : "";
    if (!raw) {
      return {
        triggered: false,
        phrase: null,
        command: "",
        bypass: false,
        reason: "empty",
      };
    }

    if (confidence < this.threshold) {
      return {
        triggered: false,
        phrase: null,
        command: "",
        bypass: false,
        reason: "below_sensitivity_threshold",
      };
    }

    // Primary check: explicit approved wake phrase.
    const wakeMatch = matchWakePhrase(raw);
    if (wakeMatch) {
      if (this.followUpWindowMs > 0) {
        this.openFollowUpWindow(now);
      }
      if (!wakeMatch.command) {
        return {
          triggered: true,
          phrase: wakeMatch.phrase,
          command: "",
          listenWindowMs: this.listenWindowMs,
          bypass: false,
          reason: "wake_word",
        };
      }
      return {
        triggered: true,
        phrase: wakeMatch.phrase,
        command: wakeMatch.command,
        bypass: false,
        reason: "wake_word",
      };
    }

    // Bypass (b): "stop" / "ruko" / "रुको" while speaking or acting.
    if (speaking || acting) {
      const stopWord = matchStopWord(raw);
      if (stopWord) {
        return {
          triggered: true,
          phrase: stopWord,
          command: "stop",
          bypass: true,
          reason: "barge_in_stop",
        };
      }
    }

    // Bypass (a): open question / confirmation window.
    const awaitingOpen =
      this.confirmationOpen ||
      (this.awaitingResponseUntil > 0 && now <= this.awaitingResponseUntil);
    if (awaitingOpen) {
      if (irreversible && !confirmed) {
        return {
          triggered: false,
          phrase: null,
          command: "",
          bypass: false,
          blocked: true,
          reason: "irreversible_requires_confirmation",
        };
      }
      return {
        triggered: true,
        phrase: null,
        command: raw,
        bypass: true,
        reason: "awaiting_response",
      };
    }

    // Bypass (c): optional follow-up window (default OFF, 0..15 s).
    if (this.followUpWindowMs > 0 && now <= this.followUpUntil) {
      if (irreversible && !confirmed) {
        return {
          triggered: false,
          phrase: null,
          command: "",
          bypass: false,
          blocked: true,
          reason: "irreversible_requires_confirmation",
        };
      }
      return {
        triggered: true,
        phrase: null,
        command: raw,
        bypass: true,
        reason: "follow_up_window",
      };
    }

    return {
      triggered: false,
      phrase: null,
      command: "",
      bypass: false,
      reason: "no_wake_phrase",
    };
  }

  /**
   * Two-stage gate runner: invokes `mainStt` ONLY when Stage 1 passes.
   */
  process(transcript, { mainStt, ...options } = {}) {
    const decision = this.detect(transcript, options);
    if (!decision.triggered) {
      return {
        ...decision,
        mainSttInvoked: false,
        action: null,
      };
    }

    let action = null;
    let mainSttInvoked = false;
    if (typeof mainStt === "function") {
      mainSttInvoked = true;
      action = mainStt({
        phrase: decision.phrase,
        command: decision.command,
        bypass: decision.bypass,
        reason: decision.reason,
        preWakeAudio: this.ringBuffer.snapshot(),
      });
    }

    return {
      ...decision,
      mainSttInvoked,
      action,
    };
  }
}

module.exports = {
  DEFAULT_BYTES_PER_SAMPLE,
  DEFAULT_LISTEN_WINDOW_MS,
  DEFAULT_SAMPLE_RATE,
  MAX_FOLLOW_UP_WINDOW_MS,
  MAX_PRE_WAKE_SECONDS,
  PreWakeRingBuffer,
  SENSITIVITY_THRESHOLDS,
  STOP_WORDS,
  WAKE_PHRASES,
  WakeDetector,
  matchStopWord,
  matchWakePhrase,
};
