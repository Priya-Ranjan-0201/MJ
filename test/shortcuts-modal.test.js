"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("#33: keyboard shortcut cheat-sheet modal (?) guards typing and lists verified shortcuts", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "ui", "app.js"), "utf8");
  assert.ok(src.includes("VERIFIED_SHORTCUTS"), "Expected VERIFIED_SHORTCUTS list");
  assert.ok(src.includes('id: "shortcutsModal"'), "Expected shortcutsModal dialog");
  assert.ok(src.includes('"aria-modal": "true"'), "Expected aria-modal=true for accessibility");
  assert.ok(src.includes('e.key === "?" && !typing'), "Expected ? key guarded while typing in inputs");
  assert.ok(src.includes("Ctrl + Space"), "Expected Ctrl+Space shortcut");
  assert.ok(src.includes("Ctrl + K"), "Expected Ctrl+K shortcut");
  assert.ok(src.includes("Esc (×2)"), "Expected double-Esc emergency stop");
  assert.ok(src.includes("if (shortcutsEl) closeShortcuts()"), "Expected Esc to close shortcuts modal");
});
