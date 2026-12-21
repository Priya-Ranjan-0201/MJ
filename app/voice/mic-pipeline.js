"use strict";

const DEFAULT_TARGET_RATE = 16000;
const EPSILON = 1e-12;

const BT_HFP_PATTERNS = [
  /\bhands[- ]?free\b/i,
  /\bhfp\b/i,
  /\bhsp\b/i,
  /\bag audio\b/i,
  /\bbluetooth\b.*\bheadset\b/i,
  /\bheadset\b.*\b(bluetooth|hands[- ]?free|mono)\b/i,
  /\bairpods?\b.*\bhands[- ]?free\b/i,
  /\bbuds?\b.*\bhands[- ]?free\b/i,
  /\bsco\b/i,
];

function toFloat32Samples(input) {
  if (input instanceof Float32Array) return input;
  if (input instanceof Int16Array) {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i++) {
      out[i] = input[i] / (input[i] < 0 ? 32768 : 32767);
    }
    return out;
  }
  if (Buffer.isBuffer(input)) {
    const count = Math.floor(input.length / 2);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const s = input.readInt16LE(i * 2);
      out[i] = s / (s < 0 ? 32768 : 32767);
    }
    return out;
  }
  if (ArrayBuffer.isView(input)) {
    return Float32Array.from(input);
  }
  if (Array.isArray(input)) {
    return Float32Array.from(input);
  }
  throw new TypeError("Unsupported audio sample buffer type.");
}

function float32ToInt16Buffer(samples) {
  const src = toFloat32Samples(samples);
  const buf = Buffer.allocUnsafe(src.length * 2);
  for (let i = 0; i < src.length; i++) {
    const clamped = Math.max(-1, Math.min(1, src[i]));
    const intVal =
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buf.writeInt16LE(intVal, i * 2);
  }
  return buf;
}

function toMono(channels) {
  if (!Array.isArray(channels)) {
    return toFloat32Samples(channels);
  }
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return toFloat32Samples(channels[0]);
  const arrays = channels.map(toFloat32Samples);
  const length = arrays.reduce((min, ch) => Math.min(min, ch.length), Infinity);
  const out = new Float32Array(length);
  const scale = 1 / arrays.length;
  for (let i = 0; i < length; i++) {
    let sum = 0;
    for (let c = 0; c < arrays.length; c++) sum += arrays[c][i];
    out[i] = sum * scale;
  }
  return out;
}

/**
 * Resample mono PCM to targetRate (default 16 kHz) using linear interpolation.
 */
function resampleLinear(
  input,
  fromRate,
  toRate = DEFAULT_TARGET_RATE,
  channels = 1,
) {
  if (!Number.isFinite(fromRate) || fromRate <= 0) {
    throw new RangeError("fromRate must be a positive finite number.");
  }
  if (!Number.isFinite(toRate) || toRate <= 0) {
    throw new RangeError("toRate must be a positive finite number.");
  }
  let mono;
  if (Array.isArray(input) && ArrayBuffer.isView(input[0])) {
    mono = toMono(input);
  } else {
    const flat = toFloat32Samples(input);
    if (channels > 1) {
      const frames = Math.floor(flat.length / channels);
      mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        const base = i * channels;
        for (let c = 0; c < channels; c++) sum += flat[base + c];
        mono[i] = sum / channels;
      }
    } else {
      mono = flat;
    }
  }
  if (mono.length === 0 || fromRate === toRate) {
    return new Float32Array(mono);
  }
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.round(mono.length / ratio));
  const out = new Float32Array(outLength);
  const lastIndex = mono.length - 1;
  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const low = Math.floor(srcPos);
    const high = Math.min(lastIndex, low + 1);
    const frac = srcPos - low;
    out[i] = mono[low] + (mono[high] - mono[low]) * frac;
  }
  return out;
}

function rmsToDbfs(rms) {
  if (!Number.isFinite(rms) || rms <= EPSILON) return -120;
  return Math.max(-120, Math.min(0, 20 * Math.log10(rms)));
}

function dbfsToLinear(dbfs) {
  if (!Number.isFinite(dbfs) || dbfs <= -120) return 0;
  return Math.pow(10, dbfs / 20);
}

function computeLevel(
  input,
  { clipThreshold = 0.985, silenceDbfs = -55 } = {},
) {
  const samples = toFloat32Samples(input);
  if (samples.length === 0) {
    return {
      rms: 0,
      peak: 0,
      dbfs: -120,
      peakDbfs: -120,
      clipped: false,
      clippedSamples: 0,
      clippedRatio: 0,
      silent: true,
    };
  }
  let sumSq = 0;
  let peak = 0;
  let clippedSamples = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    const abs = Math.abs(v);
    sumSq += v * v;
    if (abs > peak) peak = abs;
    if (abs >= clipThreshold) clippedSamples++;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  const dbfs = rmsToDbfs(rms);
  const peakDbfs = rmsToDbfs(peak);
  const clippedRatio = clippedSamples / samples.length;
  return {
    rms,
    peak,
    dbfs,
    peakDbfs,
    clipped: clippedSamples > 0,
    clippedSamples,
    clippedRatio,
    silent: dbfs <= silenceDbfs,
  };
}

class LevelMeter {
  constructor({
    windowSize = 10,
    attack = 0.6,
    release = 0.2,
    clipThreshold = 0.985,
    silenceDbfs = -55,
  } = {}) {
    this.windowSize = Math.max(1, windowSize);
    this.attack = attack;
    this.release = release;
    this.clipThreshold = clipThreshold;
    this.silenceDbfs = silenceDbfs;
    this.reset();
  }

  reset() {
    this.smoothedRms = 0;
    this.peakHold = 0;
    this.history = [];
    this.totalSamples = 0;
    this.totalClipped = 0;
  }

  push(input) {
    const samples = toFloat32Samples(input);
    const frame = computeLevel(samples, {
      clipThreshold: this.clipThreshold,
      silenceDbfs: this.silenceDbfs,
    });
    const coeff = frame.rms > this.smoothedRms ? this.attack : this.release;
    this.smoothedRms += (frame.rms - this.smoothedRms) * coeff;
    this.peakHold = Math.max(frame.peak, this.peakHold * 0.92);
    this.totalSamples += samples.length;
    this.totalClipped += frame.clippedSamples;
    this.history.push(frame.dbfs);
    if (this.history.length > this.windowSize) this.history.shift();
    return {
      ...frame,
      smoothedRms: this.smoothedRms,
      smoothedDbfs: rmsToDbfs(this.smoothedRms),
      peakHold: this.peakHold,
      normalizedMeter: Math.max(
        0,
        Math.min(100, Math.round(((frame.dbfs + 60) / 60) * 100)),
      ),
    };
  }

  summary() {
    const avgDbfs =
      this.history.length > 0
        ? this.history.reduce((a, b) => a + b, 0) / this.history.length
        : -120;
    const maxDbfs = this.history.length > 0 ? Math.max(...this.history) : -120;
    return {
      avgDbfs,
      maxDbfs,
      peakHold: this.peakHold,
      totalSamples: this.totalSamples,
      clippedRatio:
        this.totalSamples > 0 ? this.totalClipped / this.totalSamples : 0,
    };
  }
}

class AutoGain {
  constructor({
    targetDbfs = -20,
    minGain = 0.25,
    maxGain = 12,
    attack = 0.35,
    release = 0.08,
    limiterCeiling = 0.95,
    noiseGateDbfs = -60,
  } = {}) {
    this.targetRms = dbfsToLinear(targetDbfs);
    this.minGain = minGain;
    this.maxGain = maxGain;
    this.attack = attack;
    this.release = release;
    this.limiterCeiling = limiterCeiling;
    this.noiseGateRms = dbfsToLinear(noiseGateDbfs);
    this.gain = 1;
  }

  reset() {
    this.gain = 1;
  }

  process(input) {
    const src = toFloat32Samples(input);
    const out = new Float32Array(src.length);
    if (src.length === 0) return out;
    const level = computeLevel(src);
    if (level.rms >= this.noiseGateRms) {
      const desired = Math.max(
        this.minGain,
        Math.min(this.maxGain, this.targetRms / Math.max(level.rms, EPSILON)),
      );
      const rate = desired < this.gain ? this.attack : this.release;
      this.gain += (desired - this.gain) * rate;
    }
    const ceiling = this.limiterCeiling;
    for (let i = 0; i < src.length; i++) {
      let y = src[i] * this.gain;
      if (y > ceiling) y = ceiling;
      else if (y < -ceiling) y = -ceiling;
      out[i] = y;
    }
    return out;
  }
}

function normalizeGain(input, options = {}) {
  const src = toFloat32Samples(input);
  if (src.length === 0) return new Float32Array(0);
  const {
    targetDbfs = -20,
    minGain = 0.25,
    maxGain = 12,
    limiterCeiling = 0.95,
    silenceDbfs = -60,
  } = options;
  const level = computeLevel(src);
  if (level.dbfs <= silenceDbfs) return new Float32Array(src);
  const targetRms = dbfsToLinear(targetDbfs);
  const rawGain = Math.max(
    minGain,
    Math.min(maxGain, targetRms / Math.max(level.rms, EPSILON)),
  );
  // Avoid clipping peaks after gain boost.
  const peakSafeGain =
    level.peak > EPSILON
      ? Math.min(rawGain, limiterCeiling / level.peak)
      : rawGain;
  const gain = Math.max(minGain, peakSafeGain);
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = Math.max(-limiterCeiling, Math.min(limiterCeiling, src[i] * gain));
  }
  return out;
}

function detectBluetoothHfp(device) {
  if (!device || typeof device !== "object") {
    return { isBluetoothHfp: false, warning: null, fix: null };
  }
  const label = String(device.label || device.name || "");
  const profile = String(device.profile || "").toLowerCase();
  const sampleRate = Number(device.sampleRate || 0);
  const matchesLabel = BT_HFP_PATTERNS.some((re) => re.test(label));
  const matchesProfile =
    profile === "hfp" ||
    profile === "hsp" ||
    profile === "hands-free" ||
    profile === "sco";
  const narrowbandBt =
    /\bbluetooth\b/i.test(label) && sampleRate > 0 && sampleRate <= 16000;

  if (!matchesLabel && !matchesProfile && !narrowbandBt) {
    return { isBluetoothHfp: false, warning: null, fix: null };
  }
  return {
    isBluetoothHfp: true,
    warning: `"${label || "Bluetooth headset"}" is using the Bluetooth Hands-Free (HFP) profile, which drops audio to low-bandwidth mono and can hurt recognition accuracy.`,
    fix: "Switch to a wired/USB or built-in laptop microphone for best Hindi/Hinglish accuracy, or keep the headset for output only.",
  };
}

function createDeviceAdapter({
  enumerateDevices = async () => [],
  captureSample = async () => new Float32Array(0),
} = {}) {
  return {
    async listInputDevices() {
      const devices = await enumerateDevices();
      return (Array.isArray(devices) ? devices : [])
        .filter((d) => !d.kind || d.kind === "audioinput")
        .map((d) => ({
          id: String(d.deviceId ?? d.id ?? "default"),
          label: String(d.label || d.name || "Microphone"),
          muted: Boolean(d.muted),
          connected: d.connected !== false && d.readyState !== "ended",
          isDefault: Boolean(d.isDefault || d.deviceId === "default"),
          sampleRate: Number(d.sampleRate || DEFAULT_TARGET_RATE),
          profile: d.profile || null,
          bluetooth: detectBluetoothHfp(d),
        }));
    },
    captureSample,
  };
}

async function testDevice(
  device,
  { captureSample, silenceDbfs = -50, clipRatioThreshold = 0.02 } = {},
) {
  if (!device || device.connected === false) {
    return {
      deviceId: device?.id ?? null,
      ok: false,
      active: false,
      diagnosis: diagnoseNoSpeech({ disconnected: true }),
      level: computeLevel(new Float32Array(0)),
      bluetooth: detectBluetoothHfp(device),
    };
  }
  if (device.muted) {
    return {
      deviceId: device.id,
      ok: false,
      active: false,
      diagnosis: diagnoseNoSpeech({ muted: true }),
      level: computeLevel(new Float32Array(0)),
      bluetooth: detectBluetoothHfp(device),
    };
  }
  const raw = await captureSample(device.id);
  const resampled = resampleLinear(
    raw,
    device.sampleRate || DEFAULT_TARGET_RATE,
    DEFAULT_TARGET_RATE,
  );
  const level = computeLevel(resampled, { silenceDbfs });
  const bluetooth = detectBluetoothHfp(device);
  const diagnosis = diagnoseNoSpeech({
    muted: device.muted,
    disconnected: false,
    permissionDenied: false,
    dbfs: level.dbfs,
    clippedRatio: level.clippedRatio,
    silenceDbfs,
    clipRatioThreshold,
  });
  return {
    deviceId: device.id,
    label: device.label,
    ok: diagnosis === null,
    active: !level.silent && level.clippedRatio < clipRatioThreshold,
    level,
    bluetooth,
    diagnosis,
  };
}

async function autoPickActiveMic(
  adapter,
  { preferredDeviceId = null, silenceDbfs = -50 } = {},
) {
  const devices = await adapter.listInputDevices();
  const warnings = [];
  if (devices.length === 0) {
    return {
      device: null,
      result: null,
      warnings,
      diagnosis: diagnoseNoSpeech({ disconnected: true }),
    };
  }

  // Order: preferred -> non-BT default -> other non-BT -> BT HFP fallback.
  const ordered = [...devices].sort((a, b) => {
    const score = (d) => {
      let s = 0;
      if (preferredDeviceId && d.id === preferredDeviceId) s += 100;
      if (!d.bluetooth.isBluetoothHfp) s += 20;
      if (d.isDefault) s += 10;
      if (d.connected && !d.muted) s += 5;
      return s;
    };
    return score(b) - score(a);
  });

  const results = [];
  for (const device of ordered) {
    const res = await testDevice(device, {
      captureSample: adapter.captureSample,
      silenceDbfs,
    });
    results.push({ device, res });
    if (res.bluetooth.isBluetoothHfp) warnings.push(res.bluetooth.warning);
    if (res.active) {
      return {
        device,
        result: res,
        warnings,
        diagnosis: null,
      };
    }
  }

  // No active device; pick highest-priority connected device and surface why.
  const fallback =
    results.find((r) => r.device.connected) || results[0];
  return {
    device: fallback.device,
    result: fallback.res,
    warnings,
    diagnosis:
      fallback.res.diagnosis ||
      diagnoseNoSpeech({
        wrongDevice: devices.length > 1,
        dbfs: fallback.res.level.dbfs,
        silenceDbfs,
      }),
  };
}

/**
 * Diagnose why no speech was detected and return a plain-language cause + fix.
 * Possible causes:
 * - "permission_denied"
 * - "disconnected"
 * - "muted"
 * - "wrong_device"
 * - "too_quiet"
 * - "clipped"
 */
function diagnoseNoSpeech({
  permissionDenied = false,
  disconnected = false,
  muted = false,
  wrongDevice = false,
  otherActiveDevice = false,
  dbfs = -120,
  rms = null,
  clipped = false,
  clippedRatio = 0,
  silenceDbfs = -55,
  quietDbfs = -38,
  clipRatioThreshold = 0.02,
} = {}) {
  const effectiveDbfs =
    Number.isFinite(rms) && rms !== null ? rmsToDbfs(rms) : dbfs;

  if (permissionDenied) {
    return {
      cause: "permission_denied",
      summary: "Microphone permission is blocked for MJ.",
      fix: "Open Windows Settings -> Privacy & security -> Microphone and allow access for MJ.",
    };
  }
  if (disconnected) {
    return {
      cause: "disconnected",
      summary: "No microphone is connected or the active mic disconnected.",
      fix: "Plug in or reconnect your microphone, then run the mic test again.",
    };
  }
  if (muted) {
    return {
      cause: "muted",
      summary: "Your microphone is muted.",
      fix: "Unmute your headset switch or Windows Sound input volume.",
    };
  }
  if (clipped || clippedRatio >= clipRatioThreshold) {
    return {
      cause: "clipped",
      summary: "Microphone input is distorting (clipping).",
      fix: "Lower input volume or move slightly farther from the microphone.",
    };
  }
  if (wrongDevice || (otherActiveDevice && effectiveDbfs <= silenceDbfs)) {
    return {
      cause: "wrong_device",
      summary: "MJ appears to be listening to a silent or wrong input device.",
      fix: "Pick the microphone that moves when you speak in MJ audio settings.",
    };
  }
  if (effectiveDbfs <= silenceDbfs) {
    return {
      cause: "muted",
      summary: "No audio signal reached MJ at all (possible mute or dead input).",
      fix: "Check the physical mute switch, input volume, and selected Windows microphone.",
    };
  }
  if (effectiveDbfs < quietDbfs) {
    return {
      cause: "too_quiet",
      summary: "Audio is reaching MJ, but it is too quiet to recognize reliably.",
      fix: "Increase microphone boost/level in Windows Sound settings or speak closer to the mic.",
    };
  }
  return null;
}

module.exports = {
  DEFAULT_TARGET_RATE,
  toFloat32Samples,
  float32ToInt16Buffer,
  toMono,
  resampleLinear,
  rmsToDbfs,
  dbfsToLinear,
  computeLevel,
  LevelMeter,
  AutoGain,
  normalizeGain,
  detectBluetoothHfp,
  createDeviceAdapter,
  testDevice,
  autoPickActiveMic,
  diagnoseNoSpeech,
};
