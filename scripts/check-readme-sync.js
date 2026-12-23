/**
 * B3 — Verify that key measured benchmark numbers in README.md match benchmarks/RESULTS.md.
 * Fails non-zero on drift so README claims cannot silently diverge from measured reports.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const resultsMd = fs.readFileSync(path.join(ROOT, "benchmarks", "RESULTS.md"), "utf8");
const readmeMd = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");

const CHECKS = [
  { label: "Notepad click accuracy", pattern: /12\/12\s*(?:\(|[|])\s*100\.0%/ },
  { label: "File Explorer click accuracy", pattern: /8\/12\s*(?:\(|[|])\s*66\.7%/ },
  { label: "Click harness 48/48", pattern: /48\/48\s*(?:\(|[|])\s*100\.0%/ },
  { label: "Writing flow E2E", pattern: /6\/6 PASS/ },
  { label: "Cold start row present", pattern: /Cold start/i },
  { label: "Idle CPU row present", pattern: /Idle CPU/i },
  { label: "Idle RAM row present", pattern: /Idle RAM/i },
];

let failed = 0;
for (const c of CHECKS) {
  const inResults = c.pattern.test(resultsMd);
  const inReadme = c.pattern.test(readmeMd);
  if (inResults !== inReadme || !inResults) {
    console.error(`SYNC_MISMATCH: ${c.label} (RESULTS.md=${inResults}, README.md=${inReadme})`);
    failed++;
  } else {
    console.log(`SYNC_OK: ${c.label}`);
  }
}

if (failed > 0) {
  process.exit(1);
}
console.log(`README sync check passed (${CHECKS.length}/${CHECKS.length}).`);
