/**
 * Gate 3.5 — STT Model Tradeoff Benchmark (faster-whisper via PyAV-free PCM loader).
 *
 * Label: SYNTHETIC AUDIO (Windows SAPI en-US voice — no hi-IN SAPI voice installed,
 * no owner clips yet in benchmarks/wer-clips/).
 */
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { findLocalStt } = require("../app/voice/stt-engine");

const EN_COMMANDS = [
  { text: "open notepad", mustContain: "notepad" },
  { text: "take a screenshot", mustContain: "screenshot" },
  { text: "mute volume", mustContain: "mute" },
  { text: "what time is it", mustContain: "time" },
];

const CONFIGS = [
  { model: "tiny", device: "cpu", computeType: "int8" },
  { model: "tiny", device: "cuda", computeType: "float16" },
  { model: "base", device: "cpu", computeType: "int8" },
  { model: "base", device: "cuda", computeType: "float16" },
  { model: "small", device: "cpu", computeType: "int8" },
  { model: "small", device: "cuda", computeType: "float16" },
];

function synth(text, outPath) {
  const ps = [
    "Add-Type -AssemblyName System.Speech;",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
    "$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono);",
    `$s.SetOutputToWaveFile('${outPath.replace(/'/g, "''")}', $fmt);`,
    `$s.Speak('${text.replace(/'/g, "''")}');`,
    "$s.SetOutputToNull();",
  ].join(" ");
  execFileSync("powershell", ["-NoProfile", "-Command", ps], { stdio: "ignore" });
}

function main() {
  const stt = findLocalStt();
  if (!stt?.found || stt.engine !== "faster-whisper") {
    console.log("STT_BENCH: faster-whisper venv not found.");
    process.exit(0);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-stt-models-"));
  try {
    const items = EN_COMMANDS.map((c, i) => {
      const wav = path.join(tmpDir, `en-${i}.wav`);
      synth(c.text, wav);
      return { ...c, wav };
    });

    const py = [
      "import json, os, sys, time, wave, numpy as np",
      "for cand in [os.path.join(os.environ.get('CUDA_PATH', ''), 'bin'), r'D:\\Ollama\\lib\\ollama\\cuda_v12', os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Programs', 'Ollama', 'lib', 'ollama', 'cuda_v12'), r'C:\\Program Files\\Ollama\\lib\\ollama\\cuda_v12']:",
      "    if cand and os.path.isfile(os.path.join(cand, 'cublas64_12.dll')):",
      "        try: os.add_dll_directory(cand)",
      "        except Exception: pass",
      "        os.environ['PATH'] = cand + os.pathsep + os.environ.get('PATH', '')",
      "        break",
      "from faster_whisper import WhisperModel",
      "cfg = json.loads(sys.argv[1])",
      "items = cfg['items']",
      "results = []",
      "for c in cfg['configs']:",
      "    try:",
      "        t0 = time.perf_counter()",
      "        m = WhisperModel(c['model'], device=c['device'], compute_type=c['computeType'], local_files_only=True)",
      "        load_ms = (time.perf_counter() - t0) * 1000.0",
      "        infer_ms = []",
      "        hits = 0",
      "        for it in items:",
      "            with wave.open(it['wav'], 'rb') as w:",
      "                pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0",
      "            s0 = time.perf_counter()",
      "            segs, _ = m.transcribe(pcm, beam_size=1, vad_filter=False, language='en')",
      "            txt = ' '.join(s.text.strip() for s in segs).strip().lower()",
      "            infer_ms.append((time.perf_counter() - s0) * 1000.0)",
      "            if it['mustContain'] in txt:",
      "                hits += 1",
      "        results.append({'model': c['model'], 'device': c['device'], 'computeType': c['computeType'], 'loadMs': round(load_ms, 1), 'avgInferMs': round(sum(infer_ms)/len(infer_ms), 1), 'hits': hits, 'total': len(items), 'status': 'ok'})",
      "    except Exception as e:",
      "        results.append({'model': c['model'], 'device': c['device'], 'computeType': c['computeType'], 'status': 'error', 'error': str(e)[:120]})",
      "print(json.dumps(results))",
    ].join("\n");

    const raw = execFileSync(stt.binary, ["-c", py, JSON.stringify({ configs: CONFIGS, items })], {
      encoding: "utf8",
      timeout: 60_000,
    });
    const rows = JSON.parse(raw.trim().split("\n").pop());
    console.log("Mode: SYNTHETIC AUDIO (Windows SAPI en-US voice; no hi-IN voice installed, 0 owner clips)");
    console.log("model  | device | compute | load_ms | avg_infer_ms | acc       | status");
    console.log("-------|--------|---------|---------|--------------|-----------|-------");
    for (const r of rows) {
      if (r.status === "ok") {
        console.log(
          `${r.model.padEnd(6)} | ${r.device.padEnd(6)} | ${r.computeType.padEnd(7)} | ${String(r.loadMs).padStart(7)} | ${String(r.avgInferMs).padStart(12)} | ${r.hits}/${r.total} (${Math.round((r.hits / r.total) * 100)}%) | ok`,
        );
      } else {
        console.log(
          `${r.model.padEnd(6)} | ${r.device.padEnd(6)} | ${r.computeType.padEnd(7)} |       - |            - |         - | ERROR: ${r.error}`,
        );
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
