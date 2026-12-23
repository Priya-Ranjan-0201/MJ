#!/usr/bin/env node
"use strict";

/**
 * E4 — Ledger Self-Audit Verifier.
 * Reads proof/ledger.jsonl, re-runs a deterministic sample (at least 30% of runnable
 * entries, minimum 1), compares artifact exit status / hash integrity, and prints
 * an honest mismatch count.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const LEDGER_PATH = path.join(ROOT, "proof", "ledger.jsonl");

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function main() {
  if (!fs.existsSync(LEDGER_PATH)) {
    console.error("LEDGER_MISSING: proof/ledger.jsonl not found.");
    process.exit(1);
  }
  const lines = fs.readFileSync(LEDGER_PATH, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  const entries = lines.map((l) => JSON.parse(l));
  let mismatches = 0;

  // 1. Verify every recorded artifact exists and its SHA-256 matches disk.
  for (const e of entries) {
    if (!e.artifactPath || !fs.existsSync(e.artifactPath) || !e.artifactSha256) {
      console.error(`ARTIFACT_MISSING_OR_UNHASHED: ${e.id} path=${e.artifactPath} sha=${e.artifactSha256}`);
      mismatches++;
      continue;
    }
    const actual = sha256File(e.artifactPath);
    if (actual !== String(e.artifactSha256).toUpperCase()) {
      console.error(`HASH_MISMATCH: ${e.id} expected=${e.artifactSha256} actual=${actual}`);
      mismatches++;
    }
  }

  // 2. Re-run ALL entries marked verifyCmd: true (not a 30% sample).
  const runnable = entries.filter((e) => e.verifyCmd && e.command);
  for (const e of runnable) {
    try {
      execSync(e.command, { cwd: ROOT, stdio: "ignore", timeout: 60_000 });
      console.log(`REVERIFY_OK: ${e.id}`);
    } catch {
      console.error(`REVERIFY_FAIL: ${e.id} command failed: ${e.command}`);
      mismatches++;
    }
  }

  console.log(`VERIFY_LEDGER entries=${entries.length} reverified=${runnable.length} mismatches=${mismatches}`);
  if (mismatches > 0) process.exit(1);
}

main();
