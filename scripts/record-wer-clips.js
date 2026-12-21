#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const childProcess = require("node:child_process");

const DEFAULT_OUT_DIR = path.resolve(
  __dirname,
  "..",
  "benchmarks",
  "wer-clips",
);
const DEFAULT_MANIFEST = path.join(DEFAULT_OUT_DIR, "manifest.json");

/**
 * 30 real spoken evaluation prompts:
 * - 10 English (5 quiet, 5 noisy)
 * - 10 Hindi / Devanagari (5 quiet, 5 noisy)
 * - 10 Hinglish code-switched (5 quiet, 5 noisy)
 */
const DEFAULT_CLIPS = Object.freeze([
  // 10 English (5 quiet, 5 noisy)
  {
    id: "en-01",
    language: "en",
    condition: "quiet",
    text: "Open Chrome and search for weather today",
    expectedIntent: "open",
  },
  {
    id: "en-02",
    language: "en",
    condition: "quiet",
    text: "Turn the volume down",
    expectedIntent: "volume_down",
  },
  {
    id: "en-03",
    language: "en",
    condition: "quiet",
    text: "Take a screenshot now",
    expectedIntent: "screenshot",
  },
  {
    id: "en-04",
    language: "en",
    condition: "quiet",
    text: "Scroll down to the bottom",
    expectedIntent: "scroll_down",
  },
  {
    id: "en-05",
    language: "en",
    condition: "quiet",
    text: "Close the current browser tab",
    expectedIntent: "close",
  },
  {
    id: "en-06",
    language: "en",
    condition: "noisy",
    text: "Send a message to Rahul",
    expectedIntent: "send_message",
  },
  {
    id: "en-07",
    language: "en",
    condition: "noisy",
    text: "Increase the speaker volume",
    expectedIntent: "volume_up",
  },
  {
    id: "en-08",
    language: "en",
    condition: "noisy",
    text: "Scroll up slowly",
    expectedIntent: "scroll_up",
  },
  {
    id: "en-09",
    language: "en",
    condition: "noisy",
    text: "Stop everything right now",
    expectedIntent: "stop",
  },
  {
    id: "en-10",
    language: "en",
    condition: "noisy",
    text: "Call Priya on WhatsApp",
    expectedIntent: "call",
  },

  // 10 Hindi (5 quiet, 5 noisy)
  {
    id: "hi-01",
    language: "hi",
    condition: "quiet",
    text: "क्रोम खोलो",
    expectedIntent: "open",
  },
  {
    id: "hi-02",
    language: "hi",
    condition: "quiet",
    text: "आवाज कम करो",
    expectedIntent: "volume_down",
  },
  {
    id: "hi-03",
    language: "hi",
    condition: "quiet",
    text: "रुको",
    expectedIntent: "stop",
  },
  {
    id: "hi-04",
    language: "hi",
    condition: "quiet",
    text: "नीचे स्क्रॉल करो",
    expectedIntent: "scroll_down",
  },
  {
    id: "hi-05",
    language: "hi",
    condition: "quiet",
    text: "स्क्रीनशॉट लो",
    expectedIntent: "screenshot",
  },
  {
    id: "hi-06",
    language: "hi",
    condition: "noisy",
    text: "राहुल को मैसेज भेजो",
    expectedIntent: "send_message",
  },
  {
    id: "hi-07",
    language: "hi",
    condition: "noisy",
    text: "आवाज ज्यादा करो",
    expectedIntent: "volume_up",
  },
  {
    id: "hi-08",
    language: "hi",
    condition: "noisy",
    text: "यूट्यूब बंद करो",
    expectedIntent: "close",
  },
  {
    id: "hi-09",
    language: "hi",
    condition: "noisy",
    text: "बस करो",
    expectedIntent: "stop",
  },
  {
    id: "hi-10",
    language: "hi",
    condition: "noisy",
    text: "प्रिया को कॉल करो",
    expectedIntent: "call",
  },

  // 10 Hinglish (5 quiet, 5 noisy)
  {
    id: "hx-01",
    language: "hinglish",
    condition: "quiet",
    text: "WhatsApp khol do",
    expectedIntent: "open",
  },
  {
    id: "hx-02",
    language: "hinglish",
    condition: "quiet",
    text: "Volume kam karo",
    expectedIntent: "volume_down",
  },
  {
    id: "hx-03",
    language: "hinglish",
    condition: "quiet",
    text: "Chrome band karo",
    expectedIntent: "close",
  },
  {
    id: "hx-04",
    language: "hinglish",
    condition: "quiet",
    text: "Scroll niche karo",
    expectedIntent: "scroll_down",
  },
  {
    id: "hx-05",
    language: "hinglish",
    condition: "quiet",
    text: "Screenshot lo",
    expectedIntent: "screenshot",
  },
  {
    id: "hx-06",
    language: "hinglish",
    condition: "noisy",
    text: "Rahul ko message bhejo",
    expectedIntent: "send_message",
  },
  {
    id: "hx-07",
    language: "hinglish",
    condition: "noisy",
    text: "Volume badhao please",
    expectedIntent: "volume_up",
  },
  {
    id: "hx-08",
    language: "hinglish",
    condition: "noisy",
    text: "Scroll upar karo",
    expectedIntent: "scroll_up",
  },
  {
    id: "hx-09",
    language: "hinglish",
    condition: "noisy",
    text: "Ruko bas karo",
    expectedIntent: "stop",
  },
  {
    id: "hx-10",
    language: "hinglish",
    condition: "noisy",
    text: "Priya ko call karo",
    expectedIntent: "call",
  },
]);

function buildManifest(outDir = DEFAULT_OUT_DIR) {
  return {
    schemaVersion: 1,
    createdAt: new Date().toISOString(),
    sampleRate: 16000,
    channels: 1,
    format: "wav-pcm16",
    outDir,
    note: "Owner-recorded real spoken clips only. Never commit personal voice recordings or fabricated audio.",
    clips: DEFAULT_CLIPS.map((clip) => ({
      ...clip,
      file: `${clip.id}.wav`,
    })),
  };
}

function initManifest(manifestPath = DEFAULT_MANIFEST) {
  const dir = path.dirname(manifestPath);
  fs.mkdirSync(dir, { recursive: true });
  const manifest = buildManifest(dir);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return manifest;
}

function inspectManifestStatus(manifestPath = DEFAULT_MANIFEST) {
  if (!fs.existsSync(manifestPath)) {
    return { exists: false, total: 0, recorded: 0, missing: [], manifestPath };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const dir = path.dirname(manifestPath);
  const missing = [];
  let recorded = 0;
  for (const clip of manifest.clips || []) {
    const filePath = path.join(dir, clip.file);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 44) {
      recorded++;
    } else {
      missing.push(clip.id);
    }
  }
  return {
    exists: true,
    manifestPath,
    total: (manifest.clips || []).length,
    recorded,
    missing,
  };
}

function parseArgs(argv) {
  const opts = {
    manifest: DEFAULT_MANIFEST,
    init: false,
    status: false,
    record: null,
    duration: 5,
    device: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--init-manifest") opts.init = true;
    else if (arg === "--status") opts.status = true;
    else if (arg === "--manifest" && argv[i + 1]) opts.manifest = path.resolve(argv[++i]);
    else if (arg === "--record" && argv[i + 1]) opts.record = argv[++i];
    else if (arg === "--duration" && argv[i + 1]) opts.duration = Number(argv[++i]);
    else if (arg === "--device" && argv[i + 1]) opts.device = argv[++i];
  }
  return opts;
}

function buildFfmpegRecordArgs({
  outputPath,
  duration = 5,
  device = null,
  platform = process.platform,
}) {
  const secs = Math.max(1, Math.min(30, Number(duration) || 5));
  if (platform === "win32") {
    return [
      "-y",
      "-f",
      "dshow",
      "-i",
      `audio=${device || "default"}`,
      "-ac",
      "1",
      "-ar",
      "16000",
      "-sample_fmt",
      "s16",
      "-t",
      String(secs),
      outputPath,
    ];
  }
  if (platform === "darwin") {
    return [
      "-y",
      "-f",
      "avfoundation",
      "-i",
      device || ":0",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-t",
      String(secs),
      outputPath,
    ];
  }
  return [
    "-y",
    "-f",
    "pulse",
    "-i",
    device || "default",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-t",
    String(secs),
    outputPath,
  ];
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.init) {
    const manifest = initManifest(opts.manifest);
    console.log(
      `Initialized WER manifest with ${manifest.clips.length} clips at ${opts.manifest}`,
    );
    return;
  }
  if (opts.status || !opts.record) {
    const status = inspectManifestStatus(opts.manifest);
    if (!status.exists) {
      console.log(
        `No manifest found at ${status.manifestPath}. Run with --init-manifest first.`,
      );
      process.exitCode = 1;
      return;
    }
    console.log(
      `WER clips: ${status.recorded}/${status.total} recorded (${status.missing.length} missing).`,
    );
    if (status.missing.length > 0) {
      console.log(`Missing IDs: ${status.missing.join(", ")}`);
    }
    return;
  }

  if (!fs.existsSync(opts.manifest)) {
    console.error(`Manifest missing: ${opts.manifest}. Run --init-manifest first.`);
    process.exitCode = 1;
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(opts.manifest, "utf8"));
  const clip = manifest.clips.find((c) => c.id === opts.record);
  if (!clip) {
    console.error(`Clip ID not found in manifest: ${opts.record}`);
    process.exitCode = 1;
    return;
  }
  const outPath = path.join(path.dirname(opts.manifest), clip.file);
  const args = buildFfmpegRecordArgs({
    outputPath: outPath,
    duration: opts.duration,
    device: opts.device,
  });
  console.log(`Recording [${clip.id}] (${clip.language}/${clip.condition})`);
  console.log(`Speak: "${clip.text}"`);
  const res = childProcess.spawnSync("ffmpeg", args, {
    stdio: "inherit",
    shell: false,
  });
  if (res.error) {
    console.error(
      "Could not launch ffmpeg to capture real microphone audio. Install ffmpeg and re-run.",
    );
    process.exitCode = 1;
    return;
  }
  if (res.status !== 0) {
    console.error(`ffmpeg exited with status ${res.status}.`);
    process.exitCode = res.status || 1;
    return;
  }
  console.log(`Saved real clip to ${outPath}`);
}

if (require.main === module) {
  main();
}

module.exports = {
  DEFAULT_OUT_DIR,
  DEFAULT_MANIFEST,
  DEFAULT_CLIPS,
  buildManifest,
  initManifest,
  inspectManifestStatus,
  buildFfmpegRecordArgs,
};
