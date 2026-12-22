"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { toFloat32Samples, DEFAULT_TARGET_RATE } = require("./mic-pipeline");
const { isKillPhrase } = require("./hinglish-norm");
const { ENROLLMENT_PROMPTS } = require("./voice-id-prompts");

const DEFAULT_VOICE_ID_THRESHOLD = 0.78;
const MIN_VOICE_ID_THRESHOLD = 0.5;
const MAX_VOICE_ID_THRESHOLD = 0.95;
const MIN_ENROLL_SAMPLES = 3;
const MIN_AUDIO_SAMPLES = 1600; // 100 ms at 16 kHz
const MIN_RMS_ENERGY = 1e-4;
const VOICEPRINT_FORMAT_VERSION = 1;
const ACOUSTIC_PROXY_BACKEND = "acoustic-proxy-fallback";
const ONNX_BACKEND = "onnxruntime-node";
const ONNX_MODEL_LICENSE = "Apache-2.0 (WeSpeaker ResNet34-LM ONNX)";
const FALLBACK_MODEL_LICENSE =
  "MIT (pure-JS acoustic-proxy-fallback — no ONNX model downloaded)";

const VOICE_ID_LIMIT_NOTE =
  "Voice ID is a convenience filter, not authentication. Irreversible actions still require spoken 'yes, confirm', and 'stop'/'ruko' always works from any voice.";

const FFT_SIZE = 512;
const HOP_SIZE = 256;
const NUM_MEL_BANDS = 24;
const EPS = 1e-12;

function clampThreshold(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError("Voice ID threshold must be a finite number.");
  }
  return Math.min(
    MAX_VOICE_ID_THRESHOLD,
    Math.max(MIN_VOICE_ID_THRESHOLD, Number(value.toFixed(4))),
  );
}

function l2Normalize(vec) {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    if (!Number.isFinite(v)) {
      throw new Error("Embedding vector contains non-finite values.");
    }
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm < EPS) {
    throw new Error("Embedding vector has zero energy.");
  }
  const out = new Float32Array(vec.length);
  const inv = 1 / norm;
  for (let i = 0; i < vec.length; i++) {
    out[i] = vec[i] * inv;
  }
  return out;
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) {
    throw new Error("Cannot compare embeddings of different or zero lengths.");
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom < EPS) return 0;
  const raw = dot / denom;
  return Math.max(-1, Math.min(1, raw));
}

function averageEmbeddings(embeddings) {
  if (!Array.isArray(embeddings) || embeddings.length === 0) {
    throw new Error("At least one embedding is required to average.");
  }
  const dim = embeddings[0].length;
  const sum = new Float32Array(dim);
  for (let k = 0; k < embeddings.length; k++) {
    const vec = embeddings[k];
    if (!vec || vec.length !== dim) {
      throw new Error("All enrollment embeddings must have the same length.");
    }
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i];
    }
  }
  const scale = 1 / embeddings.length;
  for (let i = 0; i < dim; i++) {
    sum[i] *= scale;
  }
  return l2Normalize(sum);
}

function hzToMel(hz) {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel) {
  return 700 * (Math.pow(10, mel / 2595) - 1);
}

function buildHannWindow(size) {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1));
  }
  return win;
}

const HANN_WINDOW = buildHannWindow(FFT_SIZE);

function buildMelFilterbank(
  numBands,
  fftSize,
  sampleRate,
  lowHz = 80,
  highHz = 7600,
) {
  const nyquist = sampleRate / 2;
  const clampedHigh = Math.min(highHz, nyquist);
  const lowMel = hzToMel(lowHz);
  const highMel = hzToMel(clampedHigh);
  const numBins = fftSize / 2 + 1;
  const points = new Float32Array(numBands + 2);
  for (let i = 0; i < points.length; i++) {
    const mel = lowMel + ((highMel - lowMel) * i) / (numBands + 1);
    const hz = melToHz(mel);
    points[i] = Math.floor(((fftSize + 1) * hz) / sampleRate);
  }
  const filters = [];
  for (let m = 0; m < numBands; m++) {
    const start = Math.max(0, Math.floor(points[m]));
    const center = Math.max(start + 1, Math.floor(points[m + 1]));
    const end = Math.min(numBins - 1, Math.max(center + 1, Math.floor(points[m + 2])));
    const weights = [];
    for (let k = start; k <= end; k++) {
      let w = 0;
      if (k <= center) {
        w = (k - start) / Math.max(1, center - start);
      } else {
        w = (end - k) / Math.max(1, end - center);
      }
      if (w > 0) weights.push([k, w]);
    }
    filters.push(weights);
  }
  return filters;
}

const MEL_FILTERBANK_CACHE = new Map();

function getMelFilterbank(sampleRate) {
  const key = Math.round(sampleRate);
  let bank = MEL_FILTERBANK_CACHE.get(key);
  if (!bank) {
    bank = buildMelFilterbank(NUM_MEL_BANDS, FFT_SIZE, key);
    MEL_FILTERBANK_CACHE.set(key, bank);
  }
  return bank;
}

// In-place radix-2 Cooley-Tukey FFT for real+imag Float32Arrays of power-of-2 length.
function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepR = Math.cos(angle);
    const wStepI = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wr = 1;
      let wi = 0;
      for (let j = 0; j < half; j++) {
        const uR = re[i + j];
        const uI = im[i + j];
        const vR = re[i + j + half] * wr - im[i + j + half] * wi;
        const vI = re[i + j + half] * wi + im[i + j + half] * wr;
        re[i + j] = uR + vR;
        im[i + j] = uI + vI;
        re[i + j + half] = uR - vR;
        im[i + j + half] = uI - vI;
        const nextWr = wr * wStepR - wi * wStepI;
        wi = wr * wStepI + wi * wStepR;
        wr = nextWr;
      }
    }
  }
}

function computeRms(samples) {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Normalize and validate an audio buffer input (Float32Array, Int16Array, or PCM Buffer).
 */
function normalizeAudioSamples(audio, { requireEnergy = true } = {}) {
  const samples = toFloat32Samples(audio);
  if (samples.length < MIN_AUDIO_SAMPLES) {
    throw new Error(
      `Audio sample is too short (${samples.length} samples; minimum ${MIN_AUDIO_SAMPLES}).`,
    );
  }
  const rms = computeRms(samples);
  if (requireEnergy && rms < MIN_RMS_ENERGY) {
    throw new Error("Audio sample appears silent or has insufficient energy.");
  }
  return samples;
}

/**
 * Pure-JS acoustic speaker-proxy embedding (64-dim, L2-normalized):
 * - 24 log-mel filterbank mean energies (cepstral-like spectral envelope)
 * - 24 log-mel filterbank std energies (spectral dynamics)
 * - 16 summary features (pitch/autocorrelation, spectral centroid, rolloff,
 *   flatness, zero-crossing rate, and normalized band-energy ratios)
 *
 * Designed as a zero-dependency convenience filter with a pluggable embedFn /
 * onnxSession hook for future dedicated speaker-embedding ONNX models.
 */
function extractAcousticEmbedding(audio, sampleRate = DEFAULT_TARGET_RATE) {
  const samples = normalizeAudioSamples(audio, { requireEnergy: true });
  const rate =
    Number.isFinite(sampleRate) && sampleRate > 0
      ? sampleRate
      : DEFAULT_TARGET_RATE;

  // Pre-emphasis filter to balance high-frequency formants.
  const pre = new Float32Array(samples.length);
  pre[0] = samples[0];
  for (let i = 1; i < samples.length; i++) {
    pre[i] = samples[i] - 0.97 * samples[i - 1];
  }

  const bank = getMelFilterbank(rate);
  const numBins = FFT_SIZE / 2 + 1;
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const power = new Float32Array(numBins);

  const melSum = new Float64Array(NUM_MEL_BANDS);
  const melSqSum = new Float64Array(NUM_MEL_BANDS);
  let centroidSum = 0;
  let centroidSqSum = 0;
  let rolloffSum = 0;
  let flatnessSum = 0;
  let zcrSum = 0;
  let zcrSqSum = 0;
  let frameCount = 0;

  for (let start = 0; start + FFT_SIZE <= pre.length; start += HOP_SIZE) {
    let frameEnergy = 0;
    let zeroCrossings = 0;
    for (let i = 0; i < FFT_SIZE; i++) {
      const s = pre[start + i];
      frameEnergy += s * s;
      re[i] = s * HANN_WINDOW[i];
      im[i] = 0;
      if (i > 0 && ((s >= 0) !== (pre[start + i - 1] >= 0))) {
        zeroCrossings++;
      }
    }
    if (frameEnergy / FFT_SIZE < EPS) continue;

    fftInPlace(re, im);

    let totalPower = 0;
    let weightedFreq = 0;
    let logPowerSum = 0;
    for (let k = 0; k < numBins; k++) {
      const p = re[k] * re[k] + im[k] * im[k] + EPS;
      power[k] = p;
      totalPower += p;
      weightedFreq += k * p;
      logPowerSum += Math.log(p);
    }

    for (let m = 0; m < NUM_MEL_BANDS; m++) {
      let bandEnergy = 0;
      const weights = bank[m];
      for (let wIdx = 0; wIdx < weights.length; wIdx++) {
        bandEnergy += power[weights[wIdx][0]] * weights[wIdx][1];
      }
      const logE = Math.log(bandEnergy + EPS);
      melSum[m] += logE;
      melSqSum[m] += logE * logE;
    }

    const centroid = weightedFreq / Math.max(EPS, totalPower) / numBins;
    centroidSum += centroid;
    centroidSqSum += centroid * centroid;

    let cum = 0;
    const rollThreshold = 0.85 * totalPower;
    let rollBin = numBins - 1;
    for (let k = 0; k < numBins; k++) {
      cum += power[k];
      if (cum >= rollThreshold) {
        rollBin = k;
        break;
      }
    }
    rolloffSum += rollBin / numBins;

    const geomMean = Math.exp(logPowerSum / numBins);
    const arithMean = totalPower / numBins;
    flatnessSum += geomMean / Math.max(EPS, arithMean);

    const zcr = zeroCrossings / FFT_SIZE;
    zcrSum += zcr;
    zcrSqSum += zcr * zcr;

    frameCount++;
  }

  if (frameCount === 0) {
    throw new Error("Audio sample contained no usable voiced frames.");
  }

  // Mean-center log-mel profile across bands so volume/gain differences cancel out.
  const melMean = new Float32Array(NUM_MEL_BANDS);
  const melStd = new Float32Array(NUM_MEL_BANDS);
  let meanEnergy = 0;
  for (let m = 0; m < NUM_MEL_BANDS; m++) {
    const mu = melSum[m] / frameCount;
    melMean[m] = mu;
    meanEnergy += mu;
    const variance = Math.max(0, melSqSum[m] / frameCount - mu * mu);
    melStd[m] = Math.sqrt(variance);
  }
  meanEnergy /= NUM_MEL_BANDS;
  for (let m = 0; m < NUM_MEL_BANDS; m++) {
    melMean[m] -= meanEnergy;
  }

  // Coarse pitch estimate via normalized autocorrelation on up to 1 second of audio.
  const pitchWindow = Math.min(samples.length, Math.round(rate));
  const minLag = Math.max(2, Math.floor(rate / 400));
  const maxLag = Math.min(Math.floor(pitchWindow / 2), Math.floor(rate / 70));
  let bestLag = minLag;
  let bestCorr = 0;
  let zeroLagEnergy = 0;
  for (let i = 0; i < pitchWindow; i++) {
    zeroLagEnergy += samples[i] * samples[i];
  }
  if (zeroLagEnergy > EPS) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      const len = pitchWindow - lag;
      for (let i = 0; i < len; i++) {
        corr += samples[i] * samples[i + lag];
      }
      const normCorr = corr / zeroLagEnergy;
      if (normCorr > bestCorr) {
        bestCorr = normCorr;
        bestLag = lag;
      }
    }
  }
  const pitchNorm = (rate / bestLag - 70) / 330;

  const centroidMean = centroidSum / frameCount;
  const centroidStd = Math.sqrt(
    Math.max(0, centroidSqSum / frameCount - centroidMean * centroidMean),
  );
  const rolloffMean = rolloffSum / frameCount;
  const flatnessMean = flatnessSum / frameCount;
  const zcrMean = zcrSum / frameCount;
  const zcrStd = Math.sqrt(
    Math.max(0, zcrSqSum / frameCount - zcrMean * zcrMean),
  );

  // Coarse band energy ratios (low / mid-low / mid-high / high).
  const q1 = melMean.subarray(0, 6).reduce((a, b) => a + b, 0) / 6;
  const q2 = melMean.subarray(6, 12).reduce((a, b) => a + b, 0) / 6;
  const q3 = melMean.subarray(12, 18).reduce((a, b) => a + b, 0) / 6;
  const q4 = melMean.subarray(18, 24).reduce((a, b) => a + b, 0) / 6;

  // Assemble 64-dim vector (24 mean + 24 std + 16 prosodic/spectral).
  const feat = new Float32Array(64);
  for (let m = 0; m < NUM_MEL_BANDS; m++) {
    feat[m] = melMean[m];
    feat[NUM_MEL_BANDS + m] = melStd[m];
  }
  const tail = [
    pitchNorm * 3.0,
    bestCorr * 2.0,
    centroidMean * 4.0,
    centroidStd * 4.0,
    rolloffMean * 3.0,
    flatnessMean * 3.0,
    zcrMean * 6.0,
    zcrStd * 6.0,
    q1,
    q2,
    q3,
    q4,
    q2 - q1,
    q3 - q2,
    q4 - q3,
    q4 - q1,
  ];
  for (let i = 0; i < tail.length; i++) {
    feat[48 + i] = tail[i];
  }

  return l2Normalize(feat);
}

function isSafeStorageEncryptAvailable(safeStorage) {
  return Boolean(
    safeStorage &&
      typeof safeStorage.isEncryptionAvailable === "function" &&
      safeStorage.isEncryptionAvailable() === true &&
      typeof safeStorage.encryptString === "function",
  );
}

function isSafeStorageDecryptAvailable(safeStorage) {
  return Boolean(
    safeStorage &&
      typeof safeStorage.isEncryptionAvailable === "function" &&
      safeStorage.isEncryptionAvailable() === true &&
      typeof safeStorage.decryptString === "function",
  );
}

function writeBufferAtomic(filePath, buffer) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer, { mode: 0o600 });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

async function runOnnxSession(onnxSession, samples, sampleRate) {
  if (!onnxSession || typeof onnxSession.run !== "function") {
    throw new TypeError("onnxSession must expose a run(feeds) method.");
  }
  const inputName =
    (Array.isArray(onnxSession.inputNames) && onnxSession.inputNames[0]) ||
    "audio";
  const feeds = {
    [inputName]: {
      data: samples,
      dims: [1, samples.length],
      type: "float32",
      sampleRate,
    },
  };
  const output = await onnxSession.run(feeds);
  if (Array.isArray(output) || output instanceof Float32Array) {
    return output;
  }
  if (output && typeof output === "object") {
    const firstKey = Object.keys(output)[0];
    const value = firstKey ? output[firstKey] : null;
    if (value && value.data) return value.data;
    if (Array.isArray(value) || value instanceof Float32Array) return value;
  }
  throw new Error("onnxSession.run() did not return a usable embedding vector.");
}

/**
 * Lazy-load an ONNX speaker-embedding session (e.g. Wespeaker / ECAPA-TDNN).
 * `onnxruntime-node` is only required when a real `.onnx` model file exists on disk.
 */
async function createOnnxSpeakerEmbedder({
  modelPath,
  sessionOptions = {},
  sampleRate = DEFAULT_TARGET_RATE,
} = {}) {
  if (!modelPath || typeof modelPath !== "string") {
    throw new Error("createOnnxSpeakerEmbedder requires a modelPath string.");
  }
  const resolved = path.resolve(modelPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(
      `Speaker embedding ONNX model not found at ${resolved}. Download a Wespeaker/ECAPA-TDNN model before enabling onnxruntime-node.`,
    );
  }
  let ort;
  try {
    ort = require("onnxruntime-node");
  } catch (err) {
    throw new Error(
      `onnxruntime-node is unavailable: ${err && err.message ? err.message : err}`,
    );
  }
  const session = await ort.InferenceSession.create(resolved, sessionOptions);
  const inputName =
    (Array.isArray(session.inputNames) && session.inputNames[0]) || "audio";
  return {
    backend: ONNX_BACKEND,
    modelPath: resolved,
    session,
    async embed(audio, meta = {}) {
      const samples = normalizeAudioSamples(audio, { requireEnergy: true });
      const tensor = new ort.Tensor("float32", samples, [1, samples.length]);
      const output = await session.run({ [inputName]: tensor });
      const firstKey = output && Object.keys(output)[0];
      const value = firstKey ? output[firstKey] : null;
      const raw = value && value.data ? value.data : value;
      if (!raw || typeof raw.length !== "number" || raw.length === 0) {
        throw new Error(
          `ONNX model ${path.basename(resolved)} returned an empty embedding at ${meta.sampleRate || sampleRate} Hz.`,
        );
      }
      return l2Normalize(raw instanceof Float32Array ? raw : Float32Array.from(raw));
    },
  };
}

/**
 * Explicit opt-in downloader for a speaker-embedding ONNX model.
 * Never auto-downloads on cold start. Refuses non-HTTPS URLs and writes
 * atomically so partial downloads can never corrupt the model path.
 */
async function ensureVoiceIdModel({
  targetPath,
  url,
  fetchFn = globalThis.fetch,
} = {}) {
  if (!targetPath || typeof targetPath !== "string") {
    throw new Error("ensureVoiceIdModel requires a targetPath string.");
  }
  const resolved = path.resolve(targetPath);
  if (fs.existsSync(resolved)) {
    const stat = fs.statSync(resolved);
    if (stat.size > 0) {
      return {
        ok: true,
        modelPath: resolved,
        bytes: stat.size,
        downloaded: false,
      };
    }
  }
  if (!url || typeof url !== "string") {
    throw new Error("ensureVoiceIdModel requires an explicit HTTPS model URL.");
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid Voice ID model URL: ${url}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(
      `Refusing to download Voice ID model over non-HTTPS protocol (${parsed.protocol}).`,
    );
  }
  if (typeof fetchFn !== "function") {
    throw new Error("No fetch implementation available to download model.");
  }
  const res = await fetchFn(parsed.toString());
  if (!res || !res.ok) {
    throw new Error(
      `Failed to download Voice ID model (status ${res ? res.status : "unknown"}).`,
    );
  }
  const ab = await res.arrayBuffer();
  const buf = Buffer.from(ab);
  if (buf.length === 0) {
    throw new Error("Downloaded Voice ID model is empty.");
  }
  writeBufferAtomic(resolved, buf);
  return {
    ok: true,
    modelPath: resolved,
    bytes: buf.length,
    downloaded: true,
  };
}

/**
 * Create a Voice ID convenience filter instance.
 *
 * Defaults to OFF (`enabled = false`, `experimental = true`) until the owner
 * explicitly enables it. All voiceprints are encrypted via Electron's
 * `safeStorage.encryptString` before writing to disk — plaintext voiceprints
 * are NEVER written to disk.
 */
function createVoiceId({
  safeStorage = null,
  storagePath = null,
  embedFn = null,
  onnxSession = null,
  modelPath = null,
  enabled = false,
  threshold = DEFAULT_VOICE_ID_THRESHOLD,
  micDeviceId = null,
  sampleRate = DEFAULT_TARGET_RATE,
  isKillPhraseFn = isKillPhrase,
} = {}) {
  let isEnabled = Boolean(enabled);
  let currentThreshold = clampThreshold(threshold);
  let defaultMicDeviceId = micDeviceId ? String(micDeviceId) : null;
  let guestMode = false; // strictly in-memory session flag — never persisted
  let stored = null; // { version, backend, language, micDeviceId, enrolledAt, sampleCount, embedding: Float32Array }
  let loadError = null;
  const resolvedModelPath =
    modelPath && typeof modelPath === "string" ? path.resolve(modelPath) : null;

  const backendName =
    typeof embedFn === "function"
      ? "custom-embed"
      : onnxSession
        ? ONNX_BACKEND
        : ACOUSTIC_PROXY_BACKEND;

  async function computeEmbedding(audio) {
    const samples = normalizeAudioSamples(audio, { requireEnergy: true });
    let raw;
    if (typeof embedFn === "function") {
      raw = await embedFn(samples, { sampleRate });
    } else if (onnxSession) {
      raw = await runOnnxSession(onnxSession, samples, sampleRate);
    } else {
      raw = extractAcousticEmbedding(samples, sampleRate);
    }
    const vec = raw instanceof Float32Array ? raw : Float32Array.from(raw || []);
    if (vec.length === 0) {
      throw new Error("Speaker embedding function returned an empty vector.");
    }
    return l2Normalize(vec);
  }

  function loadFromDisk() {
    loadError = null;
    stored = null;
    if (!storagePath || !fs.existsSync(storagePath)) {
      return;
    }
    if (!isSafeStorageDecryptAvailable(safeStorage)) {
      loadError = "safeStorage decryption unavailable";
      return;
    }
    try {
      const cipherBuf = fs.readFileSync(storagePath);
      const plaintext = safeStorage.decryptString(cipherBuf);
      const parsed = JSON.parse(plaintext);
      if (
        !parsed ||
        !Array.isArray(parsed.embedding) ||
        parsed.embedding.length === 0
      ) {
        loadError = "stored voiceprint is invalid";
        return;
      }
      stored = {
        version: parsed.version || VOICEPRINT_FORMAT_VERSION,
        backend: String(parsed.backend || ACOUSTIC_PROXY_BACKEND),
        language: String(parsed.language || "en"),
        micDeviceId: parsed.micDeviceId ? String(parsed.micDeviceId) : null,
        enrolledAt: parsed.enrolledAt || null,
        sampleCount: Number(parsed.sampleCount) || 0,
        embedding: l2Normalize(Float32Array.from(parsed.embedding)),
      };
    } catch (err) {
      loadError = err && err.message ? err.message : "failed to decrypt voiceprint";
      stored = null;
    }
  }

  loadFromDisk();

  function computeNeedsReenroll(activeMicId) {
    if (!stored || !stored.micDeviceId) return false;
    const candidate = activeMicId ? String(activeMicId) : defaultMicDeviceId;
    if (!candidate) return false;
    return candidate !== stored.micDeviceId;
  }

  async function enroll(
    samplesList,
    { language = "en", micDeviceId: enrollMicId = null } = {},
  ) {
    if (!isSafeStorageEncryptAvailable(safeStorage)) {
      throw new Error(
        "Voice ID enrollment requires safeStorage encryption; refusing to write plaintext voiceprint to disk.",
      );
    }
    if (!storagePath || typeof storagePath !== "string") {
      throw new Error("Voice ID enrollment requires a valid storagePath.");
    }
    if (!Array.isArray(samplesList) || samplesList.length < MIN_ENROLL_SAMPLES) {
      throw new Error(
        `Voice ID enrollment requires at least ${MIN_ENROLL_SAMPLES} valid audio samples.`,
      );
    }

    const lang = language === "hi" ? "hi" : "en";
    const resolvedMicId = enrollMicId
      ? String(enrollMicId)
      : defaultMicDeviceId;

    const embeddings = [];
    for (let i = 0; i < samplesList.length; i++) {
      const vec = await computeEmbedding(samplesList[i]);
      embeddings.push(vec);
    }
    const masterEmbedding = averageEmbeddings(embeddings);
    const enrolledAt = new Date().toISOString();

    const record = {
      version: VOICEPRINT_FORMAT_VERSION,
      backend: backendName,
      language: lang,
      micDeviceId: resolvedMicId || null,
      enrolledAt,
      sampleCount: embeddings.length,
      embedding: Array.from(masterEmbedding),
    };

    const encrypted = safeStorage.encryptString(JSON.stringify(record));
    const cipherBuf = Buffer.isBuffer(encrypted)
      ? encrypted
      : Buffer.from(encrypted);
    writeBufferAtomic(storagePath, cipherBuf);

    stored = {
      version: record.version,
      backend: record.backend,
      language: record.language,
      micDeviceId: record.micDeviceId,
      enrolledAt: record.enrolledAt,
      sampleCount: record.sampleCount,
      embedding: masterEmbedding,
    };
    loadError = null;
    if (resolvedMicId) {
      defaultMicDeviceId = resolvedMicId;
    }

    return {
      ok: true,
      sampleCount: record.sampleCount,
      language: record.language,
      micDeviceId: record.micDeviceId,
      enrolledAt: record.enrolledAt,
      backend: record.backend,
    };
  }

  async function verify(
    audio,
    { micDeviceId: activeMicId = null, transcript = "" } = {},
  ) {
    if (!isEnabled) {
      return {
        allowed: true,
        reason: "disabled",
        score: null,
        needsReenroll: false,
      };
    }

    const needsReenroll = computeNeedsReenroll(activeMicId);

    if (guestMode === true) {
      return {
        allowed: true,
        reason: "guest_mode",
        score: null,
        needsReenroll,
      };
    }

    if (!stored) {
      return {
        allowed: true,
        reason: "not_enrolled",
        score: null,
        needsReenroll: false,
      };
    }

    if (
      typeof transcript === "string" &&
      transcript.trim().length > 0 &&
      typeof isKillPhraseFn === "function" &&
      isKillPhraseFn(transcript)
    ) {
      return {
        allowed: true,
        reason: "kill_phrase_bypass",
        score: null,
        needsReenroll,
      };
    }

    const candidateEmbedding = await computeEmbedding(audio);
    if (candidateEmbedding.length !== stored.embedding.length) {
      return {
        allowed: false,
        reason: "ignored: not owner",
        score: 0,
        needsReenroll: true,
        backendMismatch: true,
      };
    }

    const score = cosineSimilarity(candidateEmbedding, stored.embedding);
    if (score >= currentThreshold) {
      return {
        allowed: true,
        reason: "owner_match",
        score,
        threshold: currentThreshold,
        needsReenroll,
        backend: backendName,
      };
    }

    return {
      allowed: false,
      reason: "ignored: not owner",
      score,
      threshold: currentThreshold,
      needsReenroll,
      backend: backendName,
    };
  }

  function setEnabled(enabled) {
    isEnabled = Boolean(enabled);
    return isEnabled;
  }

  function setThreshold(value) {
    currentThreshold = clampThreshold(value);
    return currentThreshold;
  }

  function setGuestMode(enabled) {
    guestMode = Boolean(enabled);
    return guestMode;
  }

  function forget() {
    stored = null;
    loadError = null;
    let deleted = false;
    if (storagePath && fs.existsSync(storagePath)) {
      try {
        fs.unlinkSync(storagePath);
        deleted = true;
      } catch (err) {
        if (!err || err.code !== "ENOENT") throw err;
      }
    }
    return { ok: true, deleted };
  }

  function getStatus(activeMicId = null) {
    const modelPresent = Boolean(
      onnxSession && (!resolvedModelPath || fs.existsSync(resolvedModelPath)),
    );
    const activeBackend = stored ? stored.backend : backendName;
    const isOnnx = activeBackend === ONNX_BACKEND && modelPresent;
    return {
      enabled: isEnabled,
      experimental: true,
      enrolled: Boolean(stored),
      backend: activeBackend,
      modelPresent,
      modelPath: resolvedModelPath,
      modelLicense: isOnnx ? ONNX_MODEL_LICENSE : FALLBACK_MODEL_LICENSE,
      modelStatus: isOnnx ? "ready" : "fallback_no_model",
      language: stored ? stored.language : null,
      micDeviceId: stored ? stored.micDeviceId : defaultMicDeviceId,
      enrolledAt: stored ? stored.enrolledAt : null,
      sampleCount: stored ? stored.sampleCount : 0,
      threshold: currentThreshold,
      guestMode,
      needsReenroll: computeNeedsReenroll(activeMicId),
      encryptionAvailable: isSafeStorageEncryptAvailable(safeStorage),
      loadError,
      limitNote: VOICE_ID_LIMIT_NOTE,
    };
  }

  return {
    enroll,
    verify,
    setEnabled,
    setThreshold,
    setGuestMode,
    forget,
    getStatus,
  };
}

module.exports = {
  DEFAULT_VOICE_ID_THRESHOLD,
  MIN_VOICE_ID_THRESHOLD,
  MAX_VOICE_ID_THRESHOLD,
  MIN_ENROLL_SAMPLES,
  ACOUSTIC_PROXY_BACKEND,
  ONNX_BACKEND,
  ONNX_MODEL_LICENSE,
  FALLBACK_MODEL_LICENSE,
  VOICE_ID_LIMIT_NOTE,
  ENROLLMENT_PROMPTS,
  clampThreshold,
  l2Normalize,
  cosineSimilarity,
  extractAcousticEmbedding,
  createOnnxSpeakerEmbedder,
  ensureVoiceIdModel,
  createVoiceId,
};
