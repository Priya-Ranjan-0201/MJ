/**
 * Gate 3 — Synthetic End-to-End Audio Benchmark (Windows SAPI -> VAD -> faster-whisper -> Fast-Path Router).
 *
 * Label: SYNTHETIC AUDIO (NOT real human speech).
 * Note: Only en-US SAPI voices (David/Zira) are installed by default on Windows 11,
 * so HI/Hinglish prompts are synthesized in romanized form with an English voice and
 * clearly flagged as such.
 */
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createFastPath } = require("../app/router/fast-path");

const VENV_PY = "C:\\Users\\PRIYE RANJAN\\OneDrive\\Desktop\\AUTOMATION\\agent\\.venv\\Scripts\\python.exe";

const CASES = [
  { lang: "en", text: "open notepad", expectAction: "app_open" },
  { lang: "en", text: "take a screenshot", expectAction: "screenshot_take" },
  { lang: "en", text: "mute volume", expectAction: "volume_mute" },
  { lang: "en", text: "what time is it", expectAction: "get_time" },
  { lang: "hinglish", text: "notepad kholo", expectAction: "app_open" },
  { lang: "hinglish", text: "volume kam karo", expectAction: "volume_down" },
  { lang: "hinglish", text: "wifi off karo", expectAction: "wifi_off" },
  { lang: "hi_roman", text: "awaz badhao", expectAction: "volume_up" },
];

const NOISE_LEVELS = [
  { name: "clean", amp: 0 },
  { name: "light_noise", amp: 350 },
  { name: "mod_noise", amp: 1400 },
];

function synthesizeWav(text, rate, outPath) {
  const ps = [
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    `$s.Rate = ${rate};`,
    "$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono);",
    `$s.SetOutputToWaveFile('${outPath.replace(/'/g, "''")}', $fmt);`,
    `$s.Speak('${text.replace(/'/g, "''")}');`,
    "$s.SetOutputToNull();",
  ].join(" ");
  execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
}

function addNoiseToWav(srcPath, dstPath, amp) {
  const buf = Buffer.from(fs.readFileSync(srcPath));
  if (amp > 0) {
    // Standard 44-byte PCM WAV header
    for (let i = 44; i + 1 < buf.length; i += 2) {
      const sample = buf.readInt16LE(i);
      const noise = (Math.random() * 2 - 1) * amp;
      const mixed = Math.max(-32768, Math.min(32767, Math.round(sample + noise)));
      buf.writeInt16LE(mixed, i);
    }
  }
  fs.writeFileSync(dstPath, buf);
}

function checkVadSpeechRatio(wavPath) {
  const buf = fs.readFileSync(wavPath);
  const frameSamples = 320; // 20 ms at 16 kHz
  const totalSamples = Math.max(0, Math.floor((buf.length - 44) / 2));
  let speechFrames = 0;
  let totalFrames = 0;
  for (let s = 0; s + frameSamples <= totalSamples; s += frameSamples) {
    let sumSq = 0;
    for (let i = 0; i < frameSamples; i++) {
      const v = buf.readInt16LE(44 + (s + i) * 2);
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / frameSamples);
    totalFrames++;
    if (rms > 250) speechFrames++;
  }
  return totalFrames > 0 ? speechFrames / totalFrames : 0;
}

function transcribeBatch(wavPaths) {
  if (!fs.existsSync(VENV_PY)) return null;
  const pyCode = [
    "import json, sys, wave, numpy as np",
    "from faster_whisper import WhisperModel",
    "def load_wav(p):",
    "    with wave.open(p, 'rb') as w:",
    "        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)",
    "    return pcm.astype(np.float32) / 32768.0",
    "m = WhisperModel('tiny', device='cpu', compute_type='int8')",
    "out = {}",
    "for p in json.loads(sys.argv[1]):",
    "    segs, info = m.transcribe(load_wav(p), beam_size=1, vad_filter=False)",
    "    out[p] = ' '.join(s.text.strip() for s in segs).strip()",
    "print(json.dumps(out))",
  ].join("\n");
  const raw = execFileSync(VENV_PY, ["-c", pyCode, JSON.stringify(wavPaths)], {
    encoding: "utf8",
    timeout: 120_000,
  });
  return JSON.parse(raw.trim().split("\n").pop());
}

function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-synth-audio-"));
  const router = createFastPath();
  const manifest = [];
  try {
    for (let i = 0; i < CASES.length; i++) {
      const c = CASES[i];
      const baseWav = path.join(tmpDir, `base-${i}.wav`);
      synthesizeWav(c.text, 0, baseWav);
      for (const n of NOISE_LEVELS) {
        const wavPath = path.join(tmpDir, `case-${i}-${n.name}.wav`);
        addNoiseToWav(baseWav, wavPath, n.amp);
        const vadRatio = checkVadSpeechRatio(wavPath);
        manifest.push({ ...c, noise: n.name, wavPath, vadDetected: vadRatio > 0.05 });
      }
    }

    const transcripts = transcribeBatch(manifest.map((m) => m.wavPath));
    console.log("Mode: SYNTHETIC AUDIO (Windows SAPI en-US voice -> energy VAD -> faster-whisper tiny int8 CPU -> fast-path router)");
    console.log("Note: Only en-US SAPI voices installed; Hindi/Hinglish cases are romanized synthetic audio.");

    if (!transcripts) {
      console.log("STT_UNAVAILABLE: faster-whisper venv not found; VAD-only check completed.");
      return;
    }

    const stats = {};
    for (const m of manifest) {
      const tx = transcripts[m.wavPath] || "";
      const route = router.route(tx);
      const hit = route.matched && route.safeFastPath && route.action === m.expectAction;
      const key = `${m.lang}/${m.noise}`;
      if (!stats[key]) stats[key] = { total: 0, vad: 0, hits: 0 };
      stats[key].total++;
      if (m.vadDetected) stats[key].vad++;
      if (hit) stats[key].hits++;
    }

    console.log("\nlang/noise           | n | vad | action_acc");
    console.log("---------------------|---|-----|-----------");
    for (const [k, s] of Object.entries(stats)) {
      console.log(
        `${k.padEnd(20)} | ${String(s.total).padStart(1)} | ${s.vad}/${s.total} | ${s.hits}/${s.total} (${((s.hits / s.total) * 100).toFixed(0)}%)`,
      );
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
