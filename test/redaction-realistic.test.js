"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { redactSecrets } = require("../app/agent/redaction");

function makeRealisticCorpus() {
  const positives = [];
  const negatives = [];

  // 60 true secrets embedded in realistic documents (emails, logs, JSON, shell output, receipts)
  const secretDocs = [
    (i) => `From: ops@example.com\nSubject: Key rotation ${i}\n\nPlease rotate API key AIzaSyD${String(i).padStart(6, "0")}AbCdEfGhIjKlMnOpQrStUvWxYz12 immediately.`,
    (i) => `2026-12-22T10:${String(i % 60).padStart(2, "0")}:12Z INFO auth: Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload${i}XYZ`,
    (i) => `{"service":"worker-${i}","env":"prod","openai_key":"sk-proj-AbCdEfGhIjKlMnOpQrStUvWx${String(i).padStart(4, "0")}"}`,
    (i) => `$ env | grep TOKEN\nGITHUB_TOKEN=ghp_0123456789abcdef0123456789abcdef${String(i).padStart(2, "0")}\n$ echo done`,
    (i) => `Receipt #INV-${1000 + i}\nSubtotal: $42.00\nPaid with card 4111 1111 1111 1111\nThank you for your order!`,
    (i) => `Hi Raj, your OTP is ${100000 + i}. Do not share this verification code with anyone.\nSent from Mobile`,
    (i) => `server.conf -> db_password=Sup3rS3cr3tPass${i}!\nhost=127.0.0.1\nport=5432`,
    (i) => `Customer KYC note #${i}: Aadhaar 2345 6789 ${String(1000 + i).slice(-4)} verified offline.`,
    (i) => `Wire confirmation #${i}\nAccount No: 123456789012\nStatus: Pending review`,
    (i) => `Slack webhook export #${i}: ${["xoxb", "123456789012", "123456789012", "AbCdEfGhIjKlMnOp"].join("-")}${String(i).padStart(2, "0")}`,
  ];
  for (let i = 0; i < 60; i++) {
    positives.push({ id: `real-pos-${i + 1}`, text: secretDocs[i % secretDocs.length](i) });
  }

  // 60 hard negatives embedded in realistic documents (emails, logs, JSON, shell output, receipts)
  const cleanDocs = [
    (i) => `From: billing@example.com\nSubject: Order #ORD-2026-${100000 + i}\n\nYour package arrives Tuesday. Tracking ref: 9876-5432-1098.`,
    (i) => `2026-12-22T11:${String(i % 60).padStart(2, "0")}:00Z INFO req_id=550e8400-e29b-41d4-a716-${String(446655440000 + i).slice(-12)} status=200 latency_ms=18`,
    (i) => `{"invoice":"INV-${202600 + i}","total_usd":149.95,"non_luhn_ref":"4111111111111112","qty":3}`,
    (i) => `$ ls -la /var/log/app\n-rw-r--r-- 1 app app 4096 Dec 22 app-${i}.log\n$ uptime\nup 14 days`,
    (i) => `Receipt #STORE-${500 + i}\nCoffee x2 ....... $9.50\nCroissant x1 .... $4.25\nTax ............. $1.10\nTotal ........... $14.85`,
    (i) => `Security reminder #${i}: Never write your password on a sticky note or share it in chat.`,
    (i) => `Release notes v0.9.${i % 10}: Improved startup speed by 18% and reduced idle CPU below 3%.`,
    (i) => `Meeting transcript [${i}]: Let's ship the dashboard polish on Friday and verify SHA-256 hashes.`,
    (i) => `{"traceId":"123e4567-e89b-12d3-a456-${String(426614174000 + i).slice(-12)}","ok":true,"retries":0}`,
    (i) => `Hardware log #${i}: Ryzen 7 7445HS | RAM 15.2 GB | Free 4.4 GB | Electron 45.7.0 | Node 26.15.0`,
  ];
  for (let i = 0; i < 60; i++) {
    negatives.push({ id: `real-neg-${i + 1}`, text: cleanDocs[i % cleanDocs.length](i) });
  }

  return { positives, negatives };
}

test("D: realistic-document redaction corpus (n=120) reports precision and recall", () => {
  const { positives, negatives } = makeRealisticCorpus();
  let tp = 0;
  let fn = 0;
  let fp = 0;
  let tn = 0;
  const falsePositives = [];

  for (const s of positives) {
    const r = redactSecrets(s.text);
    if (r.count > 0) tp++;
    else fn++;
  }
  for (const s of negatives) {
    const r = redactSecrets(s.text);
    if (r.count > 0) {
      fp++;
      falsePositives.push({ id: s.id, cats: r.categories, sample: s.text.slice(0, 80) });
    } else {
      tn++;
    }
  }

  const precision = tp + fp > 0 ? (tp / (tp + fp)) * 100 : 0;
  const recall = tp + fn > 0 ? (tp / (tp + fn)) * 100 : 0;
  console.log(
    `REDACTION_REALISTIC n=${positives.length + negatives.length} TP=${tp} FN=${fn} FP=${fp} TN=${tn} precision=${precision.toFixed(2)}% recall=${recall.toFixed(2)}%`,
  );
  if (falsePositives.length > 0) {
    console.log("REALISTIC_FP_SAMPLES:", JSON.stringify(falsePositives.slice(0, 5)));
  }

  assert.equal(fn, 0, "All realistic secrets should be redacted");
  assert.ok(precision >= 85, `Expected realistic precision >= 85%, got ${precision.toFixed(2)}%`);
});

test("#38: YAML and .env config-style snippets (20 samples: 10 secrets, 10 hard negatives)", () => {
  const envSecrets = [
    "DB_PASSWORD=ProdDbPass99!",
    "API_PASSWORD=SuperSecretPass1!",
    `OPENAI_KEY=${["sk", "proj", "AbCdEfGhIjKlMnOpQrStUvWx9999"].join("-")}`,
    `GH_TOKEN=${["ghp", "0123456789abcdef0123456789abcdef99"].join("_")}`,
    "auth_header: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.yamlPayload123",
    "payment:\n  card: 4111 1111 1111 1111",
    "otp: 654321",
    "account_number: 12345678901234",
    "GOOGLE_KEY=AIzaSyD000000AbCdEfGhIjKlMnOpQrStUvWxYz99",
    "BACKUP_PASSWD=YamlBackupPass88!",
  ];
  const envClean = [
    "NODE_ENV=production",
    "PORT=11434",
    "LOG_LEVEL=info",
    "APP_NAME=mj-voice-agent",
    "theme: dark",
    "language: hinglish",
    "retention_days: 7",
    "order_ref: 9876-5432-1098",
    "version: 0.9.1-beta",
    "retries: 3",
  ];
  let tp = 0;
  let fp = 0;
  for (const s of envSecrets) if (redactSecrets(s).count > 0) tp++;
  for (const s of envClean) if (redactSecrets(s).count > 0) fp++;
  assert.equal(tp, envSecrets.length, "All 10 YAML/.env secrets must be redacted");
  assert.equal(fp, 0, "Zero YAML/.env hard negatives should trigger false positives");
});
