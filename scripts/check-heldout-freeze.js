/**
 * Freeze guard: verifies benchmarks/doom/heldout_set_v2.json is unchanged (CRLF-safe)
 * and never leaked verbatim into routing code.
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const HELDOUT = path.join(ROOT, "benchmarks", "doom", "heldout_set_v2.json");
const HASH = path.join(ROOT, "benchmarks", "doom", "heldout_set_v2.sha256");
const CHECK_FILES = [
  "app/jiwa-commands.js",
  "app/commands.js",
  "app/hinglish.js",
  "app/desktop-voice.js",
  "app/task-plan.js",
  "app/workspace.js",
];

function checkFreeze() {
  const problems = [];
  if (!fs.existsSync(HELDOUT)) {
    return [`missing ${HELDOUT}`];
  }
  const raw = fs.readFileSync(HELDOUT).toString("utf8").replace(/\r\n/g, "\n");
  const actual = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  const expected = fs.readFileSync(HASH, "utf8").trim().split(/\s+/)[0].toLowerCase();
  if (actual !== expected) {
    problems.push(`heldout_set_v2.json hash changed: got ${actual}, frozen ${expected}`);
  }
  const cases = JSON.parse(raw);
  const phrases = cases
    .map((c) => String(c.text || "").trim().toLowerCase())
    .filter((p) => p.length >= 14);
  for (const rel of CHECK_FILES) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) continue;
    const hay = fs.readFileSync(full, "utf8").toLowerCase();
    for (const ph of phrases) {
      if (hay.includes(ph)) {
        problems.push(`held-out phrase leaked into ${rel}: ${JSON.stringify(ph)}`);
      }
    }
  }
  return problems;
}

if (require.main === module) {
  const problems = checkFreeze();
  if (problems.length) {
    for (const p of problems) console.error("FAIL:", p);
    process.exit(1);
  }
  console.log("heldout_set_v2 freeze: ok");
}

module.exports = { checkFreeze };
