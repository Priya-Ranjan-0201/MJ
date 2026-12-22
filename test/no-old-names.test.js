const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

// Keep legacy identifiers blocked without repeating them in this test.
const ALLOWED_FILES = new Set([
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "CHANGELOG.md",
  "README.md",
  "README.hi.md",
]);

test("repository tree has no legacy project name in file contents or paths", () => {
  const legacyProjectName = ["Ji", "wa"].join("");
  const legacyName = new RegExp(legacyProjectName, "i");

  function checkDirectory(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (dir === ROOT && [".git", "node_modules", "dist"].includes(entry.name)) continue;
      const file = path.join(dir, entry.name);
      const relativePath = path.relative(ROOT, file);
      assert.equal(legacyName.test(entry.name), false, `legacy project name found in path ${relativePath}`);
      if (entry.isDirectory()) {
        checkDirectory(file);
      } else if (entry.isFile()) {
        const text = fs.readFileSync(file, "utf8");
        assert.equal(legacyName.test(text), false, `legacy project name found in ${relativePath}`);
      }
    }
  }

  checkDirectory(ROOT);
});

test("no legacy branding leaks into app UI or wake config", () => {
  const checkFiles = [
    "package.json",
    "app/wake.json",
    "app/bar.html",
    "app/ui/index.html",
    "app/ui/orb.html",
    "app/setup.html",
    "app/island.html",
    "app/pulse.html",
    "app/analytics.js",
  ];
  const legacyProjectName = ["Ji", "wa"].join("");
  const legacyWakePhrase = new RegExp("Hey " + legacyProjectName, "i");
  const legacyDesktopId = new RegExp("app\\." + legacyProjectName + "\\.desktop");
  const forbidden = [/G-HTC2XB1M3Q/, legacyWakePhrase, /Hey DOOM/i, /\bDOOM DOOM\b/, legacyDesktopId, /com\.priyaranjan\.doomdoom/, /जीवा|जिवा/];
  for (const rel of checkFiles) {
    if (ALLOWED_FILES.has(rel)) continue;
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(text), false, `old brand pattern ${re} found in ${rel}`);
    }
  }
});
