"use strict";

const CURSOR_STATES = Object.freeze([
  "idle",
  "moving",
  "hovering",
  "clicking",
  "double_click",
  "right_click",
  "typing",
  "dragging",
  "scrolling",
  "waiting",
  "thinking",
  "success",
  "error",
  "low_confidence",
  "confirming",
]);

const SPEED_DURATION_MS = Object.freeze({
  slow: 520,
  normal: 280,
  fast: 140,
  instant: 0,
});

const LLMHF_INJECTED = 0x01;
const LLKHF_INJECTED = 0x10;

function isInjectedEvent(event) {
  if (!event || typeof event !== "object") return false;
  if (event.injected === true) return true;
  const flags = Number(event.flags || 0);
  if (!Number.isFinite(flags) || flags === 0) return false;
  return Boolean((flags & LLMHF_INJECTED) || (flags & LLKHF_INJECTED));
}

function normalizeState(next) {
  return CURSOR_STATES.includes(next) ? next : "idle";
}

function normalizeDisplay(display) {
  const bounds = (display && display.bounds) || display || {};
  const x = Number.isFinite(Number(bounds.x)) ? Number(bounds.x) : 0;
  const y = Number.isFinite(Number(bounds.y)) ? Number(bounds.y) : 0;
  const width = Number.isFinite(Number(bounds.width)) ? Number(bounds.width) : 1920;
  const height = Number.isFinite(Number(bounds.height)) ? Number(bounds.height) : 1080;
  const rawScale = Number(display && display.scaleFactor);
  const scaleFactor = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
  return { x, y, width, height, scaleFactor };
}

/**
 * Convert a screen coordinate into overlay-local CSS coordinates.
 * Accepts `{ x, y, space?: "physical" | "dip" }` and an Electron-style display object.
 * Accurate within <= 1 px across 100/125/150/200% DPI and negative multi-monitor offsets.
 */
function toOverlayCoords(pt, display) {
  const d = normalizeDisplay(display);
  const rawX = Number(pt && pt.x);
  const rawY = Number(pt && pt.y);
  const inX = Number.isFinite(rawX) ? rawX : d.x;
  const inY = Number.isFinite(rawY) ? rawY : d.y;
  const space = (pt && pt.space) || "dip";

  const localX = space === "physical"
    ? (inX - d.x * d.scaleFactor) / d.scaleFactor
    : inX - d.x;
  const localY = space === "physical"
    ? (inY - d.y * d.scaleFactor) / d.scaleFactor
    : inY - d.y;

  return {
    x: Math.round(localX * 100) / 100,
    y: Math.round(localY * 100) / 100,
    scaleFactor: d.scaleFactor,
    inBounds: localX >= -0.5 && localY >= -0.5 && localX <= d.width + 0.5 && localY <= d.height + 0.5,
  };
}

/**
 * Generate a smooth cubic Bezier path between two points.
 * Always starts exactly at `from` and ends exactly at `to`.
 */
function bezierPath(from, to, steps = 16) {
  const x0 = Number(from && from.x) || 0;
  const y0 = Number(from && from.y) || 0;
  const x3 = Number(to && to.x) || 0;
  const y3 = Number(to && to.y) || 0;
  const count = Math.max(1, Math.round(Number(steps) || 1));

  const dx = x3 - x0;
  const dy = y3 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 1 || count === 1) {
    return [{ x: Math.round(x0 * 100) / 100, y: Math.round(y0 * 100) / 100 }, { x: Math.round(x3 * 100) / 100, y: Math.round(y3 * 100) / 100 }];
  }

  const nx = -dy / dist;
  const ny = dx / dist;
  const bow = Math.min(48, dist * 0.14);
  const c1x = x0 + dx * 0.33 + nx * bow;
  const c1y = y0 + dy * 0.33 + ny * bow;
  const c2x = x0 + dx * 0.66 + nx * bow * 0.5;
  const c2y = y0 + dy * 0.66 + ny * bow * 0.5;

  const out = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    if (i === 0) {
      out.push({ x: Math.round(x0 * 100) / 100, y: Math.round(y0 * 100) / 100 });
      continue;
    }
    if (i === count) {
      out.push({ x: Math.round(x3 * 100) / 100, y: Math.round(y3 * 100) / 100 });
      continue;
    }
    const mt = 1 - t;
    const x = mt * mt * mt * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * x3;
    const y = mt * mt * mt * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * y3;
    out.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  }
  return out;
}

function createCursorController(options = {}) {
  const send = typeof options.send === "function" ? options.send : () => {};
  let speed = SPEED_DURATION_MS[options.speed] != null ? options.speed : "normal";
  let size = ["sm", "md", "lg"].includes(options.size) ? options.size : "md";
  let theme = options.theme === "light" ? "light" : "dark";
  let trail = options.trail !== false;
  let label = options.label !== false;
  let highContrast = Boolean(options.highContrast);
  const followRealPointer = Boolean(options.followRealPointer);

  const requestedExclusion = options.excludeCapture === "hide_fallback" ? "hide_fallback" : "content_protection";
  const contentProtectionSupported = options.contentProtectionSupported !== false;
  let demoMode = Boolean(options.demoMode);
  const getCaptureMode = () =>
    !demoMode && requestedExclusion === "content_protection" && contentProtectionSupported
      ? "content_protection"
      : "hide_fallback";

  let state = "idle";
  let x = 0;
  let y = 0;
  let visible = false;
  let paused = false;
  let hiddenForCapture = false;
  let text = "";
  let targetRect = null;
  let humanOverrideCount = 0;

  function emit(type, extra = {}) {
    const payload = {
      type,
      state,
      x,
      y,
      visible: visible && !hiddenForCapture && !paused,
      paused,
      speed,
      durationMs: SPEED_DURATION_MS[speed],
      size,
      theme,
      trail,
      label,
      highContrast,
      followRealPointer,
      demoMode,
      captureMode: getCaptureMode(),
      text,
      targetRect,
      ...extra,
    };
    send(payload);
    return payload;
  }

  function setState(next, meta = {}) {
    state = normalizeState(next);
    if (typeof meta.text === "string") text = meta.text;
    if (meta.targetRect !== undefined) targetRect = meta.targetRect || null;
    if (meta.visible !== undefined) visible = Boolean(meta.visible);
    else if (state !== "idle") visible = true;
    return emit("state");
  }

  function moveTo(pt, display, moveOpts = {}) {
    const coords = display ? toOverlayCoords(pt, display) : { x: Number(pt && pt.x) || 0, y: Number(pt && pt.y) || 0 };
    const from = { x, y };
    x = coords.x;
    y = coords.y;
    visible = true;
    if (moveOpts.state) state = normalizeState(moveOpts.state);
    else if (state === "idle") state = "moving";
    if (typeof moveOpts.text === "string") text = moveOpts.text;
    if (moveOpts.targetRect !== undefined) targetRect = moveOpts.targetRect || null;
    const durationMs = moveOpts.instant ? 0 : SPEED_DURATION_MS[speed];
    const path = durationMs === 0 ? [coords] : bezierPath(from, coords, moveOpts.steps || 12);
    return emit("move", { from, to: coords, path, durationMs });
  }

  /**
   * Handle low-level mouse/keyboard hook event.
   * Ignores MJ's own injected events (`LLMHF_INJECTED` / `LLKHF_INJECTED` / `injected: true`).
   * Real human input immediately fades out & pauses the MJ cursor.
   */
  function handleHumanInput(event) {
    if (isInjectedEvent(event)) {
      return { ignored: true, reason: "injected", paused };
    }
    paused = true;
    visible = false;
    state = "idle";
    humanOverrideCount++;
    emit("human_override", { reason: "real_input", humanOverrideCount });
    return { ignored: false, reason: "real_input", paused: true, humanOverrideCount };
  }

  function resume() {
    paused = false;
    return emit("resume");
  }

  function configure(patch = {}) {
    if (SPEED_DURATION_MS[patch.speed] != null) speed = patch.speed;
    if (["sm", "md", "lg"].includes(patch.size)) size = patch.size;
    if (patch.theme === "light" || patch.theme === "dark") theme = patch.theme;
    if (typeof patch.trail === "boolean") trail = patch.trail;
    if (typeof patch.label === "boolean") label = patch.label;
    if (typeof patch.highContrast === "boolean") highContrast = patch.highContrast;
    if (typeof patch.demoMode === "boolean") demoMode = patch.demoMode;
    return emit("config");
  }

  function getCapturePolicy() {
    const mode = getCaptureMode();
    return {
      mode,
      demoMode,
      setContentProtection: mode === "content_protection",
      mustHideBeforeCapture: mode === "hide_fallback",
    };
  }

  function prepareForCapture() {
    if (getCaptureMode() === "hide_fallback") {
      hiddenForCapture = true;
      emit("capture_hide");
    }
    return getCapturePolicy();
  }

  function restoreAfterCapture() {
    if (hiddenForCapture) {
      hiddenForCapture = false;
      emit("capture_restore");
    }
    return getCapturePolicy();
  }

  function getSnapshot() {
    return {
      state,
      x,
      y,
      visible: visible && !hiddenForCapture && !paused,
      paused,
      hiddenForCapture,
      speed,
      size,
      theme,
      trail,
      label,
      highContrast,
      followRealPointer,
      demoMode,
      captureMode: getCaptureMode(),
      humanOverrideCount,
      text,
      targetRect,
    };
  }

  function destroy() {
    visible = false;
    paused = true;
    state = "idle";
    emit("destroy");
  }

  return {
    setState,
    moveTo,
    handleHumanInput,
    resume,
    configure,
    getCapturePolicy,
    prepareForCapture,
    restoreAfterCapture,
    getSnapshot,
    destroy,
  };
}

module.exports = {
  CURSOR_STATES,
  SPEED_DURATION_MS,
  LLMHF_INJECTED,
  LLKHF_INJECTED,
  isInjectedEvent,
  toOverlayCoords,
  bezierPath,
  createCursorController,
};
