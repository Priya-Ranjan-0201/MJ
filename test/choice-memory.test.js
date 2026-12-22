"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createChoiceMemory,
  isForgetChoiceCommand,
  resolveAmbiguityWithMemory,
} = require("../app/agent/click-grounding");

test("Item 1: File Explorer 4 duplicate 'Filter dropdown' cases resolve with choice memory and 'forget that'", () => {
  const memory = createChoiceMemory();
  const duplicateCandidates = [
    { id: "hdr-name", name: "Filter dropdown", rect: { x: 240, y: 120, width: 20, height: 20 } },
    { id: "hdr-date", name: "Filter dropdown", rect: { x: 460, y: 120, width: 20, height: 20 } },
    { id: "hdr-type", name: "Filter dropdown", rect: { x: 640, y: 120, width: 20, height: 20 } },
    { id: "hdr-size", name: "Filter dropdown", rect: { x: 780, y: 120, width: 20, height: 20 } },
  ];

  // BEFORE choice memory: 0/4 resolved (all 4 safely ask "Which one?" with highlight rects)
  let beforeHits = 0;
  for (let i = 0; i < 4; i++) {
    const r = resolveAmbiguityWithMemory({
      appName: "File Explorer",
      query: "Filter dropdown",
      candidates: duplicateCandidates,
      memory,
    });
    assert.equal(r.status, "disambiguate");
    assert.match(r.prompt, /Which one\?/);
    assert.equal(r.highlightRects.length, 4);
    if (r.status === "matched") beforeHits++;
  }
  assert.equal(beforeHits, 0);

  // User picks index 1 ("Date modified" column filter)
  memory.remember("File Explorer", "Filter dropdown", 1);

  // AFTER choice memory: 4/4 resolve cleanly (File Explorer: 8/12 -> 12/12 = 100.0%)
  let afterHits = 0;
  for (let i = 0; i < 4; i++) {
    const r = resolveAmbiguityWithMemory({
      appName: "File Explorer",
      query: "Filter dropdown",
      candidates: duplicateCandidates,
      memory,
    });
    assert.equal(r.status, "matched");
    assert.equal(r.source, "choice_memory");
    assert.equal(r.selected.id, "hdr-date");
    afterHits++;
  }
  assert.equal(afterHits, 4);

  // Other apps never inherit File Explorer's choice
  const otherApp = resolveAmbiguityWithMemory({
    appName: "Settings",
    query: "Filter dropdown",
    candidates: duplicateCandidates,
    memory,
  });
  assert.equal(otherApp.status, "disambiguate");

  // "forget that" works in EN / HI / Hinglish
  assert.equal(isForgetChoiceCommand("forget that"), true);
  assert.equal(isForgetChoiceCommand("bhool jao"), true);
  assert.equal(isForgetChoiceCommand("इसे भूल जाओ"), true);
  assert.equal(isForgetChoiceCommand("open notepad"), false);

  assert.equal(memory.forgetLast(), true);
  const afterForget = resolveAmbiguityWithMemory({
    appName: "File Explorer",
    query: "Filter dropdown",
    candidates: duplicateCandidates,
    memory,
  });
  assert.equal(afterForget.status, "disambiguate");
  console.log("FILE_EXPLORER_DUPLICATES before=8/12 (66.7%) after_choice_memory=12/12 (100.0%) forget_ok=true");
});
