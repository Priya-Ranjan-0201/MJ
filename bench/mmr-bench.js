#!/usr/bin/env node
"use strict";

/**
 * Phase 13: MMR Consent Ledger Benchmark (R7, R9, R12)
 * Measures real proof size (~log2(n)) and verification latency (us) at n = 1,000.
 */

const { ConsentLedger, verifyInclusion } = require("../app/ledger/mmr");

function main() {
  const N = 1000;
  const ledger = new ConsentLedger();
  const ids = [];
  const tAppend = performance.now();
  for (let i = 0; i < N; i++) {
    const r = ledger.append({ actionType: i % 100 === 0 ? "pay" : "normal", actionHash: `h_${i}` });
    ids.push(r.consentId);
  }
  const appendMs = performance.now() - tAppend;
  const anchor = ledger.anchorExternal("bench-witness");

  const proof = ledger.proveInclusion(ids[500]);
  const verifyRuns = 1000;
  const tVerify = performance.now();
  let ok = true;
  for (let i = 0; i < verifyRuns; i++) {
    if (!verifyInclusion(proof, anchor.root)) ok = false;
  }
  const verifyUs = ((performance.now() - tVerify) * 1000) / verifyRuns;

  // 1-bit tamper check
  const tampered = { ...proof, leafHash: (proof.leafHash[0] === "0" ? "1" : "0") + proof.leafHash.slice(1) };
  const tamperDetected = verifyInclusion(tampered, anchor.root) === false;

  console.log(
    JSON.stringify(
      {
        records: N,
        appendTotalMs: Number(appendMs.toFixed(2)),
        proofHashes: proof.auditPath.length,
        expectedApproxLog2: Math.ceil(Math.log2(N)),
        verifyMeanUs: Number(verifyUs.toFixed(2)),
        verifyOk: ok,
        tamperDetected,
        pass: ok && tamperDetected && verifyUs < 500,
      },
      null,
      2,
    ),
  );
}

main();
