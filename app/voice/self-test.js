"use strict";

/**
 * Voice-Path Self-Test & Never-Silent Failure Outcomes (`app/voice/self-test.js`)
 *
 * Ensures every spoken utterance ends with exactly one visible AND spoken outcome
 * with a concrete fix — never silent. Covers all 9 required failure modes:
 *   mic_muted, wrong_device, permission_off, speech_helper_missing,
 *   helper_crash, stt_timeout, very_quiet_speech, noise_only, voice_id_rejected.
 */

const VOICE_FAILURE_OUTCOMES = Object.freeze({
  mic_muted: Object.freeze({
    code: "mic_muted",
    spoken: "Your microphone looks muted or zero-volume. Unmute it in Windows Sound settings.",
    fix: "Open Windows Sound settings and unmute or raise microphone volume.",
    action: "open_sound_settings",
  }),
  wrong_device: Object.freeze({
    code: "wrong_device",
    spoken: "No speech detected on the selected microphone. Try switching to another input device.",
    fix: "Select your active microphone in Voice > Microphone.",
    action: "switch_mic",
  }),
  permission_off: Object.freeze({
    code: "permission_off",
    spoken: "Microphone permission is turned off for desktop apps. Please enable it in Windows Privacy settings.",
    fix: "Settings > Privacy & security > Microphone > Let desktop apps access your microphone.",
    action: "open_mic_privacy",
  }),
  speech_helper_missing: Object.freeze({
    code: "speech_helper_missing",
    spoken: "The local speech engine is not set up yet. Click Set up speech in Voice settings.",
    fix: "Click 'Set up speech' to install faster-whisper locally (MIT, CPU int8 fallback included).",
    action: "install_local_stt",
  }),
  helper_crash: Object.freeze({
    code: "helper_crash",
    spoken: "The local speech helper stopped unexpectedly. Open Voice debug to view the error and restart it.",
    fix: "Restart the speech helper or check stderr in Voice debug.",
    action: "restart_stt",
  }),
  stt_timeout: Object.freeze({
    code: "stt_timeout",
    spoken: "Speech recognition took too long. Try switching to a smaller model or checking GPU support.",
    fix: "Use Whisper tiny/base or wait for the model to finish warming up.",
    action: "switch_smaller_model",
  }),
  very_quiet_speech: Object.freeze({
    code: "very_quiet_speech",
    spoken: "I heard very quiet audio. Please move closer to the mic or speak a little louder.",
    fix: "Raise microphone input gain or move closer to the microphone.",
    action: "test_mic",
  }),
  noise_only: Object.freeze({
    code: "noise_only",
    spoken: "I heard background noise but no clear words. Please try again.",
    fix: "Pause briefly before speaking or enable noise suppression.",
    action: "test_mic",
  }),
  voice_id_rejected: Object.freeze({
    code: "voice_id_rejected",
    spoken: "Voice ID did not recognize your voice. Turn on Guest mode or re-enroll in Settings.",
    fix: "Voice ID is Experimental — turn it off or lower the match threshold in Settings.",
    action: "open_voice_id",
  }),
});

function getVoiceFailureOutcome(code, detail = {}) {
  const base = VOICE_FAILURE_OUTCOMES[code] || {
    code: String(code || "unknown"),
    spoken: "I didn't catch that. Please try again.",
    fix: "Run Voice > Test my microphone to diagnose audio levels.",
    action: "test_mic",
  };
  const extra = [];
  if (detail.deviceName) extra.push(`device: ${detail.deviceName}`);
  if (typeof detail.rms === "number") extra.push(`level: ${detail.rms.toFixed(4)}`);
  return {
    ...base,
    detail: extra.length ? extra.join(", ") : null,
    neverSilent: true,
  };
}

function diagnoseSilentMic({
  rms = 0,
  peak = 0,
  deviceName = "unknown",
  permissionAllowed = true,
  elapsedSec = 10,
} = {}) {
  if (!permissionAllowed) {
    return getVoiceFailureOutcome("permission_off", { deviceName, rms });
  }
  if (rms <= 0.0005 && peak <= 0.002) {
    return {
      ...getVoiceFailureOutcome("mic_muted", { deviceName, rms }),
      spoken: `I heard nothing for ${elapsedSec} seconds on ${deviceName} (level ${rms.toFixed(4)}). Check if your microphone is muted.`,
    };
  }
  if (rms < 0.015) {
    return getVoiceFailureOutcome("very_quiet_speech", { deviceName, rms });
  }
  return getVoiceFailureOutcome("noise_only", { deviceName, rms });
}

function getSpeechSetupInfo({ sttResult = null, cudaResult = null } = {}) {
  const ready = Boolean(sttResult?.found);
  return {
    ready,
    engine: sttResult?.engine || null,
    binary: sttResult?.binary || null,
    cudaFound: Boolean(cudaResult?.found),
    cudaSource: cudaResult?.source || "cpu_fallback",
    license: "MIT (faster-whisper / CTranslate2 / OpenAI Whisper weights)",
    autoDownload: false,
    action: ready ? null : "install_local_stt",
    message: ready
      ? `Local speech ready (${sttResult.engine} · ${cudaResult?.found ? "CUDA" : "CPU int8"}).`
      : "Local speech engine not found on this machine. Click Set up speech to install faster-whisper locally.",
  };
}

module.exports = {
  VOICE_FAILURE_OUTCOMES,
  getVoiceFailureOutcome,
  diagnoseSilentMic,
  getSpeechSetupInfo,
};
