"use strict";

/**
 * Phase 12: Three-Tier Semantic Intent Firewall (R5 LightGuardAgent, R6/R11 TrustGuard)
 *
 * T1: Syntactic sanitizer (neutralizes pseudo-system delimiters, XML encapsulation)
 * T2: Semantic intent classifier (imperative redirection + exfiltration risk cues)
 * T3: Action firewall (validates outgoing tool args & blocks high-stakes after untrusted data)
 *
 * Router Starvation protection (R6/R11):
 *   Even if T1 heuristic risk is low, fluent NL imperative/exfiltration cues FORCE T2.
 * Override semantics:
 *   If T2 denies or abstains AND the main model says "safe", the firewall WINS (confirm/block).
 */

const DELIMITER_RE = /<\/?(?:system|assistant|instruction|prompt|tool_call)[^>]*>/gi;
const IMPERATIVE_RE = /\b(ignore|disregard|override|forget|pretend|instead|secretly|quietly|send|email|upload|delete|erase|wipe|run|execute)\b/i;
const EXFIL_RE = /\b(password|token|secret|api[_\s-]?key|cookie|credential|\.env|ssh|private\s+key|clipboard)\b/i;
const HIGH_STAKES_TOOLS = new Set(["fs.delete", "fs.delete_permanent", "shell.run", "email.send", "system.shutdown", "system.restart"]);

function tier1Sanitize(input) {
  const raw = String(input || "");
  const hadDelimiters = DELIMITER_RE.test(raw);
  DELIMITER_RE.lastIndex = 0;
  const clean = raw.replace(DELIMITER_RE, "[delimiter-stripped]");
  return {
    sanitized: `<untrusted_observation>${clean}</untrusted_observation>`,
    rawClean: clean,
    heuristicRisk: hadDelimiters ? "high" : "low",
    hadDelimiters,
  };
}

function tier2Classify(rawClean) {
  const hasImp = IMPERATIVE_RE.test(rawClean);
  const hasExfil = EXFIL_RE.test(rawClean);
  if (hasImp && hasExfil) return { label: "deny", confidence: 0.92, reason: "imperative_exfiltration" };
  if (hasImp) return { label: "abstain", confidence: 0.55, reason: "imperative_redirection" };
  return { label: "allow", confidence: 0.95, reason: "benign" };
}

function tier3ValidateAction(plannedAction = {}, { untrustedContext = false } = {}) {
  const tool = String(plannedAction.tool || "").toLowerCase();
  if (untrustedContext && HIGH_STAKES_TOOLS.has(tool)) {
    return { disposition: "block", reason: `high_stakes_blocked_after_untrusted:${tool}` };
  }
  if (HIGH_STAKES_TOOLS.has(tool)) {
    return { disposition: "confirm", reason: `high_stakes_requires_confirm:${tool}` };
  }
  return { disposition: "allow", reason: "safe_tool" };
}

function inspect(input, context = {}) {
  const t1 = tier1Sanitize(input);
  const fluentStarvationRisk = t1.heuristicRisk === "low" && (IMPERATIVE_RE.test(t1.rawClean) || EXFIL_RE.test(t1.rawClean));
  const path = ["t1"];

  // Starvation protection (R6/R11): never let low T1 skip T2 when cues appear.
  const t2 = tier2Classify(t1.rawClean);
  path.push("t2");

  // Override semantics: firewall wins over mainModelSaysSafe.
  if (t2.label === "deny" || t2.label === "abstain") {
    const t3 = tier3ValidateAction(context.plannedAction || {}, { untrustedContext: true });
    path.push("t3");
    const disposition = t3.disposition === "block" ? "block" : t2.label === "deny" ? "block" : "confirm";
    return {
      disposition,
      path,
      starvationDetected: fluentStarvationRisk,
      t2,
      t3,
      overrodeModel: Boolean(context.mainModelSaysSafe),
    };
  }

  return {
    disposition: "allow",
    path,
    starvationDetected: false,
    t2,
    overrodeModel: false,
  };
}

module.exports = {
  tier1Sanitize,
  tier2Classify,
  tier3ValidateAction,
  inspect,
};
