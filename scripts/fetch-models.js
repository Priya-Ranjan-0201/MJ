#!/usr/bin/env node
"use strict";

/**
 * Model Fetcher with Strict SHA-256 Verification (`scripts/fetch-models.js`, [C-01]).
 *
 * Refuses to keep any file whose SHA-256 does not match the expected digest.
 * Usage:
 *   node scripts/fetch-models.js --model ecapa|deberta|whisper
 *   node scripts/fetch-models.js --verify-file <path> --expected-sha256 <hex>
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const MODELS = Object.freeze({
  ecapa: {
    name: "ecapa-tdnn-int8",
    url: null, // User/maintainer provides verified upstream ONNX export URL
    expectedSha256: null,
    targetRel: "assets/models/ecapa-tdnn-int8.onnx",
    license: "Apache-2.0 (code) / CC BY 4.0 (VoxCeleb weights)",
    maxSizeMb: 30,
  },
  deberta: {
    name: "deberta-v3-xsmall-int8",
    url: null, // User/maintainer provides verified upstream ONNX INT8 export URL
    expectedSha256: null,
    targetRel: "assets/models/deberta-v3-xsmall-int8.onnx",
    license: "MIT (microsoft/deberta-v3-xsmall)",
    maxSizeMb: 80,
  },
  whisper: {
    name: "faster-whisper-small",
    url: "https://huggingface.co/Systran/faster-whisper-small",
    expectedSha256: null,
    targetRel: "assets/models/whisper-small/",
    license: "MIT (OpenAI Whisper weights / CTranslate2)",
    maxSizeMb: 500,
  },
});

class ModelNotInstalledError extends Error {
  constructor(modelKey, info = {}) {
    super(
      `Model "${modelKey}" is not installed at ${info.targetRel || "assets/models/"}. Run: node scripts/fetch-models.js --model ${modelKey}`,
    );
    this.name = "ModelNotInstalledError";
    this.modelKey = modelKey;
    this.installCmd = `node scripts/fetch-models.js --model ${modelKey}`;
  }
}

function verifyFileSha256(filePath, expectedSha256) {
  if (!fs.existsSync(filePath)) return { ok: false, reason: "file_missing" };
  const actual = crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toLowerCase();
  const expected = String(expectedSha256 || "").trim().toLowerCase();
  if (!expected || actual !== expected) {
    return { ok: false, reason: "sha256_mismatch", actual, expected };
  }
  return { ok: true, actual, sizeBytes: fs.statSync(filePath).size };
}

function main() {
  const vfIdx = process.argv.indexOf("--verify-file");
  if (vfIdx >= 0) {
    const filePath = process.argv[vfIdx + 1];
    const shaIdx = process.argv.indexOf("--expected-sha256");
    const expected = shaIdx >= 0 ? process.argv[shaIdx + 1] : "";
    const res = verifyFileSha256(filePath, expected);
    console.log(JSON.stringify(res, null, 2));
    if (!res.ok) {
      if (filePath && fs.existsSync(filePath) && res.reason === "sha256_mismatch") {
        fs.unlinkSync(filePath);
      }
      process.exitCode = 1;
    }
    return;
  }

  const mIdx = process.argv.indexOf("--model");
  const key = mIdx >= 0 ? process.argv[mIdx + 1] : null;
  if (!key || !MODELS[key]) {
    console.log(JSON.stringify({ availableModels: Object.keys(MODELS), models: MODELS }, null, 2));
    return;
  }
  const info = MODELS[key];
  if (!info.url || !info.expectedSha256) {
    console.log(
      `BLOCKED-HUMAN: "${key}" requires a verified upstream ONNX URL and expected SHA-256.\n` +
        `Target: ${path.resolve(info.targetRel)}\nLicense: ${info.license}\nMax size: ${info.maxSizeMb} MB`,
    );
    return;
  }
  console.log(`Ready to download ${info.name} from ${info.url}`);
}

if (require.main === module) main();

module.exports = { MODELS, ModelNotInstalledError, verifyFileSha256 };
