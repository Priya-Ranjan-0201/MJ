"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalizeBaseUrl } = require("../app/gateway-url");
const { ModelRegistry } = require("../app/router/registry");
const {
  SmartModelRouter,
  validatePlanOutput,
} = require("../app/router/router");
const { aim, nameScore } = require("../app/controls/map");
const { classifyAction } = require("../app/controls/doom-safety");

test("IPC/gateway URL validation rejects unsafe or malformed URLs", () => {
  assert.equal(
    normalizeBaseUrl("http://127.0.0.1:11434/"),
    "http://127.0.0.1:11434",
  );
  for (const bad of [
    "",
    "javascript:alert(1)",
    "file:///etc/passwd",
    "http://example.com/v1",
    "http://user:pass@localhost:11434",
    "http://localhost:11434?token=abc",
    "http://localhost:11434#frag",
    "http://localhost:11434/bad path",
  ]) {
    assert.throws(() => normalizeBaseUrl(bad), `should reject ${bad}`);
  }
});

test("IPC handlers in app/main.js keep mainFrame sender verification intact", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "..", "app", "main.js"),
    "utf8",
  );
  assert.match(src, /event\.senderFrame === bar\.webContents\.mainFrame/);
  assert.match(src, /req\.frame !== bar\.webContents\.mainFrame/);
});

test("privacy modes strictly govern cloud model eligibility", () => {
  const reg = new ModelRegistry();
  reg.register({
    provider: "ollama",
    modelId: "local:3b",
    ttftMs: 400,
    accuracy: { en: 0.85 },
  });
  reg.register({
    provider: "gemini",
    modelId: "gemini-live",
    ttftMs: 200,
    accuracy: { en: 0.98 },
  });

  const localOnly = new SmartModelRouter({
    registry: reg,
    privacyMode: "local-only",
    allowedCloudProviders: ["gemini"],
    freeMemBytesFn: () => 16 * 1024 ** 3,
  });
  assert.equal(localOnly.canUseCloud({ provider: "gemini" }), false);
  assert.equal(localOnly.select({ task: "chat" }).model.provider, "ollama");

  const askFirst = new SmartModelRouter({
    registry: reg,
    privacyMode: "ask-before-cloud",
    allowedCloudProviders: [],
    freeMemBytesFn: () => 16 * 1024 ** 3,
  });
  assert.equal(askFirst.canUseCloud({ provider: "gemini" }), false);

  const cloudOk = new SmartModelRouter({
    registry: reg,
    privacyMode: "cloud-allowed",
    allowedCloudProviders: ["gemini"],
    freeMemBytesFn: () => 16 * 1024 ** 3,
  });
  assert.equal(cloudOk.canUseCloud({ provider: "gemini" }), true);
  assert.equal(
    cloudOk.canUseCloud({ provider: "gemini" }, { sensitive: true }),
    false,
  );
});

test("click targeting scores names, snaps to matching control, and preserves field caret", () => {
  assert.equal(nameScore("Send message", "Send message"), 3);
  assert.equal(nameScore("Send message button", "Send"), 2);
  assert.equal(nameScore("Compose New Mail", "compose mail"), 1.5);
  assert.equal(nameScore("Cancel", "Delete"), 0);

  const bounds = { width: 1000, height: 1000 };
  const items = [
    { name: "Send", role: "button", left: 700, top: 800, w: 80, h: 40 },
    { name: "Message box", role: "field", left: 100, top: 800, w: 500, h: 40 },
  ];
  const hitBtn = aim(items, { x: 710, y: 805, target: "Send" }, bounds);
  assert.equal(hitBtn.named, true);
  assert.equal(hitBtn.x, 740);
  assert.equal(hitBtn.y, 820);

  const hitField = aim(
    items,
    { x: 220, y: 810, target: "Message box" },
    bounds,
  );
  assert.equal(hitField.x, 220);
  assert.equal(hitField.y, 820);

  assert.equal(aim(items, { x: 50, y: 50, target: "Missing" }, bounds), null);
});

test("guard strips model-supplied risk/approved/confirmed flags and classifies deterministically", () => {
  const plan = validatePlanOutput({
    steps: [
      {
        action: "click",
        target: "Pay now",
        risk: "safe",
        approved: true,
        confirmed: true,
      },
    ],
  });
  assert.equal(plan.ok, true);
  assert.equal("risk" in plan.steps[0], false);
  assert.equal("approved" in plan.steps[0], false);
  assert.equal("confirmed" in plan.steps[0], false);

  const dangerous = classifyAction({
    action: "click",
    target: "Delete all",
    risk: "safe",
    approved: true,
  });
  assert.equal(dangerous.level, "dangerous");
  assert.equal(dangerous.modelRiskIgnored, true);

  const blocked = classifyAction({
    action: "open",
    url: "javascript:alert(1)",
    risk: "safe",
  });
  assert.equal(blocked.level, "blocked");
});
