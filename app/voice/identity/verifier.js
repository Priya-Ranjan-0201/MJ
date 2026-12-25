"use strict";

/**
 * Phase 11: Voice Fingerprint Lock & Liveness Policy (R4)
 *
 * Security invariants:
 *   - ANY replay / TTS / RVC liveness signal -> REJECT (never fall back to speaker-only).
 *   - High-risk actions (pay, delete, mass-send) ALWAYS escalate to MFA.
 *   - Zero audio leaves the machine.
 */

const HIGH_RISK_ACTIONS = new Set(["pay", "delete", "delete_permanent", "mass_send", "shutdown", "format"]);

function verifyConfirmation({
  speakerScore = 0,
  threshold = 0.78,
  livenessScore = 0,
  attackType = null,
  actionType = "normal",
  embeddingHash = null,
} = {}) {
  const livenessPass = !attackType && livenessScore >= 0.5;
  const speakerPass = speakerScore >= threshold;

  let decision = "reject";
  if (!livenessPass) {
    decision = "reject";
  } else if (!speakerPass) {
    decision = "reject";
  } else if (HIGH_RISK_ACTIONS.has(String(actionType || "").toLowerCase())) {
    decision = "escalate_mfa";
  } else {
    decision = "accept";
  }

  return {
    speakerMatch: { score: speakerScore, threshold, pass: speakerPass },
    liveness: { score: livenessScore, pass: livenessPass, attackType: attackType || null },
    decision,
    receipt: {
      embeddingHash,
      livenessScore,
      timestamp: new Date().toISOString(),
    },
  };
}

module.exports = {
  HIGH_RISK_ACTIONS,
  verifyConfirmation,
};
