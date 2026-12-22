"use strict";

/**
 * 3-tier click grounding (UIA -> OCR -> Set-of-Marks vision fallback),
 * per-monitor DPI & multi-monitor offset conversion, disambiguation prompts,
 * post-click verification with bounded retries, and Unicode-safe actions.
 */

const { findElementById, hashFrame, rectCenter } = require("./screen-state");

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_DISAMBIGUATE_MARGIN = 0.08;
const DEFAULT_LOW_CONFIDENCE = 0.65;

const ROLE_SYNONYMS = {
  button: ["button", "btn", "pushbutton"],
  link: ["link", "hyperlink", "anchor"],
  input: ["input", "textbox", "edit", "field", "searchbox"],
  checkbox: ["checkbox", "check"],
  tab: ["tab", "tabitem"],
  menu: ["menu", "menuitem"],
};

function cleanQuery(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRoleHint(query) {
  const tokens = cleanQuery(query).split(" ").filter(Boolean);
  let roleHint = "";
  const remaining = [];
  for (const tok of tokens) {
    const found = Object.entries(ROLE_SYNONYMS).find(([, syns]) =>
      syns.includes(tok),
    );
    if (found && !roleHint && tokens.length > 1) roleHint = found[0];
    else if (tok !== "the" && tok !== "click" && tok !== "on") remaining.push(tok);
  }
  return { roleHint, text: remaining.join(" ").trim() };
}

function normalizeMonitor(monitor = {}) {
  const scaleFactor =
    Number.isFinite(monitor.scaleFactor) && monitor.scaleFactor > 0
      ? monitor.scaleFactor
      : Number.isFinite(monitor.dpi) && monitor.dpi > 0
        ? monitor.dpi / 96
        : 1;
  const bounds = monitor.bounds || {};
  const originX = Number.isFinite(monitor.originX)
    ? monitor.originX
    : Number.isFinite(bounds.x)
      ? bounds.x
      : 0;
  const originY = Number.isFinite(monitor.originY)
    ? monitor.originY
    : Number.isFinite(bounds.y)
      ? bounds.y
      : 0;
  const width = Number.isFinite(monitor.width)
    ? monitor.width
    : Number.isFinite(bounds.width)
      ? bounds.width
      : 1920;
  const height = Number.isFinite(monitor.height)
    ? monitor.height
    : Number.isFinite(bounds.height)
      ? bounds.height
      : 1080;
  return {
    id: monitor.id ?? "primary",
    primary: Boolean(monitor.primary),
    originX,
    originY,
    width,
    height,
    scaleFactor,
    physicalWidth: Number.isFinite(monitor.physicalWidth)
      ? monitor.physicalWidth
      : Math.round(width * scaleFactor),
    physicalHeight: Number.isFinite(monitor.physicalHeight)
      ? monitor.physicalHeight
      : Math.round(height * scaleFactor),
  };
}

/**
 * Convert monitor-local logical coordinates (DIP) to virtual-desktop physical pixels.
 */
function logicalToPhysical(point, monitor = {}) {
  const m = normalizeMonitor(monitor);
  const localX = Number(point?.x) || 0;
  const localY = Number(point?.y) || 0;
  return {
    x: Math.round(m.originX + localX * m.scaleFactor),
    y: Math.round(m.originY + localY * m.scaleFactor),
    monitorId: m.id,
    scaleFactor: m.scaleFactor,
  };
}

/**
 * Convert virtual-desktop physical pixels to monitor-local logical coordinates (DIP).
 */
function physicalToLogical(point, monitor = {}) {
  const m = normalizeMonitor(monitor);
  const px = Number(point?.x) || 0;
  const py = Number(point?.y) || 0;
  return {
    x: Math.round((px - m.originX) / m.scaleFactor),
    y: Math.round((py - m.originY) / m.scaleFactor),
    monitorId: m.id,
    scaleFactor: m.scaleFactor,
  };
}

/**
 * Convert normalized 0..1000 coordinates to virtual-desktop physical pixels.
 */
function normalizedToScreen(normPoint, monitor = {}) {
  const m = normalizeMonitor(monitor);
  const nx = Math.max(0, Math.min(1000, Number(normPoint?.x) || 0));
  const ny = Math.max(0, Math.min(1000, Number(normPoint?.y) || 0));
  return {
    x: Math.round(m.originX + (nx / 1000) * m.width * m.scaleFactor),
    y: Math.round(m.originY + (ny / 1000) * m.height * m.scaleFactor),
    monitorId: m.id,
    scaleFactor: m.scaleFactor,
  };
}

/**
 * Convert virtual-desktop physical pixels back to normalized 0..1000 coordinates.
 */
function screenToNormalized(screenPoint, monitor = {}) {
  const m = normalizeMonitor(monitor);
  const physW = m.width * m.scaleFactor;
  const physH = m.height * m.scaleFactor;
  const nx = physW > 0 ? ((Number(screenPoint.x) - m.originX) / physW) * 1000 : 0;
  const ny = physH > 0 ? ((Number(screenPoint.y) - m.originY) / physH) * 1000 : 0;
  return {
    x: Math.round(Math.max(0, Math.min(1000, nx))),
    y: Math.round(Math.max(0, Math.min(1000, ny))),
    monitorId: m.id,
  };
}

function resolveMonitor(monitorOrId, monitors = []) {
  if (monitorOrId && typeof monitorOrId === "object") {
    return normalizeMonitor(monitorOrId);
  }
  if (Array.isArray(monitors) && monitors.length > 0) {
    if (monitorOrId !== undefined && monitorOrId !== null) {
      const hit = monitors.find((m) => m.id === monitorOrId);
      if (hit) return normalizeMonitor(hit);
    }
    const primary = monitors.find((m) => m.primary) || monitors[0];
    return normalizeMonitor(primary);
  }
  return normalizeMonitor({});
}

function scoreElementTextMatch(candidateText, queryText) {
  const c = cleanQuery(candidateText);
  const q = cleanQuery(queryText);
  if (!c || !q) return 0;
  if (c === q) return 1.0;
  const cTokens = c.split(" ");
  const qTokens = q.split(" ");
  if (qTokens.every((t) => cTokens.includes(t))) {
    return 0.88 - Math.min(0.15, (cTokens.length - qTokens.length) * 0.03);
  }
  if (c.includes(q)) return 0.78;
  const overlap = qTokens.filter((t) => cTokens.includes(t)).length;
  if (overlap > 0) return 0.45 + 0.3 * (overlap / qTokens.length);
  return 0;
}

function candidateDescription(el, viewport) {
  const parts = [];
  if (el.color) parts.push(el.color);
  parts.push(el.name || el.ocrText || el.role);
  if (!el.color && viewport) {
    const cx = el.center ? el.center.x : rectCenter(el.rect).x;
    const cy = el.center ? el.center.y : rectCenter(el.rect).y;
    const side = cx < viewport.width / 2 ? "left" : "right";
    const band = cy < viewport.height / 2 ? "top" : "bottom";
    parts.push(`(${band}-${side})`);
  }
  return `the ${parts.join(" ")}`.trim();
}

function buildDisambiguationPrompt(candidates, viewport) {
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return "Which item did you want me to click?";
  }
  const labels = candidates
    .slice(0, 3)
    .map((c) => candidateDescription(c.element || c, viewport));
  if (labels.length === 1) {
    return `Did you mean ${labels[0]}?`;
  }
  if (labels.length === 2) {
    return `Did you mean ${labels[0]} or ${labels[1]}?`;
  }
  return `Did you mean ${labels[0]}, ${labels[1]}, or ${labels[2]}?`;
}

function rankTier1Uia(query, elements, automationId) {
  const { roleHint, text } = parseRoleHint(query);
  const scored = [];
  for (const el of elements) {
    if (el.source !== "uia" || !el.visible || el.hidden || el.offscreen) continue;
    if (automationId && el.automationId === automationId) {
      scored.push({
        element: el,
        tier: "uia",
        score: 1.0,
        confidence: el.enabled ? 0.99 : 0.75,
        reason: `automationId:${automationId}`,
      });
      continue;
    }
    const textScore = scoreElementTextMatch(el.name || el.value, text || query);
    if (textScore <= 0) continue;
    const roleBoost = roleHint && el.role.includes(roleHint) ? 0.08 : 0;
    const enabledFactor = el.enabled ? 1 : 0.85;
    const finalScore = Math.min(1, (textScore + roleBoost) * enabledFactor);
    scored.push({
      element: el,
      tier: "uia",
      score: finalScore,
      confidence: Math.min(0.98, finalScore),
      reason: `uia:${el.role}`,
    });
  }
  return scored.sort((a, b) => b.score - a.score);
}

function rankTier2Ocr(query, elements) {
  const { text } = parseRoleHint(query);
  const scored = [];
  for (const el of elements) {
    if (!el.visible || el.hidden || el.offscreen) continue;
    const label = el.source === "ocr" ? el.name : el.ocrText;
    if (!label) continue;
    const textScore = scoreElementTextMatch(label, text || query);
    if (textScore <= 0) continue;
    const conf = typeof el.confidence === "number" ? el.confidence : 0.75;
    const finalScore = textScore * (0.65 + 0.35 * conf);
    scored.push({
      element: el,
      tier: "ocr",
      score: finalScore,
      confidence: Math.min(0.95, finalScore),
      reason: `ocr:${conf.toFixed(2)}`,
    });
  }
  return scored.sort((a, b) => b.score - a.score);
}

function buildSetOfMarks(screenState) {
  return (screenState?.elements || [])
    .filter((el) => el.visible && !el.hidden && !el.offscreen)
    .map((el) => ({
      id: el.id,
      num: el.num,
      role: el.role,
      name: el.name || el.ocrText || "",
      rect: el.rect,
      center: el.center || rectCenter(el.rect),
    }));
}

function toTargetResult(candidate, monitor) {
  const el = candidate.element;
  const localCenter = el.center || rectCenter(el.rect);
  const screenPoint = logicalToPhysical(localCenter, monitor);
  return {
    status: "matched",
    tier: candidate.tier,
    confidence: Number(candidate.confidence.toFixed(3)),
    score: Number(candidate.score.toFixed(3)),
    element: el,
    elementId: el.id,
    point: screenPoint,
    localPoint: localCenter,
    reason: candidate.reason,
  };
}

/**
 * Resolve a target using strict 3-tier order: UIA -> OCR -> Vision Set-of-Marks.
 */
async function groundTarget(query, screenState, options = {}) {
  const elements = screenState?.elements || [];
  const monitor = resolveMonitor(options.monitor, screenState?.monitors);
  const minConfidence = options.minConfidence ?? DEFAULT_LOW_CONFIDENCE;
  const margin = options.disambiguateMargin ?? DEFAULT_DISAMBIGUATE_MARGIN;
  const forceTier = options.forceTier || null;
  const skipTiers = new Set(options.skipTiers || []);

  // Direct numbered element lookup ("#3").
  if (typeof query === "string" && /^#\d+$/.test(query.trim())) {
    const el = findElementById(screenState, query.trim());
    if (el && el.visible) {
      return toTargetResult(
        { element: el, tier: "id", score: 1, confidence: 1, reason: `id:${el.id}` },
        monitor,
      );
    }
  }

  const checkTierCandidates = (candidates, tierName) => {
    if (!candidates.length) return null;
    const top = candidates[0];
    const close = candidates.filter((c) => top.score - c.score <= margin && c.score >= 0.65);
    if (close.length > 1) {
      return {
        status: "disambiguate",
        tier: tierName,
        confidence: Number(top.confidence.toFixed(3)),
        candidates: close.map((c) => toTargetResult(c, monitor)),
        prompt: buildDisambiguationPrompt(close, screenState?.viewport),
      };
    }
    if (top.confidence < minConfidence) {
      return {
        status: "low_confidence",
        tier: tierName,
        confidence: Number(top.confidence.toFixed(3)),
        candidates: candidates.slice(0, 3).map((c) => toTargetResult(c, monitor)),
        prompt: buildDisambiguationPrompt(candidates.slice(0, 2), screenState?.viewport),
      };
    }
    return toTargetResult(top, monitor);
  };

  // Tier 1: UIA tree match.
  if (!skipTiers.has("uia") && (!forceTier || forceTier === "uia")) {
    const uiaMatches = rankTier1Uia(query, elements, options.automationId);
    const decision = checkTierCandidates(uiaMatches, "uia");
    if (decision) return decision;
  }

  // Tier 2: OCR text match.
  if (!skipTiers.has("ocr") && (!forceTier || forceTier === "ocr")) {
    const ocrMatches = rankTier2Ocr(query, elements);
    const decision = checkTierCandidates(ocrMatches, "ocr");
    if (decision) return decision;
  }

  // Tier 3: Numbered Set-of-Marks vision fallback.
  if (
    !skipTiers.has("som") &&
    (!forceTier || forceTier === "som") &&
    typeof options.visionFallback === "function"
  ) {
    const marks = buildSetOfMarks(screenState);
    const pick = await options.visionFallback({ query, marks, screenState });
    if (pick) {
      const ref = pick.id || pick.elementId || pick.markId;
      const el = findElementById(screenState, ref);
      if (el) {
        const conf =
          typeof pick.confidence === "number" ? pick.confidence : 0.72;
        if (conf < minConfidence) {
          return {
            status: "low_confidence",
            tier: "som",
            confidence: conf,
            candidates: [
              toTargetResult(
                { element: el, tier: "som", score: conf, confidence: conf, reason: "som" },
                monitor,
              ),
            ],
            prompt: `Did you mean ${candidateDescription(el, screenState?.viewport)}?`,
          };
        }
        return toTargetResult(
          { element: el, tier: "som", score: conf, confidence: conf, reason: "som" },
          monitor,
        );
      }
    }
  }

  return {
    status: "not_found",
    tier: null,
    confidence: 0,
    candidates: [],
    prompt: `I could not find "${query}" on screen. Which element should I click?`,
  };
}

function needsClipboardPaste(text) {
  const s = String(text ?? "");
  return /[^\x20-\x7E]/.test(s) || s.includes("\n") || s.length > 160;
}

/**
 * Type ASCII cleanly or use clipboard paste for Unicode / Devanagari / emoji / multiline text.
 */
async function typeTextOrPaste(text, adapter = {}) {
  const value = String(text ?? "");
  if (needsClipboardPaste(value) && typeof adapter.paste === "function") {
    await adapter.paste(value);
    return { method: "clipboard_paste", length: value.length };
  }
  if (typeof adapter.type === "function") {
    await adapter.type(value);
    return { method: "type", length: value.length };
  }
  throw new Error("No input adapter available for typing or pasting.");
}

const SUPPORTED_ACTIONS = new Set([
  "click",
  "double_click",
  "right_click",
  "hover",
  "drag",
  "scroll",
  "type",
  "paste_unicode",
]);

async function executePointerAction(action, params = {}, adapter = {}) {
  if (!SUPPORTED_ACTIONS.has(action)) {
    throw new Error(`Unsupported pointer action: ${action}`);
  }
  if (action === "type" || action === "paste_unicode") {
    return typeTextOrPaste(params.text ?? "", adapter);
  }
  if (typeof adapter[action] === "function") {
    return adapter[action](params);
  }
  if (typeof adapter.dispatch === "function") {
    return adapter.dispatch({ action, ...params });
  }
  throw new Error(`Action adapter missing handler for "${action}"`);
}

/**
 * Ground, perform action, verify screen change, and retry with alternate tier if unchanged.
 */
async function executeWithVerification(options = {}) {
  const {
    query,
    action = "click",
    actionParams = {},
    screenState,
    captureState,
    performAction,
    verify,
    visionFallback,
    monitor,
    maxRetries = DEFAULT_MAX_RETRIES,
    strategies = ["uia", "ocr", "som"],
  } = options;

  const attempts = [];
  let currentState = screenState;

  for (let i = 0; i <= maxRetries && i < strategies.length; i++) {
    const tier = strategies[i];
    const grounded = await groundTarget(query, currentState, {
      forceTier: tier,
      visionFallback,
      monitor,
    });

    if (grounded.status !== "matched") {
      attempts.push({ attempt: i + 1, tier, status: grounded.status });
      if (grounded.status === "disambiguate") {
        return { verified: false, status: "disambiguate", result: grounded, attempts };
      }
      continue;
    }

    const beforeHash = currentState?.hash || (currentState?.frame ? hashFrame(currentState.frame) : "");
    await performAction({
      action,
      point: grounded.point,
      element: grounded.element,
      ...actionParams,
    });

    const afterState =
      typeof captureState === "function" ? await captureState() : currentState;
    const afterHash = afterState?.hash || (afterState?.frame ? hashFrame(afterState.frame) : "");
    const verified =
      typeof verify === "function"
        ? Boolean(await verify(currentState, afterState, grounded))
        : Boolean(afterState?.changed || (beforeHash && afterHash && beforeHash !== afterHash));

    attempts.push({
      attempt: i + 1,
      tier,
      status: verified ? "verified" : "no_change",
      point: grounded.point,
    });

    if (verified) {
      return {
        verified: true,
        status: "verified",
        result: grounded,
        afterState,
        attempts,
      };
    }

    currentState = afterState;
  }

  return {
    verified: false,
    status: "failed",
    result: null,
    attempts,
  };
}

const FORGET_CHOICE_RE =
  /\b(?:forget\s+(?:that|it|my\s+choice|choice)|clear\s+choice|reset\s+choice|bhool\s+jao|bhul\s+jao|yaad\s+mat\s+rakho|choice\s+hatao)\b|(?:भूल\s*जाओ|याद\s*मत\s*रखो|पसंद\s*हटाओ)/iu;

function isForgetChoiceCommand(text) {
  return FORGET_CHOICE_RE.test(String(text ?? ""));
}

/**
 * Per-app, per-element disambiguation choice memory.
 * Keys are normalized `${app}::${elementName}` so choices never leak across apps.
 */
function createChoiceMemory() {
  const map = new Map();
  let lastKey = null;
  const makeKey = (appName, elementName) =>
    `${cleanQuery(appName || "default")}::${cleanQuery(elementName || "")}`;

  return {
    get(appName, elementName) {
      const k = makeKey(appName, elementName);
      return map.has(k) ? map.get(k) : null;
    },
    remember(appName, elementName, choiceIndexOrId) {
      const k = makeKey(appName, elementName);
      map.set(k, choiceIndexOrId);
      lastKey = k;
      return k;
    },
    forget(appName, elementName) {
      const k = makeKey(appName, elementName);
      const existed = map.delete(k);
      if (lastKey === k) lastKey = null;
      return existed;
    },
    forgetLast() {
      if (!lastKey) return false;
      const existed = map.delete(lastKey);
      lastKey = null;
      return existed;
    },
    clear() {
      map.clear();
      lastKey = null;
    },
    size() {
      return map.size;
    },
  };
}

/**
 * Resolve ambiguous duplicate UI controls using remembered user choice when present;
 * otherwise emit ONE short "Which one?" prompt plus highlightRects for the cursor overlay.
 */
function resolveAmbiguityWithMemory({ appName, query, candidates = [], memory = null }) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (list.length === 0) return { status: "not_found", selected: null, highlightRects: [] };
  if (list.length === 1) return { status: "matched", selected: list[0], source: "unique", highlightRects: [list[0].rect].filter(Boolean) };

  if (memory) {
    const remembered = memory.get(appName, query);
    if (remembered !== null && remembered !== undefined) {
      const hit =
        typeof remembered === "number"
          ? list[remembered]
          : list.find((c) => c.id === remembered || c.automationId === remembered);
      if (hit) {
        return {
          status: "matched",
          selected: hit,
          source: "choice_memory",
          highlightRects: [hit.rect].filter(Boolean),
        };
      }
    }
  }

  return {
    status: "disambiguate",
    selected: null,
    prompt: `Which one? I found ${list.length} matches for "${query}".`,
    candidates: list.map((c, idx) => ({ index: idx, label: c.name || c.label || query, rect: c.rect || null })),
    highlightRects: list.map((c) => c.rect).filter(Boolean),
  };
}

module.exports = {
  DEFAULT_MAX_RETRIES,
  DEFAULT_DISAMBIGUATE_MARGIN,
  DEFAULT_LOW_CONFIDENCE,
  SUPPORTED_ACTIONS,
  normalizeMonitor,
  logicalToPhysical,
  physicalToLogical,
  normalizedToScreen,
  screenToNormalized,
  resolveMonitor,
  scoreElementTextMatch,
  buildDisambiguationPrompt,
  buildSetOfMarks,
  groundTarget,
  needsClipboardPaste,
  typeTextOrPaste,
  executePointerAction,
  executeWithVerification,
  isForgetChoiceCommand,
  createChoiceMemory,
  resolveAmbiguityWithMemory,
};
