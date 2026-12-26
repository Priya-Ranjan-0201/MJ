#!/usr/bin/env node
"use strict";

/**
 * FIX-16: CycloneDX-lite JSON SBOM generator from package-lock.json (zero extra deps).
 */

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8"));

const components = [];
for (const [pkgPath, meta] of Object.entries(lock.packages || {})) {
  if (!pkgPath) continue;
  const name = pkgPath.replace(/^.*node_modules\//, "");
  components.push({
    type: "library",
    name,
    version: meta.version || "unknown",
    license: meta.license || "UNKNOWN",
    dev: Boolean(meta.dev),
  });
}

const sbom = {
  bomFormat: "MJ-SBOM-lite",
  generatedAt: new Date().toISOString(),
  metadata: { component: { name: pkg.name, version: pkg.version } },
  componentCount: components.length,
  components,
};

const outPath = path.join(ROOT, "proof", "artifacts", "sbom.json");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(sbom, null, 2) + "\n", "utf8");
console.log(`SBOM_OK components=${components.length} out=proof/artifacts/sbom.json`);
