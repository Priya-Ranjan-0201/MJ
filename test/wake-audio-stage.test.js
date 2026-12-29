"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { AudioWakeStage } = require("../app/voice/wake-audio-stage");

const SAMPLE_RATE = 16000;
const FRAME_LEN = 3200; // 200 ms @ 16 kHz mono

function makeSilence(len = FRAME_LEN) {
  return new Int16Array(len);
}

function makeHum(freqHz = 50, amp = 0.25, len = FRAME_LEN) {
  const out = new Int16Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Math.round(
      Math.sin((2 * Math.PI * freqHz * i) / SAMPLE_RATE) * amp * 32767,
    );
  }
  return out;
}

function makePureTone(freqHz = 440, amp = 0.35, len = FRAME_LEN) {
  const out = new Int16Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = Math.round(
      Math.sin((2 * Math.PI * freqHz * i) / SAMPLE_RATE) * amp * 32767,
    );
  }
  return out;
}

// Deterministic LCG PRNG for reproducible broadband white noise (zero randomness flake).
function makeBroadbandNoise(amp = 0.3, len = FRAME_LEN) {
  const out = new Int16Array(len);
  let seed = 0x12345678;
  for (let i = 0; i < len; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const sample = (seed / 0xffffffff) * 2 - 1;
    out[i] = Math.round(sample * amp * 32767);
  }
  return out;
}

// Synthetic speech-like multi-harmonic burst with syllable envelope modulation.
function makeSpeechBurst(len = FRAME_LEN) {
  const out = new Int16Array(len);
  for (let i = 0; i < len; i += 1) {
    const t = i / SAMPLE_RATE;
    // Syllable envelope pulsing ~6 Hz.
    const env = 0.2 + 0.8 * Math.pow(Math.sin(Math.PI * (t / (len / SAMPLE_RATE))), 2) *
      (0.5 + 0.5 * Math.sin(2 * Math.PI * 6 * t));
    const harmonic =
      0.5 * Math.sin(2 * Math.PI * 220 * t) +
      0.3 * Math.sin(2 * Math.PI * 580 * t) +
      0.2 * Math.sin(2 * Math.PI * 1180 * t);
    out[i] = Math.round(env * harmonic * 0.65 * 32767);
  }
  return out;
}

test("Stage 1 rejects silence, hum, pure tone, and broadband noise with 0 downstream calls", () => {
  const stage = new AudioWakeStage();
  let wakeChecks = 0;
  let sttCalls = 0;

  const nonSpeechFrames = [
    ["silence", makeSilence()],
    ["low_level_hum", makeHum(50, 0.25)],
    ["pure_tone_440", makePureTone(440, 0.35)],
    ["pure_tone_1000", makePureTone(1000, 0.35)],
    ["broadband_noise", makeBroadbandNoise(0.3)],
  ];

  for (const [label, frame] of nonSpeechFrames) {
    const res = stage.processFrame(frame, {
      now: 1000,
      wakeTextCheck: () => {
        wakeChecks += 1;
        return "Hey MJ open chrome";
      },
      mainStt: () => {
        sttCalls += 1;
        return "open_app:chrome";
      },
    });
    assert.equal(res.stage1Passed, false, `expected Stage 1 reject for ${label}`);
    assert.equal(res.wakeTextCheckInvoked, false, `wakeTextCheck must not run for ${label}`);
    assert.equal(res.mainSttInvoked, false, `mainStt must not run for ${label}`);
    assert.equal(res.action, null);
  }

  assert.equal(wakeChecks, 0);
  assert.equal(sttCalls, 0);

  const m = stage.metrics;
  assert.equal(m.framesSeen, nonSpeechFrames.length);
  assert.equal(m.stage1Passed, 0);
  assert.equal(m.stage1Rejected, nonSpeechFrames.length);
  assert.equal(m.mainSttCalls, 0);
  assert.equal(m.actions, 0);
  assert.ok(m.avgStage1Us >= 0);
});

test("Stage 1 passes speech bursts to Stage 2; non-wake and bare MJ stay rejected", () => {
  const stage = new AudioWakeStage();
  const speech = makeSpeechBurst();
  let wakeChecks = 0;
  let sttCalls = 0;

  for (const utterance of ["hello world", "MJ", "open chrome", "Hi MJ"]) {
    const res = stage.processFrame(speech, {
      now: 2000,
      wakeTextCheck: () => {
        wakeChecks += 1;
        return utterance;
      },
      mainStt: () => {
        sttCalls += 1;
        return "should_not_run";
      },
    });
    assert.equal(res.stage1Passed, true);
    assert.equal(res.wakeTextCheckInvoked, true);
    assert.equal(res.triggered, false);
    assert.equal(res.mainSttInvoked, false);
    assert.equal(res.action, null);
  }

  assert.equal(wakeChecks, 4);
  assert.equal(sttCalls, 0);
  assert.equal(stage.metrics.stage1Passed, 4);
  assert.equal(stage.metrics.mainSttCalls, 0);
});

test("wake phrase + same-breath command passes Stage 1 and Stage 2 and records metrics", () => {
  const stage = new AudioWakeStage();
  const speech = makeSpeechBurst();

  const res = stage.processFrame(speech, {
    now: 3000,
    wakeTextCheck: () => "Mishu, Spotify band karo",
    mainStt: ({ command }) => `close_app:${command}`,
  });

  assert.equal(res.stage1Passed, true);
  assert.equal(res.triggered, true);
  assert.equal(res.phrase, "mishu");
  assert.equal(res.command, "Spotify band karo");
  assert.equal(res.mainSttInvoked, true);
  assert.equal(res.action, "close_app:Spotify band karo");

  const m = stage.metrics;
  assert.equal(m.framesSeen, 1);
  assert.equal(m.stage1Passed, 1);
  assert.equal(m.stage1Rejected, 0);
  assert.equal(m.mainSttCalls, 1);
  assert.equal(m.actions, 1);
  assert.ok(m.avgStage1Us > 0);
});

test("pause clears ring buffer and blocks speech; resume re-enables detection", () => {
  const stage = new AudioWakeStage();
  const speech = makeSpeechBurst();

  // Push one non-wake speech frame so ring buffer has bytes.
  stage.processFrame(speech, { now: 4000, wakeTextCheck: () => "not wake" });
  assert.ok(stage.wakeDetector.ringBuffer.byteLength > 0);

  stage.pause(5000, 4000);
  assert.equal(stage.isPaused(4500), true);
  assert.equal(stage.wakeDetector.ringBuffer.byteLength, 0);
  assert.equal(stage.wakeDetector.ringBuffer._buffer.every((b) => b === 0), true);

  let wakeChecks = 0;
  const pausedRes = stage.processFrame(speech, {
    now: 4500,
    wakeTextCheck: () => {
      wakeChecks += 1;
      return "Hey MJ open chrome";
    },
  });
  assert.equal(pausedRes.stage1Passed, false);
  assert.equal(pausedRes.stage1Reason, "paused");
  assert.equal(wakeChecks, 0);

  stage.resume();
  const resumedRes = stage.processFrame(speech, {
    now: 4600,
    wakeTextCheck: () => "Hey MJ open chrome",
    mainStt: ({ command }) => `open_app:${command}`,
  });
  assert.equal(resumedRes.stage1Passed, true);
  assert.equal(resumedRes.triggered, true);
  assert.equal(resumedRes.action, "open_app:open chrome");
});

test("irreversible action bypass remains hard-stopped without explicit confirmation", () => {
  const stage = new AudioWakeStage();
  const speech = makeSpeechBurst();
  stage.wakeDetector.setAwaitingResponse(true, 5000, 5000);

  const blocked = stage.processFrame(speech, {
    now: 5500,
    irreversible: true,
    confirmed: false,
    wakeTextCheck: () => "delete everything",
    mainStt: () => "BAD_DELETE",
  });
  assert.equal(blocked.stage1Passed, true);
  assert.equal(blocked.triggered, false);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.reason, "irreversible_requires_confirmation");
  assert.equal(blocked.mainSttInvoked, false);
  assert.equal(blocked.action, null);
  assert.equal(stage.metrics.mainSttCalls, 0);
  assert.equal(stage.metrics.actions, 0);
});
