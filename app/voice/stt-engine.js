"use strict";

const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const childProcess = require("node:child_process");
const { DEVANAGARI_RE } = require("./hinglish-norm");

const DEFAULT_MODEL_HINT = "small (or ggml-base-q5_1.bin for whisper.cpp)";
const DEFAULT_INSTALL_COMMAND =
  "python -m pip install --user faster-whisper";
const DEFAULT_IN_APP_ACTION = Object.freeze({
  id: "install_local_stt",
  label: "Install local Whisper (faster-whisper)",
  hint: "Installs offline speech recognition locally with CPU int8 fallback (no cloud required).",
});

function safeReadDirs(dirPath, fsImpl) {
  try {
    return fsImpl.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

function safeExists(targetPath, fsImpl) {
  try {
    return Boolean(targetPath) && fsImpl.existsSync(targetPath);
  } catch {
    return false;
  }
}

function listVenvPythonCandidates({
  baseDir,
  platform,
  fsImpl,
  depth = 1,
}) {
  const found = [];
  const platformPath = platform === "win32" ? path.win32 : path.posix;
  const exeRel =
    platform === "win32"
      ? platformPath.join("Scripts", "python.exe")
      : platformPath.join("bin", "python");

  const checkDir = (dir, remainingDepth) => {
    for (const venvName of [".venv", "venv"]) {
      const candidate = platformPath.join(dir, venvName, exeRel);
      if (safeExists(candidate, fsImpl)) found.push(candidate);
    }
    if (remainingDepth <= 0) return;
    for (const entry of safeReadDirs(dir, fsImpl)) {
      if (!entry.isDirectory?.()) continue;
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      checkDir(platformPath.join(dir, entry.name), remainingDepth - 1);
    }
  };

  if (safeExists(baseDir, fsImpl)) {
    checkDir(baseDir, depth);
  }
  return found;
}

/**
 * Enumerate candidate Python interpreters and whisper.cpp binaries
 * without relying solely on PATH.
 */
function listSttCandidates({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  repoRoot = path.resolve(__dirname, "..", ".."),
  fsImpl = fs,
  spawnSyncImpl = childProcess.spawnSync,
} = {}) {
  const platformPath = platform === "win32" ? path.win32 : path.posix;
  const pythonCandidates = [];
  const whisperCandidates = [];
  const seenPy = new Set();
  const seenWh = new Set();

  const addPy = (candidate, source) => {
    if (!candidate) return;
    const key = platform === "win32" ? candidate.toLowerCase() : candidate;
    if (seenPy.has(key)) return;
    seenPy.add(key);
    pythonCandidates.push({ path: candidate, source });
  };

  const addWh = (candidate, source) => {
    if (!candidate) return;
    const key = platform === "win32" ? candidate.toLowerCase() : candidate;
    if (seenWh.has(key)) return;
    seenWh.add(key);
    whisperCandidates.push({ path: candidate, source });
  };

  // 1. Explicit env overrides first.
  if (env.MJ_WHISPER_BIN) addWh(env.MJ_WHISPER_BIN, "env");
  if (env.MJ_STT_PYTHON) addPy(env.MJ_STT_PYTHON, "env");

  // 2. Repo-local whisper.cpp & venv candidates.
  const whNames =
    platform === "win32"
      ? ["whisper-server.exe", "whisper-server-compat.exe", "whisper-cli.exe"]
      : ["whisper-server", "whisper-cli"];
  for (const sub of ["vendor", "bin", platformPath.join("resources", "whisper")]) {
    const dir = platformPath.join(repoRoot, sub);
    for (const name of whNames) {
      const p = platformPath.join(dir, name);
      if (safeExists(p, fsImpl)) addWh(p, "vendor");
    }
    if (safeExists(dir, fsImpl)) {
      for (const entry of safeReadDirs(dir, fsImpl)) {
        if (!entry.isDirectory?.()) continue;
        for (const name of whNames) {
          const nested = platformPath.join(dir, entry.name, name);
          if (safeExists(nested, fsImpl)) addWh(nested, "vendor");
        }
      }
    }
  }
  for (const p of listVenvPythonCandidates({
    baseDir: repoRoot,
    platform,
    fsImpl,
    depth: 0,
  })) {
    addPy(p, "venv");
  }

  // 3. AppData / LocalAppData whisper.cpp installs.
  const localAppData =
    env.LOCALAPPDATA || platformPath.join(homeDir, "AppData", "Local");
  const appData =
    env.APPDATA || platformPath.join(homeDir, "AppData", "Roaming");
  const whSearchBases =
    platform === "win32"
      ? [
          platformPath.join(localAppData, "Programs"),
          platformPath.join(appData, "mj-voice-agent"),
          platformPath.join(appData, "MJ"),
          "C:\\dev",
        ]
      : [
          platformPath.join(homeDir, ".local", "bin"),
          platformPath.join(homeDir, ".local", "share", "mj-voice-agent"),
          "/usr/local/bin",
        ];

  for (const base of whSearchBases) {
    if (!safeExists(base, fsImpl)) continue;
    for (const name of whNames) {
      const direct = platformPath.join(base, name);
      if (safeExists(direct, fsImpl)) addWh(direct, "appdata");
    }
    for (const entry of safeReadDirs(base, fsImpl)) {
      if (!entry.isDirectory?.()) continue;
      if (!/whisper/i.test(entry.name)) continue;
      for (const name of whNames) {
        const p = platformPath.join(base, entry.name, name);
        if (safeExists(p, fsImpl)) addWh(p, "appdata");
      }
    }
  }

  // 4. Common non-PATH Python venvs & system installs.
  const venvBases =
    platform === "win32"
      ? [
          { dir: homeDir, depth: 0 },
          { dir: "C:\\dev", depth: 1 },
          { dir: platformPath.join(homeDir, "Desktop"), depth: 1 },
          { dir: platformPath.join(homeDir, "OneDrive", "Desktop"), depth: 2 },
        ]
      : [
          { dir: homeDir, depth: 0 },
          { dir: platformPath.join(homeDir, "dev"), depth: 1 },
          { dir: platformPath.join(homeDir, "Projects"), depth: 1 },
        ];
  for (const { dir, depth } of venvBases) {
    for (const p of listVenvPythonCandidates({
      baseDir: dir,
      platform,
      fsImpl,
      depth,
    })) {
      addPy(p, "venv");
    }
  }

  if (platform === "win32") {
    const pyRoot = platformPath.join(localAppData, "Programs", "Python");
    for (const entry of safeReadDirs(pyRoot, fsImpl)) {
      if (!entry.isDirectory?.() || !/^Python/i.test(entry.name)) continue;
      const pyExe = platformPath.join(pyRoot, entry.name, "python.exe");
      if (safeExists(pyExe, fsImpl)) addPy(pyExe, "system");
    }
  }

  // 5. PATH lookup via where/which (safe spawn, shell: false).
  const finder = platform === "win32" ? "where.exe" : "which";
  const lookup = (cmd, target) => {
    try {
      const res = spawnSyncImpl(finder, [cmd], {
        encoding: "utf8",
        timeout: 2500,
        windowsHide: true,
        shell: false,
      });
      if (res && res.status === 0 && res.stdout) {
        const lines = res.stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        for (const line of lines) {
          if (/WindowsApps\\python/i.test(line)) continue;
          if (target === "py") addPy(line, "path");
          else addWh(line, "path");
        }
      }
    } catch {
      // Ignore lookup failures.
    }
  };

  for (const name of whNames) lookup(name, "wh");
  for (const name of platform === "win32"
    ? ["python", "py"]
    : ["python3", "python"]) {
    lookup(name, "py");
  }

  return { pythonCandidates, whisperCandidates };
}

/**
 * Probe local offline STT engines without relying solely on PATH.
 * Returns { found, engine, binary, modelHint, source, installCommand, inAppAction, checked }.
 */
function findLocalStt(options = {}) {
  const {
    platform = process.platform,
    env = process.env,
    homeDir = os.homedir(),
    repoRoot = path.resolve(__dirname, "..", ".."),
    fsImpl = fs,
    spawnSyncImpl = childProcess.spawnSync,
    probeTimeoutMs = 4000,
  } = options;

  const checked = [];
  const { pythonCandidates, whisperCandidates } = listSttCandidates({
    platform,
    env,
    homeDir,
    repoRoot,
    fsImpl,
    spawnSyncImpl,
  });

  // Check whisper.cpp binaries first when present (zero Python dependency).
  for (const cand of whisperCandidates) {
    const exists = safeExists(cand.path, fsImpl);
    checked.push({
      kind: "whisper.cpp",
      path: cand.path,
      source: cand.source,
      ok: exists,
    });
    if (exists) {
      return {
        found: true,
        engine: "whisper.cpp",
        binary: cand.path,
        source: cand.source,
        modelHint: "ggml-base-q5_1.bin",
        installCommand: DEFAULT_INSTALL_COMMAND,
        inAppAction: { ...DEFAULT_IN_APP_ACTION },
        checked,
      };
    }
  }

  // Probe Python candidates for faster_whisper (preferred) or openai-whisper.
  const probeScript =
    "import importlib.util, json; print(json.dumps({'faster_whisper': bool(importlib.util.find_spec('faster_whisper')), 'whisper': bool(importlib.util.find_spec('whisper'))}))";
  let fallbackWhisper = null;

  for (const cand of pythonCandidates) {
    let ok = false;
    let detail = "unavailable";
    try {
      const res = spawnSyncImpl(cand.path, ["-c", probeScript], {
        encoding: "utf8",
        timeout: probeTimeoutMs,
        windowsHide: true,
        shell: false,
      });
      if (res && res.status === 0 && res.stdout) {
        const parsed = JSON.parse(String(res.stdout).trim());
        if (parsed.faster_whisper) {
          checked.push({
            kind: "faster-whisper",
            path: cand.path,
            source: cand.source,
            ok: true,
            detail: "faster_whisper installed",
          });
          return {
            found: true,
            engine: "faster-whisper",
            binary: cand.path,
            source: cand.source,
            modelHint: "small (int8 on CPU / float16 on CUDA)",
            installCommand: `"${cand.path}" -m pip install faster-whisper`,
            inAppAction: { ...DEFAULT_IN_APP_ACTION },
            checked,
          };
        }
        if (parsed.whisper && !fallbackWhisper) {
          fallbackWhisper = cand;
          ok = true;
          detail = "openai-whisper installed";
        } else {
          detail = "no whisper package";
        }
      } else if (res?.error) {
        detail = res.error.message || "spawn error";
      } else if (res?.status !== 0) {
        detail = `exit ${res?.status}`;
      }
    } catch (error) {
      detail = error?.message || "probe failed";
    }
    checked.push({
      kind: "python",
      path: cand.path,
      source: cand.source,
      ok,
      detail,
    });
  }

  if (fallbackWhisper) {
    return {
      found: true,
      engine: "openai-whisper",
      binary: fallbackWhisper.path,
      source: fallbackWhisper.source,
      modelHint: "base / small",
      installCommand: `"${fallbackWhisper.path}" -m pip install faster-whisper`,
      inAppAction: { ...DEFAULT_IN_APP_ACTION },
      checked,
    };
  }

  return {
    found: false,
    engine: null,
    binary: null,
    source: null,
    modelHint: DEFAULT_MODEL_HINT,
    installCommand: DEFAULT_INSTALL_COMMAND,
    inAppAction: { ...DEFAULT_IN_APP_ACTION },
    checked,
  };
}

const HINGLISH_MARKERS = new Set([
  "kholo",
  "khol",
  "karo",
  "band",
  "bhejo",
  "ruko",
  "bas",
  "niche",
  "neeche",
  "upar",
  "kam",
  "zyada",
  "jyada",
  "badhao",
  "ghatao",
  "mera",
  "meri",
  "mere",
  "hai",
  "hain",
  "nahi",
  "haan",
  "kya",
  "ko",
  "mein",
  "par",
  "aur",
  "yaar",
  "bhai",
  "theek",
  "chalo",
  "dekho",
  "batao",
  "bolo",
  "likho",
  "padho",
]);

const ENGLISH_STOPWORDS = new Set([
  "open",
  "close",
  "send",
  "message",
  "email",
  "volume",
  "scroll",
  "down",
  "up",
  "screenshot",
  "chrome",
  "whatsapp",
  "youtube",
  "file",
  "folder",
  "window",
  "tab",
  "search",
  "click",
  "play",
  "pause",
  "settings",
  "browser",
  "the",
  "to",
  "in",
  "on",
  "my",
  "please",
  "stop",
]);

/**
 * Resolve execution backend + device with automatic CUDA -> CPU int8 fallback.
 */
function resolveExecutionPlan({
  backend = "faster-whisper",
  preferCuda = true,
  hasCuda = false,
  model = "small",
  cpuThreads = 4,
} = {}) {
  const normalizedBackend =
    backend === "whisper.cpp" || backend === "whispercpp"
      ? "whisper.cpp"
      : "faster-whisper";

  if (preferCuda && hasCuda) {
    return {
      backend: normalizedBackend,
      device: "cuda",
      computeType:
        normalizedBackend === "faster-whisper" ? "float16" : "fp16",
      model,
      cpuThreads,
      fallback: false,
      fallbackReason: null,
    };
  }
  return {
    backend: normalizedBackend,
    device: "cpu",
    computeType: "int8",
    model,
    cpuThreads,
    fallback: Boolean(preferCuda && !hasCuda),
    fallbackReason:
      preferCuda && !hasCuda
        ? "CUDA unavailable; falling back to CPU int8 quantization."
        : null,
  };
}

/**
 * Detect whether a transcript is English ("en"), Hindi ("hi"), or Hinglish ("hinglish").
 */
function detectLanguage(text, backendLang = null) {
  const raw = String(text || "").trim();
  const hint = typeof backendLang === "string" ? backendLang.toLowerCase() : "";
  if (!raw) {
    if (hint.startsWith("hi")) return "hi";
    if (hint.startsWith("en")) return "en";
    return "unknown";
  }
  const hasDevanagari = DEVANAGARI_RE.test(raw);
  const latinWords = (raw.toLowerCase().match(/[a-z]+/g) || []).filter(Boolean);
  const hasLatin = latinWords.length > 0;

  if (hasDevanagari && hasLatin) return "hinglish";
  if (hasDevanagari) return "hi";

  const hinglishHits = latinWords.filter((w) => HINGLISH_MARKERS.has(w)).length;
  const englishHits = latinWords.filter((w) => ENGLISH_STOPWORDS.has(w)).length;

  if (hinglishHits > 0 && englishHits > 0) return "hinglish";
  if (hinglishHits > 0 && hint.startsWith("en")) return "hinglish";
  if (hinglishHits > 0) return "hinglish";
  if (hint.startsWith("hi")) return "hi";
  return "en";
}

/**
 * Build a safe initial prompt / vocabulary bias string from apps and contacts.
 */
function buildVocabularyPrompt({
  apps = [],
  contacts = [],
  extraWords = [],
  maxLength = 320,
} = {}) {
  const seen = new Set();
  const items = [];
  const add = (value) => {
    const clean = String(value || "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push(clean);
  };
  for (const app of apps) add(app);
  for (const contact of contacts) {
    if (typeof contact === "string") add(contact);
    else if (contact && typeof contact === "object") {
      add(contact.name);
      add(contact.hindiName);
    }
  }
  for (const word of extraWords) add(word);
  if (items.length === 0) return "";
  const prefix = "Vocabulary: ";
  const full = prefix + items.join(", ");
  if (full.length <= maxLength) return full;
  return full.slice(0, maxLength).replace(/,\s*[^,]*$/, "");
}

/**
 * Normalize backend confidence fields into [0, 1].
 */
function normalizeConfidence(raw = {}) {
  if (Number.isFinite(raw.confidence)) {
    return Math.max(0, Math.min(1, raw.confidence));
  }
  if (Number.isFinite(raw.avgLogprob)) {
    // Whisper avg_logprob typically ranges roughly [-2.0, 0.0].
    const base = Math.exp(Math.max(-5, Math.min(0, raw.avgLogprob)));
    const noSpeechPenalty = Number.isFinite(raw.noSpeechProb)
      ? 1 - Math.max(0, Math.min(1, raw.noSpeechProb)) * 0.5
      : 1;
    return Math.max(0, Math.min(1, Number((base * noSpeechPenalty).toFixed(4))));
  }
  if (Number.isFinite(raw.languageProbability)) {
    return Math.max(0, Math.min(1, raw.languageProbability));
  }
  return 0.5;
}

/**
 * Check whether an STT result needs spoken/UI clarification.
 */
function needsClarification(result, threshold = 0.65) {
  const text = String(result?.text || "").trim();
  const confidence = Number.isFinite(result?.confidence)
    ? result.confidence
    : normalizeConfidence(result);

  if (!text) {
    return {
      needed: true,
      confidence: 0,
      prompt: "I didn't catch that. Could you repeat it?",
      reason: "empty_transcript",
    };
  }
  if (confidence < threshold) {
    return {
      needed: true,
      confidence,
      prompt: `Did you say "${text}"?`,
      reason: "low_confidence",
    };
  }
  return {
    needed: false,
    confidence,
    prompt: null,
    reason: null,
  };
}

/**
 * Pluggable local streaming STT engine supporting faster-whisper & whisper.cpp.
 */
class SttEngine extends EventEmitter {
  constructor({
    backend = "faster-whisper",
    model = "small",
    preferCuda = true,
    hasCuda = false,
    detectCuda = null,
    transcribeFn = null,
    clarificationThreshold = 0.65,
    vocabulary = {},
  } = {}) {
    super();
    this.backend = backend;
    this.model = model;
    this.preferCuda = preferCuda;
    this.hasCuda = hasCuda;
    this.detectCuda = detectCuda;
    this.transcribeFn = transcribeFn;
    this.clarificationThreshold = clarificationThreshold;
    this.vocabulary = {
      apps: Array.isArray(vocabulary.apps) ? [...vocabulary.apps] : [],
      contacts: Array.isArray(vocabulary.contacts)
        ? [...vocabulary.contacts]
        : [],
      extraWords: Array.isArray(vocabulary.extraWords)
        ? [...vocabulary.extraWords]
        : [],
    };
    this.plan = resolveExecutionPlan({
      backend,
      preferCuda,
      hasCuda,
      model,
    });
    this.activeController = null;
  }

  async init() {
    let cudaAvailable = this.hasCuda;
    if (typeof this.detectCuda === "function") {
      try {
        cudaAvailable = Boolean(await this.detectCuda());
      } catch {
        cudaAvailable = false;
      }
    }
    this.plan = resolveExecutionPlan({
      backend: this.backend,
      preferCuda: this.preferCuda,
      hasCuda: cudaAvailable,
      model: this.model,
    });
    this.emit("ready", this.plan);
    return this.plan;
  }

  setVocabulary(vocabulary = {}) {
    if (Array.isArray(vocabulary.apps)) this.vocabulary.apps = [...vocabulary.apps];
    if (Array.isArray(vocabulary.contacts)) {
      this.vocabulary.contacts = [...vocabulary.contacts];
    }
    if (Array.isArray(vocabulary.extraWords)) {
      this.vocabulary.extraWords = [...vocabulary.extraWords];
    }
  }

  getVocabularyPrompt() {
    return buildVocabularyPrompt(this.vocabulary);
  }

  cancel() {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }

  async transcribe(audio, options = {}) {
    if (typeof this.transcribeFn !== "function") {
      const err = new Error(
        `No local STT runner configured for backend "${this.plan.backend}".`,
      );
      this.emit("error", err);
      throw err;
    }

    this.cancel();
    const controller = new AbortController();
    this.activeController = controller;
    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort(options.signal.reason);
      } else {
        options.signal.addEventListener(
          "abort",
          () => controller.abort(options.signal.reason),
          { once: true },
        );
      }
    }

    const prompt =
      options.initialPrompt ?? buildVocabularyPrompt(this.vocabulary);

    const onPartial = (partialText) => {
      if (controller.signal.aborted) return;
      const text = String(partialText || "").trim();
      if (!text) return;
      this.emit("partial", {
        text,
        language: detectLanguage(text, options.language),
        timestamp: Date.now(),
      });
    };

    try {
      const raw = await this.transcribeFn(audio, {
        plan: this.plan,
        language: options.language || "auto",
        initialPrompt: prompt,
        signal: controller.signal,
        onPartial,
      });
      if (controller.signal.aborted) {
        const abortErr = new Error("Transcription cancelled.");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      const text = String(raw?.text || "").trim();
      const confidence = normalizeConfidence(raw || {});
      const language = detectLanguage(text, raw?.language);
      const result = {
        text,
        language,
        confidence,
        backend: this.plan.backend,
        device: this.plan.device,
        computeType: this.plan.computeType,
        fallback: this.plan.fallback,
        clarification: needsClarification(
          { text, confidence },
          options.clarificationThreshold ?? this.clarificationThreshold,
        ),
        raw,
      };
      this.emit("final", result);
      return result;
    } catch (error) {
      if (error?.name !== "AbortError") {
        this.emit("error", error);
      }
      throw error;
    } finally {
      if (this.activeController === controller) {
        this.activeController = null;
      }
    }
  }
}

/**
 * Build a PyAV-free Python transcription snippet that loads 16 kHz mono PCM
 * directly via stdlib `wave` + `numpy` float32 array.
 * Avoids `av.open(..., metadata_errors="ignore")` TypeError with newer PyAV releases.
 */
/**
 * Ordered CUDA 12 runtime discovery (zero dependency on any single external app):
 *   (a) MJ bundled/downloaded folder (`%LOCALAPPDATA%/mj-voice-agent/cuda12` or opts.mjCudaDir)
 *   (b) System CUDA 12 runtime (`CUDA_PATH/bin` or PATH entries)
 *   (c) Convenience fallback: existing Ollama CUDA 12 runtime
 * Returns `{ found, dir, source }` or `{ found: false, dir: null, source: "cpu_fallback" }`.
 */
function findCuda12Runtime(opts = {}) {
  const fs = opts.fs || require("node:fs");
  const path = require("node:path");
  const env = opts.env || process.env;
  if (opts.simulateNoCuda) return { found: false, dir: null, source: "cpu_fallback" };

  const candidates = [];
  if (opts.mjCudaDir) candidates.push({ dir: opts.mjCudaDir, source: "mj_bundled" });
  if (env.LOCALAPPDATA) {
    candidates.push({ dir: path.join(env.LOCALAPPDATA, "mj-voice-agent", "cuda12"), source: "mj_bundled" });
  }
  if (env.CUDA_PATH) {
    candidates.push({ dir: path.join(env.CUDA_PATH, "bin"), source: "cuda_path" });
  }
  const pathEntries = String(env.PATH || "").split(path.delimiter).filter(Boolean);
  for (const p of pathEntries) {
    candidates.push({ dir: p, source: "system_path" });
  }
  candidates.push({ dir: "D:\\Ollama\\lib\\ollama\\cuda_v12", source: "ollama_convenience" });
  if (env.LOCALAPPDATA) {
    candidates.push({
      dir: path.join(env.LOCALAPPDATA, "Programs", "Ollama", "lib", "ollama", "cuda_v12"),
      source: "ollama_convenience",
    });
  }
  candidates.push({ dir: "C:\\Program Files\\Ollama\\lib\\ollama\\cuda_v12", source: "ollama_convenience" });

  for (const c of candidates) {
    try {
      if (c.dir && fs.existsSync(path.join(c.dir, "cublas64_12.dll"))) {
        return { found: true, dir: c.dir, source: c.source };
      }
    } catch {
      // ignore inaccessible directories
    }
  }
  return { found: false, dir: null, source: "cpu_fallback" };
}

function buildPcmTranscribeScript() {
  return [
    "import json, os, sys, wave, numpy as np",
    "cfg = json.loads(sys.argv[1])",
    "dll_dir = cfg.get('cudaDir')",
    "if dll_dir and os.path.isfile(os.path.join(dll_dir, 'cublas64_12.dll')):",
    "    try: os.add_dll_directory(dll_dir)",
    "    except Exception: pass",
    "    os.environ['PATH'] = dll_dir + os.pathsep + os.environ.get('PATH', '')",
    "from faster_whisper import WhisperModel",
    "def load_wav(p):",
    "    with wave.open(p, 'rb') as w:",
    "        ch = w.getnchannels()",
    "        pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)",
    "        if ch > 1:",
    "            pcm = pcm.reshape(-1, ch).mean(axis=1).astype(np.int16)",
    "    return pcm.astype(np.float32) / 32768.0",
    "m = WhisperModel(cfg['model'], device=cfg['device'], compute_type=cfg['computeType'], local_files_only=cfg.get('localOnly', False))",
    "segs, info = m.transcribe(load_wav(cfg['wavPath']), beam_size=cfg.get('beamSize', 1), vad_filter=False, language=cfg.get('language') or None, initial_prompt=cfg.get('initialPrompt') or None)",
    "text = ' '.join(s.text.strip() for s in segs).strip()",
    "print(json.dumps({'text': text, 'device': cfg['device'], 'language': getattr(info, 'language', None), 'languageProb': round(float(getattr(info, 'language_probability', 0.0)), 4)}))",
  ].join("\n");
}

function transcribeWavWithFasterWhisper(wavPath, opts = {}) {
  const { execFileSync } = require("node:child_process");
  const stt = opts.pythonPath ? { found: true, engine: "faster-whisper", binary: opts.pythonPath } : findLocalStt();
  if (!stt || !stt.found || stt.engine !== "faster-whisper") {
    throw new Error("Local faster-whisper Python environment not found.");
  }
  const cuda = findCuda12Runtime(opts);
  const useCuda = opts.device === "cuda" ? cuda.found : opts.device === "cpu" ? false : cuda.found;
  const device = useCuda ? "cuda" : "cpu";
  const cfg = {
    wavPath,
    cudaDir: useCuda ? cuda.dir : null,
    model: opts.model || (useCuda ? "small" : "tiny"),
    device,
    computeType: opts.computeType || (useCuda ? "float16" : "int8"),
    beamSize: opts.beamSize || 1,
    language: opts.language || null,
    initialPrompt: opts.initialPrompt || null,
    localOnly: Boolean(opts.localOnly),
  };
  const raw = execFileSync(stt.binary, ["-c", buildPcmTranscribeScript(), JSON.stringify(cfg)], {
    encoding: "utf8",
    timeout: opts.timeoutMs || 120_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { ...JSON.parse(raw.trim().split("\n").pop()), cudaSource: useCuda ? cuda.source : "cpu_fallback" };
}

const GPU_SUPPORT_PACKAGES = Object.freeze([
  Object.freeze({
    name: "nvidia-cublas-cu12",
    approxSizeMb: 410,
    license: "NVIDIA Software License Agreement (CUDA EULA — user-downloaded, not bundled by MJ)",
    licenseUrl: "https://docs.nvidia.com/cuda/eula/index.html",
    source: "PyPI (official NVIDIA wheels)",
  }),
  Object.freeze({
    name: "nvidia-cudnn-cu12",
    approxSizeMb: 570,
    license: "NVIDIA Software License Agreement (cuDNN SLA — user-downloaded, not bundled by MJ)",
    licenseUrl: "https://docs.nvidia.com/deeplearning/cudnn/latest/reference/eula.html",
    source: "PyPI (official NVIDIA wheels)",
  }),
]);

function getGpuSpeechSupportInfo(opts = {}) {
  const cuda = findCuda12Runtime(opts);
  const stt = opts.stt || findLocalStt(opts);
  return {
    cudaFound: cuda.found,
    cudaDir: cuda.dir,
    cudaSource: cuda.source,
    discoveryOrder: ["mj_bundled", "cuda_path", "system_path", "ollama_convenience", "cpu_fallback"],
    pythonBinary: stt?.engine === "faster-whisper" ? stt.binary : null,
    packages: GPU_SUPPORT_PACKAGES,
    totalApproxSizeMb: GPU_SUPPORT_PACKAGES.reduce((s, p) => s + p.approxSizeMb, 0),
    licenseSummary:
      "NVIDIA CUDA/cuDNN proprietary EULA. MJ does not bundle or redistribute these wheels; clicking Install downloads them directly from PyPI into your speech helper Python environment.",
  };
}

function installGpuSpeechSupport(opts = {}) {
  if (opts.confirmed !== true) {
    return {
      ok: false,
      error: "confirmation_required",
      message: "User must click Install GPU speech support to approve downloading ~980 MB from PyPI.",
      packages: GPU_SUPPORT_PACKAGES,
    };
  }
  const stt = opts.stt || findLocalStt(opts);
  if (!stt || !stt.found || stt.engine !== "faster-whisper") {
    return {
      ok: false,
      error: "faster_whisper_not_found",
      message: "Local faster-whisper Python environment not found.",
    };
  }
  const spawnSyncImpl = opts.spawnSyncImpl || childProcess.spawnSync;
  const pkgs = GPU_SUPPORT_PACKAGES.map((p) => p.name);
  const res = spawnSyncImpl(
    stt.binary,
    ["-m", "pip", "install", "--upgrade", "--no-warn-script-location", ...pkgs],
    {
      encoding: "utf8",
      timeout: opts.timeoutMs || 600_000,
      windowsHide: true,
      shell: false,
    },
  );
  if (!res || res.status !== 0) {
    return {
      ok: false,
      error: "pip_install_failed",
      exitCode: res?.status ?? null,
      detail: String(res?.stderr || res?.error?.message || "unknown pip error").slice(0, 500),
    };
  }
  const cudaAfter = findCuda12Runtime(opts);
  return {
    ok: true,
    installed: pkgs,
    cudaAfter,
    verified: Boolean(cudaAfter.found),
  };
}

/**
 * Post-paint background STT warm-up manager.
 * - Does not delay window creation / first paint.
 * - Queues (never drops) commands spoken/typed while warming up.
 * - Tracks warm-up, first-command, and second-command latencies.
 */
function createSttWarmupManager({
  warmupFn = async () => ({ ok: true, model: "small", device: "cuda", cudaSource: "ollama_convenience" }),
  emit = () => {},
  maxQueueSize = 16,
} = {}) {
  let status = "cold"; // cold | warming | ready | error
  let activeModel = null;
  let activeDevice = null;
  let cudaSource = null;
  let warmupMs = null;
  let lastError = null;
  let warmupPromise = null;
  const queue = [];
  const commandLatencies = [];

  function snapshot() {
    return {
      status,
      label: status === "warming" ? "warming up" : status === "ready" ? "ready" : status,
      model: activeModel,
      device: activeDevice,
      cudaSource,
      warmupMs,
      queuedCount: queue.length,
      firstCommandMs: commandLatencies[0] ?? null,
      secondCommandMs: commandLatencies[1] ?? null,
      lastError,
    };
  }

  function notify() {
    emit(snapshot());
  }

  function start() {
    if (status === "ready") return Promise.resolve(snapshot());
    if (warmupPromise) return warmupPromise;
    status = "warming";
    lastError = null;
    notify();
    const t0 = Date.now();
    warmupPromise = Promise.resolve()
      .then(() => warmupFn())
      .then((res) => {
        warmupMs = Date.now() - t0;
        activeModel = res?.model ?? null;
        activeDevice = res?.device ?? null;
        cudaSource = res?.cudaSource ?? null;
        status = "ready";
        notify();
        const pending = queue.splice(0, queue.length);
        for (const item of pending) {
          Promise.resolve()
            .then(() => item.run())
            .then(item.resolve, item.reject);
        }
        return snapshot();
      })
      .catch((err) => {
        warmupMs = Date.now() - t0;
        lastError = err?.message || String(err);
        status = "error";
        notify();
        const pending = queue.splice(0, queue.length);
        for (const item of pending) {
          item.reject(err);
        }
        return snapshot();
      })
      .finally(() => {
        warmupPromise = null;
      });
    return warmupPromise;
  }

  function enqueueCommand(runFn, label = "command") {
    const submittedAt = Date.now();
    const execute = async () => {
      const startAt = Date.now();
      const result = await runFn();
      const totalMs = Date.now() - submittedAt;
      commandLatencies.push(totalMs);
      if (commandLatencies.length > 50) commandLatencies.shift();
      return { result, latencyMs: totalMs, waitedMs: startAt - submittedAt, label };
    };
    if (status === "ready") {
      return execute();
    }
    return new Promise((resolve, reject) => {
      if (queue.length >= maxQueueSize) {
        queue.shift().reject(new Error("warmup_queue_overflow"));
      }
      queue.push({ run: execute, resolve, reject, label, submittedAt });
      notify();
      if (status === "cold") {
        start();
      }
    });
  }

  return { start, enqueueCommand, getStatus: snapshot };
}

module.exports = {
  resolveExecutionPlan,
  detectLanguage,
  buildVocabularyPrompt,
  normalizeConfidence,
  needsClarification,
  listSttCandidates,
  findLocalStt,
  findCuda12Runtime,
  GPU_SUPPORT_PACKAGES,
  getGpuSpeechSupportInfo,
  installGpuSpeechSupport,
  createSttWarmupManager,
  buildPcmTranscribeScript,
  transcribeWavWithFasterWhisper,
  SttEngine,
};
