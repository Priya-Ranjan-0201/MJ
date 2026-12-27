"use strict";

/**
 * Colour-preservation guard for the Glass UI run.
 * Fails if:
 *  1. proof/artifacts/colors-baseline.json SHA-256 mismatches.
 *  2. Any baseline colour token value in app/ui/tokens.css, app/design-tokens.css,
 *     app/ui/orb-hud.js, app/ui/cursor-overlay.html, or assets/icon.svg changed.
 *  3. app/ui/glass.css introduces any literal hex colour not in the baseline
 *     (neutral black/white #000/#FFF are always allowed for highlights/shadows/grain).
 */

const assert = require("node:assert/strict");
const { describe, it } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const BASELINE_JSON = path.join(ROOT, "proof", "artifacts", "colors-baseline.json");
const BASELINE_SHA = path.join(ROOT, "proof", "artifacts", "colors-baseline.sha256");
const GLASS_CSS = path.join(ROOT, "app", "ui", "glass.css");

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const NEUTRAL_HEX = new Set(["#000", "#000000", "#FFF", "#FFFFFF"]);
const VAR_RE = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;

function extractVars(content) {
  const vars = {};
  let m;
  while ((m = VAR_RE.exec(content)) !== null) {
    const name = m[1];
    const value = m[2].trim();
    if (/#[0-9a-fA-F]{3,8}|rgba?\(|hsl/i.test(value)) {
      if (!vars[name]) vars[name] = [];
      if (!vars[name].includes(value)) vars[name].push(value);
    }
  }
  return vars;
}

describe("Glass UI colour baseline preservation", () => {
  it("matches colors-baseline.json SHA-256", () => {
    assert.ok(fs.existsSync(BASELINE_JSON), "colors-baseline.json missing");
    assert.ok(fs.existsSync(BASELINE_SHA), "colors-baseline.sha256 missing");
    const raw = fs.readFileSync(BASELINE_JSON, "utf8");
    const expected = fs.readFileSync(BASELINE_SHA, "utf8").trim().split(/\s+/)[0];
    const actual = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
    assert.equal(actual, expected, "colors-baseline.json SHA-256 mismatch");
  });

  it("keeps every baseline colour token unchanged across core palette files", () => {
    const baseline = JSON.parse(fs.readFileSync(BASELINE_JSON, "utf8"));
    for (const [rel, data] of Object.entries(baseline.files)) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      const currentVars = extractVars(content);
      for (const [varName, values] of Object.entries(data.vars)) {
        assert.deepEqual(
          currentVars[varName],
          values,
          `Baseline colour token ${varName} changed in ${rel}`,
        );
      }
      const currentHexes = new Set((content.match(HEX_RE) || []).map((h) => h.toUpperCase()));
      for (const hex of data.hexes) {
        assert.ok(currentHexes.has(hex), `Baseline hex ${hex} removed from ${rel}`);
      }
    }
  });

  it("adds zero new hues in app/ui/glass.css", () => {
    if (!fs.existsSync(GLASS_CSS)) return;
    const baseline = JSON.parse(fs.readFileSync(BASELINE_JSON, "utf8"));
    const allowed = new Set([...baseline.allHexes, ...NEUTRAL_HEX]);
    const css = fs.readFileSync(GLASS_CSS, "utf8");
    const found = (css.match(HEX_RE) || []).map((h) => h.toUpperCase());
    const illegal = [...new Set(found.filter((h) => !allowed.has(h)))];
    assert.deepEqual(illegal, [], `New hex colour(s) introduced in glass.css: ${illegal.join(", ")}`);
  });
});
