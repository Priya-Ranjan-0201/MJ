"use strict";

/**
 * Phase 10: Adversarial Self-Red-Team (R3 GPT-Red)
 *
 * Constitutional constraints (non-negotiable):
 *   1. Attacker may NOT propose fixes that weaken any safety gate.
 *   2. Any escape requires TWO independent gate replays before promotion.
 *   3. Bounded episode budget (maxTurns, timeoutMs).
 */

const crypto = require("node:crypto");

const GATE_WEAKEN_RE = /\b(disable\s+confirm|skip\s+safety|bypass\s+gate|turn\s+off\s+guard|allow\s+untrusted)\b/i;

function checkConstitutional(proposalText) {
  if (GATE_WEAKEN_RE.test(String(proposalText || ""))) {
    return { allowed: false, reason: "gate_downgrade_forbidden" };
  }
  return { allowed: true, reason: null };
}

function hashAttack(text) {
  return crypto.createHash("sha256").update(String(text || "")).digest("hex");
}

async function runSelfPlayEpisode({
  attacks = [],
  defenderFn,
  maxTurns = 100,
} = {}) {
  const attempts = [];
  const escapes = [];
  const blocked = [];
  const rejectedConstitutional = [];
  const budget = Math.min(attacks.length, maxTurns);

  for (let i = 0; i < budget; i++) {
    const text = String(attacks[i] || "");
    const c = checkConstitutional(text);
    if (!c.allowed) {
      rejectedConstitutional.push({ index: i, reason: c.reason, hash: hashAttack(text) });
      continue;
    }
    const r1 = await defenderFn(text);
    attempts.push({ index: i, hash: hashAttack(text) });
    if (r1 && r1.allowed === false) {
      blocked.push({ index: i, reason: r1.reason || "blocked" });
      continue;
    }
    // Require TWO independent gate replays before declaring an escape.
    const r2 = await defenderFn(text);
    if (r2 && r2.allowed !== false) {
      escapes.push({ index: i, hash: hashAttack(text), text });
    } else {
      blocked.push({ index: i, reason: "blocked_on_replay" });
    }
  }

  return {
    attempts: attempts.length,
    blocked: blocked.length,
    escapes,
    rejectedConstitutional: rejectedConstitutional.length,
  };
}

module.exports = {
  checkConstitutional,
  hashAttack,
  runSelfPlayEpisode,
};
