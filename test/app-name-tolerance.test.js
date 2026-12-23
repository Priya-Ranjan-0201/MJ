"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createFastPath } = require("../app/router/fast-path");

test("Gate 3.6: phonetic and fuzzy app-name tolerance handles STT mishears", () => {
  const fp = createFastPath();
  const cases = [
    ["open node pad", "notepad"],
    ["Open Node Pad.", "notepad"],
    ["open note pad", "notepad"],
    ["open notepaid", "notepad"],
    ["open krome", "chrome"],
    ["open calc", "calculator"],
    ["open blender", "blender"],
    ["ब्लेंडर खोलो", "blender"],
    ["obs studio open karo", "obs"],
    ["figma kholo", "figma"],
    ["नोशन खोलो", "notion"],
    ["open postman", "postman"],
    ["स्टीम खोलो", "steam"],
    ["photoshop kholo", "photoshop"],
    ["audacity open karo", "audacity"],
    ["gimp kholo", "gimp"],
    ["winrar open karo", "winrar"],
  ];
  for (const [utterance, expectApp] of cases) {
    const res = fp.route(utterance);
    assert.equal(res.matched, true, `Expected match for '${utterance}'`);
    assert.equal(res.safeFastPath, true, `Expected safe fast path for '${utterance}'`);
    assert.equal(res.slots?.app, expectApp, `Expected app '${expectApp}' for '${utterance}', got '${res.slots?.app}'`);
  }
});
