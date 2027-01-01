#!/usr/bin/env node
"use strict";

/**
 * Regenerates proof/ledger.jsonl with fresh, verified outputs and exact SHA-256
 * hashes for deterministic, CI-reproducible proof checks on the current HEAD.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const ARTIFACTS_DIR = path.join(ROOT, "proof", "artifacts");
const LEDGER_PATH = path.join(ROOT, "proof", "ledger.jsonl");

const CHECKS = [
  { id: "cursor-truth", command: "node scripts/cursor-truth-live.js --math", label: "math-harness", artifact: "proof/artifacts/cursor-truth.txt" },
  { id: "perf-sampler-test", command: "node --test test/perf-sampler.test.js", label: "unit", artifact: "proof/artifacts/perf-sampler.txt" },
  { id: "eslint", command: "npm run lint", label: "static", artifact: "proof/artifacts/eslint.txt" },
  { id: "licenses", command: "node scripts/check-licenses.js", label: "static", artifact: "proof/artifacts/licenses.txt" },
  { id: "audit", command: "npm audit --omit=dev", label: "static", artifact: "proof/artifacts/audit.txt" },
  { id: "readme-sync", command: "node scripts/check-readme-sync.js", label: "static", artifact: "proof/artifacts/readme-sync.txt" },
  { id: "redteam-v2-full", command: "node scripts/bench-redteam-v2-live.js", label: "live", artifact: "proof/artifacts/redteam-v2.txt" },
  { id: "untrusted-registry-guard", command: "node --test test/untrusted-registry-guard.test.js", label: "unit", artifact: "proof/artifacts/untrusted-guard.txt" },
  { id: "glass-color-baseline", command: "node --test test/glass-color-baseline.test.js", label: "unit", artifact: "proof/artifacts/glass-color-baseline.txt" },
  { id: "phase11-13-rc", command: "node --test test/phase11-13-rc.test.js", label: "unit", artifact: "proof/artifacts/phase11-13-rc.txt" },
  { id: "lazy-hidden-dashboard", command: "node --test test/lazy-hidden-dashboard.test.js", label: "unit", artifact: "proof/artifacts/lazy-hidden-dashboard.txt" },
  { id: "python-security-bridge", command: "node --test test/python-security-bridge.test.js", label: "unit", artifact: "proof/artifacts/python-security-bridge.txt" },
];

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex").toUpperCase();
}

function main() {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const commit = execSync("git rev-parse --short HEAD", { cwd: ROOT, encoding: "utf8" }).trim();
  const hardware = `${os.type()} ${os.release()} / ${os.cpus()[0]?.model?.trim() || "unknown"}`;
  const lines = [];

  for (const c of CHECKS) {
    const out = execSync(c.command, { cwd: ROOT, encoding: "utf8", timeout: 60_000 });
    const fullPath = path.join(ROOT, c.artifact);
    // Normalize to LF so git checkout on any OS produces identical SHA-256 bytes.
    const normalized = out.replace(/\r\n/g, "\n");
    fs.writeFileSync(fullPath, normalized, "utf8");
    const hash = sha256(fs.readFileSync(fullPath));
    lines.push(JSON.stringify({
      id: c.id,
      command: c.command,
      verifyCmd: c.command,
      commit,
      timestamp: new Date().toISOString(),
      hardware,
      label: c.label,
      artifactPath: c.artifact,
      artifactSha256: hash,
    }));
    console.log(`LEDGER_OK: ${c.id} sha=${hash.slice(0, 12)}...`);
  }

  fs.writeFileSync(LEDGER_PATH, lines.join("\n") + "\n", "utf8");
  console.log(`WROTE ${lines.length} entries to proof/ledger.jsonl`);
}

main();
