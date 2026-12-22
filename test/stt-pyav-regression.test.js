"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const {
  buildPcmTranscribeScript,
  findLocalStt,
  transcribeWavWithFasterWhisper,
} = require("../app/voice/stt-engine");

test("Gate 3.5: PyAV-free PCM loader script never calls av.open", () => {
  const script = buildPcmTranscribeScript();
  assert.ok(script.includes("import json, sys, wave, numpy as np"));
  assert.ok(!script.includes("av.open"));
  assert.ok(!script.includes("metadata_errors"));
});

test("Gate 3.5: live faster-whisper PCM transcription handles real 16kHz WAV without PyAV TypeError", (t) => {
  const stt = findLocalStt();
  if (process.platform !== "win32" || !stt?.found || stt.engine !== "faster-whisper") {
    t.skip("Windows faster-whisper venv not present");
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-stt-reg-"));
  const wavPath = path.join(tmpDir, "cmd.wav");
  try {
    const ps = [
      "Add-Type -AssemblyName System.Speech;",
      "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
      "$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono);",
      `$s.SetOutputToWaveFile('${wavPath.replace(/'/g, "''")}', $fmt);`,
      "$s.Speak('open notepad');",
      "$s.SetOutputToNull();",
    ].join(" ");
    execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });

    const res = transcribeWavWithFasterWhisper(wavPath, {
      model: "tiny",
      device: "cpu",
      computeType: "int8",
    });
    assert.ok(res && typeof res.text === "string", "Expected transcript string");
    assert.ok(/open/i.test(res.text), `Expected decoded speech containing 'open', got '${res.text}'`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
