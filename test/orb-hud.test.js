"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
const EXPECTED_CSP =
  "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'";
const EXPECTED_STATES = [
  "idle",
  "wake",
  "listening",
  "thinking",
  "tool",
  "speaking",
  "confirming",
  "done",
  "error",
];

function createMockCanvas() {
  const ops = [];
  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    clearRect(...args) {
      ops.push(["clearRect", ...args]);
    },
    beginPath() {
      ops.push(["beginPath"]);
    },
    arc(...args) {
      ops.push(["arc", ...args]);
    },
    moveTo(...args) {
      ops.push(["moveTo", ...args]);
    },
    lineTo(...args) {
      ops.push(["lineTo", ...args]);
    },
    fill() {
      ops.push(["fill", String(this.fillStyle)]);
    },
    stroke() {
      ops.push(["stroke", String(this.strokeStyle)]);
    },
    save() {
      ops.push(["save"]);
    },
    restore() {
      ops.push(["restore"]);
    },
    createRadialGradient() {
      const stops = [];
      return {
        addColorStop(offset, color) {
          stops.push([offset, color]);
        },
        toString() {
          return `grad(${stops.map((s) => s[1]).join(",")})`;
        },
      };
    },
  };
  return {
    width: 180,
    height: 180,
    style: {},
    ops,
    getContext(kind) {
      assert.equal(kind, "2d");
      return ctx;
    },
    resetOps() {
      ops.length = 0;
    },
  };
}

function createFakeEnv({ reducedMotion = false, hidden = false } = {}) {
  const listeners = new Map();
  let nextRafId = 1;
  const scheduled = new Map();
  const cancelled = [];

  const doc = {
    hidden,
    readyState: "complete",
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    getElementById() {
      return null;
    },
    emit(type, ev = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
  };

  const win = {
    devicePixelRatio: 1,
    matchMedia() {
      return {
        matches: reducedMotion,
        addEventListener() {},
        removeEventListener() {},
      };
    },
    requestAnimationFrame(fn) {
      const id = nextRafId++;
      scheduled.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) {
      cancelled.push(id);
      scheduled.delete(id);
    },
  };

  return { doc, win, scheduled, cancelled };
}

test("orb-hud exposes MJOrbHUD with all 9 required states", () => {
  const { createParticleOrb, ORB_STATES } = require(path.join(ROOT, "app", "ui", "orb-hud.js"));
  assert.equal(typeof createParticleOrb, "function");
  assert.deepEqual([...ORB_STATES], EXPECTED_STATES);

  const code = fs.readFileSync(path.join(ROOT, "app", "ui", "orb-hud.js"), "utf8");
  const sandbox = {
    window: {},
    globalThis: {},
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    Set,
    Date,
    parseInt,
    isFinite,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  assert.equal(typeof sandbox.window.MJOrbHUD?.createParticleOrb, "function");
  assert.deepEqual([...sandbox.window.MJOrbHUD.ORB_STATES], EXPECTED_STATES);
});

test("all 9 states render distinct canvas signatures", () => {
  const { createParticleOrb } = require(path.join(ROOT, "app", "ui", "orb-hud.js"));
  const signatures = new Map();

  for (const st of EXPECTED_STATES) {
    const canvas = createMockCanvas();
    const { doc, win } = createFakeEnv({ reducedMotion: false });
    const orb = createParticleOrb(canvas, {
      window: win,
      document: doc,
      requestAnimationFrame: win.requestAnimationFrame,
      cancelAnimationFrame: win.cancelAnimationFrame,
      size: 180,
      state: st,
      level: 0.8,
      ttsLevel: 0.75,
      complexity: 0.7,
    });
    canvas.resetOps();
    orb.renderFrame(1400);
    const sig = JSON.stringify(canvas.ops.map((op) => op[0] === "arc" ? ["arc", Math.round(op[3])] : op[0] === "stroke" || op[0] === "fill" ? [op[0], op[1].slice(0, 24)] : [op[0]]));
    signatures.set(st, sig);
    orb.destroy();
  }

  const unique = new Set(signatures.values());
  assert.equal(unique.size, EXPECTED_STATES.length, "Every state should produce a distinct visual draw sequence");
});

test("listening, thinking, and speaking react to level, complexity, and ttsLevel", () => {
  const { createParticleOrb } = require(path.join(ROOT, "app", "ui", "orb-hud.js"));
  const { doc, win } = createFakeEnv({ reducedMotion: false });

  const c1 = createMockCanvas();
  const listen = createParticleOrb(c1, { window: win, document: doc, state: "listening", level: 0.05 });
  c1.resetOps();
  listen.renderFrame(1000);
  const lowArcs = c1.ops.filter((op) => op[0] === "arc").map((op) => op[3]);
  listen.setLevel(0.95);
  c1.resetOps();
  listen.renderFrame(1000);
  const highArcs = c1.ops.filter((op) => op[0] === "arc").map((op) => op[3]);
  assert.notDeepEqual(lowArcs, highArcs, "listening should react to mic level");
  listen.destroy();

  const c2 = createMockCanvas();
  const think = createParticleOrb(c2, { window: win, document: doc, state: "thinking", complexity: 0.1 });
  c2.resetOps();
  think.renderFrame(1000);
  const looseArc = c2.ops.filter((op) => op[0] === "arc")[2]?.[3];
  think.setComplexity(0.95);
  c2.resetOps();
  think.renderFrame(1000);
  const tightArc = c2.ops.filter((op) => op[0] === "arc")[2]?.[3];
  assert.ok(tightArc < looseArc, "thinking orbit should tighten as complexity increases");
  think.destroy();

  const c3 = createMockCanvas();
  const speak = createParticleOrb(c3, { window: win, document: doc, state: "speaking", ttsLevel: 0.1 });
  c3.resetOps();
  speak.renderFrame(1000);
  const quietArcs = c3.ops.filter((op) => op[0] === "arc").map((op) => op[3]);
  speak.setTtsLevel(0.95);
  c3.resetOps();
  speak.renderFrame(1000);
  const loudArcs = c3.ops.filter((op) => op[0] === "arc").map((op) => op[3]);
  assert.notDeepEqual(quietArcs, loudArcs, "speaking should pulse with ttsLevel");
  speak.destroy();
});

test("prefers-reduced-motion draws static state ring and schedules zero rAF loops", () => {
  const { createParticleOrb } = require(path.join(ROOT, "app", "ui", "orb-hud.js"));
  const canvas = createMockCanvas();
  const { doc, win, scheduled } = createFakeEnv({ reducedMotion: true });

  const orb = createParticleOrb(canvas, { window: win, document: doc, state: "done" });
  assert.equal(orb.isReducedMotion(), true);
  assert.equal(scheduled.size, 0, "No requestAnimationFrame loop should run under reduced motion");
  assert.ok(canvas.ops.some((op) => op[0] === "stroke"), "Static crisp state ring should still be drawn");
  orb.destroy();
});

test("pause() and document.hidden pause requestAnimationFrame immediately", () => {
  const { createParticleOrb } = require(path.join(ROOT, "app", "ui", "orb-hud.js"));
  const canvas = createMockCanvas();
  const { doc, win, scheduled, cancelled } = createFakeEnv({ reducedMotion: false, hidden: false });

  const orb = createParticleOrb(canvas, { window: win, document: doc, state: "idle" });
  assert.equal(scheduled.size, 0, "Idle orb must not spin requestAnimationFrame while waiting");
  orb.setState("listening");
  assert.equal(scheduled.size, 1, "Animation should start when active, visible, and motion allowed");

  orb.pause();
  assert.equal(orb.isPaused(), true);
  assert.equal(scheduled.size, 0);
  assert.ok(cancelled.length >= 1);

  orb.resume();
  assert.equal(orb.isPaused(), false);
  assert.equal(scheduled.size, 1);

  doc.hidden = true;
  doc.emit("visibilitychange");
  assert.equal(orb.isPaused(), true);
  assert.equal(scheduled.size, 0);

  doc.hidden = false;
  doc.emit("visibilitychange");
  assert.equal(orb.isPaused(), false);
  assert.equal(scheduled.size, 1);

  orb.destroy();
  assert.equal(scheduled.size, 0);
});

test("orb.html and orb-demo.html enforce strict CSP, zero remote URLs, and zero forbidden names", () => {
  const files = [
    "app/ui/orb-hud.js",
    "app/ui/orb-demo.html",
    "app/ui/orb.html",
    "app/ui/orb.js",
  ];
  const forbidden = [/https?:\/\//i, /\bultron\b/i, /\bjarvis\b/i, new RegExp(["Ji", "wa"].join(""), "i")];

  for (const rel of files) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(content), false, `Forbidden pattern ${re} found in ${rel}`);
    }
  }

  for (const htmlRel of ["app/ui/orb.html", "app/ui/orb-demo.html"]) {
    const html = fs.readFileSync(path.join(ROOT, htmlRel), "utf8");
    assert.ok(html.includes(EXPECTED_CSP), `${htmlRel} must declare strict CSP`);
    assert.equal(/<script(?![^>]*\bsrc=)/i.test(html), false, `${htmlRel} must not contain inline scripts under strict CSP`);
  }

  const orbJs = fs.readFileSync(path.join(ROOT, "app", "ui", "orb.js"), "utf8");
  for (const fn of ["setState", "setExpanded", "setLevel", "getState"]) {
    assert.ok(orbJs.includes(fn), `app/ui/orb.js must expose ${fn} on window.__mjOrb`);
  }
});
