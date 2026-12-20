"use strict";

const { EventEmitter } = require("node:events");
const { DEVANAGARI_RE } = require("./hinglish-norm");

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

module.exports = {
  resolveExecutionPlan,
  detectLanguage,
  buildVocabularyPrompt,
  normalizeConfidence,
  needsClarification,
  SttEngine,
};
