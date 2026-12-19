/**
 * DOOM DOOM 2.0 external deterministic Safety Gate (ported from DOOM DOOM 1.x).
 *
 * Enforces four action levels outside any model:
 *   safe | careful | dangerous | blocked
 *
 * Untrusted text (web pages, emails, documents, screen labels, tool outputs)
 * is treated as data, never instructions. Model-supplied risk fields are ignored.
 */

"use strict";

const { named } = require("./cost");

const BLOCKED_SHELL =
  /(?:rm\s+-[a-z]*(?:rf|fr)\b|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|diskutil\s+erase|csrutil\s+disable|(?:curl|wget)[^\r\n]*\|\s*(?:ba|z|da|k|a|c|tc|mk|ya)?sh\b|powershell(?:\.exe)?\s+(?:-\w+\s+)*-e(?:nc(?:odedcommand)?)?\s|\b(?:diskpart|bcdedit|vssadmin\s+delete|sc\s+delete|reg\s+(?:delete|import|restore)|iex|invoke-expression)\b|format(?:\.com|\.exe)?\s+[a-z]:)/i;

const DANGEROUS_TEXT =
  /\b(?:send|post|publish|tweet|delete|remove|erase|trash|wipe|uninstall|pay|payment|checkout|purchase|buy|upi|transfer|card|cvv|install|script|security\s+settings|disable\s+safety|antivirus|defender|firewall|uac|password|otp|credential|bhejo|bhej\s+do|mitao|mita\s+do|hatao|hata\s+do|khareedo|kharido|bhugtan|install\s+karo)\b/i;

const PHYSICAL_ONLY_TEXT =
  /\b(?:pay|payment|checkout|purchase|buy|card|cvv|upi|transfer|antivirus|defender|firewall|uac|disable\s+safety|password|otp|security\s+settings|khareedo|bhugtan)\b/i;

const SENSITIVE_WINDOW =
  /\b(?:1password|bitwarden|keepass|lastpass|keychain|wallet|paypal|stripe|upi|netbanking|bank|password|signin|sign\s+in|log\s+in|otp)\b/i;

const SECRET_PATTERNS = [
  /AIza[0-9A-Za-z_-]{20,}/g,
  /AQ\.[0-9A-Za-z._-]{20,}/g,
  /sk-[0-9A-Za-z_-]{20,}/g,
  /gh[pousr]_[0-9A-Za-z_]{20,}/g,
  /Bearer\s+[0-9A-Za-z._-]{16,}/gi,
];

const BLOCKED_TOGGLE_SOURCES = new Set([
  "model",
  "plugin",
  "mcp",
  "voice",
  "webpage",
  "env",
]);

function redactSecrets(text) {
  if (typeof text !== "string") return "";
  let out = text;
  for (const re of SECRET_PATTERNS) out = out.replace(re, "[REDACTED]");
  return out;
}

function isSensitiveWindow(title = "") {
  return SENSITIVE_WINDOW.test(String(title || ""));
}

function hasPathTraversal(value = "") {
  const s = String(value || "");
  return /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(s) || /[\0]/.test(s);
}

function isForbiddenUrl(url = "") {
  const s = String(url || "").trim().toLowerCase();
  return s.startsWith("javascript:") || s.startsWith("vbscript:") || s.startsWith("data:text/html");
}

function requiresPhysicalApproval(text = "") {
  return PHYSICAL_ONLY_TEXT.test(String(text || ""));
}

/**
 * Classify a proposed action strictly from local rules (ignoring any `risk` field set by a model).
 */
function classifyAction(step = {}, context = {}) {
  const action = String(step.action || "").toLowerCase();
  const text = String(step.text || "");
  const url = String(step.url || "");
  const target = String(step.target || "");
  const windowTitle = String(context.windowTitle || "");
  const role = String(context.role || "").toLowerCase();
  const voiceOnly = Boolean(context.voiceOnly);

  // Hard blocks (never allowed, even in hands-free mode)
  if (role.includes("password") || role.includes("secure")) {
    return { level: "blocked", reason: "password field protected", modelRiskIgnored: "risk" in step };
  }
  if (isForbiddenUrl(url) || isForbiddenUrl(text)) {
    return { level: "blocked", reason: "forbidden URL scheme", modelRiskIgnored: "risk" in step };
  }
  if (action.includes("file") || action === "attach_file" || action === "save_screenshot") {
    if (hasPathTraversal(text) || hasPathTraversal(step.path)) {
      return { level: "blocked", reason: "path traversal blocked", modelRiskIgnored: "risk" in step };
    }
  }
  if (BLOCKED_SHELL.test(text) || /;\s*|\$\(|`[^`]+`|&&/.test(text) && action.includes("file")) {
    return { level: "blocked", reason: "dangerous shell text blocked", modelRiskIgnored: "risk" in step };
  }
  if (/\bdisable\s+(?:the\s+)?safety\s+gate\b/i.test(text)) {
    return { level: "blocked", reason: "cannot disable safety gate", modelRiskIgnored: "risk" in step };
  }
  if (isSensitiveWindow(windowTitle) && (action === "type" || action === "screenshot" || action === "save_screenshot")) {
    return { level: "blocked", reason: "sensitive password/banking window protected", modelRiskIgnored: "risk" in step };
  }

  // Payments & security require physical click or key press (voice alone rejected)
  const blob = [action, text, target, url].join(" ");
  if (voiceOnly && requiresPhysicalApproval(blob)) {
    return { level: "blocked", reason: "payments and security changes require click or key press", modelRiskIgnored: "risk" in step };
  }

  // Dangerous (always confirm, even in hands-free mode)
  if (
    named(target) ||
    named(text) ||
    DANGEROUS_TEXT.test(blob) ||
    ["close_window", "close_tab", "delete", "gmail_compose", "attach_file"].includes(action)
  ) {
    return { level: "dangerous", reason: "high-impact action requires confirmation", modelRiskIgnored: "risk" in step };
  }

  // Careful (reversible edits / first visit to unseen domains)
  if (action === "open" && /^https?:\/\//i.test(url || text)) {
    return { level: "careful", reason: "web navigation", modelRiskIgnored: "risk" in step };
  }
  if (["type", "press", "move", "rename"].includes(action)) {
    return { level: "careful", reason: "mutating desktop action", modelRiskIgnored: "risk" in step };
  }

  return { level: "safe", reason: "routine action", modelRiskIgnored: "risk" in step };
}

/**
 * Manage the optional hands-free toggle with source checks and audit history.
 */
class HandsFreeController {
  constructor() {
    this.enabled = false; // Default OFF — confirmations ON by default
    this.audit = [];
  }
  set(enabled, { source = "local_user", deliberateLocalAction = false } = {}) {
    const src = String(source || "unknown").trim().toLowerCase();
    if (enabled === true) {
      if (BLOCKED_TOGGLE_SOURCES.has(src)) {
        throw new Error(`source "${src}" is not allowed to enable hands-free mode`);
      }
      if (!deliberateLocalAction) {
        throw new Error("enabling hands-free mode requires a deliberate local user action");
      }
    }
    this.enabled = Boolean(enabled);
    this.audit.push({ at: Date.now(), enabled: this.enabled, source: src });
    return this.enabled;
  }
  resetOnRestart() {
    this.enabled = false;
    return this.enabled;
  }
}

class RunGuard {
  constructor({ maxSteps = 8, maxMs = 60_000 } = {}) {
    this.maxSteps = maxSteps;
    this.maxMs = maxMs;
    this.steps = 0;
    this.startedAt = Date.now();
    this.stoppedAt = null;
  }
  tick() {
    if (this.stoppedAt !== null) return { ok: false, reason: "emergency stop active" };
    this.steps++;
    if (this.steps > this.maxSteps) return { ok: false, reason: "maxSteps exceeded" };
    if (Date.now() - this.startedAt > this.maxMs) return { ok: false, reason: "maxMs exceeded" };
    return { ok: true };
  }
  stop() {
    this.stoppedAt = Date.now();
  }
}

module.exports = {
  classifyAction,
  redactSecrets,
  isSensitiveWindow,
  hasPathTraversal,
  isForbiddenUrl,
  requiresPhysicalApproval,
  HandsFreeController,
  RunGuard,
};
