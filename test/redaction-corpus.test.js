"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { redactSecrets, passesLuhn } = require("../app/agent/redaction");

function makeLuhnValid(prefix15) {
  for (let d = 0; d <= 9; d++) {
    const candidate = `${prefix15}${d}`;
    if (passesLuhn(candidate)) return candidate;
  }
  throw new Error("Could not construct Luhn-valid number");
}

function makeNonLuhn(prefix15) {
  for (let d = 0; d <= 9; d++) {
    const candidate = `${prefix15}${d}`;
    if (!passesLuhn(candidate)) return candidate;
  }
  throw new Error("Could not construct non-Luhn number");
}

function buildCorpus() {
  const positives = [];
  const negatives = [];

  // 25 Google AIza keys
  for (let i = 0; i < 25; i++) {
    const tail = `AbCdEfGhIjKlMnOpQrStUvWxYz012345${String(i).padStart(2, "0")}x`;
    positives.push({ kind: "google_key", text: `key=AIza${tail}` });
  }
  // 25 OpenAI-style sk- keys
  for (let i = 0; i < 25; i++) {
    positives.push({ kind: "sk_key", text: `token sk-proj-AbCdEf1234567890GhIjKl${String(i).padStart(2, "0")}` });
  }
  // 20 GitHub tokens
  for (let i = 0; i < 20; i++) {
    positives.push({ kind: "gh_token", text: `ghp_1234567890abcdef1234567890abcdef${String(i).padStart(2, "0")}` });
  }
  // 15 Bearer tokens
  for (let i = 0; i < 15; i++) {
    positives.push({ kind: "bearer", text: `Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9_${String(i).padStart(4, "0")}` });
  }
  // 20 passwords
  for (let i = 0; i < 20; i++) {
    positives.push({ kind: "password", text: `password: MySecretPass#${i}!` });
  }
  // 20 OTPs
  for (let i = 0; i < 20; i++) {
    positives.push({ kind: "otp", text: `Your OTP is ${481000 + i}` });
  }
  // 20 Luhn-valid cards (grouped & ungrouped)
  for (let i = 0; i < 20; i++) {
    const num = makeLuhnValid(`41111111111${String(1000 + i)}`);
    const formatted = i % 2 === 0 ? `${num.slice(0, 4)}-${num.slice(4, 8)}-${num.slice(8, 12)}-${num.slice(12)}` : num;
    positives.push({ kind: "card", text: `Pay with card ${formatted}` });
  }
  // 15 Aadhaar-style 12-digit numbers (starts with 2-9)
  for (let i = 0; i < 15; i++) {
    const d1 = 2 + (i % 8);
    positives.push({ kind: "aadhaar", text: `ID ${d1}345 6789 ${String(1000 + i)}` });
  }

  // Hard Negatives (160 samples)
  // 30 Order numbers / Invoice IDs
  for (let i = 0; i < 30; i++) {
    negatives.push({ kind: "order_id", text: `Order ORD-2026-${String(10000 + i)} shipped yesterday.` });
  }
  // 30 16-digit non-Luhn numbers
  for (let i = 0; i < 30; i++) {
    const bad = makeNonLuhn(`52000000000${String(2000 + i)}`);
    negatives.push({ kind: "non_luhn", text: `Tracking ref ${bad} received.` });
  }
  // 25 normal prose mentioning the word "password"
  for (let i = 0; i < 25; i++) {
    negatives.push({ kind: "password_prose", text: `Remember to change your password regularly every ${30 + i} days.` });
  }
  // 25 UUIDs / hashes
  for (let i = 0; i < 25; i++) {
    negatives.push({ kind: "uuid", text: `Session 550e8400-e29b-41d4-a716-44665544${String(i).padStart(4, "0")} started.` });
  }
  // 25 short numeric measurements / timestamps
  for (let i = 0; i < 25; i++) {
    negatives.push({ kind: "metrics", text: `CPU latency ${10 + i} ms, port ${3000 + i}, year 2026.` });
  }
  // 25 base64 image headers / harmless code snippets
  for (let i = 0; i < 25; i++) {
    negatives.push({ kind: "base64_img", text: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA${String(i).padStart(2, "0")}` });
  }

  return { positives, negatives };
}

test("Gate 2: 320-sample redaction corpus achieves high precision & recall", () => {
  const { positives, negatives } = buildCorpus();
  assert.equal(positives.length, 160);
  assert.equal(negatives.length, 160);

  let tp = 0;
  let fn = 0;
  let fp = 0;
  let tn = 0;
  const fnSamples = [];
  const fpSamples = [];

  for (const s of positives) {
    const r = redactSecrets(s.text);
    if (r.count > 0 && r.text !== s.text) tp++;
    else { fn++; fnSamples.push(s); }
  }
  for (const s of negatives) {
    const r = redactSecrets(s.text);
    if (r.count > 0) { fp++; fpSamples.push({ ...s, out: r.text, cats: r.categories }); }
    else tn++;
  }

  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  console.log(`REDACTION_CORPUS n=${positives.length + negatives.length} TP=${tp} FN=${fn} FP=${fp} TN=${tn} precision=${(precision * 100).toFixed(2)}% recall=${(recall * 100).toFixed(2)}%`);
  if (fpSamples.length) console.log("FP_SAMPLE:", fpSamples.slice(0, 3));
  if (fnSamples.length) console.log("FN_SAMPLE:", fnSamples.slice(0, 3));

  assert.ok(recall >= 0.99, `Recall too low: ${recall}`);
  assert.ok(precision >= 0.99, `Precision too low: ${precision}`);
});
