#!/usr/bin/env node
"use strict";

/**
 * Version single-source-of-truth checker & sync helper (`FIX-04`).
 * Reads `package.json` version and verifies README.md & CHANGELOG.md match.
 *
 * Usage:
 *   node scripts/sync-version.js --check
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const version = String(pkg.version || "").trim();

function check() {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const changelog = fs.readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8");
  const errors = [];
  if (!readme.includes(version)) {
    errors.push(`README.md does not mention package.json version "${version}"`);
  }
  if (!changelog.includes(version)) {
    errors.push(`CHANGELOG.md does not mention package.json version "${version}"`);
  }
  if (errors.length > 0) {
    console.error("VERSION_MISMATCH:\n" + errors.map((e) => "  - " + e).join("\n"));
    process.exitCode = 1;
    return;
  }
  console.log(`VERSION_SYNC_OK: ${version}`);
}

check();
