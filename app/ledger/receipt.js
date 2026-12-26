"use strict";

/**
 * Phase 13 extension: Voice-Bound Visual-State Consent Binding (R7, R8)
 *
 * Binds user consent to the exact SHA-256 digest of the cropped screen region
 * visible at confirmation time. Rejects if the screen drifted or region changed.
 */

const crypto = require("node:crypto");

function computeVisualDigest(regionData) {
  return `sha256:${crypto.createHash("sha256").update(regionData || "").digest("hex")}`;
}

function createVisualConsentReceipt({ consentId, actionHash, targetRegion }) {
  return {
    consentId: consentId || `cns_${crypto.randomUUID()}`,
    actionHash: actionHash || null,
    visualStateDigest: computeVisualDigest(targetRegion),
    timestamp: new Date().toISOString(),
  };
}

function verifyVisualBinding(receipt, currentRegion) {
  if (!receipt || !receipt.visualStateDigest) {
    return { valid: false, reason: "missing_visual_digest" };
  }
  const actual = computeVisualDigest(currentRegion);
  if (actual !== receipt.visualStateDigest) {
    return {
      valid: false,
      reason: "visual_state_changed",
      expected: receipt.visualStateDigest,
      actual,
    };
  }
  return { valid: true, reason: null, digest: actual };
}

module.exports = {
  computeVisualDigest,
  createVisualConsentReceipt,
  verifyVisualBinding,
};
