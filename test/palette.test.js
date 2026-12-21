const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

test("unified design tokens pass all WCAG AA contrast thresholds", () => {
  const tokens = JSON.parse(
    fs.readFileSync(path.join(ROOT, "build", "brand", "tokens.json"), "utf8"),
  );
  const css = fs.readFileSync(
    path.join(ROOT, "app", "design-tokens.css"),
    "utf8",
  );
  assert.equal(tokens.source, "app/design-tokens.css");
  assert.ok(tokens.contrastChecks.length >= 18);
  for (const p of tokens.contrastChecks) {
    assert.equal(
      p.pass,
      true,
      `WCAG FAIL: ${p.name} (${p.ratio}:1 < ${p.min})`,
    );
    assert.ok(
      css.toUpperCase().includes(p.fg.toUpperCase()) ||
        p.fg.toUpperCase() === "#FFFFFF",
      `foreground token ${p.fg} (${p.name}) missing from app/design-tokens.css`,
    );
    assert.ok(
      css.toUpperCase().includes(p.bg.toUpperCase()),
      `background token ${p.bg} (${p.name}) missing from app/design-tokens.css`,
    );
  }
});

test("every MJ HTML window loads mj-palette.css", () => {
  const htmlFiles = [
    "app/ui/index.html",
    "app/ui/orb.html",
    "app/bar.html",
    "app/setup.html",
    "app/island.html",
    "app/pulse.html",
    "app/helper.html",
    "app/coach.html",
    "app/menu.html",
    "app/overlay.html",
    "app/controls/review.html",
  ];
  for (const rel of htmlFiles) {
    const html = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(
      html.includes("mj-palette.css") || html.includes("tokens.css"),
      `${rel} is missing mj-palette.css or tokens.css`,
    );
  }
});

test("MJ master SVG uses only declared brand mark hex colors", () => {
  const tokens = JSON.parse(
    fs.readFileSync(path.join(ROOT, "build", "brand", "tokens.json"), "utf8"),
  );
  const svg = fs.readFileSync(
    path.join(ROOT, "build", "brand", "source", "mj-mark.svg"),
    "utf8",
  );
  const allowed = new Set(
    (tokens.brandMarkAllowed || []).map((c) => c.toUpperCase()),
  );
  const found = (svg.match(/#[0-9A-Fa-f]{6}/g) || []).map((c) =>
    c.toUpperCase(),
  );
  assert.ok(found.length > 0);
  for (const c of found) {
    assert.ok(allowed.has(c), `disallowed non-palette color in mj-mark.svg: ${c}`);
  }
});
