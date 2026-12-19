/**
 * MJ Smart Local-and-Cloud Model Router (Part 3).
 *
 * Scoring policy (weights from config/router-policy.json):
 *   1. Instant lane (no model, < 100 ms)
 *   2. Small local model (Ollama)
 *   3. Local vision model (only when screen needed)
 *   4. Larger local model (multi-step planning)
 *   5. Cloud model (only when privacy allows & within limits)
 *
 * Safety invariants:
 *   - `local-only` never touches any cloud provider.
 *   - Sensitive content never races or goes to cloud automatically.
 *   - Models exceeding available RAM budget are skipped.
 *   - Structured action validation strips any model-supplied `risk` field.
 */
"use strict";

const os = require("node:os");
const policyDefaults = require("../../config/router-policy.json");

function validatePlanOutput(obj) {
  if (!obj || typeof obj !== "object" || !Array.isArray(obj.steps)) {
    return { ok: false, error: "plan must be an object with a steps array" };
  }
  const cleanSteps = [];
  for (const s of obj.steps.slice(0, 8)) {
    if (!s || typeof s !== "object" || typeof s.action !== "string" || !s.action.trim()) {
      return { ok: false, error: "each step requires a non-empty string action" };
    }
    // Strip any model-supplied risk/approved flags — the safety gate decides!
    const { risk: _r, approved: _a, confirmed: _c, ...rest } = s;
    cleanSteps.push(rest);
  }
  return { ok: true, steps: cleanSteps };
}

class SmartModelRouter {
  constructor({
    registry,
    policy = policyDefaults,
    privacyMode = "ask-before-cloud", // "local-only" | "ask-before-cloud" | "cloud-allowed"
    allowedCloudProviders = [],
    freeMemBytesFn = () => os.freemem(),
    onBattery = false,
  } = {}) {
    this.registry = registry;
    this.policy = policy;
    this.privacyMode = privacyMode;
    this.allowedCloudProviders = new Set(allowedCloudProviders);
    this.freeMemBytesFn = freeMemBytesFn;
    this.onBattery = Boolean(onBattery);
    this.pinned = new Map(); // task -> modelKey
    this.excluded = new Set();
    this.dailyCloudCalls = 0;
    this.dayStamp = new Date().toISOString().slice(0, 10);
  }

  _resetDayIfNeeded() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== this.dayStamp) {
      this.dayStamp = today;
      this.dailyCloudCalls = 0;
    }
  }

  canUseCloud(provider, sensitive = false) {
    this._resetDayIfNeeded();
    if (sensitive) return false;
    if (this.privacyMode === "local-only") return false;
    if (this.privacyMode === "ask-before-cloud" && !this.allowedCloudProviders.has(provider)) return false;
    if (this.dailyCloudCalls >= (this.policy.limits?.dailyCloudCalls ?? 200)) return false;
    return true;
  }

  _fitsInMemory(m) {
    if (m.runtime !== "local" || !m.sizeBytes) return true;
    const free = this.freeMemBytesFn();
    // Require 1.25x model file size headroom (or 1.4x on battery)
    const mult = this.onBattery ? 1.4 : 1.25;
    return m.sizeBytes * mult <= free;
  }

  scoreCandidate(m, { task = "intent", language = "en", needsVision = false } = {}) {
    const w = this.policy.weights;
    const acc = Number(m.accuracy?.[language] ?? m.accuracy?.en ?? 0.5);
    const minAcc = Number(this.policy.minAccuracy?.[task] ?? 0.5);
    if (needsVision && !m.supportsVision) return -1;
    if (acc < minAcc) return -1;
    if (!this._fitsInMemory(m)) return -1;

    const latencyScore = Math.max(0, Math.min(1, 1 - m.ttftMs / 10_000));
    const privacyScore = m.privacy === "local" ? 1.0 : 0.35;
    const costScore = m.costPerRequest === 0 ? 1.0 : Math.max(0, 1 - m.costPerRequest * 100);
    const warmBonus = m.loaded ? 0.08 : 0;

    return (
      w.latency * latencyScore +
      w.accuracy * acc +
      w.privacy * privacyScore +
      w.cost * costScore +
      warmBonus
    );
  }

  select({
    task = "intent",
    language = "en",
    needsVision = false,
    sensitive = false,
    instantMatch = null,
  } = {}) {
    const t0 = performance.now();
    // Lane 1: Instant no-model route
    if (instantMatch) {
      return {
        lane: "instant",
        model: null,
        reason: "matched local instant command (< 100 ms, no model needed)",
        routeMs: Math.round((performance.now() - t0) * 1000) / 1000,
      };
    }

    const pinnedKey = this.pinned.get(task);
    if (pinnedKey && !this.excluded.has(pinnedKey)) {
      const pm = this.registry.get(pinnedKey);
      if (
        pm &&
        this.registry.isAvailable(pm) &&
        this._fitsInMemory(pm) &&
        (pm.privacy === "local" || this.canUseCloud(pm.provider, sensitive))
      ) {
        return {
          lane: pm.privacy === "local" ? "local-pinned" : "cloud-pinned",
          model: pm,
          reason: `pinned by user for task '${task}'`,
          routeMs: Math.round((performance.now() - t0) * 1000) / 1000,
        };
      }
    }

    const candidates = [];
    for (const m of this.registry.list()) {
      if (this.excluded.has(m.key)) continue;
      if (!this.registry.isAvailable(m)) continue;
      if (m.privacy !== "local" && !this.canUseCloud(m.provider, sensitive)) continue;
      const score = this.scoreCandidate(m, { task, language, needsVision });
      if (score >= 0) candidates.push({ model: m, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const routeMs = Math.round((performance.now() - t0) * 1000) / 1000;

    if (!candidates.length) {
      const help =
        this.privacyMode === "local-only"
          ? "No local model fits this task/memory budget. Install a smaller Ollama model or allow a cloud provider."
          : "No allowed model met the accuracy/availability bar. Check Ollama or allow a cloud provider.";
      return { lane: "none", model: null, reason: help, candidates: [], routeMs };
    }

    const winner = candidates[0];
    return {
      lane: winner.model.privacy === "local" ? (needsVision ? "local-vision" : "local") : "cloud",
      model: winner.model,
      score: Math.round(winner.score * 1000) / 1000,
      candidates: candidates.map((c) => ({ key: c.model.key, score: Math.round(c.score * 1000) / 1000 })),
      reason: `highest score (${winner.score.toFixed(3)}) for task='${task}' lang='${language}' privacy='${this.privacyMode}'`,
      routeMs,
    };
  }

  /**
   * Execute with automatic fallback chain + circuit breaker.
   * `invoker(model, signal)` executes one candidate and returns output.
   */
  async runWithFallback(req, invoker) {
    const decision = this.select(req);
    if (decision.lane === "instant" || !decision.candidates?.length) return decision;
    const errors = [];
    const perTaskLimit = this.policy.limits?.perTaskCloudCalls ?? 8;
    let cloudUsed = 0;

    for (const cand of decision.candidates) {
      const m = this.registry.get(cand.key);
      if (!m) continue;
      if (m.privacy !== "local") {
        if (cloudUsed >= perTaskLimit || !this.canUseCloud(m.provider, req.sensitive)) continue;
        cloudUsed++;
        this.dailyCloudCalls++;
      }
      const t0 = performance.now();
      try {
        const output = await invoker(m, null);
        this.registry.recordSuccess(m.key, performance.now() - t0);
        return { ...decision, model: m, output, fallbackErrors: errors };
      } catch (err) {
        this.registry.recordFailure(m.key, this.policy.circuitBreaker);
        errors.push({ key: m.key, error: err.message });
      }
    }
    return { lane: "none", model: null, reason: "All candidate models failed.", fallbackErrors: errors };
  }

  /**
   * Optional race mode (OFF by default). Never races when sensitive or local-only.
   */
  async race(req, invoker) {
    if (req.sensitive || this.privacyMode === "local-only") {
      return await this.runWithFallback(req, invoker);
    }
    const decision = this.select(req);
    if (!decision.candidates || decision.candidates.length < 2) {
      return await this.runWithFallback(req, invoker);
    }
    const localCand = decision.candidates.find((c) => this.registry.get(c.key)?.privacy === "local");
    const cloudCand = decision.candidates.find((c) => this.registry.get(c.key)?.privacy !== "local");
    if (!localCand || !cloudCand) return await this.runWithFallback(req, invoker);

    const racers = [this.registry.get(localCand.key), this.registry.get(cloudCand.key)];
    const controllers = racers.map(() => new AbortController());
    const t0 = performance.now();
    try {
      const winner = await Promise.any(
        racers.map(async (m, idx) => {
          const out = await invoker(m, controllers[idx].signal);
          controllers.forEach((c, j) => {
            if (j !== idx) c.abort();
          });
          this.registry.recordSuccess(m.key, performance.now() - t0);
          return { lane: m.privacy === "local" ? "local-race" : "cloud-race", model: m, output: out };
        }),
      );
      return winner;
    } catch {
      return { lane: "none", model: null, reason: "Both raced models failed." };
    }
  }
}

module.exports = { SmartModelRouter, validatePlanOutput };
