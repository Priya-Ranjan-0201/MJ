"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const UI = path.join(__dirname, "..", "app", "ui");
const GLASS_CSS = fs.readFileSync(path.join(UI, "glass.css"), "utf8");
const STYLES_CSS = fs.readFileSync(path.join(UI, "styles.css"), "utf8");
const WIDGETS_JS = fs.readFileSync(path.join(UI, "liquid-widgets.js"), "utf8");

describe("Idle CPU regression guards", () => {
  it("keeps SVG displacement filter url(#mj-liquid-lens) out of backdrop-filter", () => {
    assert.doesNotMatch(GLASS_CSS, /backdrop-filter:[^\n]*url\(#mj-liquid-lens\)/);
  });

  it("defines pause rules for unfocused window, data-anim=off, and data-anim=reduced", () => {
    assert.match(GLASS_CSS, /body\.mj-unfocused/);
    assert.match(GLASS_CSS, /:root\[data-anim="off"\]/);
    assert.match(GLASS_CSS, /:root\[data-anim="reduced"\]/);
    assert.match(GLASS_CSS, /animation-play-state:\s*paused/);
  });

  it("does not run an infinite idle orb breathing animation", () => {
    assert.match(STYLES_CSS, /\.mj-orb\[data-state="idle"\]\s+\.mj-orb-halo\s*\{\s*animation:\s*none;/);
  });

  it("replaces per-second clock interval with minute-aligned updates and exposes animation/battery controls", () => {
    assert.doesNotMatch(WIDGETS_JS, /setInterval\(/);
    assert.match(WIDGETS_JS, /60_000/);
    assert.match(WIDGETS_JS, /window\.mjSetAnimations/);
    assert.match(WIDGETS_JS, /window\.mjSetBatterySaver/);
    assert.match(WIDGETS_JS, /navigator\.getBattery/);
    assert.match(WIDGETS_JS, /Cycle Animations: Full \/ Reduced \/ Off/);
    assert.match(WIDGETS_JS, /Auto-reduce animations on battery power/);
  });

  it("pauses floating orb Canvas 2D rAF loop while orb state is idle", () => {
    const ORB_HUD_JS = fs.readFileSync(path.join(UI, "orb-hud.js"), "utf8");
    assert.match(ORB_HUD_JS, /state !== "idle"/);
    assert.match(ORB_HUD_JS, /if \(state === "idle"\) stopLoop\(\);/);
  });
});
