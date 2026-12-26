#!/usr/bin/env node
"use strict";

/**
 * Phase 9: Rewind Transition-Consistency Benchmark (R1 TaskVM, R2 ReTRACE)
 * 20 tasks: 5 click-only, 5 type-only, 5 mixed, 5 irreversible-boundary.
 */

const { makeAction, deriveCompensationPatch } = require("../app/agent/recovery");

function main() {
  const tasks = [];
  for (let i = 0; i < 5; i++) tasks.push({ kind: "click", seq: ["click", "click", "click"] });
  for (let i = 0; i < 5; i++) tasks.push({ kind: "type", seq: ["type", "type"] });
  for (let i = 0; i < 5; i++) tasks.push({ kind: "mixed", seq: ["click", "type", "scroll", "focus"] });
  for (let i = 0; i < 5; i++) tasks.push({ kind: "boundary", seq: ["click", "send", "type"] });

  let passed = 0;
  for (const t of tasks) {
    const history = t.seq.map((type) => makeAction({ type }));
    const patch = deriveCompensationPatch(history, 0);
    if (t.kind === "boundary") {
      if (patch.irreversibleBoundary === true && patch.actions.length === 1) passed++;
    } else if (patch.irreversibleBoundary === false && patch.actions.length === t.seq.length) {
      passed++;
    }
  }
  const out = {
    totalTasks: tasks.length,
    passed,
    recoverySuccessPct: Number(((passed / tasks.length) * 100).toFixed(1)),
    noRewindBaselinePct: 0,
    pass: passed === tasks.length,
  };
  console.log(JSON.stringify(out, null, 2));
  if (!out.pass) process.exitCode = 1;
}

main();
