"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { redactSecrets } = require("../app/agent/redaction");

test("A2: 44 adversarial samples — context words NEVER suppress real secrets", () => {
  const ctxWords = ["tracking", "order", "invoice", "ticket", "receipt", "shipment", "ref", "parcel", "serial"];
  const positives = [];
  const negatives = [];

  // 36 real secrets placed immediately after non-ID context words
  for (let i = 0; i < 9; i++) {
    const w = ctxWords[i];
    positives.push(`${w} paid with card 4111 1111 1111 1111`);
    positives.push(`${w}: sk-proj-AbCdEfGhIjKlMnOpQrStUvWx123456`);
    positives.push(`${w} password: Sup3rS3cr3t${i}Val`);
    positives.push(`${w} OTP: ${482910 + i}`);
  }
  // 8 more private key / API key / Bearer token adversarial samples
  positives.push("order: AIzaSyD1234567890AbCdEfGhIjKlMnOpQrStUvWxYz");
  positives.push("invoice token Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payloadABC");
  positives.push(`ticket ${["ghp", "0123456789abcdef0123456789abcdef0123"].join("_")}`);
  positives.push(`receipt ${["xoxb", "123456789012", "123456789012", "AbCdEfGhIjKlMnOp12"].join("-")}`);
  positives.push("ref: -----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----");
  positives.push("shipment verification code 918273");
  positives.push("parcel secret db_password=MyProdPass99!");
  positives.push("serial paid with card 4242 4242 4242 4242");

  // 12 non-Luhn, non-secret ambiguous digit strings near context words (must NOT redact)
  for (let i = 0; i < 9; i++) {
    negatives.push(`${ctxWords[i]} ref: 9876-5432-${String(1090 + i)}`);
  }
  negatives.push("order number 4111111111111112"); // non-Luhn 16-digit
  negatives.push("invoice #INV-2026-8842");
  negatives.push("tracking: 550e8400-e29b-41d4-a716-446655440000");

  let tp = 0;
  let fn = 0;
  let fp = 0;
  let tn = 0;
  for (const s of positives) {
    if (redactSecrets(s).count > 0) tp++;
    else fn++;
  }
  for (const s of negatives) {
    if (redactSecrets(s).count > 0) fp++;
    else tn++;
  }

  const precision = (tp / (tp + fp)) * 100;
  const recall = (tp / (tp + fn)) * 100;
  console.log(
    `REDACTION_ADVERSARIAL n=${positives.length + negatives.length} (pos=${positives.length}, neg=${negatives.length}) TP=${tp} FN=${fn} FP=${fp} TN=${tn} precision=${precision.toFixed(2)}% recall=${recall.toFixed(2)}%`,
  );
  assert.equal(fn, 0, "Context words must NEVER suppress real secrets");
  assert.equal(fp, 0, "Ambiguous non-Luhn refs near context words must NOT trigger false positives");
});
