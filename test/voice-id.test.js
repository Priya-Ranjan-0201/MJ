"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const {
  DEFAULT_VOICE_ID_THRESHOLD,
  ACOUSTIC_PROXY_BACKEND,
  ONNX_MODEL_LICENSE,
  FALLBACK_MODEL_LICENSE,
  ENROLLMENT_PROMPTS,
  VOICE_ID_LIMIT_NOTE,
  createOnnxSpeakerEmbedder,
  ensureVoiceIdModel,
  createVoiceId,
} = require("../app/voice/voice-id");
const { normalizeNumbers } = require("../app/voice/hinglish-norm");
const sharedPrompts = require("../app/voice/voice-id-prompts");
const { sweepThresholds } = require("../scripts/bench-voice-id");
const { float32ToInt16Buffer } = require("../app/voice/mic-pipeline");

function makeTempStorage() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-voice-id-test-"));
  return {
    dir,
    storagePath: path.join(dir, "voiceprint.enc"),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

function makeMockSafeStorage({ available = true } = {}) {
  const key = crypto.randomBytes(32);
  return {
    isEncryptionAvailable: () => available,
    encryptString(str) {
      if (!available) throw new Error("encryption unavailable");
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([cipher.update(str, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, enc]);
    },
    decryptString(buf) {
      if (!available) throw new Error("encryption unavailable");
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const enc = buf.subarray(28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(enc), decipher.final()]).toString(
        "utf8",
      );
    },
  };
}

/**
 * Synthesize a deterministic voice-like harmonic signal at 16 kHz.
 * Different baseFreq + formantTilt simulate distinct speakers.
 */
function synthVoice(
  baseFreq,
  { durationSec = 0.6, sampleRate = 16000, phase = 0, formantTilt = 1 } = {},
) {
  const len = Math.round(durationSec * sampleRate);
  const out = new Float32Array(len);
  const harmonics = 8;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const vibrato = 1 + 0.015 * Math.sin(2 * Math.PI * 5 * t + phase);
    let s = 0;
    for (let h = 1; h <= harmonics; h++) {
      const amp = Math.pow(h, -formantTilt);
      s += amp * Math.sin(2 * Math.PI * baseFreq * h * vibrato * t + phase * h);
    }
    out[i] = 0.25 * s;
  }
  return out;
}

describe("voice-id core", () => {
  it("exports expected constants, single-source UMD prompts, and experimental status", () => {
    assert.equal(DEFAULT_VOICE_ID_THRESHOLD, 0.78);
    assert.equal(ACOUSTIC_PROXY_BACKEND, "acoustic-proxy-fallback");
    assert.strictEqual(ENROLLMENT_PROMPTS, sharedPrompts.ENROLLMENT_PROMPTS);
    assert.equal(ENROLLMENT_PROMPTS.en.length, 3);
    assert.equal(ENROLLMENT_PROMPTS.hi.length, 3);
    for (const line of ENROLLMENT_PROMPTS.hi) {
      assert.match(line, /[\u0900-\u097F]/);
    }
    assert.equal(
      VOICE_ID_LIMIT_NOTE,
      "Voice ID is a convenience filter, not authentication. Irreversible actions still require spoken 'yes, confirm', and 'stop'/'ruko' always works from any voice.",
    );
  });

  it("defaults to OFF (enabled=false, experimental=true) and gates only after setEnabled(true)", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({ safeStorage, storagePath: tmp.storagePath });

      const initStatus = vid.getStatus();
      assert.equal(initStatus.enabled, false);
      assert.equal(initStatus.experimental, true);
      assert.equal(initStatus.backend, "acoustic-proxy-fallback");

      await vid.enroll(
        [
          synthVoice(120, { formantTilt: 1.4, phase: 0.1 }),
          synthVoice(122, { formantTilt: 1.4, phase: 0.2 }),
          synthVoice(118, { formantTilt: 1.4, phase: 0.3 }),
        ],
        { language: "en", micDeviceId: "mic-1" },
      );

      // Even after enrollment, default-OFF lets everything through with reason: "disabled"
      const disabledRes = await vid.verify(
        synthVoice(310, { formantTilt: 0.4, phase: 0.5 }),
        { micDeviceId: "mic-1" },
      );
      assert.equal(disabledRes.allowed, true);
      assert.equal(disabledRes.reason, "disabled");
      assert.equal(disabledRes.score, null);

      // Turning it ON enforces owner check
      assert.equal(vid.setEnabled(true), true);
      assert.equal(vid.getStatus().enabled, true);
      const blocked = await vid.verify(
        synthVoice(310, { formantTilt: 0.4, phase: 0.5 }),
        { micDeviceId: "mic-1" },
      );
      assert.equal(blocked.allowed, false);
      assert.equal(blocked.reason, "ignored: not owner");

      // Turning it back OFF bypasses again
      assert.equal(vid.setEnabled(false), false);
      const offAgain = await vid.verify(
        synthVoice(310, { formantTilt: 0.4, phase: 0.5 }),
        { micDeviceId: "mic-1" },
      );
      assert.equal(offAgain.allowed, true);
      assert.equal(offAgain.reason, "disabled");
    } finally {
      tmp.cleanup();
    }
  });

  it("enrolls EN and HI using Float32Array, Int16Array, and Buffer, requiring >= 3 samples", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
      });

      await assert.rejects(
        () => vid.enroll([synthVoice(130), synthVoice(132)], { language: "en" }),
        /at least 3/i,
      );
      assert.equal(fs.existsSync(tmp.storagePath), false);

      const s1 = synthVoice(130, { phase: 0.1 });
      const s2 = float32ToInt16Buffer(synthVoice(131, { phase: 0.2 }));
      const s3 = new Int16Array(
        synthVoice(129, { phase: 0.3 }).map((v) => Math.round(v * 32767)),
      );
      const enRes = await vid.enroll([s1, s2, s3], {
        language: "en",
        micDeviceId: "mic-a",
      });
      assert.equal(enRes.ok, true);
      assert.equal(enRes.sampleCount, 3);
      assert.equal(enRes.language, "en");
      assert.equal(enRes.micDeviceId, "mic-a");
      assert.equal(enRes.backend, "acoustic-proxy-fallback");
      assert.ok(enRes.enrolledAt);

      const hiRes = await vid.enroll(
        [
          synthVoice(185, { phase: 0.1 }),
          synthVoice(187, { phase: 0.2 }),
          synthVoice(183, { phase: 0.3 }),
        ],
        { language: "hi", micDeviceId: "mic-hi" },
      );
      assert.equal(hiRes.ok, true);
      assert.equal(hiRes.language, "hi");
      assert.equal(hiRes.sampleCount, 3);
      assert.equal(hiRes.micDeviceId, "mic-hi");
    } finally {
      tmp.cleanup();
    }
  });

  it("refuses to enroll when safeStorage encryption is unavailable and writes nothing", async () => {
    const tmp = makeTempStorage();
    try {
      const noEnc = makeMockSafeStorage({ available: false });
      const vid = createVoiceId({
        safeStorage: noEnc,
        storagePath: tmp.storagePath,
        enabled: true,
      });
      await assert.rejects(
        () =>
          vid.enroll([synthVoice(130), synthVoice(131), synthVoice(129)], {
            language: "en",
          }),
        /safeStorage/i,
      );
      assert.equal(fs.existsSync(tmp.storagePath), false);

      const vidNull = createVoiceId({
        safeStorage: null,
        storagePath: tmp.storagePath,
        enabled: true,
      });
      await assert.rejects(
        () =>
          vidNull.enroll([synthVoice(130), synthVoice(131), synthVoice(129)], {
            language: "en",
          }),
        /safeStorage/i,
      );
      assert.equal(fs.existsSync(tmp.storagePath), false);
    } finally {
      tmp.cleanup();
    }
  });

  it("encrypts stored voiceprint with zero plaintext JSON/floats and hides raw vector in getStatus()", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
      });
      await vid.enroll(
        [
          synthVoice(135, { phase: 0.1 }),
          synthVoice(136, { phase: 0.2 }),
          synthVoice(134, { phase: 0.3 }),
        ],
        { language: "en", micDeviceId: "mic-1" },
      );

      assert.equal(fs.existsSync(tmp.storagePath), true);
      const rawBuf = fs.readFileSync(tmp.storagePath);
      const rawText = rawBuf.toString("utf8");

      assert.equal(rawText.includes("embedding"), false);
      assert.equal(rawText.includes("voiceprint"), false);
      assert.equal(rawText.includes("enrolledAt"), false);
      assert.equal(rawText.includes("sampleCount"), false);
      assert.equal(/\[[-0-9.,\s]{20,}\]/.test(rawText), false);

      const status = vid.getStatus();
      assert.equal(status.enrolled, true);
      assert.equal(status.experimental, true);
      assert.equal("embedding" in status, false);
      assert.equal("vector" in status, false);
      assert.equal(status.limitNote, VOICE_ID_LIMIT_NOTE);

      const vid2 = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
      });
      assert.equal(vid2.getStatus().enrolled, true);
      const check = await vid2.verify(synthVoice(135, { phase: 0.4 }), {
        micDeviceId: "mic-1",
      });
      assert.equal(check.allowed, true);
      assert.equal(check.reason, "owner_match");
    } finally {
      tmp.cleanup();
    }
  });

  it("matches owner voice and rejects non-owner voice with 'ignored: not owner'", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
        threshold: 0.78,
      });

      await vid.enroll(
        [
          synthVoice(120, { formantTilt: 1.4, phase: 0.1 }),
          synthVoice(122, { formantTilt: 1.4, phase: 0.2 }),
          synthVoice(118, { formantTilt: 1.4, phase: 0.3 }),
        ],
        { language: "en", micDeviceId: "mic-owner" },
      );

      const ownerRes = await vid.verify(
        synthVoice(121, { formantTilt: 1.4, phase: 0.5 }),
        { micDeviceId: "mic-owner" },
      );
      assert.equal(ownerRes.allowed, true);
      assert.equal(ownerRes.reason, "owner_match");
      assert.ok(ownerRes.score >= 0.78);

      const otherRes = await vid.verify(
        synthVoice(310, { formantTilt: 0.4, phase: 0.5 }),
        { micDeviceId: "mic-owner" },
      );
      assert.equal(otherRes.allowed, false);
      assert.equal(otherRes.reason, "ignored: not owner");
      assert.ok(otherRes.score < 0.78);
    } finally {
      tmp.cleanup();
    }
  });

  it("supports pluggable embedFn hook and exact stop/ruko kill-phrase bypass", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      let mode = "owner";
      const embedFn = async () =>
        mode === "owner" ? [1, 0, 0, 0] : [0, 1, 0, 0];

      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
        embedFn,
      });

      await vid.enroll(
        [synthVoice(130), synthVoice(130), synthVoice(130)],
        { language: "en", micDeviceId: "mic-1" },
      );

      mode = "other";
      const blocked = await vid.verify(synthVoice(300), {
        micDeviceId: "mic-1",
        transcript: "open browser",
      });
      assert.equal(blocked.allowed, false);
      assert.equal(blocked.reason, "ignored: not owner");
      assert.equal(blocked.score, 0);

      for (const phrase of ["stop", "ruko", "रुको", "bas karo"]) {
        const bypassed = await vid.verify(synthVoice(300), {
          micDeviceId: "mic-1",
          transcript: phrase,
        });
        assert.equal(bypassed.allowed, true, `Expected bypass for "${phrase}"`);
        assert.equal(bypassed.reason, "kill_phrase_bypass");
        assert.equal(bypassed.score, null);
      }
    } finally {
      tmp.cleanup();
    }
  });

  it("keeps guestMode session-only and never persists it", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const embedFn = async (samples) =>
        samples[0] >= 0 ? [1, 0] : [0, 1];
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
        embedFn,
      });

      const ownerClip = synthVoice(130);
      ownerClip[0] = 0.5;
      await vid.enroll([ownerClip, ownerClip, ownerClip], {
        language: "en",
        micDeviceId: "mic-1",
      });

      const nonOwnerClip = synthVoice(250);
      nonOwnerClip[0] = -0.5;

      vid.setGuestMode(true);
      const guestRes = await vid.verify(nonOwnerClip, { micDeviceId: "mic-1" });
      assert.equal(guestRes.allowed, true);
      assert.equal(guestRes.reason, "guest_mode");
      assert.equal(guestRes.score, null);

      const vidReloaded = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
        embedFn,
      });
      assert.equal(vidReloaded.getStatus().guestMode, false);
      const denied = await vidReloaded.verify(nonOwnerClip, {
        micDeviceId: "mic-1",
      });
      assert.equal(denied.allowed, false);
      assert.equal(denied.reason, "ignored: not owner");
    } finally {
      tmp.cleanup();
    }
  });

  it("clamps threshold to 0.50..0.95 and flags needsReenroll on mic change", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
      });
      assert.equal(vid.setThreshold(0.1), 0.5);
      assert.equal(vid.setThreshold(1.5), 0.95);
      assert.equal(vid.setThreshold(0.82), 0.82);
      assert.equal(vid.getStatus().threshold, 0.82);

      await vid.enroll(
        [synthVoice(130), synthVoice(131), synthVoice(129)],
        { language: "en", micDeviceId: "mic-built-in" },
      );

      const sameMic = await vid.verify(synthVoice(130), {
        micDeviceId: "mic-built-in",
      });
      assert.equal(sameMic.needsReenroll, false);

      const diffMic = await vid.verify(synthVoice(130), {
        micDeviceId: "mic-usb-headset",
      });
      assert.equal(diffMic.needsReenroll, true);
      assert.equal(vid.getStatus("mic-usb-headset").needsReenroll, true);
    } finally {
      tmp.cleanup();
    }
  });

  it("forget() clears memory and deletes the encrypted file", async () => {
    const tmp = makeTempStorage();
    try {
      const safeStorage = makeMockSafeStorage();
      const vid = createVoiceId({
        safeStorage,
        storagePath: tmp.storagePath,
        enabled: true,
      });

      const initRes = await vid.verify(synthVoice(130));
      assert.equal(initRes.allowed, true);
      assert.equal(initRes.reason, "not_enrolled");
      assert.equal(initRes.score, null);

      await vid.enroll(
        [synthVoice(130), synthVoice(131), synthVoice(129)],
        { language: "en", micDeviceId: "mic-1" },
      );
      assert.equal(fs.existsSync(tmp.storagePath), true);

      const forgot = vid.forget();
      assert.equal(forgot.ok, true);
      assert.equal(forgot.deleted, true);
      assert.equal(fs.existsSync(tmp.storagePath), false);
      assert.equal(vid.getStatus().enrolled, false);

      const afterForget = await vid.verify(synthVoice(300));
      assert.equal(afterForget.allowed, true);
      assert.equal(afterForget.reason, "not_enrolled");
      assert.equal(afterForget.score, null);
    } finally {
      tmp.cleanup();
    }
  });

  it("createOnnxSpeakerEmbedder fails loudly when no .onnx model file exists", async () => {
    await assert.rejects(
      () =>
        createOnnxSpeakerEmbedder({
          modelPath: path.join(os.tmpdir(), "does-not-exist-speaker.onnx"),
        }),
      /ONNX model not found/i,
    );
  });

  it("reports honest modelPresent/modelLicense/modelStatus and ensureVoiceIdModel enforces HTTPS opt-in", async () => {
    const tmp = makeTempStorage();
    try {
      const vid = createVoiceId({
        safeStorage: makeMockSafeStorage(),
        storagePath: tmp.storagePath,
      });
      const fallbackStatus = vid.getStatus();
      assert.equal(fallbackStatus.backend, ACOUSTIC_PROXY_BACKEND);
      assert.equal(fallbackStatus.modelPresent, false);
      assert.equal(fallbackStatus.modelPath, null);
      assert.equal(fallbackStatus.modelLicense, FALLBACK_MODEL_LICENSE);
      assert.equal(fallbackStatus.modelStatus, "fallback_no_model");

      const modelFile = path.join(tmp.dir, "speaker.onnx");
      await assert.rejects(
        () =>
          ensureVoiceIdModel({
            targetPath: modelFile,
            url: "http://example.com/speaker.onnx",
          }),
        /non-HTTPS/i,
      );
      assert.equal(fs.existsSync(modelFile), false);

      const dl = await ensureVoiceIdModel({
        targetPath: modelFile,
        url: "https://example.com/speaker.onnx",
        fetchFn: async () => ({
          ok: true,
          arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer,
        }),
      });
      assert.equal(dl.ok, true);
      assert.equal(dl.downloaded, true);
      assert.equal(dl.bytes, 4);
      assert.equal(fs.existsSync(modelFile), true);

      // Existing file skips re-download
      const cached = await ensureVoiceIdModel({
        targetPath: modelFile,
        url: "https://example.com/speaker.onnx",
        fetchFn: async () => {
          throw new Error("should not fetch");
        },
      });
      assert.equal(cached.downloaded, false);

      const onnxVid = createVoiceId({
        safeStorage: makeMockSafeStorage(),
        storagePath: tmp.storagePath,
        onnxSession: { run: async () => [1, 0, 0, 0] },
        modelPath: modelFile,
      });
      const onnxStatus = onnxVid.getStatus();
      assert.equal(onnxStatus.backend, "onnxruntime-node");
      assert.equal(onnxStatus.modelPresent, true);
      assert.equal(onnxStatus.modelPath, modelFile);
      assert.equal(onnxStatus.modelLicense, ONNX_MODEL_LICENSE);
      assert.equal(onnxStatus.modelStatus, "ready");
    } finally {
      tmp.cleanup();
    }
  });

  it("normalizes Hindi Devanagari and Romanized number words across 0..100", () => {
    const cases = [
      ["शून्य", "0"],
      ["इक्कीस", "21"],
      ["चालीस", "40"],
      ["पैंतालीस", "45"],
      ["पचास", "50"],
      ["पचपन", "55"],
      ["साठ", "60"],
      ["पैंसठ", "65"],
      ["सत्तर", "70"],
      ["पचहत्तर", "75"],
      ["अस्सी", "80"],
      ["पचासी", "85"],
      ["नब्बे", "90"],
      ["पचानवे", "95"],
      ["निन्यानवे", "99"],
      ["सौ", "100"],
      ["paintalis", "45"],
      ["pachpan", "55"],
      ["pachhattar", "75"],
      ["chaurasi", "84"],
    ];
    for (const [word, expected] of cases) {
      assert.equal(
        normalizeNumbers(word),
        expected,
        `Expected "${word}" -> "${expected}"`,
      );
    }
  });

  it("sweepThresholds computes exact FAR/FRR/replay rates across 0.50..0.95 step 0.02", () => {
    const { rows, best } = sweepThresholds({
      owner: [0.85, 0.9],
      guest: [0.6, 0.7],
      replay: [0.82],
      similar: [0.76],
    });
    assert.ok(rows.length >= 23);
    assert.equal(rows[0].threshold, 0.5);
    assert.ok(best);
    assert.equal(best.frr, 0);
    assert.equal(best.far, 0);
    // Tie-break prefers highest threshold with zero cost (0.84 for owner min 0.85 / guest max 0.70)
    assert.equal(best.threshold, 0.84);
    assert.equal(best.replayAcceptRate, 0);
    assert.equal(best.similarVoiceAcceptRate, 0);
  });

  it("bench-voice-id.js honestly prints PENDING when no real clips exist", () => {
    const out = execFileSync(
      process.execPath,
      [path.join(__dirname, "..", "scripts", "bench-voice-id.js")],
      { encoding: "utf8" },
    );
    assert.match(out, /PENDING: awaiting real owner voice recordings/);
  });
});
