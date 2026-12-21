#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  normalizePhrase,
  isKillPhrase,
} = require("../app/voice/hinglish-norm");
const { DEFAULT_MANIFEST } = require("./record-wer-clips");

function normalizeEvalText(text) {
  return String(text || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}|/\\`~@#$%^&*_+=।॥-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeWords(text) {
  const norm = normalizeEvalText(text);
  return norm ? norm.split(" ") : [];
}

function editDistanceStats(refTokens, hypTokens) {
  const n = refTokens.length;
  const m = hypTokens.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const ops = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(""));

  for (let i = 1; i <= n; i++) {
    dp[i][0] = i;
    ops[i][0] = "D";
  }
  for (let j = 1; j <= m; j++) {
    dp[0][j] = j;
    ops[0][j] = "I";
  }

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (refTokens[i - 1] === hypTokens[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
        ops[i][j] = "M";
      } else {
        const sub = dp[i - 1][j - 1] + 1;
        const del = dp[i - 1][j] + 1;
        const ins = dp[i][j - 1] + 1;
        const best = Math.min(sub, del, ins);
        dp[i][j] = best;
        ops[i][j] = best === sub ? "S" : best === del ? "D" : "I";
      }
    }
  }

  let i = n;
  let j = m;
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  while (i > 0 || j > 0) {
    const op = ops[i][j];
    if (op === "M") {
      i--;
      j--;
    } else if (op === "S") {
      substitutions++;
      i--;
      j--;
    } else if (op === "D") {
      deletions++;
      i--;
    } else {
      insertions++;
      j--;
    }
  }

  return {
    distance: dp[n][m],
    substitutions,
    deletions,
    insertions,
    refLength: n,
  };
}

function wordErrorRate(reference, hypothesis) {
  const ref = tokenizeWords(reference);
  const hyp = tokenizeWords(hypothesis);
  if (ref.length === 0) {
    return {
      wer: hyp.length === 0 ? 0 : 1,
      distance: hyp.length,
      substitutions: 0,
      deletions: 0,
      insertions: hyp.length,
      refLength: 0,
    };
  }
  const stats = editDistanceStats(ref, hyp);
  return {
    wer: Number((stats.distance / ref.length).toFixed(4)),
    ...stats,
  };
}

function charErrorRate(reference, hypothesis) {
  const ref = Array.from(normalizeEvalText(reference).replace(/\s+/g, ""));
  const hyp = Array.from(normalizeEvalText(hypothesis).replace(/\s+/g, ""));
  if (ref.length === 0) {
    return {
      cer: hyp.length === 0 ? 0 : 1,
      distance: hyp.length,
      substitutions: 0,
      deletions: 0,
      insertions: hyp.length,
      refLength: 0,
    };
  }
  const stats = editDistanceStats(ref, hyp);
  return {
    cer: Number((stats.distance / ref.length).toFixed(4)),
    ...stats,
  };
}

function inferIntent(text) {
  if (isKillPhrase(text)) return "stop";
  const norm = normalizePhrase(text);
  if (norm.intent) return norm.intent;
  const s = norm.normalized;
  if (/\b(?:open|khol|launch|start)\b/.test(s)) return "open";
  if (/\b(?:close|band|quit)\b/.test(s)) return "close";
  if (/\b(?:volume down|turn.*volume down|awaz kam)\b/.test(s)) {
    return "volume_down";
  }
  if (/\b(?:volume up|increase.*volume|awaz zyada)\b/.test(s)) {
    return "volume_up";
  }
  if (/\bscreenshot\b/.test(s)) return "screenshot";
  if (/\bscroll down\b/.test(s)) return "scroll_down";
  if (/\bscroll up\b/.test(s)) return "scroll_up";
  if (/\b(?:send.*message|message.*send|msg)\b/.test(s)) return "send_message";
  if (/\bcall\b/.test(s)) return "call";
  if (/\bstop\b/.test(s)) return "stop";
  return null;
}

function aggregateBucket(items) {
  let wordDist = 0;
  let wordRef = 0;
  let charDist = 0;
  let charRef = 0;
  let intentTotal = 0;
  let intentCorrect = 0;

  for (const item of items) {
    wordDist += item.werStats.distance;
    wordRef += item.werStats.refLength;
    charDist += item.cerStats.distance;
    charRef += item.cerStats.refLength;
    if (item.expectedIntent) {
      intentTotal++;
      if (item.intentCorrect) intentCorrect++;
    }
  }
  return {
    clips: items.length,
    wer: wordRef > 0 ? Number((wordDist / wordRef).toFixed(4)) : null,
    cer: charRef > 0 ? Number((charDist / charRef).toFixed(4)) : null,
    commandAccuracy:
      intentTotal > 0
        ? Number((intentCorrect / intentTotal).toFixed(4))
        : null,
  };
}

/**
 * Evaluate real clip transcripts against reference manifest.
 * Missing transcripts are reported explicitly (never fabricated).
 */
function evaluateClips(clips = [], transcriptsById = {}) {
  const evaluated = [];
  const missing = [];
  for (const clip of clips) {
    if (
      !Object.prototype.hasOwnProperty.call(transcriptsById, clip.id) ||
      transcriptsById[clip.id] === null ||
      transcriptsById[clip.id] === undefined
    ) {
      missing.push(clip.id);
      continue;
    }
    const hypothesis = String(transcriptsById[clip.id]);
    const werStats = wordErrorRate(clip.text, hypothesis);
    const cerStats = charErrorRate(clip.text, hypothesis);
    const predictedIntent = inferIntent(hypothesis);
    const intentCorrect = clip.expectedIntent
      ? predictedIntent === clip.expectedIntent
      : null;

    evaluated.push({
      id: clip.id,
      language: clip.language,
      condition: clip.condition,
      reference: clip.text,
      hypothesis,
      werStats,
      cerStats,
      expectedIntent: clip.expectedIntent || null,
      predictedIntent,
      intentCorrect,
    });
  }

  const byLanguage = {};
  const byCondition = {};
  for (const item of evaluated) {
    (byLanguage[item.language] ||= []).push(item);
    (byCondition[item.condition] ||= []).push(item);
  }

  const languageSummary = {};
  for (const [lang, items] of Object.entries(byLanguage)) {
    languageSummary[lang] = aggregateBucket(items);
  }
  const conditionSummary = {};
  for (const [cond, items] of Object.entries(byCondition)) {
    conditionSummary[cond] = aggregateBucket(items);
  }

  return {
    overall: aggregateBucket(evaluated),
    byLanguage: languageSummary,
    byCondition: conditionSummary,
    missing,
    evaluated,
  };
}

function parseArgs(argv) {
  const opts = {
    manifest: DEFAULT_MANIFEST,
    transcripts: null,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--manifest" && argv[i + 1]) {
      opts.manifest = path.resolve(argv[++i]);
    } else if (arg === "--transcripts" && argv[i + 1]) {
      opts.transcripts = path.resolve(argv[++i]);
    } else if (arg === "--json") {
      opts.json = true;
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(opts.manifest)) {
    console.error(
      `Manifest not found at ${opts.manifest}. Run scripts/record-wer-clips.js --init-manifest first.`,
    );
    process.exitCode = 1;
    return;
  }
  const manifest = JSON.parse(fs.readFileSync(opts.manifest, "utf8"));
  if (!opts.transcripts) {
    console.error(
      "No --transcripts JSON provided. Record real WAV clips with scripts/record-wer-clips.js and transcribe them with your local STT engine before scoring.",
    );
    process.exitCode = 1;
    return;
  }
  if (!fs.existsSync(opts.transcripts)) {
    console.error(`Transcripts file not found: ${opts.transcripts}`);
    process.exitCode = 1;
    return;
  }
  const transcriptsById = JSON.parse(fs.readFileSync(opts.transcripts, "utf8"));
  const report = evaluateClips(manifest.clips || [], transcriptsById);

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Evaluated: ${report.overall.clips} clips (missing: ${report.missing.length})`);
    console.log(
      `Overall WER: ${report.overall.wer ?? "n/a"} | CER: ${report.overall.cer ?? "n/a"} | Command Accuracy: ${report.overall.commandAccuracy ?? "n/a"}`,
    );
    for (const [lang, stats] of Object.entries(report.byLanguage)) {
      console.log(
        `  [${lang}] n=${stats.clips} WER=${stats.wer ?? "n/a"} CER=${stats.cer ?? "n/a"} Acc=${stats.commandAccuracy ?? "n/a"}`,
      );
    }
    for (const [cond, stats] of Object.entries(report.byCondition)) {
      console.log(
        `  (${cond}) n=${stats.clips} WER=${stats.wer ?? "n/a"} CER=${stats.cer ?? "n/a"} Acc=${stats.commandAccuracy ?? "n/a"}`,
      );
    }
    if (report.missing.length > 0) {
      console.log(`Missing clips: ${report.missing.join(", ")}`);
    }
  }
  if (report.overall.clips === 0 || report.missing.length > 0) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  normalizeEvalText,
  tokenizeWords,
  editDistanceStats,
  wordErrorRate,
  charErrorRate,
  inferIntent,
  evaluateClips,
};
