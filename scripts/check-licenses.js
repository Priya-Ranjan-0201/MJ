/**
 * H6 License Compliance Scanner — inspects package.json and installed
 * node_modules/* (including @scope/*) package.json license fields.
 *
 * Allowed: MIT, ISC, BSD*, Apache-2.0, CC0*, 0BSD, Unlicense, BlueOak*, MPL-2.0.
 * Exits 1 on unknown, GPL, AGPL, LGPL, or incompatible licenses.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ALLOWED_RE =
  /^(?:MIT|ISC|0BSD|Unlicense|CC0-1\.0|CC-BY-4\.0|Apache-2\.0|BlueOak-1\.0\.0|MPL-2\.0|BSD(?:-[0-9A-Za-z.-]+)?|Python-2\.0)$/i;

// Explicitly reviewed transitive dev/build-only packages (never shipped in app.asar).
const REVIEWED_DEV_ALLOWLIST = Object.freeze({
  "truncate-utf8-bytes@1.0.2": {
    license: "WTFPL",
    scope: "dev/build-only",
    chain: "electron-builder -> builder-util -> sanitize-filename -> truncate-utf8-bytes",
    reviewedDate: "2026-12-22",
    note: "Permissive public-domain-equivalent license; build-time packaging helper only.",
  },
});

const FORBIDDEN_RE = /\b(?:AGPL|GPL|LGPL|SSPL|BUSL|CPAL|EUPL|CDDL|EPL)\b/i;

function normalizeLicense(pkg) {
  if (!pkg || typeof pkg !== "object") return "UNKNOWN";
  if (typeof pkg.license === "string" && pkg.license.trim()) return pkg.license.trim();
  if (pkg.license && typeof pkg.license === "object" && typeof pkg.license.type === "string") {
    return pkg.license.type.trim();
  }
  if (Array.isArray(pkg.licenses) && pkg.licenses.length > 0) {
    return pkg.licenses.map((l) => (typeof l === "string" ? l : l?.type || "UNKNOWN")).join(" OR ");
  }
  return "UNKNOWN";
}

function isAllowedExpression(expr) {
  const clean = String(expr || "").trim();
  if (!clean || clean === "UNKNOWN") return false;
  // Disjunction "(A OR B)" passes if any option is allowed.
  const stripped = clean.replace(/^\((.*)\)$/, "$1").trim();
  if (/\s+OR\s+/i.test(stripped)) {
    return stripped.split(/\s+OR\s+/i).some((part) => isAllowedExpression(part));
  }
  // Conjunction "(A AND B)" passes only if all parts are allowed.
  if (/\s+AND\s+/i.test(stripped)) {
    return stripped.split(/\s+AND\s+/i).every((part) => isAllowedExpression(part));
  }
  if (FORBIDDEN_RE.test(stripped)) return false;
  return ALLOWED_RE.test(stripped);
}

function scanLicenses(rootDir = path.resolve(__dirname, "..")) {
  const nmDir = path.join(rootDir, "node_modules");
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const results = [];
  const violations = [];

  const inspectPkg = (name, pkgPath) => {
    if (!fs.existsSync(pkgPath)) return;
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    } catch {
      violations.push({ name, license: "INVALID_JSON" });
      return;
    }
    const pkgName = pkg.name || name;
    const pkgVer = pkg.version || "";
    const pkgKey = `${pkgName}@${pkgVer}`;
    const license = normalizeLicense(pkg);
    const allowlisted = REVIEWED_DEV_ALLOWLIST[pkgKey];
    const ok =
      isAllowedExpression(license) ||
      Boolean(allowlisted && allowlisted.license.toUpperCase() === license.toUpperCase());
    results.push({
      name: pkgName,
      version: pkgVer,
      license,
      ok,
      reviewed: allowlisted ? allowlisted.scope : null,
    });
    if (!ok) violations.push({ name: pkgName, version: pkgVer, license });
  };

  inspectPkg(rootPkg.name || "root", path.join(rootDir, "package.json"));

  if (fs.existsSync(nmDir)) {
    for (const entry of fs.readdirSync(nmDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      if (entry.name.startsWith("@")) {
        const scopeDir = path.join(nmDir, entry.name);
        for (const sub of fs.readdirSync(scopeDir, { withFileTypes: true })) {
          if (!sub.isDirectory()) continue;
          inspectPkg(`${entry.name}/${sub.name}`, path.join(scopeDir, sub.name, "package.json"));
        }
      } else {
        inspectPkg(entry.name, path.join(nmDir, entry.name, "package.json"));
      }
    }
  }

  return { total: results.length, ok: violations.length === 0, violations, results };
}

if (require.main === module) {
  const report = scanLicenses();
  console.log(`License scan: ${report.total} packages inspected, ${report.violations.length} violation(s).`);
  if (report.violations.length > 0) {
    for (const v of report.violations) {
      console.log(`  VIOLATION: ${v.name}@${v.version || "?"} -> ${v.license}`);
    }
    process.exit(1);
  }
}

module.exports = { scanLicenses, isAllowedExpression, normalizeLicense };
