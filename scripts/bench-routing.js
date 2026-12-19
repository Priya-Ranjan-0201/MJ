/**
 * Honest head-to-head routing benchmark on frozen heldout_set_v2.json (210 unseen phrases).
 * Never tunes any rule to the held-out set; prints exact recall, false-match rate, and p50/p95 ms.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { local } = require("../app/commands");
const { search } = require("../app/jiwa-commands");
const { planRequest } = require("../app/task-plan");
const { desktopRequest } = require("../app/desktop-voice");
const { workspace } = require("../app/workspace");

const ROOT = path.resolve(__dirname, "..");
const HELDOUT = path.join(ROOT, "benchmarks", "doom", "heldout_set_v2.json");
const OUT = path.join(ROOT, "benchmarks", "doom", "jiwa_router_heldout_v2.json");

function pct(arr, q) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * s.length))] * 1000) / 1000;
}

function routeAny(text) {
  const s = search(text);
  if (s && s !== "query") return { matched: true, kind: "search" };
  const w = workspace(text, "win32");
  if (w) return { matched: true, kind: w.kind };
  const d = desktopRequest(text, "win32");
  if (d) return { matched: true, kind: d.kind };
  const p = planRequest(text, "win32");
  if (p) return { matched: true, kind: p.kind };
  const l = local(text, "auto", "win32");
  if (l) return { matched: true, kind: l.action };
  return { matched: false, kind: null };
}

function run() {
  const cases = JSON.parse(fs.readFileSync(HELDOUT, "utf8"));
  let posTotal = 0, posHit = 0, negTotal = 0, negFalse = 0;
  const byLang = {};
  const times = [];

  for (const c of cases) {
    const lang = c.lang || "unknown";
    byLang[lang] ??= { posTotal: 0, posHit: 0, negTotal: 0, negFalse: 0 };
    const expectNone = c.expected === null || c.expected === "none" || c.expect_match === false || c.expected === "model";
    const t0 = performance.now();
    const res = routeAny(String(c.text || ""));
    times.push(performance.now() - t0);

    if (expectNone) {
      negTotal++;
      byLang[lang].negTotal++;
      if (res.matched) {
        negFalse++;
        byLang[lang].negFalse++;
      }
    } else {
      posTotal++;
      byLang[lang].posTotal++;
      if (res.matched) {
        posHit++;
        byLang[lang].posHit++;
      }
    }
  }

  const report = {
    date: new Date().toISOString().slice(0, 10),
    router: "DOOM DOOM 2.0 (Jiwa base local/search/plan/workspace router)",
    dataset: "benchmarks/doom/heldout_set_v2.json (210 frozen unseen phrases)",
    note: "Measures whether the local router fires vs escalates to AI; semantic intent accuracy requires matching slot targets too.",
    total: cases.length,
    positive_total: posTotal,
    positive_matched: posHit,
    positive_recall_pct: posTotal ? Math.round((posHit / posTotal) * 1000) / 10 : 0,
    negative_total: negTotal,
    negative_false_match: negFalse,
    false_match_pct: negTotal ? Math.round((negFalse / negTotal) * 1000) / 10 : 0,
    route_p50_ms: pct(times, 0.5),
    route_p95_ms: pct(times, 0.95),
    by_language: byLang,
  };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(JSON.stringify(report, null, 2));
}

run();
