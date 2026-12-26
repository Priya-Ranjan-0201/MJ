"use strict";

/**
 * Phase 7 / FIX-20: Local Hash-Chain Activity Log (`app/agent/activity-log.js`)
 *
 * Opt-in, zero-cloud append-only JSONL log at `.mj/activity.log`.
 * Each entry hashes `{ prev_hash, action, payload_hash, timestamp }`.
 * Note (R7): A hash chain alone cannot detect tail truncation — pair with
 * Phase 13 external anchors (`app/ledger/mmr.js`) for full tamper evidence.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const GENESIS_HASH = "0".repeat(64);

function sha256(str) {
  return crypto.createHash("sha256").update(String(str)).digest("hex");
}

function appendActivityLog({
  action,
  payload = {},
  logFile = path.resolve(".mj/activity.log"),
} = {}) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  let prevHash = GENESIS_HASH;
  if (fs.existsSync(logFile)) {
    const lines = fs.readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean);
    if (lines.length > 0) {
      const last = JSON.parse(lines[lines.length - 1]);
      prevHash = last.hash || GENESIS_HASH;
    }
  }
  const timestamp = new Date().toISOString();
  const payloadHash = sha256(JSON.stringify(payload));
  const core = { prev_hash: prevHash, action: String(action || "unknown"), payload_hash: payloadHash, timestamp };
  const hash = sha256(JSON.stringify(core));
  const entry = { ...core, hash };
  fs.appendFileSync(logFile, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

function verifyActivityLog(logFile = path.resolve(".mj/activity.log")) {
  if (!fs.existsSync(logFile)) return { ok: true, count: 0, brokenAt: null };
  const lines = fs.readFileSync(logFile, "utf8").split(/\r?\n/).filter(Boolean);
  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < lines.length; i++) {
    let entry;
    try {
      entry = JSON.parse(lines[i]);
    } catch {
      return { ok: false, count: lines.length, brokenAt: i, reason: "invalid_json" };
    }
    if (entry.prev_hash !== expectedPrev) {
      return { ok: false, count: lines.length, brokenAt: i, reason: "prev_hash_mismatch" };
    }
    const core = {
      prev_hash: entry.prev_hash,
      action: entry.action,
      payload_hash: entry.payload_hash,
      timestamp: entry.timestamp,
    };
    const recomputed = sha256(JSON.stringify(core));
    if (entry.hash !== recomputed) {
      return { ok: false, count: lines.length, brokenAt: i, reason: "entry_hash_mismatch" };
    }
    expectedPrev = entry.hash;
  }
  return { ok: true, count: lines.length, brokenAt: null };
}

module.exports = {
  GENESIS_HASH,
  appendActivityLog,
  verifyActivityLog,
};
