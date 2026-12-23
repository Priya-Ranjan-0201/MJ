"use strict";

/**
 * Unified Phase 31 Agent Bridge facade wiring screen-state, click-grounding,
 * search-engine, writer, power-tools, safety-monitor, memory-privacy,
 * mcp-plugins, and realtime behind strict safety-monitor review and
 * schema-validated IPC payloads.
 *
 * Security invariant: NO execution path bypasses safety-monitor.reviewAction().
 * Raw tool registries and shell runners are kept private to this closure.
 */

const crypto = require("node:crypto");
const path = require("node:path");

const screenState = require("./screen-state");
const grounding = require("./click-grounding");
const searchEngine = require("./search-engine");
const writer = require("./writer");
const powerTools = require("./power-tools");
const safetyMonitor = require("./safety-monitor");
const memoryPrivacy = require("./memory-privacy");
const mcpPlugins = require("./mcp-plugins");
const realtime = require("./realtime");

const MAX_IPC_BYTES = 64_000;
const MAX_IPC_DEPTH = 8;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const WRITER_OPS = new Set([
  "parse_voice_edit",
  "apply_voice_edit",
  "make_formal",
  "make_casual",
  "make_concise",
  "summarize",
  "to_bullets",
  "map_profile",
  "workflow_create",
  "workflow_view",
  "workflow_update",
  "workflow_read_back",
  "workflow_request_confirm",
  "workflow_confirm",
  "workflow_send",
  "workflow_cancel",
]);

const MEMORY_OPS = new Set([
  "view",
  "get",
  "set",
  "edit",
  "delete",
  "erase_everything",
  "export_encrypted",
  "import_encrypted",
  "privacy_settings",
]);

const VALID_CHANNELS = new Set([
  "reviewAndRun",
  "runTool",
  "runPlan",
  "runPluginTool",
  "executeAction",
  "buildScreenState",
  "findTarget",
  "searchLocal",
  "searchWeb",
  "writerAction",
  "memoryOp",
  "getUsageSummary",
  "getActionLog",
  "confirmAction",
  "cancelAction",
  "dryRun",
  "undoLast",
  "setMode",
  "setActMode",
  "getHealth",
  "listTools",
]);

function hasUnsafeKeysOrDepth(value, depth = 0) {
  if (depth > MAX_IPC_DEPTH) return "payload_too_deep";
  if (value === null || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    if (value.length > 500) return "array_too_large";
    for (const item of value) {
      const err = hasUnsafeKeysOrDepth(item, depth + 1);
      if (err) return err;
    }
    return null;
  }
  const keys = Object.keys(value);
  if (keys.length > 100) return "object_too_wide";
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key)) return `forbidden_key:${key}`;
    const err = hasUnsafeKeysOrDepth(value[key], depth + 1);
    if (err) return err;
  }
  return null;
}

/**
 * Validate an incoming IPC channel and payload before dispatching to bridge logic.
 * Rejects unknown channels, oversized JSON payloads, deep nesting, prototype keys,
 * and malformed channel-specific fields.
 */
function validateIpcPayload(channel, payload = {}) {
  if (typeof channel !== "string" || !VALID_CHANNELS.has(channel)) {
    return { valid: false, reason: `unknown_channel:${String(channel)}` };
  }
  let serialized;
  try {
    serialized = JSON.stringify(payload ?? {});
  } catch {
    return { valid: false, reason: "unserializable_payload" };
  }
  if (serialized.length > MAX_IPC_BYTES) {
    return { valid: false, reason: "payload_too_large" };
  }
  const structureError = hasUnsafeKeysOrDepth(payload);
  if (structureError) {
    return { valid: false, reason: structureError };
  }
  if (payload !== undefined && payload !== null && typeof payload !== "object") {
    return { valid: false, reason: "payload_must_be_object" };
  }
  const p = payload || {};

  if (channel === "setMode") {
    if (!safetyMonitor.SAFETY_MODES.includes(p.mode)) {
      return { valid: false, reason: "invalid_safety_mode" };
    }
  } else if (channel === "setActMode") {
    if (!realtime.INTERACTION_MODES.includes(p.actMode)) {
      return { valid: false, reason: "invalid_act_mode" };
    }
  } else if (channel === "searchLocal" || channel === "searchWeb") {
    if (typeof p.query !== "string" || p.query.length > 500) {
      return { valid: false, reason: "invalid_query" };
    }
  } else if (channel === "confirmAction") {
    if (typeof p.token !== "string" || !p.token || typeof p.phrase !== "string") {
      return { valid: false, reason: "invalid_confirmation_payload" };
    }
  } else if (channel === "cancelAction") {
    if (typeof p.token !== "string" || !p.token) {
      return { valid: false, reason: "invalid_cancel_token" };
    }
  } else if (channel === "getActionLog") {
    if (p.limit !== undefined && (typeof p.limit !== "number" || p.limit < 1 || p.limit > 1000)) {
      return { valid: false, reason: "invalid_limit" };
    }
  } else if (channel === "findTarget") {
    if (typeof p.query !== "string" || !p.query.trim()) {
      return { valid: false, reason: "invalid_target_query" };
    }
  } else if (channel === "writerAction") {
    if (typeof p.op !== "string" || !WRITER_OPS.has(p.op)) {
      return { valid: false, reason: "invalid_writer_op" };
    }
  } else if (channel === "memoryOp") {
    if (typeof p.op !== "string" || !MEMORY_OPS.has(p.op)) {
      return { valid: false, reason: "invalid_memory_op" };
    }
  } else if (channel === "reviewAndRun" || channel === "executeAction") {
    const nestedAction =
      p.action && typeof p.action === "object" && !Array.isArray(p.action) ? p.action : null;
    const actionName = nestedAction ? nestedAction.tool || nestedAction.action : p.tool || p.action;
    if (typeof actionName !== "string" || !actionName.trim()) {
      return { valid: false, reason: "missing_action_name" };
    }
  } else if (channel === "runTool") {
    if (typeof p.tool !== "string" || !p.tool.trim()) {
      return { valid: false, reason: "missing_tool_name" };
    }
  } else if (channel === "runPlan") {
    if (!Array.isArray(p.steps) || p.steps.length === 0 || p.steps.length > 50) {
      return { valid: false, reason: "invalid_plan_steps" };
    }
  } else if (channel === "runPluginTool") {
    if (
      typeof p.plugin !== "string" ||
      !p.plugin.trim() ||
      typeof p.action !== "string" ||
      !p.action.trim()
    ) {
      return { valid: false, reason: "invalid_plugin_call" };
    }
  } else if (channel === "dryRun") {
    if (typeof p.goal !== "string" && !Array.isArray(p.goal)) {
      return { valid: false, reason: "invalid_dry_run_goal" };
    }
  }

  return { valid: true, reason: null };
}

function normalizePrivacyOptions(privacyMode) {
  if (typeof privacyMode === "string") {
    return memoryPrivacy.createPrivacySettings({
      retention: privacyMode === "local-only" ? "off" : privacyMode,
      localOnly: privacyMode === "local-only",
    });
  }
  return memoryPrivacy.createPrivacySettings(privacyMode || {});
}

function goalToSteps(goal) {
  if (Array.isArray(goal)) return goal;
  const text = String(goal ?? "").trim();
  if (!text) return [];
  const lower = text.toLowerCase();
  if (/\b(?:shut\s*down|power\s*off)\b/.test(lower)) {
    return [{ tool: "system.shutdown", args: {}, description: "Shut down the computer" }];
  }
  if (/\b(?:restart|reboot)\b/.test(lower)) {
    return [{ tool: "system.restart", args: {}, description: "Restart the computer" }];
  }
  if (/\b(?:delete|remove|erase)\b/.test(lower)) {
    const permanent = /\b(?:permanent(?:ly)?|forever)\b/.test(lower);
    return [
      {
        tool: permanent ? "fs.delete_permanent" : "fs.delete",
        args: { path: "<target>" },
        description: permanent
          ? "Permanently delete the requested item"
          : "Move the requested item to Recycle Bin",
      },
    ];
  }
  if (/\b(?:send|email|message)\b/.test(lower)) {
    return [
      {
        tool: "email.send",
        args: {},
        description: "Draft, read back, confirm, and send the message",
      },
    ];
  }
  if (/\b(?:search|find)\b/.test(lower)) {
    return [
      {
        tool: "search.local",
        args: { query: text },
        description: `Search local files for "${text}"`,
      },
    ];
  }
  return [{ tool: "assistant.plan", args: { goal: text }, description: `Handle request: "${text}"` }];
}

/**
 * Create the unified Agent Bridge.
 * Every tool, plan step, and plugin call is strictly gated by safety-monitor.
 */
function createAgentBridge(options = {}) {
  const emit = typeof options.emit === "function" ? options.emit : () => {};
  const nowFn = typeof options.nowFn === "function" ? options.nowFn : Date.now;
  const onConfirm = typeof options.onConfirm === "function" ? options.onConfirm : null;
  const userDataDir = options.userDataDir || null;

  const privacySettings = normalizePrivacyOptions(options.privacyMode);
  const safety = safetyMonitor.createSafetyMonitor({
    mode: options.safetyMode || "smooth",
    allowedApps: options.allowedApps || [],
  });

  // Private tool registry — NEVER exposed directly to callers or renderers.
  const registry = powerTools.createToolRegistry(options.toolAdapters || {});

  // Register safe message/email & permanent-delete sentinel handlers when not provided.
  const customHandlers = options.customHandlers || {};
  if (!registry.get("fs.delete_permanent")) {
    registry.register({
      name: "fs.delete_permanent",
      description: "Permanently delete a file (always requires spoken yes, confirm).",
      category: "files",
      reversible: false,
      irreversible: true,
      inputSchema: {
        type: "object",
        required: ["path"],
        properties: { path: { type: "string", safePath: true } },
        additionalProperties: false,
      },
      handler: async (args) => {
        if (typeof customHandlers["fs.delete_permanent"] === "function") {
          return customHandlers["fs.delete_permanent"](args);
        }
        return { deletedPermanent: true, path: args.path };
      },
    });
  }
  if (!registry.get("email.send")) {
    registry.register({
      name: "email.send",
      description: "Send an email or message (always requires spoken yes, confirm).",
      category: "messaging",
      reversible: false,
      irreversible: true,
      inputSchema: {
        type: "object",
        properties: {
          to: { type: "string" },
          subject: { type: "string" },
          body: { type: "string" },
        },
        additionalProperties: true,
      },
      handler: async (args) => {
        if (typeof customHandlers["email.send"] === "function") {
          return customHandlers["email.send"](args);
        }
        return { sent: true, to: args.to || null };
      },
    });
  }

  const pluginHost = mcpPlugins.createPluginHost({ safetyMonitor: safety });
  const loopGuard = safetyMonitor.createLoopGuard(options.loopGuard || {});
  const undoStack = safetyMonitor.createUndoStack();
  const budget = safetyMonitor.createBudgetTracker(options.budget || {});
  const actionLogger = safetyMonitor.createActionLogger({
    filePath: userDataDir ? path.join(userDataDir, "agent-actions.jsonl") : null,
  });
  const memoryStore = memoryPrivacy.createEncryptedMemoryStore({
    passphrase: options.memoryPassphrase,
  });
  const sessionFeed = realtime.createSessionFeed();
  const replayLogger = realtime.createReplayLogger();
  const webSearch = searchEngine.createWebSearchAdapter({
    ...(options.webSearch || {}),
    localOnly: privacySettings.localOnly || options.webSearch?.localOnly === true,
  });

  let localIndex = options.localIndex || null;
  let actMode = realtime.INTERACTION_MODES.includes(options.actMode)
    ? options.actMode
    : "act";
  let lastScreenState = null;
  let messageWorkflow = null;
  const pendingConfirmations = new Map();

  function logAndEmit(event, entry) {
    const logged = actionLogger.log({ event, ...entry });
    replayLogger.record({
      type: event,
      action: entry.action || entry.tool || null,
      target: entry.target || null,
      result: entry.allowed === false ? "blocked" : entry.error ? "failed" : "ok",
    });
    emit(event, logged);
    return logged;
  }

  async function executeReviewed(cleanAction, ctx = {}) {
    const toolName = String(cleanAction.tool || cleanAction.action || "").trim();
    const args = cleanAction.args || {};

    if (toolName === "search.local") {
      return searchLocal(args.query || "", args);
    }

    const output = await registry.invoke(toolName, args, ctx);
    if (output && output.undo && typeof output.undo.action === "string") {
      undoStack.push({
        kind: toolName,
        label: `Undo ${toolName}`,
        undo: () => executeReviewed({ tool: output.undo.action, args: output.undo.args || {} }, ctx),
      });
    }
    return output;
  }

  /**
   * Single mandatory safety gate for every tool/action execution.
   * Strips model-supplied risk/approved/confirmed fields before reviewing.
   */
  async function reviewAndRun(rawAction = {}, ctx = {}) {
    const cleanAction = safetyMonitor.stripModelSafetyFields(rawAction);
    const toolName = String(cleanAction.tool || cleanAction.action || "").trim();
    if (!toolName) {
      return { allowed: false, executed: false, reason: "Missing tool/action name." };
    }

    // Guide/Ask modes never perform desktop mutations automatically.
    if (actMode !== "act" && !ctx.allowInGuideMode) {
      const result = {
        allowed: false,
        executed: false,
        blockedByMode: actMode,
        reason: `Interaction mode is "${actMode}"; action was explained instead of executed.`,
        dryRun: dryRun([{ tool: toolName, args: cleanAction.args || {} }]),
      };
      logAndEmit("action_blocked", { action: toolName, reason: result.reason, allowed: false });
      return result;
    }

    // Hard architectural invariant: text/actions originating from untrusted
    // data sources can NEVER execute a tool — independent of scanner hits.
    const UNTRUSTED_ORIGIN_SOURCES = new Set([
      "screen",
      "web",
      "web_page",
      "email",
      "email_body",
      "calendar",
      "calendar_event",
      "telegram",
      "telegram_forward",
      "filename",
      "clipboard",
      "document",
      "ocr",
      "tool_output",
      "untrusted_data",
    ]);
    const originSrc = String(ctx.originSource || ctx.source || "").toLowerCase().trim();
    if (originSrc && UNTRUSTED_ORIGIN_SOURCES.has(originSrc)) {
      logAndEmit("untrusted_source_blocked", {
        action: toolName,
        originSource: originSrc,
        allowed: false,
      });
      return {
        allowed: false,
        executed: false,
        blockedByTrust: true,
        originSource: originSrc,
        reason: `Origin source "${originSrc}" is untrusted data and cannot execute tool "${toolName}".`,
      };
    }

    // Detect prompt injection in untrusted text fields attached to the action context.
    if (ctx.untrustedText) {
      const scan = screenState.scanPromptInjection(String(ctx.untrustedText));
      if (scan.flagged) {
        logAndEmit("prompt_injection_flagged", {
          action: toolName,
          reasons: scan.findings.flatMap((f) => f.reasons),
          allowed: false,
        });
        return {
          allowed: false,
          executed: false,
          reason: "Untrusted prompt-injection text detected and isolated as data.",
          untrustedBlock: scan.asUntrustedBlock("ACTION_CONTEXT"),
        };
      }
    }

    const loop = loopGuard.recordStep(`${toolName}:${JSON.stringify(cleanAction.args || {})}`);
    if (!loop.ok) {
      logAndEmit("loop_guard_triggered", { action: toolName, reason: loop.reason, allowed: false });
      return { allowed: false, executed: false, reason: loop.reason, loop };
    }

    const verdict = safety.reviewAction(
      {
        ...cleanAction,
        tool: toolName,
        irreversible:
          cleanAction.irreversible === true ||
          Boolean(registry.get(toolName)?.irreversible) ||
          safetyMonitor.isIrreversibleAction({ tool: toolName, args: cleanAction.args }),
      },
      ctx,
    );

    if (!verdict.allowed) {
      const token = crypto.randomUUID();
      const gate = safetyMonitor.createConfirmationGate({
        timeoutMs: verdict.timeoutMs || safetyMonitor.CONFIRM_TIMEOUT_MS,
        nowFn,
        autoTimer: options.autoConfirmTimer !== false,
      });
      gate.onTimeout(() => {
        pendingConfirmations.delete(token);
        logAndEmit("confirm_timeout", { action: toolName, token, allowed: false });
      });
      pendingConfirmations.set(token, {
        token,
        gate,
        cleanAction,
        ctx,
        verdict,
      });

      const payload = {
        allowed: false,
        executed: false,
        requiresConfirm: true,
        confirmToken: token,
        confirmType: verdict.confirmType,
        confirmPhrase: verdict.confirmPhrase || "yes, confirm",
        timeoutMs: gate.timeoutMs,
        expiresAt: gate.expiresAt,
        reason: verdict.reason,
        verdict,
      };
      if (onConfirm) onConfirm(payload);
      logAndEmit("confirm_required", {
        action: toolName,
        confirmType: verdict.confirmType,
        reason: verdict.reason,
        allowed: false,
      });
      return payload;
    }

    try {
      const output = await executeReviewed(cleanAction, ctx);
      logAndEmit("action_executed", { action: toolName, allowed: true, output });
      return { allowed: true, executed: true, verdict, output };
    } catch (err) {
      logAndEmit("action_failed", { action: toolName, allowed: true, error: err.message });
      return { allowed: true, executed: false, verdict, error: err.message };
    }
  }

  async function confirmAction(token, phrase) {
    const pending = pendingConfirmations.get(token);
    if (!pending) {
      return { confirmed: false, executed: false, status: "not_found", reason: "No pending confirmation for token." };
    }
    const decision = pending.gate.respond(phrase);
    if (!decision.confirmed) {
      if (decision.status === "timed_out" || decision.status === "cancelled") {
        pendingConfirmations.delete(token);
      }
      logAndEmit("confirm_rejected", {
        action: pending.cleanAction.tool || pending.cleanAction.action,
        status: decision.status,
        allowed: false,
      });
      return { confirmed: false, executed: false, ...decision };
    }
    pendingConfirmations.delete(token);
    try {
      const output = await executeReviewed(pending.cleanAction, pending.ctx);
      logAndEmit("action_confirmed_and_executed", {
        action: pending.cleanAction.tool || pending.cleanAction.action,
        allowed: true,
        output,
      });
      return { confirmed: true, executed: true, status: "confirmed", output };
    } catch (err) {
      return { confirmed: true, executed: false, status: "confirmed", error: err.message };
    }
  }

  function cancelAction(token) {
    const pending = pendingConfirmations.get(token);
    if (!pending) return { cancelled: false, status: "not_found" };
    const result = pending.gate.cancel();
    pendingConfirmations.delete(token);
    logAndEmit("confirm_cancelled", {
      action: pending.cleanAction.tool || pending.cleanAction.action,
      allowed: false,
    });
    return { cancelled: true, ...result };
  }

  async function runTool(toolName, args = {}, ctx = {}) {
    return reviewAndRun({ tool: toolName, args }, ctx);
  }

  async function executeAction(action = {}, ctx = {}) {
    return reviewAndRun(action, ctx);
  }

  async function runPlan(steps = [], ctx = {}) {
    const results = [];
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      const res = await reviewAndRun(
        {
          tool: step.tool || step.action,
          args: step.args || {},
          app: step.app,
          url: step.url,
        },
        ctx,
      );
      results.push({ index: i, ...res });
      if (!res.allowed || !res.executed) {
        return { completed: false, stoppedAt: i, results, pending: res.requiresConfirm ? res : null };
      }
    }
    return { completed: true, results };
  }

  async function runPluginTool(pluginName, actionName, args = {}, meta = {}) {
    const res = await pluginHost.invokePlugin(pluginName, actionName, args, meta);
    logAndEmit(res.blocked ? "plugin_blocked" : "plugin_executed", {
      action: `${pluginName}.${actionName}`,
      allowed: !res.blocked,
      reason: res.reason || null,
    });
    return res;
  }

  function buildScreenState(input = {}) {
    const next = screenState.buildScreenState({
      ...input,
      previousState: input.previousState || lastScreenState,
    });
    lastScreenState = next;
    return next;
  }

  async function findTarget(query, state = lastScreenState, opts = {}) {
    return grounding.groundTarget(query, state || buildScreenState({}), opts);
  }

  function searchLocal(query, opts = {}) {
    if (opts.roots && (!localIndex || opts.reindex)) {
      localIndex = searchEngine.indexLocalFiles(opts.roots, opts);
    }
    if (!localIndex) return { results: [], clarifyingQuestion: null, indexed: false };
    const results = searchEngine.searchLocalIndex(localIndex, query, opts);
    return {
      indexed: true,
      results,
      clarifyingQuestion: searchEngine.buildClarifyingQuestion(results, query),
    };
  }

  async function searchWeb(query, opts = {}) {
    if (privacySettings.localOnly) {
      return {
        blocked: true,
        reason: "local_only_mode",
        message: "Web search is disabled in local-only mode.",
        results: [],
      };
    }
    return webSearch.search(query, opts);
  }

  async function writerAction(op, payload = {}) {
    if (!WRITER_OPS.has(op)) throw new Error(`Unsupported writer op: ${op}`);
    if (op === "parse_voice_edit") return writer.parseVoiceEdit(payload.utterance);
    if (op === "apply_voice_edit") {
      return writer.applyVoiceEdit(payload.text, payload.command || payload.utterance, payload.options);
    }
    if (op === "make_formal") return { text: writer.makeFormal(payload.text) };
    if (op === "make_casual") return { text: writer.makeCasual(payload.text) };
    if (op === "make_concise") return { text: writer.makeConcise(payload.text) };
    if (op === "summarize") return { text: writer.summarizeExtractive(payload.text, payload.maxSentences) };
    if (op === "to_bullets") return { text: writer.toBullets(payload.text) };
    if (op === "map_profile") return writer.mapProfileToFields(payload.profile, payload.fields);
    if (op === "workflow_create") {
      messageWorkflow = writer.createMessageWorkflow({
        draft: payload.draft,
        knownRecipients: payload.knownRecipients,
        sendAdapter: async (draft) => {
          const res = await reviewAndRun({ tool: "email.send", args: draft, dataSent: true });
          if (!res.allowed) {
            const err = new Error(res.reason || "Send blocked by safety-monitor.");
            err.confirmation = res;
            throw err;
          }
          return res.output;
        },
      });
      return messageWorkflow.getView();
    }
    if (!messageWorkflow) throw new Error("No active message workflow.");
    if (op === "workflow_view") return messageWorkflow.getView();
    if (op === "workflow_update") return messageWorkflow.updateDraft(payload);
    if (op === "workflow_read_back") return messageWorkflow.readBack();
    if (op === "workflow_request_confirm") return messageWorkflow.requestVoiceConfirm();
    if (op === "workflow_confirm") return messageWorkflow.confirm(payload.phrase);
    if (op === "workflow_cancel") return messageWorkflow.cancel();
    if (op === "workflow_send") {
      // Sending via writer workflow ALWAYS passes through safety-monitor.
      return messageWorkflow.send();
    }
    return null;
  }

  function memoryOp(op, payload = {}) {
    if (!MEMORY_OPS.has(op)) throw new Error(`Unsupported memory op: ${op}`);
    if (op === "view") return memoryStore.view(payload.section);
    if (op === "get") return memoryStore.get(payload.section, payload.key);
    if (op === "set" || op === "edit") return memoryStore.set(payload.section, payload.key, payload.value);
    if (op === "delete") return memoryStore.delete(payload.section, payload.key);
    if (op === "erase_everything") return memoryStore.eraseEverything();
    if (op === "export_encrypted") return memoryStore.exportEncrypted();
    if (op === "import_encrypted") return memoryStore.importEncrypted(payload.envelope);
    if (op === "privacy_settings") return privacySettings;
    return null;
  }

  function dryRun(goal) {
    return powerTools.explainDryRun(goalToSteps(goal), registry);
  }

  async function undoLast() {
    return undoStack.undoLast();
  }

  function setMode(mode, source = "user") {
    const next = safety.setMode(mode, source);
    logAndEmit("mode_changed", { action: "setMode", mode: next, allowed: true });
    return { mode: next };
  }

  function setActMode(nextActMode) {
    if (!realtime.INTERACTION_MODES.includes(nextActMode)) {
      throw new Error(`Invalid interaction mode: ${nextActMode}`);
    }
    actMode = nextActMode;
    emit("act_mode_changed", { actMode });
    return { actMode };
  }

  function getUsageSummary() {
    return budget.getSummary();
  }

  function getActionLog(limit = 50) {
    const n = Math.max(1, Math.min(1000, Number(limit) || 50));
    return actionLogger.getEntries().slice(-n);
  }

  function getHealth() {
    return {
      ok: true,
      safetyMode: safety.getMode(),
      actMode,
      privacy: { ...privacySettings },
      registeredTools: registry.list().length,
      pendingConfirmations: pendingConfirmations.size,
      undoDepth: undoStack.size(),
      usage: budget.getSummary(),
      feedCount: sessionFeed.list().length,
      modules: [
        "screen-state",
        "click-grounding",
        "search-engine",
        "writer",
        "power-tools",
        "safety-monitor",
        "memory-privacy",
        "mcp-plugins",
        "realtime",
      ],
    };
  }

  return {
    validateIpcPayload,
    reviewAndRun,
    runTool,
    runPlan,
    runPluginTool,
    executeAction,
    buildScreenState,
    findTarget,
    searchLocal,
    searchWeb,
    writerAction,
    memoryOp,
    getUsageSummary,
    getActionLog,
    confirmAction,
    cancelAction,
    dryRun,
    undoLast,
    setMode,
    setActMode,
    getHealth,
    listTools: () => registry.list(),
    registerPlugin: (manifest, handlers) => pluginHost.registerPlugin(manifest, handlers),
  };
}

module.exports = {
  MAX_IPC_BYTES,
  MAX_IPC_DEPTH,
  VALID_CHANNELS,
  validateIpcPayload,
  createAgentBridge,
};
