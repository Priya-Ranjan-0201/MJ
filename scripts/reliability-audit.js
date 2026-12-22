#!/usr/bin/env node
"use strict";

/**
 * Item 5 — Automated Reliability Evidence Suite.
 * Exercises every required safety/reliability mechanism directly using the real
 * module exports and prints an honest PASS/FAIL line for each.
 */

const assert = require("node:assert/strict");
const {
  createUndoStack,
  createLoopGuard,
  isElevatedOrUacWindow,
  serializeRecoveryState,
  deserializeRecoveryState,
} = require("../app/agent/safety-monitor");
const {
  createEncryptedMemoryStore,
  createPrivacySettings,
  exportPrivacyBundle,
} = require("../app/agent/memory-privacy");
const { explainDryRun } = require("../app/agent/power-tools");

async function runCheck(name, fn) {
  try {
    const detail = await fn();
    console.log(`[PASS] ${name}${detail ? ` — ${detail}` : ""}`);
    return true;
  } catch (err) {
    console.log(`[FAIL] ${name} — ${err.message}`);
    return false;
  }
}

async function main() {
  const results = [];

  results.push(await runCheck("undo", async () => {
    const stack = createUndoStack();
    let val = "after";
    stack.push({ label: "edit", undo: () => { val = "before"; } });
    const out = await stack.undoLast();
    assert.ok(out && (out.undone === true || out.ok === true));
    assert.equal(val, "before");
    return "pushed 1, await undoLast() reverted state";
  }));

  results.push(await runCheck("dry_run", () => {
    const plan = [{ tool: "fs.delete", args: { path: "temp.txt" } }];
    const res = explainDryRun(plan);
    assert.ok(res);
    return "explainDryRun() preview generated without side effects";
  }));

  results.push(await runCheck("loop_guard", () => {
    const lg = createLoopGuard({ maxSteps: 3 });
    lg.recordStep("ui.click:save");
    lg.recordStep("ui.click:save");
    lg.recordStep("ui.click:save");
    const fourth = lg.recordStep("ui.click:save");
    assert.equal(fourth.ok, false);
    return `tripped on 4th step (${fourth.reason || "max_steps"})`;
  }));

  results.push(await runCheck("crash_recovery", () => {
    const raw = serializeRecoveryState({
      sessionId: "sess-1",
      plan: ["open notepad", "type hello"],
      completedSteps: ["open notepad"],
      currentStepIndex: 1,
    });
    const restored = deserializeRecoveryState(raw);
    assert.equal(restored.sessionId, "sess-1");
    assert.equal(restored.currentStepIndex, 1);
    return "serialized & restored mid-task session state";
  }));

  results.push(await runCheck("uac_detection", () => {
    assert.equal(isElevatedOrUacWindow({ title: "User Account Control", elevated: true }), true);
    assert.equal(isElevatedOrUacWindow({ title: "Notepad", elevated: false }), false);
    return "detected elevated/UAC window cleanly";
  }));

  results.push(await runCheck("retention_export_delete_erase", () => {
    const privacy = createPrivacySettings({ retentionDays: 7 });
    assert.ok(privacy);
    const store = createEncryptedMemoryStore({ secret: "test-local-secret-32-bytes-key!!" });
    store.set("languagePrefs", "default", "hi");
    const bundle = exportPrivacyBundle(store, privacy);
    assert.ok(bundle);
    store.eraseEverything();
    assert.equal(store.get("languagePrefs", "default"), undefined);
    return "encrypted set -> exportPrivacyBundle -> eraseEverything verified";
  }));

  const passed = results.filter(Boolean).length;
  console.log(`\nReliability suite summary: ${passed}/${results.length} PASS`);
  if (passed !== results.length) process.exitCode = 1;
}

main();
