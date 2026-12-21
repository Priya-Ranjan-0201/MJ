"use strict";

/**
 * Realtime interaction primitives: streaming intent detector (reversible early
 * start only — NEVER irreversible), barge-in correction merger, unified voice+text
 * session feed, speed/mouse/interaction modes, and replay step logger.
 */

const SPEED_MODES = ["fast", "balanced", "accurate"];
const MOUSE_SPEEDS = ["slow", "normal", "fast", "instant"];
const INTERACTION_MODES = ["act", "guide", "ask"];

const IRREVERSIBLE_INTENT_RE =
  /\b(?:delete|remove|erase|wipe|send|email|reply|post|publish|pay|buy|purchase|checkout|transfer|uninstall|shutdown|shut\s+down|restart|reboot|format|bhejo|mitao|hatao|khareedo|bhugtan)\b/i;

const EARLY_SAFE_INTENTS = [
  {
    intent: "open_app",
    re: /^(?:open|launch|switch\s+to|focus)\s+(?<target>[a-z0-9\s]{2,30})$/i,
    reversible: true,
  },
  {
    intent: "scroll",
    re: /^(?:scroll|move)\s+(?<target>up|down|top|bottom)$/i,
    reversible: true,
  },
  {
    intent: "search_local",
    re: /^(?:find|search\s+for|show\s+me)\s+(?<target>.{2,40})$/i,
    reversible: true,
  },
  {
    intent: "read_screen",
    re: /^(?:what(?:'s| is)\s+on\s+(?:my\s+)?screen|read\s+(?:this|the\s+screen))$/i,
    reversible: true,
  },
  {
    intent: "volume_read",
    re: /^(?:check|what(?:'s| is))\s+(?:the\s+)?(?:battery|volume|wifi)$/i,
    reversible: true,
  },
];

/**
 * Detect intent from a partial/streaming transcript.
 * Strictly NEVER marks irreversible intents as safe to start early.
 */
function detectStreamingIntent(partialTranscript) {
  const text = String(partialTranscript ?? "").trim();
  if (!text || text.length < 4) {
    return { ready: false, intent: null, safeToStartEarly: false, irreversible: false };
  }

  if (IRREVERSIBLE_INTENT_RE.test(text)) {
    return {
      ready: true,
      intent: "irreversible_candidate",
      text,
      reversible: false,
      irreversible: true,
      safeToStartEarly: false,
      reason: "Irreversible intents never start early during streaming.",
    };
  }

  for (const rule of EARLY_SAFE_INTENTS) {
    const match = text.match(rule.re);
    if (match) {
      return {
        ready: true,
        intent: rule.intent,
        target: match.groups?.target?.trim() || null,
        text,
        reversible: true,
        irreversible: false,
        safeToStartEarly: true,
      };
    }
  }

  return {
    ready: false,
    intent: null,
    text,
    reversible: false,
    irreversible: false,
    safeToStartEarly: false,
  };
}

/**
 * Merge a barge-in correction into an active plan while preserving completed steps.
 */
function mergeBargeInCorrection(activePlan = {}, correctionText = "") {
  const completed = Array.isArray(activePlan.completedSteps)
    ? [...activePlan.completedSteps]
    : [];
  const remaining = Array.isArray(activePlan.pendingSteps)
    ? [...activePlan.pendingSteps]
    : [];
  const text = String(correctionText ?? "").trim();

  if (/^(?:stop|cancel|ruko|रुको|bas\s+karo|never\s*mind)$/i.test(text)) {
    return {
      ...activePlan,
      status: "cancelled",
      completedSteps: completed,
      pendingSteps: [],
      lastCorrection: text,
      updatedAt: Date.now(),
    };
  }

  const replaced = remaining.length > 0 ? remaining.shift() : null;
  const newStep = {
    action: "correction",
    instruction: text,
    replaces: replaced ? replaced.action || replaced.instruction || null : null,
    addedAt: Date.now(),
  };

  return {
    ...activePlan,
    status: "active",
    completedSteps: completed,
    pendingSteps: [newStep, ...remaining],
    lastCorrection: text,
    updatedAt: Date.now(),
  };
}

/**
 * Unified voice + text session feed.
 */
function createSessionFeed() {
  const entries = [];

  function push({ channel = "text", role = "user", text = "", meta = {} }) {
    const entry = {
      id: entries.length + 1,
      ts: Date.now(),
      channel: channel === "voice" ? "voice" : "text",
      role,
      text: String(text),
      meta,
    };
    entries.push(entry);
    return entry;
  }

  return {
    push,
    list: () => [...entries],
    clear: () => {
      entries.length = 0;
    },
  };
}

function createRuntimePreferences(overrides = {}) {
  const speedMode = SPEED_MODES.includes(overrides.speedMode)
    ? overrides.speedMode
    : "balanced";
  const mouseSpeed = MOUSE_SPEEDS.includes(overrides.mouseSpeed)
    ? overrides.mouseSpeed
    : "normal";
  const interactionMode = INTERACTION_MODES.includes(overrides.interactionMode)
    ? overrides.interactionMode
    : "act";

  const mouseDurationMs = {
    slow: 600,
    normal: 250,
    fast: 90,
    instant: 0,
  }[mouseSpeed];

  return {
    speedMode,
    mouseSpeed,
    mouseDurationMs,
    interactionMode,
  };
}

/**
 * Deterministic replay step logger for scripts/replay.js.
 */
function createReplayLogger() {
  const steps = [];

  function record(step = {}) {
    const item = {
      seq: steps.length + 1,
      ts: Date.now(),
      type: step.type || "step",
      action: step.action || null,
      target: step.target || null,
      tier: step.tier || null,
      result: step.result || "ok",
      durationMs: Number(step.durationMs) || 0,
    };
    steps.push(item);
    return item;
  }

  return {
    record,
    getSteps: () => [...steps],
    toJSONL: () => steps.map((s) => JSON.stringify(s)).join("\n"),
    clear: () => {
      steps.length = 0;
    },
  };
}

module.exports = {
  SPEED_MODES,
  MOUSE_SPEEDS,
  INTERACTION_MODES,
  detectStreamingIntent,
  mergeBargeInCorrection,
  createSessionFeed,
  createRuntimePreferences,
  createReplayLogger,
};
