"use strict";

/**
 * Phase 13: Tamper-Evident MMR Consent Ledger (R7, R8, R9, R10, R12)
 *
 * - Streaming append-only Merkle tree / MMR-style root & logarithmic inclusion proofs.
 * - High-risk consent (pay, delete, mass_send) triggers immediate anchor flag (R7).
 * - Routine consent queues for hourly batch anchor.
 * - Tamper detection: flipping 1 bit invalidates the inclusion proof cleanly.
 */

const crypto = require("node:crypto");

const HIGH_RISK = new Set(["pay", "delete", "delete_permanent", "mass_send"]);

function sha256Hex(data) {
  return crypto.createHash("sha256").update(String(data)).digest("hex");
}

function hashPair(a, b) {
  return sha256Hex(`${a}:${b}`);
}

class ConsentLedger {
  constructor() {
    this.receipts = [];
    this.leaves = [];
    this.anchors = [];
    this.pendingAnchor = false;
  }

  append(receipt = {}) {
    const normalized = {
      consentId: receipt.consentId || `cns_${crypto.randomUUID()}`,
      actionHash: receipt.actionHash || sha256Hex("unknown"),
      actionType: receipt.actionType || "normal",
      speakerEmbeddingHash: receipt.speakerEmbeddingHash || null,
      livenessScore: receipt.livenessScore ?? null,
      mfaReceipt: receipt.mfaReceipt || null,
      timestamp: receipt.timestamp || new Date().toISOString(),
    };
    const leafHash = sha256Hex(JSON.stringify(normalized));
    const index = this.leaves.length;
    this.receipts.push(normalized);
    this.leaves.push(leafHash);

    const immediateAnchorRequired = HIGH_RISK.has(String(normalized.actionType).toLowerCase());
    if (immediateAnchorRequired) {
      this.pendingAnchor = true;
    }

    return {
      index,
      consentId: normalized.consentId,
      leafHash,
      root: this.getRoot(),
      immediateAnchorRequired,
    };
  }

  getRoot() {
    if (this.leaves.length === 0) return sha256Hex("EMPTY_LEDGER");
    let level = [...this.leaves];
    while (level.length > 1) {
      const next = [];
      for (let i = 0; i < level.length; i += 2) {
        if (i + 1 < level.length) next.push(hashPair(level[i], level[i + 1]));
        else next.push(level[i]);
      }
      level = next;
    }
    return level[0];
  }

  proveInclusion(consentId) {
    const idx = this.receipts.findIndex((r) => r.consentId === consentId);
    if (idx < 0) return null;
    const auditPath = [];
    let level = [...this.leaves];
    let pos = idx;
    while (level.length > 1) {
      const isRight = pos % 2 === 1;
      const siblingIdx = isRight ? pos - 1 : pos + 1;
      if (siblingIdx < level.length) {
        auditPath.push({ side: isRight ? "left" : "right", hash: level[siblingIdx] });
      }
      const next = [];
      for (let i = 0; i < level.length; i += 2) {
        if (i + 1 < level.length) next.push(hashPair(level[i], level[i + 1]));
        else next.push(level[i]);
      }
      level = next;
      pos = Math.floor(pos / 2);
    }
    return {
      consentId,
      leafHash: this.leaves[idx],
      auditPath,
      root: level[0],
      ledgerSize: this.leaves.length,
    };
  }

  anchorExternal(witnessLabel = "external-witness") {
    const epoch = {
      root: this.getRoot(),
      ledgerSize: this.leaves.length,
      witness: witnessLabel,
      anchoredAt: new Date().toISOString(),
    };
    this.anchors.push(epoch);
    this.pendingAnchor = false;
    return epoch;
  }
}

function verifyInclusion(proof, anchoredRoot) {
  if (!proof || !proof.leafHash || !Array.isArray(proof.auditPath)) return false;
  let cur = proof.leafHash;
  for (const step of proof.auditPath) {
    cur = step.side === "left" ? hashPair(step.hash, cur) : hashPair(cur, step.hash);
  }
  return cur === anchoredRoot;
}

module.exports = {
  ConsentLedger,
  verifyInclusion,
  sha256Hex,
};
