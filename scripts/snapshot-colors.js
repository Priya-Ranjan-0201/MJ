"use strict";

/**
 * Snapshot every MJ colour token and palette literal BEFORE glass UI edits.
 * Outputs:
 *   - proof/artifacts/colors-baseline.json
 *   - proof/artifacts/colors-baseline.sha256
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "proof", "artifacts");
const OUT_JSON = path.join(OUT_DIR, "colors-baseline.json");
const OUT_SHA = path.join(OUT_DIR, "colors-baseline.sha256");

const SOURCES = [
  "app/ui/tokens.css",
  "app/design-tokens.css",
  "app/ui/orb-hud.js",
  "app/ui/cursor-overlay.html",
  "assets/icon.svg",
];

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const RGB_RE = /rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*[\d.]+)?\s*\)/g;
const VAR_RE = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;

function extractTokens(content) {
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
  const hexes = [...new Set((content.match(HEX_RE) || []).map((h) => h.toUpperCase()))].sort();
  const rgbs = [...new Set(content.match(RGB_RE) || [])].sort();
  return { vars, hexes, rgbs };
}

function main() {
  const files = {};
  const allHexes = new Set();
  for (const rel of SOURCES) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const text = fs.readFileSync(abs, "utf8");
    const extracted = extractTokens(text);
    files[rel] = extracted;
    for (const h of extracted.hexes) allHexes.add(h);
  }

  const snapshot = {
    schema: "mj.colors-baseline.v1",
    generatedAt: new Date().toISOString(),
    sources: SOURCES,
    allHexes: [...allHexes].sort(),
    files,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const json = JSON.stringify(snapshot, null, 2) + "\n";
  fs.writeFileSync(OUT_JSON, json, "utf8");
  const sha = crypto.createHash("sha256").update(json, "utf8").digest("hex");
  fs.writeFileSync(OUT_SHA, `${sha}  colors-baseline.json\n`, "utf8");

  console.log(`Wrote ${OUT_JSON}`);
  console.log(`SHA-256: ${sha}`);
  console.log(`Total unique hex colours captured: ${snapshot.allHexes.length}`);
}

main();
