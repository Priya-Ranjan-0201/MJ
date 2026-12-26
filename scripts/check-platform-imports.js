#!/usr/bin/env node
"use strict";

/**
 * FIX-13: Platform Abstraction Guard
 * Verifies no new Windows-only platform adapter code is added inside
 * `app/agent/platform/` outside `win32.js`.
 */

const fs = require("node:fs");
const path = require("node:path");

const PLATFORM_DIR = path.resolve("app/agent/platform");
const WIN_RE = /\b(?:win32|user32\.dll|powershell\.exe|ms-settings:)\b/i;

function main() {
  const violations = [];
  for (const file of fs.readdirSync(PLATFORM_DIR)) {
    if (file === "win32.js" || file.endsWith(".md")) continue;
    const content = fs.readFileSync(path.join(PLATFORM_DIR, file), "utf8");
    if (WIN_RE.test(content)) {
      violations.push(file);
    }
  }
  if (violations.length > 0) {
    console.error("PLATFORM_GUARD_FAIL:", violations.join(", "));
    process.exitCode = 1;
    return;
  }
  console.log("PLATFORM_GUARD_OK: non-win32 adapters contain zero Windows-specific APIs.");
}

main();
