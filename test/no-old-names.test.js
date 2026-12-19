const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

// Only allowed files (credits/history/upstream references) may name old products.
const ALLOWED_FILES = new Set([
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "CHANGELOG.md",
  "README.md",
  "README.hi.md",
]);

test("no legacy branding leaks into app UI or wake config", () => {
  const checkFiles = [
    "package.json",
    "app/wake.json",
    "app/bar.html",
    "app/mj.html",
    "app/setup.html",
    "app/island.html",
    "app/pulse.html",
    "app/analytics.js",
  ];
  const legacyWakePhrase = new RegExp("Hey " + ["J", "i", "w", "a"].join(""), "i");
  const legacyDesktopId = new RegExp("app\\." + ["J", "i", "w", "a"].join("") + "\\.desktop");
  const forbidden = [/G-HTC2XB1M3Q/, legacyWakePhrase, /Hey DOOM/i, /\bDOOM DOOM\b/, legacyDesktopId, /com\.priyaranjan\.doomdoom/, /जीवा|जिवा/];
  for (const rel of checkFiles) {
    if (ALLOWED_FILES.has(rel)) continue;
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(text), false, `old brand pattern ${re} found in ${rel}`);
    }
  }
});
