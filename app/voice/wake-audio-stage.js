"use strict";

/**
 * Pure-JS, zero-network, zero-Whisper Stage-1 audio energy + ZCR/envelope
 * speech-activity pre-gate wrapping `app/voice/wake-detector.js`.
 *
 * - Raw 16 kHz mono PCM frames are pushed ONLY into the <= 3 s in-memory
 *   PreWakeRingBuffer (never persisted, logged, or sent over network).
 * - Rejects silence, low-level hum, steady pure tones, and flat broadband
 *   noise in Stage 1 with 0 calls to wakeTextCheck, 0 calls to mainStt, and
 *   0 actions.
 * - Passes speech-like bursts to Stage 2 (WakeDetector), preserving strict
 *   "Hey MJ" / "Mishu" wake-phrase enforcement and irreversible hard-stops.
 */

const { performance } = require("node:perf_hooks");
const { WakeDetector } = require("./wake-detector");

const DEFAULT_SAMPLE_RATE = 16000;
const DEFAULT_MIN_RMS = 0.02;
const DEFAULT_MIN_ZCR = 0.02;
const DEFAULT_MAX_ZCR = 0.28;
const DEFAULT_MIN_SUBFRAME_CV = 0.08;
const DEFAULT_PURE_TONE_MAX_CREST = 1.6;
const DEFAULT_SUBFRAMES = 8;

function toInt16Samples(frame) {
  if (frame instanceof Int16Array) {
    return frame;
  }
  if (Buffer.isBuffer(frame)) {
    const sampleCount = Math.floor(frame.byteLength / 2);
    const out = new Int16Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      out[i] = frame.readInt16LE(i * 2);
    }
    return out;
  }
  if (frame instanceof Uint8Array) {
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const sampleCount = Math.floor(frame.byteLength / 2);
    const out = new Int16Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      out[i] = view.getInt16(i * 2, true);
    }
    return out;
  }
  return new Int16Array(0);
}

function toPcmBytes(frame) {
  if (frame instanceof Int16Array) {
    return new Uint8Array(frame.buffer, frame.byteOffset, frame.byteLength);
  }
  if (frame instanceof Uint8Array) {
    return frame;
  }
  return new Uint8Array(0);
}

/**
 * Compute lightweight acoustic features for a 16 kHz mono Int16 PCM frame.
 */
function analyzePcmFrame(frame, subframeCount = DEFAULT_SUBFRAMES) {
  const samples = toInt16Samples(frame);
  const n = samples.length;
  if (n === 0) {
    return {
      rms: 0,
      peak: 0,
      zcr: 0,
      crestFactor: 0,
      subframeCV: 0,
      spectralRatio: 0,
      sampleCount: 0,
    };
  }

  let sumSq = 0;
  let peak = 0;
  let crossings = 0;
  let prev = samples[0] / 32768;
  sumSq += prev * prev;
  peak = Math.abs(prev);

  // First-difference energy vs total energy estimates high-frequency content
  // (flat broadband noise has high diff energy ratio; voiced speech is lower).
  let diffSq = 0;

  for (let i = 1; i < n; i += 1) {
    const cur = samples[i] / 32768;
    sumSq += cur * cur;
    const absCur = Math.abs(cur);
    if (absCur > peak) peak = absCur;
    if ((cur >= 0 && prev < 0) || (cur < 0 && prev >= 0)) {
      crossings += 1;
    }
    const d = cur - prev;
    diffSq += d * d;
    prev = cur;
  }

  const rms = Math.sqrt(sumSq / n);
  const zcr = n > 1 ? crossings / (n - 1) : 0;
  const crestFactor = rms > 0 ? peak / rms : 0;
  const spectralRatio = sumSq > 0 ? diffSq / sumSq : 0;

  const numSub = Math.max(2, Math.min(subframeCount, n));
  const subSize = Math.floor(n / numSub);
  let subMean = 0;
  const subRms = new Float64Array(numSub);
  for (let s = 0; s < numSub; s += 1) {
    const start = s * subSize;
    const end = s === numSub - 1 ? n : start + subSize;
    let sSumSq = 0;
    for (let i = start; i < end; i += 1) {
      const v = samples[i] / 32768;
      sSumSq += v * v;
    }
    const val = Math.sqrt(sSumSq / Math.max(1, end - start));
    subRms[s] = val;
    subMean += val;
  }
  subMean /= numSub;

  let subVar = 0;
  for (let s = 0; s < numSub; s += 1) {
    const diff = subRms[s] - subMean;
    subVar += diff * diff;
  }
  const subframeCV = subMean > 0 ? Math.sqrt(subVar / numSub) / subMean : 0;

  return {
    rms,
    peak,
    zcr,
    crestFactor,
    subframeCV,
    spectralRatio,
    sampleCount: n,
  };
}

class AudioWakeStage {
  constructor(options = {}) {
    this.sampleRate =
      Number.isInteger(options.sampleRate) && options.sampleRate > 0
        ? options.sampleRate
        : DEFAULT_SAMPLE_RATE;
    this.minRms =
      typeof options.minRms === "number" ? options.minRms : DEFAULT_MIN_RMS;
    this.minZcr =
      typeof options.minZcr === "number" ? options.minZcr : DEFAULT_MIN_ZCR;
    this.maxZcr =
      typeof options.maxZcr === "number" ? options.maxZcr : DEFAULT_MAX_ZCR;
    this.minSubframeCV =
      typeof options.minSubframeCV === "number"
        ? options.minSubframeCV
        : DEFAULT_MIN_SUBFRAME_CV;
    this.pureToneMaxCrest =
      typeof options.pureToneMaxCrest === "number"
        ? options.pureToneMaxCrest
        : DEFAULT_PURE_TONE_MAX_CREST;
    this.maxSpectralRatio =
      typeof options.maxSpectralRatio === "number"
        ? options.maxSpectralRatio
        : 1.3;

    this.wakeDetector =
      options.wakeDetector instanceof WakeDetector
        ? options.wakeDetector
        : new WakeDetector({
            sampleRate: this.sampleRate,
            bytesPerSample: 2,
            ...(options.wakeOptions || {}),
          });

    this._metrics = {
      framesSeen: 0,
      stage1Passed: 0,
      stage1Rejected: 0,
      mainSttCalls: 0,
      actions: 0,
      totalStage1Us: 0,
    };
  }

  get metrics() {
    return {
      framesSeen: this._metrics.framesSeen,
      stage1Passed: this._metrics.stage1Passed,
      stage1Rejected: this._metrics.stage1Rejected,
      mainSttCalls: this._metrics.mainSttCalls,
      actions: this._metrics.actions,
      avgStage1Us:
        this._metrics.framesSeen > 0
          ? this._metrics.totalStage1Us / this._metrics.framesSeen
          : 0,
    };
  }

  resetMetrics() {
    this._metrics.framesSeen = 0;
    this._metrics.stage1Passed = 0;
    this._metrics.stage1Rejected = 0;
    this._metrics.mainSttCalls = 0;
    this._metrics.actions = 0;
    this._metrics.totalStage1Us = 0;
  }

  pause(durationMs = Number.POSITIVE_INFINITY, now = Date.now()) {
    return this.wakeDetector.pause(durationMs, now);
  }

  resume() {
    this.wakeDetector.resume();
  }

  isPaused(now = Date.now()) {
    return this.wakeDetector.isPaused(now);
  }

  /**
   * Stage-1 pure-JS acoustic pre-gate.
   */
  evaluateStage1(frame) {
    const startNs = performance.now();
    const features = analyzePcmFrame(frame);
    let passed = false;
    let reason = "speech_activity";

    if (features.sampleCount === 0 || features.rms < this.minRms) {
      reason = "silence_or_low_energy";
    } else if (features.zcr < this.minZcr) {
      reason = "low_frequency_hum";
    } else if (
      features.zcr > this.maxZcr ||
      features.spectralRatio > this.maxSpectralRatio
    ) {
      reason = "broadband_noise";
    } else if (
      features.subframeCV < this.minSubframeCV &&
      features.crestFactor < this.pureToneMaxCrest
    ) {
      reason = "pure_tone";
    } else {
      passed = true;
    }

    const elapsedUs = (performance.now() - startNs) * 1000;
    return { passed, reason, features, elapsedUs };
  }

  /**
   * Process a 16 kHz mono PCM frame through Stage 1 (acoustic gate) and,
   * only if passed, Stage 2 (wakeTextCheck -> WakeDetector -> optional mainStt).
   */
  processFrame(frame, options = {}) {
    const now = typeof options.now === "number" ? options.now : Date.now();
    const { wakeTextCheck, mainStt, ...wakeOptions } = options;

    this._metrics.framesSeen += 1;

    if (this.wakeDetector.isPaused(now)) {
      this.wakeDetector.ringBuffer.clear();
      this._metrics.stage1Rejected += 1;
      return {
        stage1Passed: false,
        stage1Reason: "paused",
        triggered: false,
        mainSttInvoked: false,
        action: null,
        wakeTextCheckInvoked: false,
      };
    }

    // Keep raw audio strictly in the <= 3 s in-memory ring buffer.
    this.wakeDetector.pushAudio(toPcmBytes(frame), now);

    const stage1 = this.evaluateStage1(frame);
    this._metrics.totalStage1Us += stage1.elapsedUs;

    if (!stage1.passed) {
      this._metrics.stage1Rejected += 1;
      return {
        stage1Passed: false,
        stage1Reason: stage1.reason,
        features: stage1.features,
        triggered: false,
        mainSttInvoked: false,
        wakeTextCheckInvoked: false,
        action: null,
      };
    }

    this._metrics.stage1Passed += 1;

    let wakeTextCheckInvoked = false;
    let transcript = "";
    if (typeof wakeTextCheck === "function") {
      wakeTextCheckInvoked = true;
      transcript = wakeTextCheck(frame, stage1.features) || "";
    }

    const result = this.wakeDetector.process(transcript, {
      ...wakeOptions,
      now,
      mainStt:
        typeof mainStt === "function"
          ? (payload) => {
              this._metrics.mainSttCalls += 1;
              const actionResult = mainStt(payload);
              if (actionResult !== null && actionResult !== undefined) {
                this._metrics.actions += 1;
              }
              return actionResult;
            }
          : undefined,
    });

    return {
      ...result,
      stage1Passed: true,
      stage1Reason: stage1.reason,
      features: stage1.features,
      wakeTextCheckInvoked,
    };
  }
}

module.exports = {
  AudioWakeStage,
  DEFAULT_MAX_ZCR,
  DEFAULT_MIN_RMS,
  DEFAULT_MIN_SUBFRAME_CV,
  DEFAULT_MIN_ZCR,
  DEFAULT_PURE_TONE_MAX_CREST,
  DEFAULT_SAMPLE_RATE,
  analyzePcmFrame,
};
