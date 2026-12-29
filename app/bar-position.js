"use strict";

/**
 * Per-monitor persistent floating-bar / orb placement (Part E).
 *
 * Stores relative coordinates `{ monitorId, relX, relY, width, height, locked, anchor }`
 * inside the target monitor's work area (never absolute global screen coordinates).
 *
 * Only explicit user actions (`setUserPosition`, `setCornerPreset`, `resetPosition`)
 * mutate the saved placement. Temporary clamping, monitor disappearance, sleep/resume,
 * theme/glass changes, DPI/resolution changes, expand/collapse cycles, and wake events
 * never overwrite the saved record.
 */

const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_WIDTH = 56;
const DEFAULT_HEIGHT = 56;
const DEFAULT_MARGIN = 24;
const VALID_ANCHORS = new Set(["top-left", "top-right", "bottom-left", "bottom-right"]);

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function roundPx(value) {
  return Math.round(value * 100) / 100;
}

function normalizeWorkArea(workArea) {
  const wa = workArea || {};
  return {
    x: Number.isFinite(Number(wa.x)) ? Number(wa.x) : 0,
    y: Number.isFinite(Number(wa.y)) ? Number(wa.y) : 0,
    width: Math.max(1, Number.isFinite(Number(wa.width)) ? Number(wa.width) : 1920),
    height: Math.max(1, Number.isFinite(Number(wa.height)) ? Number(wa.height) : 1080),
  };
}

function normalizeDisplay(display) {
  if (!display || typeof display !== "object") return null;
  const monitorId = String(display.id != null ? display.id : display.monitorId || "primary");
  const workArea = normalizeWorkArea(display.workArea || display.bounds || display);
  const rawScale = Number(display.scaleFactor);
  const scaleFactor = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1;
  return {
    id: monitorId,
    workArea,
    scaleFactor,
    primary: Boolean(display.primary),
  };
}

function normalizeDisplays(displays) {
  if (!Array.isArray(displays)) return [];
  return displays.map(normalizeDisplay).filter(Boolean);
}

function findDisplay(displays, monitorId) {
  const list = normalizeDisplays(displays);
  if (!list.length) return null;
  if (monitorId != null) {
    const target = String(monitorId);
    const exact = list.find((d) => d.id === target);
    if (exact) return { display: exact, fallback: false };
  }
  const primary = list.find((d) => d.primary) || list[0];
  return { display: primary, fallback: true };
}

function inferAnchor(relX, relY) {
  const horizontal = relX <= 0.5 ? "left" : "right";
  const vertical = relY <= 0.5 ? "top" : "bottom";
  return `${vertical}-${horizontal}`;
}

function normalizeAnchor(anchor, relX, relY) {
  if (VALID_ANCHORS.has(anchor)) return anchor;
  return inferAnchor(relX, relY);
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  const width = Math.max(1, Number.isFinite(Number(raw.width)) ? Number(raw.width) : DEFAULT_WIDTH);
  const height = Math.max(1, Number.isFinite(Number(raw.height)) ? Number(raw.height) : DEFAULT_HEIGHT);
  const relX = clamp(Number(raw.relX), 0, 1);
  const relY = clamp(Number(raw.relY), 0, 1);
  return {
    monitorId: String(raw.monitorId != null ? raw.monitorId : "primary"),
    relX,
    relY,
    width,
    height,
    locked: Boolean(raw.locked),
    anchor: normalizeAnchor(raw.anchor, relX, relY),
  };
}

function cornerRel(preset, workArea, width, height, margin = DEFAULT_MARGIN) {
  const wa = normalizeWorkArea(workArea);
  const availW = Math.max(1, wa.width - width);
  const availH = Math.max(1, wa.height - height);
  const m = clamp(Number.isFinite(Number(margin)) ? Number(margin) : DEFAULT_MARGIN, 0, Math.min(availW, availH) / 2);

  switch (preset) {
    case "top-left":
      return { relX: m / availW, relY: m / availH, anchor: "top-left" };
    case "top-right":
      return { relX: (availW - m) / availW, relY: m / availH, anchor: "top-right" };
    case "bottom-left":
      return { relX: m / availW, relY: (availH - m) / availH, anchor: "bottom-left" };
    case "bottom-right":
    default:
      return { relX: (availW - m) / availW, relY: (availH - m) / availH, anchor: "bottom-right" };
  }
}

function defaultRecord(display, opts = {}) {
  const d = normalizeDisplay(display) || {
    id: "primary",
    workArea: normalizeWorkArea(null),
    scaleFactor: 1,
  };
  const width = Math.max(1, Number.isFinite(Number(opts.width)) ? Number(opts.width) : DEFAULT_WIDTH);
  const height = Math.max(1, Number.isFinite(Number(opts.height)) ? Number(opts.height) : DEFAULT_HEIGHT);
  const preset = VALID_ANCHORS.has(opts.anchor) ? opts.anchor : "bottom-right";
  const rel = cornerRel(preset, d.workArea, width, height, opts.margin);
  return {
    monitorId: d.id,
    relX: rel.relX,
    relY: rel.relY,
    width,
    height,
    locked: Boolean(opts.locked),
    anchor: rel.anchor,
  };
}

function computeAnchorCoords(record, workArea) {
  const wa = normalizeWorkArea(workArea);
  const availW = Math.max(0, wa.width - record.width);
  const availH = Math.max(0, wa.height - record.height);
  const localX = clamp(record.relX, 0, 1) * availW;
  const localY = clamp(record.relY, 0, 1) * availH;
  const x = roundPx(wa.x + localX);
  const y = roundPx(wa.y + localY);
  return { x, y, width: record.width, height: record.height };
}

function readJsonFile(filePath) {
  if (!filePath) return null;
  try {
    if (!fs.existsSync(filePath)) return null;
    const text = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(text);
    return sanitizeRecord(parsed);
  } catch {
    return null;
  }
}

function writeJsonFileAtomic(filePath, data) {
  if (!filePath) return;
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

/**
 * Create a floating-bar / orb position manager.
 *
 * Options:
 * - `filePath`: optional JSON file for persistence across restarts
 * - `store`: optional `{ get(), set(record) }` adapter (for in-memory or custom storage)
 * - `displays`: optional initial display list (can also be passed to each call)
 * - `defaultWidth`, `defaultHeight`, `defaultAnchor`, `margin`
 */
function createBarPositionManager(options = {}) {
  const filePath = options.filePath || null;
  const store = options.store || null;
  const defaultWidth = Math.max(1, Number(options.defaultWidth) || DEFAULT_WIDTH);
  const defaultHeight = Math.max(1, Number(options.defaultHeight) || DEFAULT_HEIGHT);
  const defaultAnchor = VALID_ANCHORS.has(options.defaultAnchor) ? options.defaultAnchor : "bottom-right";
  const margin = Number.isFinite(Number(options.margin)) ? Number(options.margin) : DEFAULT_MARGIN;

  function loadInitial() {
    if (store && typeof store.get === "function") {
      const rec = sanitizeRecord(store.get());
      if (rec) return rec;
    }
    const fromFile = readJsonFile(filePath);
    if (fromFile) return fromFile;
    if (options.initialPosition) {
      const rec = sanitizeRecord(options.initialPosition);
      if (rec) return rec;
    }
    return null;
  }

  let saved = loadInitial();

  function persist() {
    if (!saved) return;
    const copy = { ...saved };
    if (store && typeof store.set === "function") {
      store.set(copy);
    }
    if (filePath) {
      writeJsonFileAtomic(filePath, copy);
    }
  }

  function ensureSaved(displays) {
    if (saved) return saved;
    const list = normalizeDisplays(displays || options.displays || []);
    const primary = list.find((d) => d.primary) || list[0] || normalizeDisplay({ id: "primary" });
    saved = defaultRecord(primary, { width: defaultWidth, height: defaultHeight, anchor: defaultAnchor, margin });
    return saved;
  }

  function cloneSaved() {
    return saved ? { ...saved } : null;
  }

  /**
   * Resolve the window bounds for the current displays WITHOUT mutating `saved`.
   */
  function resolveBounds(displays) {
    const rec = ensureSaved(displays);
    const list = displays || options.displays || [];
    const found = findDisplay(list, rec.monitorId);
    const display = found ? found.display : normalizeDisplay({ id: "primary" });
    const isFallback = found ? found.fallback : true;
    const bounds = computeAnchorCoords(rec, display.workArea);
    return {
      ...bounds,
      monitorId: display.id,
      savedMonitorId: rec.monitorId,
      isFallbackMonitor: isFallback,
      anchor: rec.anchor,
      locked: rec.locked,
      scaleFactor: display.scaleFactor,
    };
  }

  /**
   * Expand from the collapsed orb to a bar of size `(expandedWidth, expandedHeight)`
   * toward whichever side has room on the current work area, keeping the orb anchor
   * within <= 1 px and NEVER re-centering or mutating `saved`.
   */
  function getExpandedBounds(expandedWidth, expandedHeight, displays) {
    const collapsed = resolveBounds(displays);
    const list = displays || options.displays || [];
    const found = findDisplay(list, collapsed.monitorId);
    const wa = found ? found.display.workArea : normalizeWorkArea(null);

    const w = Math.max(collapsed.width, Math.min(wa.width, Number(expandedWidth) || collapsed.width));
    const h = Math.max(collapsed.height, Math.min(wa.height, Number(expandedHeight) || collapsed.height));

    const roomRight = wa.x + wa.width - (collapsed.x + collapsed.width);
    const roomLeft = collapsed.x - wa.x;
    const expandRight = roomRight >= w - collapsed.width || roomRight >= roomLeft;

    const roomDown = wa.y + wa.height - (collapsed.y + collapsed.height);
    const roomUp = collapsed.y - wa.y;
    const expandDown = roomDown >= h - collapsed.height || roomDown >= roomUp;

    const rawX = expandRight ? collapsed.x : collapsed.x + collapsed.width - w;
    const rawY = expandDown ? collapsed.y : collapsed.y + collapsed.height - h;

    const x = roundPx(clamp(rawX, wa.x, wa.x + wa.width - w));
    const y = roundPx(clamp(rawY, wa.y, wa.y + wa.height - h));

    // Record exact orb anchor edge position inside the expanded bar so callers can verify <= 1 px drift.
    const anchorX = roundPx(expandRight ? x : x + w - collapsed.width);
    const anchorY = roundPx(expandDown ? y : y + h - collapsed.height);

    return {
      x,
      y,
      width: w,
      height: h,
      directionX: expandRight ? "right" : "left",
      directionY: expandDown ? "down" : "up",
      anchorX,
      anchorY,
      orbOriginX: collapsed.x,
      orbOriginY: collapsed.y,
      monitorId: collapsed.monitorId,
      isFallbackMonitor: collapsed.isFallbackMonitor,
    };
  }

  /**
   * Explicitly update the saved position after a user drag/drop.
   * Refuses mutation if `locked === true` unless `force: true` is passed.
   */
  function setUserPosition(bounds, displays, opts = {}) {
    const rec = ensureSaved(displays);
    if (rec.locked && !opts.force) {
      return { updated: false, reason: "locked", position: cloneSaved() };
    }
    const list = normalizeDisplays(displays || options.displays || []);
    const bx = Number(bounds && bounds.x);
    const by = Number(bounds && bounds.y);
    const width = Math.max(1, Number.isFinite(Number(bounds && bounds.width)) ? Number(bounds.width) : rec.width);
    const height = Math.max(1, Number.isFinite(Number(bounds && bounds.height)) ? Number(bounds.height) : rec.height);

    // Choose monitor containing the center point (or nearest fallback).
    const cx = (Number.isFinite(bx) ? bx : 0) + width / 2;
    const cy = (Number.isFinite(by) ? by : 0) + height / 2;
    let target = list.find(
      (d) => cx >= d.workArea.x && cx <= d.workArea.x + d.workArea.width && cy >= d.workArea.y && cy <= d.workArea.y + d.workArea.height,
    );
    if (!target) {
      const found = findDisplay(list, opts.monitorId || rec.monitorId);
      target = found ? found.display : normalizeDisplay({ id: "primary" });
    }

    const wa = target.workArea;
    const availW = Math.max(1, wa.width - width);
    const availH = Math.max(1, wa.height - height);
    const clampedX = clamp(Number.isFinite(bx) ? bx : wa.x, wa.x, wa.x + wa.width - width);
    const clampedY = clamp(Number.isFinite(by) ? by : wa.y, wa.y, wa.y + wa.height - height);

    const relX = clamp((clampedX - wa.x) / availW, 0, 1);
    const relY = clamp((clampedY - wa.y) / availH, 0, 1);

    saved = {
      monitorId: target.id,
      relX,
      relY,
      width,
      height,
      locked: rec.locked,
      anchor: VALID_ANCHORS.has(opts.anchor) ? opts.anchor : inferAnchor(relX, relY),
    };
    persist();
    return { updated: true, position: cloneSaved(), bounds: resolveBounds(list) };
  }

  /**
   * Explicitly snap the floating bar to a named corner preset on the target monitor.
   */
  function setCornerPreset(preset, monitorId, displays, opts = {}) {
    const rec = ensureSaved(displays);
    if (rec.locked && !opts.force) {
      return { updated: false, reason: "locked", position: cloneSaved() };
    }
    const list = normalizeDisplays(displays || options.displays || []);
    const found = findDisplay(list, monitorId || rec.monitorId);
    const target = found ? found.display : normalizeDisplay({ id: "primary" });
    const width = Math.max(1, Number.isFinite(Number(opts.width)) ? Number(opts.width) : rec.width);
    const height = Math.max(1, Number.isFinite(Number(opts.height)) ? Number(opts.height) : rec.height);
    const rel = cornerRel(preset, target.workArea, width, height, opts.margin != null ? opts.margin : margin);

    saved = {
      monitorId: target.id,
      relX: rel.relX,
      relY: rel.relY,
      width,
      height,
      locked: rec.locked,
      anchor: rel.anchor,
    };
    persist();
    return { updated: true, position: cloneSaved(), bounds: resolveBounds(list) };
  }

  /**
   * Explicitly reset position to the default corner preset (always succeeds, unlocks if requested).
   */
  function resetPosition(displays, opts = {}) {
    const list = normalizeDisplays(displays || options.displays || []);
    const primary = list.find((d) => d.primary) || list[0] || normalizeDisplay({ id: "primary" });
    const keepLocked = opts.unlock === false && saved ? saved.locked : false;
    saved = defaultRecord(primary, {
      width: defaultWidth,
      height: defaultHeight,
      anchor: opts.anchor || defaultAnchor,
      margin: opts.margin != null ? opts.margin : margin,
      locked: keepLocked,
    });
    persist();
    return { updated: true, position: cloneSaved(), bounds: resolveBounds(list) };
  }

  function setLocked(locked) {
    const rec = ensureSaved(options.displays || []);
    saved = { ...rec, locked: Boolean(locked) };
    persist();
    return cloneSaved();
  }

  function getSavedPosition() {
    return cloneSaved();
  }

  // Non-mutating lifecycle hooks so callers can route events explicitly without drifting placement.
  function onWake(displays) {
    return resolveBounds(displays);
  }

  function onThemeOrGlassChange(displays) {
    return resolveBounds(displays);
  }

  function onSleepResume(displays) {
    return resolveBounds(displays);
  }

  return {
    getSavedPosition,
    resolveBounds,
    getExpandedBounds,
    setUserPosition,
    setCornerPreset,
    resetPosition,
    setLocked,
    onWake,
    onThemeOrGlassChange,
    onSleepResume,
  };
}

module.exports = {
  createBarPositionManager,
  DEFAULT_WIDTH,
  DEFAULT_HEIGHT,
  DEFAULT_MARGIN,
  VALID_ANCHORS,
};
