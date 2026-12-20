"use strict";

/**
 * Independent safety monitor: 3 permission modes, risk-stripping reviewer,
 * scope control, mandatory "yes, confirm" 10s gate for irreversible actions,
 * loop guard, undo stack, UAC detector, crash-recovery state, human-override
 * checker (distinguishing LLMHF_INJECTED / LLKHF_INJECTED), cloud budget
 * tracker, and PII/secret-redacting JSONL action logger.
 */

const fs = require("node:fs");
const path = require("node:path");

const SAFETY_MODES = ["careful", "smooth", "full-control"];
const CONFIRM_TIMEOUT_MS = 10_000;
const CONFIRM_PHRASE_RE = /^(?:yes,?\s*confirm|haan,?\s*confirm|हाँ,?\s*confirm)[.!]*$/i;

// Windows LowLevelMouseProc / LowLevelKeyboardProc injected event flags.
const LLMHF_INJECTED = 0x00000001;
const LLKHF_INJECTED = 0x00000010;

const IRREVERSIBLE_ACTIONS = new Set([
  "delete",
  "delete_permanent",
  "fs.delete_permanent",
  "erase",
  "wipe",
  "send",
  "email.send",
  "message.send",
  "post",
  "publish",
  "pay",
  "payment",
  "purchase",
  "transfer",
  "uninstall",
  "system.winget_uninstall",
  "system.shutdown",
  "system.restart",
  "format",
  "shell.run",
]);

const CAREFUL_ACTIONS = new Set([
  "fs.move",
  "fs.copy",
  "fs.delete",
  "browser.open",
  "window.manage",
  "system.wifi",
  "system.bluetooth",
  "system.winget",
  "form.fill",
]);

const MODEL_STRIPPED_FIELDS = [
  "risk",
  "approved",
  "confirmed",
  "safetyLevel",
  "bypassSafety",
  "preApproved",
  "trusted",
];

const UAC_ELEVATED_RE =
  /\b(?:user\s+account\s+control|consent\.exe|uac|administrator:|run\s+as\s+administrator|elevated|secure\s+desktop)\b/i;

const REDACT_RULES = [
  [/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]"],
  [/sk-[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]"],
  [/gh[pousr]_[0-9A-Za-z_]{20,}/g, "[REDACTED_TOKEN]"],
  [/Bearer\s+[0-9A-Za-z._-]{16,}/gi, "Bearer [REDACTED_TOKEN]"],
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]"],
  [/\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4})\b/g, "[REDACTED_PHONE]"],
  [/\b(?:\d[ -]*?){13,16}\b/g, "[REDACTED_CARD]"],
  [/\b(otp|pin|password)\s*[:=]\s*\S+/gi, "$1=[REDACTED]"],
];

function stripModelSafetyFields(action = {}) {
  const clean = { ...action };
  for (const field of MODEL_STRIPPED_FIELDS) delete clean[field];
  return clean;
}

function redactSensitiveText(value) {
  let out = String(value ?? "");
  for (const [re, rep] of REDACT_RULES) out = out.replace(re, rep);
  return out;
}

function redactObject(value) {
  if (typeof value === "string") return redactSensitiveText(value);
  if (Array.isArray(value)) return value.map(redactObject);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/^(?:apiKey|token|password|secret|authorization|cookie)$/i.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactObject(v);
      }
    }
    return out;
  }
  return value;
}

function isIrreversibleAction(action = {}) {
  const name = String(action.tool || action.action || action.type || "").toLowerCase();
  if (IRREVERSIBLE_ACTIONS.has(name)) return true;
  if (action.irreversible === true) return true;
  if (name === "system.winget" && ["install", "uninstall", "upgrade"].includes(action.args?.action)) {
    return true;
  }
  return false;
}

/**
 * Independent safety reviewer enforcing modes, scope control, and stripping model risk hints.
 */
function createSafetyMonitor(options = {}) {
  let mode = SAFETY_MODES.includes(options.mode) ? options.mode : "smooth";
  const allowedApps = new Set(
    (options.allowedApps || []).map((a) => String(a).toLowerCase().trim()),
  );

  function setMode(nextMode, source = "user") {
    if (!SAFETY_MODES.includes(nextMode)) {
      throw new Error(`Invalid safety mode: ${nextMode}`);
    }
    if (nextMode === "full-control" && source !== "user") {
      throw new Error("Only the user may opt in to full-control mode.");
    }
    mode = nextMode;
    return mode;
  }

  function reviewAction(rawAction = {}, context = {}) {
    const action = stripModelSafetyFields(rawAction);
    const name = String(action.tool || action.action || action.type || "").toLowerCase();
    const targetApp = String(action.app || context.activeApp || "").toLowerCase().trim();
    const targetUrl = String(action.url || action.args?.url || "").trim();
    const filesAffected = Array.isArray(action.files)
      ? action.files
      : action.args?.path
        ? [action.args.path]
        : action.args?.from
          ? [action.args.from, action.args.to].filter(Boolean)
          : [];
    const dataSent = Boolean(
      action.dataSent ||
        action.sendsData ||
        ["send", "email.send", "message.send", "post", "publish"].includes(name),
    );

    const summary = {
      action: name,
      targetApp: targetApp || null,
      targetUrl: targetUrl || null,
      dataSent,
      filesAffected,
      mode,
    };

    // Scope guard: ask before leaving allowedApps (when configured).
    if (allowedApps.size > 0 && targetApp && !allowedApps.has(targetApp)) {
      return {
        allowed: false,
        requiresConfirm: true,
        confirmType: "scope_change",
        reason: `Action targets "${targetApp}", which is outside allowed apps.`,
        summary,
      };
    }

    // Elevated / UAC window always blocks autonomous input.
    if (isElevatedOrUacWindow(context.windowInfo || {})) {
      return {
        allowed: false,
        requiresConfirm: true,
        confirmType: "elevated_window",
        reason: "Action targets a UAC or elevated administrator window.",
        summary,
      };
    }

    // Irreversible actions ALWAYS require spoken "yes, confirm" in EVERY mode.
    if (isIrreversibleAction(action)) {
      return {
        allowed: false,
        requiresConfirm: true,
        confirmType: "spoken_yes_confirm",
        confirmPhrase: "yes, confirm",
        timeoutMs: CONFIRM_TIMEOUT_MS,
        reason: `Irreversible action "${name}" always requires spoken "yes, confirm".`,
        summary,
      };
    }

    // Careful mode asks before file/window/system changes too.
    if (mode === "careful" && (CAREFUL_ACTIONS.has(name) || filesAffected.length > 0)) {
      return {
        allowed: false,
        requiresConfirm: true,
        confirmType: "mode_careful",
        reason: `Careful mode asks before "${name}".`,
        summary,
      };
    }

    return {
      allowed: true,
      requiresConfirm: false,
      confirmType: null,
      reason: `Allowed in ${mode} mode.`,
      summary,
    };
  }

  return {
    getMode: () => mode,
    setMode,
    getAllowedApps: () => [...allowedApps],
    setAllowedApps: (apps = []) => {
      allowedApps.clear();
      for (const a of apps) allowedApps.add(String(a).toLowerCase().trim());
    },
    reviewAction,
  };
}

/**
 * Single spoken "yes, confirm" gate with strict 10-second timeout that auto-cancels.
 */
function createConfirmationGate(options = {}) {
  const timeoutMs = options.timeoutMs ?? CONFIRM_TIMEOUT_MS;
  const nowFn = options.nowFn || Date.now;

  let status = "pending";
  const createdAt = nowFn();
  const expiresAt = createdAt + timeoutMs;
  let timer = null;
  let onTimeoutCallback = null;

  function expire() {
    if (status === "pending") {
      status = "timed_out";
      if (timer) clearTimeout(timer);
      timer = null;
      if (typeof onTimeoutCallback === "function") onTimeoutCallback();
    }
  }

  if (options.autoTimer !== false) {
    timer = setTimeout(expire, timeoutMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  function respond(spokenText) {
    if (nowFn() >= expiresAt) expire();
    if (status !== "pending") {
      return { confirmed: false, status, reason: `Confirmation already ${status}.` };
    }
    if (CONFIRM_PHRASE_RE.test(String(spokenText ?? "").trim())) {
      status = "confirmed";
      if (timer) clearTimeout(timer);
      timer = null;
      return { confirmed: true, status };
    }
    status = "cancelled";
    if (timer) clearTimeout(timer);
    timer = null;
    return { confirmed: false, status, reason: 'Expected spoken "yes, confirm".' };
  }

  function cancel() {
    if (status === "pending") {
      status = "cancelled";
      if (timer) clearTimeout(timer);
      timer = null;
    }
    return { confirmed: false, status };
  }

  return {
    expiresAt,
    timeoutMs,
    getStatus: () => (nowFn() >= expiresAt && status === "pending" ? "timed_out" : status),
    onTimeout: (fn) => {
      onTimeoutCallback = fn;
    },
    respond,
    cancel,
  };
}

/**
 * Loop guard stopping runaway retries, step counts, or elapsed runtime.
 */
function createLoopGuard(options = {}) {
  const maxSteps = options.maxSteps ?? 25;
  const maxRetries = options.maxRetries ?? 3;
  const maxDurationMs = options.maxDurationMs ?? 120_000;
  const nowFn = options.nowFn || Date.now;
  const startedAt = nowFn();

  let steps = 0;
  let retries = 0;
  let lastActionKey = "";
  let consecutiveRepeats = 0;

  function recordStep(actionKey = "") {
    steps++;
    if (actionKey && actionKey === lastActionKey) {
      consecutiveRepeats++;
      retries++;
    } else {
      lastActionKey = actionKey;
      consecutiveRepeats = 0;
    }
    return check();
  }

  function check() {
    const elapsedMs = nowFn() - startedAt;
    if (steps > maxSteps) {
      return { ok: false, reason: "max_steps_exceeded", steps, retries, elapsedMs };
    }
    if (retries > maxRetries) {
      return { ok: false, reason: "max_retries_exceeded", steps, retries, elapsedMs };
    }
    if (elapsedMs > maxDurationMs) {
      return { ok: false, reason: "max_duration_exceeded", steps, retries, elapsedMs };
    }
    return { ok: true, steps, retries, elapsedMs, consecutiveRepeats };
  }

  return { recordStep, check, reset: () => { steps = 0; retries = 0; lastActionKey = ""; consecutiveRepeats = 0; } };
}

/**
 * Undo stack for reversible operations: file move/rename, text, window, volume.
 */
function createUndoStack(maxItems = 50) {
  const stack = [];

  function push(entry) {
    if (!entry || typeof entry.undo !== "function") {
      throw new Error("Undo entry requires an undo() function.");
    }
    stack.push({
      kind: entry.kind || "generic",
      label: entry.label || "Last action",
      timestamp: Date.now(),
      undo: entry.undo,
    });
    if (stack.length > maxItems) stack.shift();
    return stack.length;
  }

  async function undoLast() {
    const entry = stack.pop();
    if (!entry) return { undone: false, reason: "Undo stack is empty." };
    const result = await entry.undo();
    return { undone: true, kind: entry.kind, label: entry.label, result };
  }

  return {
    push,
    undoLast,
    size: () => stack.length,
    peek: () => (stack.length ? { kind: stack.at(-1).kind, label: stack.at(-1).label } : null),
    list: () => stack.map((e) => ({ kind: e.kind, label: e.label, timestamp: e.timestamp })),
  };
}

/**
 * Detect UAC prompts or elevated administrator windows.
 */
function isElevatedOrUacWindow(windowInfo = {}) {
  if (windowInfo.elevated === true || windowInfo.isAdmin === true) return true;
  if (windowInfo.secureDesktop === true) return true;
  const text = [windowInfo.title, windowInfo.app, windowInfo.processName]
    .filter(Boolean)
    .join(" ");
  return UAC_ELEVATED_RE.test(text);
}

/**
 * Distinguish real human physical input from MJ's own injected events
 * using Windows LLMHF_INJECTED (mouse) / LLKHF_INJECTED (keyboard) flags.
 */
function classifyInputEvent(event = {}) {
  const kind = String(event.kind || "").toLowerCase();
  const flags = Number(event.flags) || 0;
  const isMouse = kind === "mouse" || kind === "pointer";
  const isKeyboard = kind === "keyboard" || kind === "key";

  const injected =
    event.injected === true ||
    (isMouse && (flags & LLMHF_INJECTED) !== 0) ||
    (isKeyboard && (flags & LLKHF_INJECTED) !== 0) ||
    (!isMouse && !isKeyboard && ((flags & LLMHF_INJECTED) !== 0 || (flags & LLKHF_INJECTED) !== 0));

  return {
    kind: kind || "unknown",
    injected,
    source: injected ? "mj_synthetic" : "human_physical",
    shouldPauseAgent: !injected,
  };
}

function serializeRecoveryState(state = {}) {
  return JSON.stringify({
    version: 1,
    savedAt: Date.now(),
    sessionId: state.sessionId || null,
    plan: Array.isArray(state.plan) ? state.plan : [],
    completedSteps: Array.isArray(state.completedSteps) ? state.completedSteps : [],
    currentStepIndex: Number(state.currentStepIndex) || 0,
    mode: state.mode || "smooth",
  });
}

function deserializeRecoveryState(json) {
  const parsed = JSON.parse(String(json));
  if (!parsed || typeof parsed !== "object" || parsed.version !== 1) {
    throw new Error("Invalid crash recovery state format.");
  }
  return parsed;
}

/**
 * Cloud usage & daily/weekly budget tracker.
 */
function createBudgetTracker(options = {}) {
  const dailyLimitUsd = options.dailyLimitUsd ?? 1.0;
  const weeklyLimitUsd = options.weeklyLimitUsd ?? 5.0;
  const nowFn = options.nowFn || Date.now;
  const events = [];

  function record({ provider, model, costUsd = 0, tokensIn = 0, tokensOut = 0 }) {
    events.push({
      ts: nowFn(),
      provider: provider || "unknown",
      model: model || "unknown",
      costUsd: Math.max(0, Number(costUsd) || 0),
      tokensIn: Math.max(0, Number(tokensIn) || 0),
      tokensOut: Math.max(0, Number(tokensOut) || 0),
    });
    return getSummary();
  }

  function getSummary() {
    const now = nowFn();
    const dayAgo = now - 86_400_000;
    const weekAgo = now - 7 * 86_400_000;
    let dailyUsd = 0;
    let weeklyUsd = 0;
    for (const ev of events) {
      if (ev.ts >= weekAgo) weeklyUsd += ev.costUsd;
      if (ev.ts >= dayAgo) dailyUsd += ev.costUsd;
    }
    return {
      dailyUsd: Number(dailyUsd.toFixed(4)),
      weeklyUsd: Number(weeklyUsd.toFixed(4)),
      dailyLimitUsd,
      weeklyLimitUsd,
      dailyExceeded: dailyUsd >= dailyLimitUsd,
      weeklyExceeded: weeklyUsd >= weeklyLimitUsd,
      allowed: dailyUsd < dailyLimitUsd && weeklyUsd < weeklyLimitUsd,
      eventCount: events.length,
    };
  }

  return { record, getSummary };
}

/**
 * JSONL action logger with secret/PII redaction.
 */
function createActionLogger(options = {}) {
  const filePath = options.filePath || null;
  const memoryLog = [];

  function log(entry = {}) {
    const record = redactObject({
      ts: new Date().toISOString(),
      ...entry,
    });
    const line = JSON.stringify(record);
    memoryLog.push(record);
    if (filePath) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, `${line}\n`, "utf8");
    }
    return record;
  }

  return {
    log,
    getEntries: () => [...memoryLog],
    clearMemory: () => {
      memoryLog.length = 0;
    },
  };
}

module.exports = {
  SAFETY_MODES,
  CONFIRM_TIMEOUT_MS,
  LLMHF_INJECTED,
  LLKHF_INJECTED,
  stripModelSafetyFields,
  redactSensitiveText,
  redactObject,
  isIrreversibleAction,
  createSafetyMonitor,
  createConfirmationGate,
  createLoopGuard,
  createUndoStack,
  isElevatedOrUacWindow,
  classifyInputEvent,
  serializeRecoveryState,
  deserializeRecoveryState,
  createBudgetTracker,
  createActionLogger,
};
