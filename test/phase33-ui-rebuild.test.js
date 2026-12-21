"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

test("Phase 33: app/mj.js loads new frameless ui/index.html with hardened flags", () => {
  const mj = read("app/mj.js");
  assert.match(mj, /loadFile\(path\.join\(__dirname,\s*"ui",\s*"index\.html"\)\)/);
  assert.doesNotMatch(mj, /loadFile\(path\.join\(__dirname,\s*"mj\.html"\)\)/);
  assert.match(mj, /frame:\s*false/);
  assert.match(mj, /sandbox:\s*true/);
  assert.match(mj, /contextIsolation:\s*true/);
  assert.match(mj, /nodeIntegration:\s*false/);
  assert.equal(fs.existsSync(path.join(ROOT, "app", "mj.html")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "app", "mj.css")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "app", "mj-view.js")), false);
});

test("Phase 33: every app/ui/*.html has strict CSP and zero remote URLs", () => {
  for (const rel of ["app/ui/index.html", "app/ui/orb.html"]) {
    const html = read(rel);
    const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i.exec(html);
    assert.ok(csp, `${rel} missing CSP meta tag`);
    assert.match(csp[1], /default-src 'self'/);
    assert.doesNotMatch(csp[1], /unsafe-eval/i);
    assert.doesNotMatch(html, /https?:\/\//i, `${rel} must not load remote URLs`);
  }
  const tokens = read("app/ui/tokens.css");
  assert.doesNotMatch(tokens, /https?:\/\//i, "tokens.css must not import remote fonts");
});

test("Phase 33: all 15 UI primitives, 7 screens, 6 orb states, Ctrl+K, i18n EN/HI, and 5-step onboarding exist", () => {
  const comp = read("app/ui/components.js");
  for (const name of [
    "Button",
    "Toggle",
    "Segmented",
    "Sheet",
    "Card",
    "SidebarItem",
    "Toast",
    "Dialog",
    "Tooltip",
    "Waveform",
    "Orb",
    "Stepper",
    "Skeleton",
    "Kbd",
    "Badge",
  ]) {
    assert.match(comp, new RegExp(`\\b${name}\\b`), `missing component ${name}`);
  }

  const appJs = read("app/ui/app.js");
  for (const fn of ["viewHome", "viewVoice", "viewTasks", "viewConnections", "viewHistory", "viewDebug", "viewSettings"]) {
    assert.match(appJs, new RegExp(`function ${fn}\\(`), `missing view ${fn}`);
  }
  for (const hook of ["setTab", "setTheme", "setLanguage", "openPalette", "closePalette", "showOnboarding", "setOnboardingStep", "setOrbState"]) {
    assert.match(appJs, new RegExp(`\\b${hook}\\b`), `missing __mjUI hook ${hook}`);
  }

  const orbJs = read("app/ui/orb.js");
  for (const st of ["idle", "listening", "thinking", "acting", "confirming", "error"]) {
    assert.match(orbJs, new RegExp(`"${st}"`), `missing orb state ${st}`);
  }

  const enWin = {};
  new Function("window", read("app/ui/i18n-en.js"))(enWin);
  new Function("window", read("app/ui/i18n-hi.js"))(enWin);
  const enKeys = Object.keys(enWin.MJI18N?.en || {}).sort();
  const hiKeys = Object.keys(enWin.MJI18N?.hi || {}).sort();
  assert.ok(enKeys.length >= 25, "expected rich EN i18n dictionary");
  assert.deepEqual(hiKeys, enKeys, "EN and HI i18n dictionaries must have identical keys");

  // Phase C UI parity checks: halt recovery (C5), speed/mouse (C6), usage transparency (C9).
  assert.match(appJs, /pausedAfterStop/);
  assert.match(appJs, /continue, undo, or cancel\?/i);
  assert.match(appJs, /Speed mode/);
  assert.match(appJs, /Mouse speed/);
  assert.match(appJs, /getUsageSummary/);
  assert.match(appJs, /Session usage/);
});
