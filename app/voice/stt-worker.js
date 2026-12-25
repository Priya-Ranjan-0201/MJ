"use strict";

/**
 * Persistent Local Speech Worker (`app/voice/stt-worker.js`)
 *
 * Keeps ONE long-lived faster-whisper Python helper process resident in memory
 * so short voice commands skip process spawn and model reload completely:
 *   - NDJSON protocol over stdin/stdout (PyAV-free stdlib wave + numpy loader)
 *   - Restricted EN / HI language mode (eliminates "pt"/"es"/etc. misdetections
 *     on short 1-4 s commands)
 *   - Stderr ring buffer captured for diagnostics & crash recovery
 *   - Health ping (`ping`), auto-restart on crash, request timeout with spoken
 *     outcome (`stt_timeout` / `helper_crash`)
 *   - Warm-up queueing (never drops commands spoken during model load)
 */

const { EventEmitter } = require("node:events");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { getVoiceFailureOutcome } = require("./self-test");

const ALLOWED_LANGUAGES = Object.freeze(["en", "hi"]);

function getUserDataVenvPython(userDataDir, platform = process.platform) {
  if (!userDataDir) return null;
  const p = platform === "win32" ? path.win32 : path.posix;
  return platform === "win32"
    ? p.join(userDataDir, "speech-venv", "Scripts", "python.exe")
    : p.join(userDataDir, "speech-venv", "bin", "python");
}

function chooseRestrictedLanguage({ detected = null, prob = 0, allowed = ALLOWED_LANGUAGES, fallback = "en" } = {}) {
  const norm = String(detected || "").toLowerCase().slice(0, 2);
  if (allowed.includes(norm) && prob >= 0.35) {
    return { language: norm, overridden: false, rawDetected: norm, prob };
  }
  return { language: fallback, overridden: true, rawDetected: norm || null, prob };
}

function buildWorkerPythonScript() {
  return [
    "import json, os, sys, time, wave, numpy as np",
    "cfg = json.loads(sys.argv[1])",
    "dll_dir = cfg.get('cudaDir')",
    "if dll_dir and os.path.isfile(os.path.join(dll_dir, 'cublas64_12.dll')):",
    "    try: os.add_dll_directory(dll_dir)",
    "    except Exception: pass",
    "    os.environ['PATH'] = dll_dir + os.pathsep + os.environ.get('PATH', '')",
    "from faster_whisper import WhisperModel",
    "t0 = time.time()",
    "model = WhisperModel(cfg['model'], device=cfg['device'], compute_type=cfg['computeType'], local_files_only=cfg.get('localOnly', True))",
    "load_ms = round((time.time() - t0) * 1000)",
    "def load_wav(p):",
    "    with wave.open(p, 'rb') as w:",
    "        ch = w.getnchannels()",
    "        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)",
    "        if ch > 1:",
    "            pcm = pcm.reshape(-1, ch).mean(axis=1).astype(np.int16)",
    "    return pcm.astype(np.float32) / 32768.0",
    "print(json.dumps({'event': 'ready', 'loadMs': load_ms, 'model': cfg['model'], 'device': cfg['device']}), flush=True)",
    "allowed = set(cfg.get('allowedLanguages') or ['en', 'hi'])",
    "default_lang = cfg.get('defaultLanguage') or 'en'",
    "for line in sys.stdin:",
    "    line = line.strip()",
    "    if not line: continue",
    "    try:",
    "        req = json.loads(line)",
    "    except Exception as e:",
    "        print(json.dumps({'id': None, 'ok': False, 'error': 'bad_request:' + str(e)}), flush=True)",
    "        continue",
    "    rid = req.get('id')",
    "    cmd = req.get('cmd')",
    "    if cmd == 'ping':",
    "        print(json.dumps({'id': rid, 'ok': True, 'pong': True, 'model': cfg['model'], 'device': cfg['device']}), flush=True)",
    "        continue",
    "    if cmd == 'quit':",
    "        print(json.dumps({'id': rid, 'ok': True, 'bye': True}), flush=True)",
    "        break",
    "    if cmd == 'transcribe':",
    "        ts = time.time()",
    "        try:",
    "            audio = load_wav(req['wavPath'])",
    "            req_lang = req.get('language')",
    "            use_lang = req_lang if req_lang in allowed else None",
    "            segs, info = model.transcribe(audio, beam_size=1, vad_filter=False, language=use_lang or default_lang, initial_prompt=req.get('initialPrompt') or None)",
    "            text = ' '.join(s.text.strip() for s in segs).strip()",
    "            ms = round((time.time() - ts) * 1000)",
    "            det_lang = getattr(info, 'language', default_lang)",
    "            prob = round(float(getattr(info, 'language_probability', 0.0)), 4)",
    "            if det_lang not in allowed:",
    "                det_lang = default_lang",
    "            print(json.dumps({'id': rid, 'ok': True, 'text': text, 'language': det_lang, 'languageProb': prob, 'ms': ms, 'device': cfg['device']}), flush=True)",
    "        except Exception as e:",
    "            print(json.dumps({'id': rid, 'ok': False, 'error': str(e)}), flush=True)",
  ].join("\n");
}

class PersistentSttWorker extends EventEmitter {
  constructor({
    pythonPath,
    cudaDir = null,
    model = "small",
    device = "cuda",
    computeType = "float16",
    localOnly = true,
    allowedLanguages = ALLOWED_LANGUAGES,
    defaultLanguage = "en",
    maxRestarts = 2,
    requestTimeoutMs = 15_000,
    maxStderrLines = 40,
  } = {}) {
    super();
    this.pythonPath = pythonPath;
    this.cudaDir = cudaDir;
    this.model = model;
    this.device = device;
    this.computeType = computeType;
    this.localOnly = localOnly;
    this.allowedLanguages = [...allowedLanguages];
    this.defaultLanguage = defaultLanguage;
    this.maxRestarts = maxRestarts;
    this.requestTimeoutMs = requestTimeoutMs;
    this.maxStderrLines = maxStderrLines;

    this.proc = null;
    this.ready = false;
    this.restarts = 0;
    this.loadMs = null;
    this.nextId = 1;
    this.buffer = "";
    this.stderrLines = [];
    this.pending = new Map();
    this.readyPromise = null;
    this.closing = false;
  }

  _recordStderr(chunk) {
    const lines = String(chunk || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const l of lines) {
      this.stderrLines.push(l);
      if (this.stderrLines.length > this.maxStderrLines) this.stderrLines.shift();
    }
  }

  getStderrTail() {
    return [...this.stderrLines];
  }

  start() {
    if (this.ready && this.proc) return Promise.resolve({ ready: true, loadMs: this.loadMs });
    if (this.readyPromise) return this.readyPromise;
    this.closing = false;

    const cfg = {
      cudaDir: this.cudaDir,
      model: this.model,
      device: this.device,
      computeType: this.computeType,
      localOnly: this.localOnly,
      allowedLanguages: this.allowedLanguages,
      defaultLanguage: this.defaultLanguage,
    };

    this.readyPromise = new Promise((resolve, reject) => {
      const proc = spawn(this.pythonPath, ["-u", "-c", buildWorkerPythonScript(), JSON.stringify(cfg)], {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      this.proc = proc;
      let resolved = false;

      proc.stderr.on("data", (chunk) => this._recordStderr(chunk));
      proc.stdout.on("data", (chunk) => {
        this.buffer += String(chunk || "");
        let idx;
        while ((idx = this.buffer.indexOf("\n")) >= 0) {
          const line = this.buffer.slice(0, idx).trim();
          this.buffer = this.buffer.slice(idx + 1);
          if (!line) continue;
          let msg;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }
          if (msg.event === "ready") {
            this.ready = true;
            this.loadMs = msg.loadMs ?? null;
            this.emit("ready", msg);
            if (!resolved) {
              resolved = true;
              resolve({ ready: true, loadMs: this.loadMs, model: msg.model, device: msg.device });
            }
            continue;
          }
          const waiter = this.pending.get(msg.id);
          if (waiter) {
            clearTimeout(waiter.timer);
            this.pending.delete(msg.id);
            waiter.resolve(msg);
          }
        }
      });

      proc.on("exit", (code) => {
        this.ready = false;
        this.proc = null;
        this.readyPromise = null;
        const failOutcome = getVoiceFailureOutcome("helper_crash");
        for (const [, waiter] of this.pending) {
          clearTimeout(waiter.timer);
          waiter.resolve({ ok: false, error: "helper_crash", exitCode: code, outcome: failOutcome });
        }
        this.pending.clear();
        if (!resolved) {
          resolved = true;
          reject(new Error(`STT worker exited before ready (code=${code}): ${this.stderrLines.slice(-3).join(" | ")}`));
        } else if (!this.closing && this.restarts < this.maxRestarts) {
          this.restarts++;
          this.emit("restart", { attempt: this.restarts, exitCode: code });
        }
      });
    });

    return this.readyPromise;
  }

  async _send(payload) {
    if (!this.ready || !this.proc) {
      await this.start();
    }
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ ok: false, error: "stt_timeout", outcome: getVoiceFailureOutcome("stt_timeout") });
      }, this.requestTimeoutMs);
      if (typeof timer.unref === "function") timer.unref();
      this.pending.set(id, { resolve, timer });
      this.proc.stdin.write(JSON.stringify({ ...payload, id }) + "\n");
    });
  }

  ping() {
    return this._send({ cmd: "ping" });
  }

  transcribe(wavPath, { language = null, initialPrompt = null } = {}) {
    return this._send({ cmd: "transcribe", wavPath, language, initialPrompt });
  }

  async stop() {
    this.closing = true;
    if (!this.proc) return { stopped: true };
    try {
      this.proc.stdin.write(JSON.stringify({ id: this.nextId++, cmd: "quit" }) + "\n");
    } catch {
      // ignore closed pipe
    }
    const p = this.proc;
    this.proc = null;
    this.ready = false;
    this.readyPromise = null;
    try {
      p.kill();
    } catch {
      // ignore already exited
    }
    return { stopped: true };
  }

  getStatus() {
    return {
      ready: this.ready,
      model: this.model,
      device: this.device,
      loadMs: this.loadMs,
      restarts: this.restarts,
      stderrTail: this.stderrLines.slice(-5),
      allowedLanguages: this.allowedLanguages,
    };
  }
}

module.exports = {
  ALLOWED_LANGUAGES,
  getUserDataVenvPython,
  chooseRestrictedLanguage,
  buildWorkerPythonScript,
  PersistentSttWorker,
};
