#!/usr/bin/env node
"use strict";

/**
 * Dataset Handoff & License Gate (`scripts/fetch-datasets.js`, [C-02]).
 * Prints exact URLs and licenses ONLY — NEVER downloads datasets automatically.
 */

const DATASETS = [
  {
    id: "fleurs-hi",
    name: "Google FLEURS (Hindi hi_in)",
    url: "https://huggingface.co/datasets/google/fleurs",
    license: "CC BY 4.0",
    targetDir: "benchmarks/wer-hinglish/data/",
  },
  {
    id: "common-voice-hi",
    name: "Mozilla Common Voice (Hindi)",
    url: "https://commonvoice.mozilla.org/en/datasets",
    license: "CC0 1.0 Public Domain",
    targetDir: "benchmarks/wer-hinglish/data/",
  },
  {
    id: "hinglish-custom",
    name: "Hand-labeled Hinglish subset (200+ utterances)",
    url: "https://github.com/Priya-Ranjan-0201/MJ/blob/main/docs/RECORDING_GUIDE.md",
    license: "MIT (owner-recorded)",
    targetDir: "benchmarks/wer-hinglish/data/",
  },
  {
    id: "asvspoof-5",
    name: "ASVspoof 5 (replay / TTS / RVC spoof evaluation)",
    url: "https://www.asvspoof.org/",
    license: "ODC-By 1.0 (verify current terms before use)",
    targetDir: "benchmarks/voice-spoof/data/",
  },
];

for (const ds of DATASETS) {
  console.log(`- ${ds.name}`);
  console.log(`  URL:     ${ds.url}`);
  console.log(`  License: ${ds.license}`);
  console.log(`  Target:  ${ds.targetDir}`);
  console.log(`  Run manually after reading LICENSE at ${ds.url}\n`);
}
