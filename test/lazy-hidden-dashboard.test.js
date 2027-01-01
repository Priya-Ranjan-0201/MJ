"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MJ_JS = fs.readFileSync(path.join(__dirname, "..", "app", "mj.js"), "utf8");

describe("Lazy dashboard on --hidden start", () => {
  it("guards dashboard ui/index.html loading behind ensureDashboardLoaded()", () => {
    assert.match(MJ_JS, /let dashboardLoaded = false;/);
    assert.match(MJ_JS, /function ensureDashboardLoaded\(\)/);
    const loadMatches = MJ_JS.match(/w\.loadFile\(path\.join\(__dirname, "ui", "index\.html"\)\)/g) || [];
    assert.equal(loadMatches.length, 1, "dashboard ui/index.html must only be loaded inside ensureDashboardLoaded()");
  });

  it("loads the dashboard only when show() is invoked or on non-hidden launch", () => {
    const showBlock = MJ_JS.slice(MJ_JS.indexOf("function show()"), MJ_JS.indexOf("function demo()"));
    assert.match(showBlock, /ensureDashboardLoaded\(\)/);
    const hiddenBlock = MJ_JS.slice(MJ_JS.indexOf("if (!isHiddenLaunch)"), MJ_JS.indexOf("const occupied ="));
    assert.match(hiddenBlock, /showFloatingBarOnHidden\(\)/);
    assert.match(hiddenBlock, /ensureDashboardLoaded\(\)/);
  });

  it("keeps only the single floating pill bar on --hidden launch without dashboard or duplicate orbWin", () => {
    const fnBlock = MJ_JS.slice(
      MJ_JS.indexOf("function showFloatingBarOnHidden()"),
      MJ_JS.indexOf("if (!isHiddenLaunch)"),
    );
    assert.match(fnBlock, /w\.hide\(\)/);
    assert.doesNotMatch(fnBlock, /ensureOrbWin\(\)/);
    assert.doesNotMatch(fnBlock, /ensureDashboardLoaded/);
    assert.doesNotMatch(fnBlock, /w\.loadFile/);
  });
});
