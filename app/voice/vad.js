"use strict";

const {
  DEFAULT_TARGET_RATE,
  toFloat32Samples,
  computeLevel,
  rmsToDbfs,
} = require("./mic-pipeline");

/**
 * Circular ring buffer storing raw mono float32 PCM for pre-roll (default 300 ms).
 * Ensures the very first syllable of an utterance is never clipped.
 */
class PreRollRingBuffer {
  constructor(sampleRate = DEFAULT_TARGET_RATE, durationMs = 300) {
    this.sampleRate = sampleRate;
    this.durationMs = durationMs;
    this.capacity = Math.max(1, Math.round((sampleRate * durationMs) / 1000));
    this.buffer = new Float32Array(this.capacity);
    this.writePos = 0;
    this.filled = 0;
  }

  push(input) {
    const samples = toFloat32Samples(input);
    for (let i = 0; i < samples.length; i++) {
      this.buffer[this.writePos] = samples[i];
      this.writePos = (this.writePos + 1) % this.capacity;
      if (this.filled < this.capacity) this.filled++;
    }
  }

  read() {
    const out = new Float32Array(this.filled);
    if (this.filled === 0) return out;
    const start = (this.writePos - this.filled + this.capacity) % this.capacity;
    const firstChunk = Math.min(this.filled, this.capacity - start);
    out.set(this.buffer.subarray(start, start + firstChunk), 0);
    if (firstChunk < this.filled) {
      out.set(this.buffer.subarray(0, this.filled - firstChunk), firstChunk);
    }
    return out;
  }

  clear() {
    this.writePos = 0;
    this.filled = 0;
    this.buffer.fill(0);
  }
}

function concatFloat32(chunks) {
  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
  const out = new Float32Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], offset);
    offset += chunks[i].length;
  }
  return out;
}

/**
 * Adaptive noise-floor Voice Activity Detector with:
 * - 300 ms pre-roll ring buffer
 * - tuned end-of-speech hangover
 * - clipping detector
 * - instant energy-safe barge-in detector with echo-gate playback margin
 */
class AdaptiveVAD {
  constructor({
    sampleRate = DEFAULT_TARGET_RATE,
    preRollMs = 300,
    hangoverMs = 550,
    minSpeechMs = 60,
    maxSpeechMs = 30000,
    initialNoiseFloorDbfs = -52,
    minNoiseFloorDbfs = -70,
    maxNoiseFloorDbfs = -25,
    startMarginDb = 10,
    endMarginDb = 6,
    bargeInMarginDb = 14,
    bargeInOnsetMs = 80,
    echoTailMarginDb = 10,
    clipThreshold = 0.985,
    clipRatioThreshold = 0.02,
    floorDropRate = 0.25,
    floorRiseRate = 0.02,
  } = {}) {
    this.sampleRate = sampleRate;
    this.preRollMs = preRollMs;
    this.hangoverMs = hangoverMs;
    this.minSpeechMs = minSpeechMs;
    this.maxSpeechMs = maxSpeechMs;
    this.noiseFloorDbfs = initialNoiseFloorDbfs;
    this.minNoiseFloorDbfs = minNoiseFloorDbfs;
    this.maxNoiseFloorDbfs = maxNoiseFloorDbfs;
    this.startMarginDb = startMarginDb;
    this.endMarginDb = endMarginDb;
    this.bargeInMarginDb = bargeInMarginDb;
    this.bargeInOnsetMs = bargeInOnsetMs;
    this.echoTailMarginDb = echoTailMarginDb;
    this.clipThreshold = clipThreshold;
    this.clipRatioThreshold = clipRatioThreshold;
    this.floorDropRate = floorDropRate;
    this.floorRiseRate = floorRiseRate;

    this.preRoll = new PreRollRingBuffer(sampleRate, preRollMs);
    this.reset();
  }

  reset() {
    this.speaking = false;
    this.chunks = [];
    this.speechSamples = 0;
    this.onsetSamples = 0;
    this.silenceSamples = 0;
    this.bargeInSamples = 0;
    this.clippedEvents = 0;
    this.preRoll.clear();
  }

  getThresholds(playbackState = null) {
    const baseStart = this.noiseFloorDbfs + this.startMarginDb;
    const baseEnd = this.noiseFloorDbfs + this.endMarginDb;
    const playbackPlaying = Boolean(playbackState?.playing);
    const inEchoTail = Boolean(playbackState?.inEchoTail);
    const echoLevelDb = Number.isFinite(playbackState?.estimatedEchoDbfs)
      ? playbackState.estimatedEchoDbfs
      : -Infinity;

    let bargeInThresholdDb = Math.max(
      this.noiseFloorDbfs + this.bargeInMarginDb,
      -34,
    );
    if (playbackPlaying) {
      bargeInThresholdDb = Math.max(
        bargeInThresholdDb,
        echoLevelDb + this.bargeInMarginDb,
      );
    } else if (inEchoTail) {
      bargeInThresholdDb = Math.max(
        bargeInThresholdDb,
        echoLevelDb + this.echoTailMarginDb,
      );
    }
    return {
      noiseFloorDbfs: this.noiseFloorDbfs,
      startThresholdDb: baseStart,
      endThresholdDb: baseEnd,
      bargeInThresholdDb,
    };
  }

  _updateNoiseFloor(dbfs) {
    if (this.speaking) return;
    if (!Number.isFinite(dbfs) || dbfs <= -115) return;
    const clamped = Math.max(
      this.minNoiseFloorDbfs,
      Math.min(this.maxNoiseFloorDbfs, dbfs),
    );
    if (clamped < this.noiseFloorDbfs) {
      this.noiseFloorDbfs += (clamped - this.noiseFloorDbfs) * this.floorDropRate;
    } else if (clamped < this.noiseFloorDbfs + this.startMarginDb) {
      this.noiseFloorDbfs += (clamped - this.noiseFloorDbfs) * this.floorRiseRate;
    }
  }

  /**
   * Energy-safe barge-in detection while TTS playback or echo tail is active.
   */
  isBargeIn(input, playbackState = null) {
    const samples = toFloat32Samples(input);
    const frameMs = (samples.length / this.sampleRate) * 1000;
    const level = computeLevel(samples, { clipThreshold: this.clipThreshold });
    const thresholds = this.getThresholds(playbackState);
    if (level.dbfs >= thresholds.bargeInThresholdDb && !level.silent) {
      this.bargeInSamples += samples.length;
    } else {
      this.bargeInSamples = 0;
    }
    const accumulatedMs = (this.bargeInSamples / this.sampleRate) * 1000;
    const triggered = accumulatedMs >= this.bargeInOnsetMs;
    return {
      bargeIn: triggered,
      dbfs: level.dbfs,
      thresholdDb: thresholds.bargeInThresholdDb,
      accumulatedMs,
      frameMs,
    };
  }

  /**
   * Process one mono PCM frame.
   * Returns an event summary including `events` array:
   * - { type: "clip", ratio, peak }
   * - { type: "barge_in", dbfs, thresholdDb }
   * - { type: "speech_start", audio: Float32Array (pre-roll + current frame) }
   * - { type: "speech_end", audio: Float32Array (full utterance w/ pre-roll), durationMs, clipped }
   */
  processFrame(input, { playbackState = null } = {}) {
    const samples = toFloat32Samples(input);
    const level = computeLevel(samples, { clipThreshold: this.clipThreshold });
    const events = [];

    const isClipped =
      level.clipped && level.clippedRatio >= this.clipRatioThreshold;
    if (isClipped) {
      this.clippedEvents++;
      events.push({
        type: "clip",
        ratio: level.clippedRatio,
        peak: level.peak,
      });
    }

    const playbackActive = Boolean(
      playbackState?.playing || playbackState?.inEchoTail,
    );
    const thresholds = this.getThresholds(playbackState);
    let bargeInTriggered = false;

    if (playbackActive) {
      const bi = this.isBargeIn(samples, playbackState);
      if (bi.bargeIn) {
        bargeInTriggered = true;
        this.bargeInSamples = 0;
        events.push({
          type: "barge_in",
          dbfs: bi.dbfs,
          thresholdDb: bi.thresholdDb,
        });
      }
    } else {
      this.bargeInSamples = 0;
    }

    const effectiveStartDb =
      playbackActive && !bargeInTriggered
        ? thresholds.bargeInThresholdDb
        : thresholds.startThresholdDb;

    if (!this.speaking) {
      if (level.dbfs >= effectiveStartDb && !level.silent) {
        this.onsetSamples += samples.length;
        const onsetMs = (this.onsetSamples / this.sampleRate) * 1000;
        if (bargeInTriggered || onsetMs >= this.minSpeechMs) {
          const preRollAudio = this.preRoll.read();
          const startChunk = concatFloat32([preRollAudio, samples]);
          this.speaking = true;
          this.silenceSamples = 0;
          this.onsetSamples = 0;
          this.chunks = [startChunk];
          this.speechSamples = startChunk.length;
          events.push({
            type: "speech_start",
            audio: startChunk,
            preRollSamples: preRollAudio.length,
            dbfs: level.dbfs,
          });
        } else {
          this.preRoll.push(samples);
        }
      } else {
        this.onsetSamples = 0;
        if (!playbackActive) this._updateNoiseFloor(level.dbfs);
        this.preRoll.push(samples);
      }
    } else {
      this.chunks.push(new Float32Array(samples));
      this.speechSamples += samples.length;
      if (level.dbfs >= thresholds.endThresholdDb && !level.silent) {
        this.silenceSamples = 0;
      } else {
        this.silenceSamples += samples.length;
      }
      const silenceMs = (this.silenceSamples / this.sampleRate) * 1000;
      const speechMs = (this.speechSamples / this.sampleRate) * 1000;
      if (silenceMs >= this.hangoverMs || speechMs >= this.maxSpeechMs) {
        const audio = concatFloat32(this.chunks);
        const reason = speechMs >= this.maxSpeechMs ? "max_length" : "hangover";
        events.push({
          type: "speech_end",
          audio,
          durationMs: speechMs,
          reason,
          clipped: this.clippedEvents > 0,
        });
        this.speaking = false;
        this.chunks = [];
        this.speechSamples = 0;
        this.silenceSamples = 0;
        this.clippedEvents = 0;
        this.preRoll.clear();
      }
    }

    return {
      speaking: this.speaking,
      dbfs: level.dbfs,
      rms: level.rms,
      noiseFloorDbfs: this.noiseFloorDbfs,
      startThresholdDb: thresholds.startThresholdDb,
      endThresholdDb: thresholds.endThresholdDb,
      clipped: isClipped,
      events,
    };
  }

  /**
   * Flush any active utterance immediately (e.g., on manual stop or end of stream).
   */
  flush() {
    if (!this.speaking || this.chunks.length === 0) return null;
    const audio = concatFloat32(this.chunks);
    const durationMs = (audio.length / this.sampleRate) * 1000;
    const event = {
      type: "speech_end",
      audio,
      durationMs,
      reason: "flush",
      clipped: this.clippedEvents > 0,
    };
    this.speaking = false;
    this.chunks = [];
    this.speechSamples = 0;
    this.silenceSamples = 0;
    this.clippedEvents = 0;
    this.preRoll.clear();
    return event;
  }

  getStats() {
    return {
      speaking: this.speaking,
      noiseFloorDbfs: this.noiseFloorDbfs,
      preRollCapacity: this.preRoll.capacity,
      preRollMs: this.preRollMs,
      hangoverMs: this.hangoverMs,
      rmsFloor: Math.pow(10, this.noiseFloorDbfs / 20),
      rmsFloorDbfs: rmsToDbfs(Math.pow(10, this.noiseFloorDbfs / 20)),
    };
  }
}

module.exports = {
  PreRollRingBuffer,
  AdaptiveVAD,
};
