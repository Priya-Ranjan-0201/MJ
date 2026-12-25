"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  VOICE_FAILURE_OUTCOMES,
  getVoiceFailureOutcome,
  diagnoseSilentMic,
  getSpeechSetupInfo,
} = require("../app/voice/self-test");
const { findLocalStt } = require("../app/voice/stt-engine");
const { createVoiceId } = require("../app/voice/voice-id");
const { createVoiceBridge } = require("../app/voice/bridge");

describe("voice-path never-silent outcomes (all 9 failure modes)", () => {
  it("provides a spoken message, fix, and action for every required failure mode", () => {
    const required = [
      "mic_muted",
      "wrong_device",
      "permission_off",
      "speech_helper_missing",
      "helper_crash",
      "stt_timeout",
      "very_quiet_speech",
      "noise_only",
      "voice_id_rejected",
    ];
    for (const code of required) {
      assert.ok(VOICE_FAILURE_OUTCOMES[code], `Missing outcome for ${code}`);
      const o = getVoiceFailureOutcome(code, { deviceName: "AMD Mic", rms: 0.001 });
      assert.equal(o.neverSilent, true);
      assert.ok(o.spoken.length > 10);
      assert.ok(o.fix.length > 10);
      assert.ok(o.action);
    }
  });

  it("diagnoses 10 s silent mic with device name and level", () => {
    const muted = diagnoseSilentMic({ rms: 0, peak: 0, deviceName: "AMD Mic", elapsedSec: 10 });
    assert.equal(muted.code, "mic_muted");
    assert.ok(muted.spoken.includes("10 seconds"));
    assert.ok(muted.spoken.includes("AMD Mic"));

    const perm = diagnoseSilentMic({ rms: 0, peak: 0, permissionAllowed: false });
    assert.equal(perm.code, "permission_off");

    const quiet = diagnoseSilentMic({ rms: 0.008, peak: 0.05 });
    assert.equal(quiet.code, "very_quiet_speech");

    const noise = diagnoseSilentMic({ rms: 0.05, peak: 0.3 });
    assert.equal(noise.code, "noise_only");
  });
});

describe("voice-path regressions (clean profile, Voice ID default, session-self-stop)", () => {
  it("reports missing speech helper cleanly with Set up speech action on empty profile", () => {
    const stt = findLocalStt({
      env: { SYSTEMROOT: "C:\\Windows", LOCALAPPDATA: "C:\\EmptyLocal", PATH: "C:\\Windows\\System32" },
      repoRoot: "C:\\EmptyRepo",
      homeDir: "C:\\EmptyHome",
    });
    assert.equal(stt.found, false);
    const setup = getSpeechSetupInfo({ sttResult: stt, cudaResult: { found: false } });
    assert.equal(setup.ready, false);
    assert.equal(setup.autoDownload, false);
    assert.equal(setup.action, "install_local_stt");
  });

  it("keeps Voice ID OFF and Experimental by default", () => {
    const vid = createVoiceId();
    const status = vid.getStatus();
    assert.equal(status.enabled, false);
    assert.equal(status.experimental, true);
  });

  it("does not allow stray internal stop reasons to kill an active session", async () => {
    const bridge = createVoiceBridge({
      findLocalSttFn: () => ({ found: true, engine: "faster-whisper", binary: "python" }),
    });
    await bridge.startLoop();
    const res = bridge.stopLoop("random_internal_glitch");
    assert.equal(res.stopped, false);
    assert.equal(res.blocked, true);
    assert.equal(res.running, true);
    bridge.stopLoop("user_stop");
  });
});
