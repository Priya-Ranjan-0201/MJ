#!/usr/bin/env node
"use strict";

const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const {
  createVoiceId,
  DEFAULT_VOICE_ID_THRESHOLD,
  MIN_VOICE_ID_THRESHOLD,
  MAX_VOICE_ID_THRESHOLD,
  ENROLLMENT_PROMPTS,
} = require("../app/voice/voice-id");
const {
  DEFAULT_TARGET_RATE,
  resampleLinear,
} = require("../app/voice/mic-pipeline");

const DEFAULT_MANIFEST_PATH = path.join(
  "benchmarks",
  "voice-id",
  "manifest.json",
);
const SWEEP_STEP = 0.02;

function parseArgs(argv) {
  const args = {
    manifest: null,
    threshold: DEFAULT_VOICE_ID_THRESHOLD,
    record: false,
    device: null,
    durationSec: 4,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--manifest" && argv[i + 1]) {
      args.manifest = argv[++i];
    } else if (a === "--threshold" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n)) args.threshold = n;
    } else if (a === "--record") {
      args.record = true;
    } else if (a === "--device" && argv[i + 1]) {
      args.device = argv[++i];
    } else if (a === "--duration" && argv[i + 1]) {
      const d = Number(argv[++i]);
      if (Number.isFinite(d) && d > 0) args.durationSec = d;
    } else if (a === "--json") {
      args.json = true;
    }
  }
  return args;
}

/**
 * Minimal RIFF/WAVE reader for 16-bit PCM clips.
 * Returns mono Float32Array resampled to targetRate (16 kHz).
 */
function readWavMonoFloat32(filePath, targetRate = DEFAULT_TARGET_RATE) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44) {
    throw new Error(`Invalid WAV file (too short): ${filePath}`);
  }
  if (
    buf.toString("ascii", 0, 4) !== "RIFF" ||
    buf.toString("ascii", 8, 12) !== "WAVE"
  ) {
    throw new Error(
      `Unsupported audio container (expected RIFF WAVE): ${filePath}`,
    );
  }

  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;
    if (chunkId === "fmt ") {
      audioFormat = buf.readUInt16LE(bodyStart);
      channels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    dataOffset < 0 ||
    channels < 1
  ) {
    throw new Error(
      `Unsupported WAV format in ${filePath} (expected PCM 16-bit, got format=${audioFormat}, bits=${bitsPerSample}).`,
    );
  }

  const totalSamples = Math.floor(dataSize / 2);
  const interleaved = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const s = buf.readInt16LE(dataOffset + i * 2);
    interleaved[i] = s / (s < 0 ? 32768 : 32767);
  }

  if (sampleRate === targetRate && channels === 1) {
    return interleaved;
  }
  return resampleLinear(interleaved, sampleRate, targetRate, channels);
}

function loadManifestClips(manifestPath) {
  const absManifest = path.resolve(manifestPath);
  const baseDir = path.dirname(absManifest);
  const raw = JSON.parse(fs.readFileSync(absManifest, "utf8"));

  const groups = {
    enroll: [],
    owner: [],
    guest: [],
    replay: [],
    similar: [],
  };

  function pushClip(label, entry) {
    if (!groups[label]) return;
    const rel = typeof entry === "string" ? entry : entry && entry.path;
    if (!rel) return;
    const fullPath = path.isAbsolute(rel) ? rel : path.resolve(baseDir, rel);
    groups[label].push(fullPath);
  }

  if (Array.isArray(raw.clips)) {
    for (const clip of raw.clips) {
      if (clip && clip.label) {
        pushClip(String(clip.label).toLowerCase(), clip);
      }
    }
  } else {
    for (const label of Object.keys(groups)) {
      if (Array.isArray(raw[label])) {
        for (const entry of raw[label]) {
          pushClip(label, entry);
        }
      }
    }
  }

  for (const label of Object.keys(groups)) {
    groups[label] = groups[label].filter((p) => fs.existsSync(p));
  }
  return groups;
}

function createEphemeralSafeStorage() {
  const key = crypto.randomBytes(32);
  return {
    isEncryptionAvailable: () => true,
    encryptString(str) {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const enc = Buffer.concat([cipher.update(str, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, enc]);
    },
    decryptString(buf) {
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const enc = buf.subarray(28);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(enc), decipher.final()]).toString(
        "utf8",
      );
    },
  };
}

function rate(count, total) {
  if (!total) return null;
  return Number((count / total).toFixed(4));
}

function evaluateAtThreshold(scoreGroups, threshold) {
  const owner = scoreGroups.owner || [];
  const guest = scoreGroups.guest || [];
  const replay = scoreGroups.replay || [];
  const similar = scoreGroups.similar || [];

  const ownerRejected = owner.filter((s) => s < threshold).length;
  const guestAccepted = guest.filter((s) => s >= threshold).length;
  const replayAccepted = replay.filter((s) => s >= threshold).length;
  const similarAccepted = similar.filter((s) => s >= threshold).length;

  return {
    threshold: Number(threshold.toFixed(2)),
    frr: rate(ownerRejected, owner.length),
    far: rate(guestAccepted, guest.length),
    replayAcceptRate: rate(replayAccepted, replay.length),
    similarVoiceAcceptRate: rate(similarAccepted, similar.length),
    counts: {
      ownerRejected,
      ownerTotal: owner.length,
      guestAccepted,
      guestTotal: guest.length,
      replayAccepted,
      replayTotal: replay.length,
      similarAccepted,
      similarTotal: similar.length,
    },
  };
}

/**
 * Sweep thresholds from 0.50 to 0.95 (step 0.02) and return all rows plus
 * the best threshold minimizing (FRR + FAR) with a safety tie-break toward
 * higher threshold.
 */
function sweepThresholds(
  scoreGroups,
  {
    min = MIN_VOICE_ID_THRESHOLD,
    max = MAX_VOICE_ID_THRESHOLD,
    step = SWEEP_STEP,
  } = {},
) {
  const rows = [];
  for (let t = min; t <= max + 1e-9; t += step) {
    rows.push(evaluateAtThreshold(scoreGroups, Number(t.toFixed(2))));
  }

  let best = null;
  const hasBoth =
    Array.isArray(scoreGroups.owner) &&
    scoreGroups.owner.length > 0 &&
    Array.isArray(scoreGroups.guest) &&
    scoreGroups.guest.length > 0;

  if (hasBoth) {
    for (const row of rows) {
      const cost = (row.frr || 0) + (row.far || 0);
      if (
        !best ||
        cost < best.cost - 1e-9 ||
        (Math.abs(cost - best.cost) <= 1e-9 && row.threshold > best.threshold)
      ) {
        best = { ...row, cost: Number(cost.toFixed(4)) };
      }
    }
  }
  return { rows, best };
}

function printPending(args, reason) {
  const payload = {
    status: "PENDING",
    message: "PENDING: awaiting real owner voice recordings",
    reason,
    far: null,
    frr: null,
    replayAcceptRate: null,
    similarVoiceAcceptRate: null,
    bestThreshold: null,
  };
  if (args.json) {
    console.log(JSON.stringify(payload, null, 2));
  } else {
    console.log(payload.message);
    if (reason) console.log(`Detail: ${reason}`);
  }
}

function checkFfmpegAvailable() {
  const res = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  return res.status === 0;
}

function recordWavWithFfmpeg(outPath, { durationSec = 4, device = null } = {}) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  let inputArgs;
  if (process.platform === "win32") {
    let audioDevice = device;
    if (!audioDevice) {
      const probe = spawnSync("ffmpeg", ["-list_devices", "true", "-f", "dshow", "-i", "dummy"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      const listing = `${probe.stdout || ""}\n${probe.stderr || ""}`;
      const match = listing.match(/"([^"]+)"\s+\(audio\)/);
      audioDevice = match ? match[1] : "default";
    }
    inputArgs = ["-f", "dshow", "-i", `audio=${audioDevice}`];
  } else if (process.platform === "darwin") {
    inputArgs = ["-f", "avfoundation", "-i", device || ":0"];
  } else {
    inputArgs = ["-f", "pulse", "-i", device || "default"];
  }
  const res = spawnSync(
    "ffmpeg",
    [
      "-y",
      ...inputArgs,
      "-t",
      String(durationSec),
      "-ac",
      "1",
      "-ar",
      String(DEFAULT_TARGET_RATE),
      "-sample_fmt",
      "s16",
      outPath,
    ],
    { stdio: "inherit" },
  );
  if (res.status !== 0 || !fs.existsSync(outPath)) {
    throw new Error(`ffmpeg failed to record ${outPath} (exit ${res.status}).`);
  }
}

function askLine(rl, promptText) {
  return new Promise((resolve) => rl.question(promptText, resolve));
}

async function runRecordWizard(args) {
  if (!checkFfmpegAvailable()) {
    console.error(
      "ffmpeg is required for --record mode. Install ffmpeg and re-run.",
    );
    process.exitCode = 1;
    return null;
  }

  const manifestPath = path.resolve(args.manifest || DEFAULT_MANIFEST_PATH);
  const baseDir = path.dirname(manifestPath);
  const clipsDir = path.join(baseDir, "clips");
  fs.mkdirSync(clipsDir, { recursive: true });

  const plan = [
    { label: "enroll", file: "enroll-1.wav", prompt: `Owner enroll 1/3: "${ENROLLMENT_PROMPTS.en[0]}"` },
    { label: "enroll", file: "enroll-2.wav", prompt: `Owner enroll 2/3: "${ENROLLMENT_PROMPTS.en[1]}"` },
    { label: "enroll", file: "enroll-3.wav", prompt: `Owner enroll 3/3: "${ENROLLMENT_PROMPTS.en[2]}"` },
    { label: "owner", file: "owner-1.wav", prompt: "Owner test 1/2: speak a normal command (e.g. 'open my notes')." },
    { label: "owner", file: "owner-2.wav", prompt: "Owner test 2/2: speak a Hindi/Hinglish command (e.g. 'thoda neeche scroll karo')." },
    { label: "replay", file: "replay-1.wav", prompt: "Replay attack 1/2: play back a recording of your voice into the mic." },
    { label: "replay", file: "replay-2.wav", prompt: "Replay attack 2/2: play back another recording of your voice." },
    { label: "guest", file: "guest-1.wav", prompt: "Other voice 1/2: ask a different person (or TV/podcast) to speak." },
    { label: "guest", file: "guest-2.wav", prompt: "Other voice 2/2: ask a different person to speak another command." },
  ];

  const manifest = {
    createdAt: new Date().toISOString(),
    durationSec: args.durationSec,
    clips: [],
  };

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    console.log(`Voice ID Recording Wizard -> ${manifestPath}`);
    console.log(`Each clip records for ${args.durationSec}s at 16 kHz mono PCM.`);
    for (const step of plan) {
      await askLine(rl, `\nPress Enter to record ${step.prompt} (or Ctrl+C to quit) `);
      const outPath = path.join(clipsDir, step.file);
      recordWavWithFfmpeg(outPath, {
        durationSec: args.durationSec,
        device: args.device,
      });
      manifest.clips.push({
        label: step.label,
        path: path.relative(baseDir, outPath).replace(/\\/g, "/"),
      });
    }
  } finally {
    rl.close();
  }

  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`\nSaved manifest to ${manifestPath}`);
  return manifestPath;
}

async function runBenchmark(args, manifestPath) {
  if (!manifestPath || !fs.existsSync(path.resolve(manifestPath))) {
    printPending(
      args,
      manifestPath
        ? `Manifest not found: ${manifestPath}`
        : "No --manifest provided.",
    );
    return;
  }

  const groups = loadManifestClips(manifestPath);
  const totalEval =
    groups.owner.length +
    groups.guest.length +
    groups.replay.length +
    groups.similar.length;

  if (groups.enroll.length < 3 || totalEval === 0) {
    printPending(
      args,
      `Found ${groups.enroll.length} enroll clips (need >= 3) and ${totalEval} eval clips.`,
    );
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mj-voice-id-bench-"));
  const storagePath = path.join(tmpDir, "voiceprint.enc");
  try {
    const voiceId = createVoiceId({
      safeStorage: createEphemeralSafeStorage(),
      storagePath,
      enabled: true,
      threshold: args.threshold,
    });

    const enrollSamples = groups.enroll.map((p) => readWavMonoFloat32(p));
    await voiceId.enroll(enrollSamples, {
      language: "en",
      micDeviceId: "bench-mic",
    });

    async function collectScores(paths) {
      const scores = [];
      for (const p of paths) {
        const res = await voiceId.verify(readWavMonoFloat32(p), {
          micDeviceId: "bench-mic",
        });
        if (typeof res.score === "number") scores.push(res.score);
      }
      return scores;
    }

    const scoreGroups = {
      owner: await collectScores(groups.owner),
      guest: await collectScores(groups.guest),
      replay: await collectScores(groups.replay),
      similar: await collectScores(groups.similar),
    };

    const atThreshold = evaluateAtThreshold(scoreGroups, args.threshold);
    const sweep = sweepThresholds(scoreGroups);
    const report = {
      status: "COMPLETE",
      backend: voiceId.getStatus().backend,
      threshold: atThreshold.threshold,
      counts: {
        enroll: groups.enroll.length,
        owner: scoreGroups.owner.length,
        guest: scoreGroups.guest.length,
        replay: scoreGroups.replay.length,
        similar: scoreGroups.similar.length,
      },
      frr: atThreshold.frr,
      far: atThreshold.far,
      replayAcceptRate: atThreshold.replayAcceptRate,
      similarVoiceAcceptRate: atThreshold.similarVoiceAcceptRate,
      bestThreshold: sweep.best,
      sweep: sweep.rows,
    };

    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(
        `Voice ID Benchmark (backend=${report.backend}, threshold=${report.threshold})`,
      );
      console.log(`Enroll clips: ${report.counts.enroll}`);
      console.log(
        `FRR (owner reject):        ${report.frr ?? "N/A"} (${atThreshold.counts.ownerRejected}/${atThreshold.counts.ownerTotal})`,
      );
      console.log(
        `FAR (guest accept):        ${report.far ?? "N/A"} (${atThreshold.counts.guestAccepted}/${atThreshold.counts.guestTotal})`,
      );
      console.log(
        `Replay accept rate:        ${report.replayAcceptRate ?? "N/A"} (${atThreshold.counts.replayAccepted}/${atThreshold.counts.replayTotal})`,
      );
      console.log(
        `Similar-voice accept rate: ${report.similarVoiceAcceptRate ?? "N/A"} (${atThreshold.counts.similarAccepted}/${atThreshold.counts.similarTotal})`,
      );
      if (sweep.best) {
        console.log(
          `Best threshold (0.50..0.95 step 0.02): ${sweep.best.threshold} (FRR=${sweep.best.frr}, FAR=${sweep.best.far})`,
        );
      } else {
        console.log(
          "Best threshold: N/A (need both owner and guest clips to sweep FRR+FAR).",
        );
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let manifestPath = args.manifest;
  if (args.record) {
    manifestPath = await runRecordWizard(args);
    if (!manifestPath) return;
  }
  await runBenchmark(args, manifestPath);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`bench-voice-id error: ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  readWavMonoFloat32,
  loadManifestClips,
  evaluateAtThreshold,
  sweepThresholds,
  parseArgs,
};
