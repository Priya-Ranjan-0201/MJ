"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_PRE_WAKE_SECONDS,
  PreWakeRingBuffer,
  WakeDetector,
} = require("../app/voice/wake-detector");

test("accepts all approved EN/HI/Hinglish wake phrases (case/punctuation/whitespace tolerant)", () => {
  const detector = new WakeDetector();
  const cases = [
    ["Hey MJ", "hey mj"],
    ["  hey,   mj!  ", "hey mj"],
    ["HEY EM JAY", "hey em jay"],
    ["hey... em-jay!", "hey em jay"],
    ["हे एमजे", "हे एमजे"],
    ["हे, एमजे!", "हे एमजे"],
    ["Mishu", "mishu"],
    ["  mishu... ", "mishu"],
    ["MISHOO", "mishoo"],
    ["मिशु", "मिशु"],
    ["मीशू!", "मीशू"],
  ];

  for (const [input, expectedPhrase] of cases) {
    const res = detector.detect(input, { now: 1000 });
    assert.equal(res.triggered, true, `expected wake for ${JSON.stringify(input)}`);
    assert.equal(res.phrase, expectedPhrase);
    assert.equal(res.command, "");
    assert.equal(res.listenWindowMs, 5000);
    assert.equal(res.bypass, false);
  }
});

test("rejects bare MJ, unapproved greetings, and partial substrings", () => {
  const detector = new WakeDetector();
  let sttCalls = 0;
  const rejected = [
    "MJ",
    "mj open chrome",
    "Hi MJ",
    "Hello MJ",
    "Ok MJ",
    "open chrome",
    "mishush open chrome",
    "amishu please",
    "stop",
    "ruko",
    "रुको",
    "",
  ];

  for (const input of rejected) {
    const res = detector.process(input, {
      now: 1000,
      mainStt: () => {
        sttCalls += 1;
        return "SHOULD_NOT_RUN";
      },
    });
    assert.equal(res.triggered, false, `expected reject for ${JSON.stringify(input)}`);
    assert.equal(res.mainSttInvoked, false);
    assert.equal(res.action, null);
  }
  assert.equal(sttCalls, 0);
});

test("strips wake phrase cleanly for same-breath commands", () => {
  const detector = new WakeDetector();
  const res1 = detector.detect("Hey MJ, open Chrome", { now: 1000 });
  assert.equal(res1.triggered, true);
  assert.equal(res1.phrase, "hey mj");
  assert.equal(res1.command, "open Chrome");

  const res2 = detector.detect("Mishu: Spotify band karo", { now: 2000 });
  assert.equal(res2.triggered, true);
  assert.equal(res2.phrase, "mishu");
  assert.equal(res2.command, "Spotify band karo");

  const res3 = detector.detect("हे एमजे, आवाज़ कम करो", { now: 3000 });
  assert.equal(res3.triggered, true);
  assert.equal(res3.phrase, "हे एमजे");
  assert.equal(res3.command, "आवाज़ कम करो");
});

test("two-stage process invokes mainStt only on wake and passes pre-wake audio", () => {
  const detector = new WakeDetector();
  detector.pushAudio(new Uint8Array([1, 2, 3, 4]), 1000);

  let sttCalls = 0;
  let captured = null;
  const miss = detector.process("random background speech", {
    now: 1100,
    mainStt: () => {
      sttCalls += 1;
      return "bad";
    },
  });
  assert.equal(miss.triggered, false);
  assert.equal(miss.mainSttInvoked, false);
  assert.equal(sttCalls, 0);

  const hit = detector.process("Hey MJ, notepad kholo", {
    now: 1200,
    mainStt: (payload) => {
      sttCalls += 1;
      captured = payload;
      return "open_app:notepad";
    },
  });
  assert.equal(hit.triggered, true);
  assert.equal(hit.mainSttInvoked, true);
  assert.equal(hit.action, "open_app:notepad");
  assert.equal(sttCalls, 1);
  assert.deepEqual(Array.from(captured.preWakeAudio), [1, 2, 3, 4]);
});

test("ring buffer caps at <= 3 seconds and zeroes/clears on clear and pause", () => {
  const sampleRate = 100;
  const bytesPerSample = 2;
  const ring = new PreWakeRingBuffer({
    maxSeconds: 10, // should be clamped to MAX_PRE_WAKE_SECONDS (3)
    sampleRate,
    bytesPerSample,
  });
  assert.equal(ring.maxSeconds, MAX_PRE_WAKE_SECONDS);
  const maxBytes = MAX_PRE_WAKE_SECONDS * sampleRate * bytesPerSample;
  assert.equal(ring.maxBytes, maxBytes);

  const chunk = new Uint8Array(maxBytes + 200);
  chunk.fill(7);
  chunk[chunk.length - 1] = 42;
  ring.push(chunk);

  assert.equal(ring.byteLength, maxBytes);
  assert.ok(ring.durationMs <= 3000);
  const snap = ring.snapshot();
  assert.equal(snap.length, maxBytes);
  assert.equal(snap[snap.length - 1], 42);

  ring.clear();
  assert.equal(ring.byteLength, 0);
  assert.equal(ring._buffer.every((b) => b === 0), true);

  // pause() must also clear & zero underlying buffer
  const detector = new WakeDetector({ sampleRate, bytesPerSample });
  detector.pushAudio(new Uint8Array([9, 8, 7, 6]), 1000);
  assert.equal(detector.ringBuffer.byteLength, 4);
  detector.pause(5000, 1000);
  assert.equal(detector.ringBuffer.byteLength, 0);
  assert.equal(detector.ringBuffer._buffer.every((b) => b === 0), true);
  assert.equal(detector.detect("Hey MJ", { now: 2000 }).triggered, false);
  detector.resume();
  assert.equal(detector.detect("Hey MJ", { now: 2000 }).triggered, true);
});

test("bypass rules: stop/ruko only while speaking/acting, awaiting response, and optional follow-up", () => {
  const detector = new WakeDetector();

  // Not speaking/acting: stop/ruko ignored
  assert.equal(detector.detect("stop", { now: 1000 }).triggered, false);
  assert.equal(detector.detect("ruko", { now: 1000 }).triggered, false);
  assert.equal(detector.detect("रुको", { now: 1000 }).triggered, false);

  // Speaking: stop/ruko/रुको bypasses
  detector.setActivityState({ speaking: true });
  for (const w of ["stop", "ruko", "रुको"]) {
    const res = detector.detect(w, { now: 1000 });
    assert.equal(res.triggered, true);
    assert.equal(res.bypass, true);
    assert.equal(res.reason, "barge_in_stop");
    assert.equal(res.command, "stop");
  }
  detector.setActivityState({ speaking: false, acting: true });
  assert.equal(detector.detect("ruko", { now: 1000 }).reason, "barge_in_stop");
  detector.setActivityState({ acting: false });

  // Open question/confirmation window bypasses, but irreversible action is still blocked without confirm
  detector.setAwaitingResponse(true, 5000, 2000);
  const reply = detector.detect("yes", { now: 3000 });
  assert.equal(reply.triggered, true);
  assert.equal(reply.bypass, true);
  assert.equal(reply.reason, "awaiting_response");

  const blockedIrrev = detector.detect("delete all files", {
    now: 3000,
    irreversible: true,
    confirmed: false,
  });
  assert.equal(blockedIrrev.triggered, false);
  assert.equal(blockedIrrev.blocked, true);
  assert.equal(blockedIrrev.reason, "irreversible_requires_confirmation");

  const allowedIrrev = detector.detect("yes delete", {
    now: 3000,
    irreversible: true,
    confirmed: true,
  });
  assert.equal(allowedIrrev.triggered, true);

  detector.setAwaitingResponse(false);

  // Follow-up window is default OFF (0)
  assert.equal(detector.followUpWindowMs, 0);
  detector.detect("Hey MJ", { now: 10000 });
  assert.equal(detector.detect("open notepad", { now: 11000 }).triggered, false);

  // When enabled (clamped 0..15000 ms), follow-up works until expiry & blocks unconfirmed irreversible
  assert.equal(detector.setFollowUpWindowMs(99999), 15000);
  detector.detect("Hey MJ", { now: 20000 });
  const follow = detector.detect("open calculator", { now: 30000 });
  assert.equal(follow.triggered, true);
  assert.equal(follow.bypass, true);
  assert.equal(follow.reason, "follow_up_window");

  const followBlocked = detector.detect("empty trash", {
    now: 31000,
    irreversible: true,
    confirmed: false,
  });
  assert.equal(followBlocked.triggered, false);
  assert.equal(followBlocked.blocked, true);

  assert.equal(detector.detect("open calculator", { now: 35001 }).triggered, false);
});

test("sensitivity thresholds gate confidence accurately", () => {
  const detector = new WakeDetector({ sensitivity: "low" });
  assert.equal(detector.detect("Hey MJ", { confidence: 0.7 }).triggered, false);
  assert.equal(detector.detect("Hey MJ", { confidence: 0.9 }).triggered, true);

  detector.setSensitivity("normal");
  assert.equal(detector.detect("Hey MJ", { confidence: 0.6 }).triggered, false);
  assert.equal(detector.detect("Hey MJ", { confidence: 0.7 }).triggered, true);

  detector.setSensitivity("high");
  assert.equal(detector.detect("Hey MJ", { confidence: 0.5 }).triggered, true);
  assert.equal(detector.detect("Hey MJ", { confidence: 0.3 }).triggered, false);

  assert.throws(() => detector.setSensitivity("invalid"), RangeError);
});
