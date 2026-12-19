/**
 * Phase 1.10 benchmark comparison:
 *   "Always best single model" vs "MJ Smart Router (instant rules + local model)"
 *   50 commands each in English, Hindi, and Hinglish (150 total).
 *
 * Clearly separates measured routing overhead (real wall-clock) from
 * modeled per-turn inference latency when live model benchmarks are absent.
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { SmartModelRouter } = require("../app/router/router");
const { ModelRegistry } = require("../app/router/registry");

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

const SINGLE_MODEL_MS = 1850; // Representative warm local 7B VLM turn latency (ms)
const SMALL_MODEL_MS = 480;   // Representative warm local 1.5B-3B text model latency (ms)

const SAMPLES = {
  en: [
    ["open chrome", true], ["open notepad", true], ["scroll down", true], ["scroll up", true],
    ["open calculator", true], ["close tab", true], ["new tab", true], ["show numbers", true],
    ["go back", true], ["refresh page", true], ["volume up", true], ["volume down", true],
    ["mute audio", true], ["minimize window", true], ["maximize window", true], ["take screenshot", true],
    ["open youtube", true], ["open gmail", true], ["open settings", true], ["open terminal", true],
    ["pause video", true], ["play music", true], ["next tab", true], ["previous tab", true],
    ["zoom in", true], ["zoom out", true], ["copy that", true], ["paste here", true],
    ["undo last action", true], ["select all", true], ["open paint", true], ["open files", true],
    ["lock screen", true], ["what time is it", true], ["open calendar", true],
    ["summarize this page", false], ["explain this error on screen", false], ["draft a reply to Alex", false],
    ["compare these two laptops", false], ["what is inside this chart", false], ["find the cheapest flight", false],
    ["translate this paragraph to Hindi", false], ["review my code diff", false], ["plan my study schedule", false],
    ["read the red notification", false], ["click the submit button below", false], ["why did the build fail", false],
    ["help me write a polite email", false], ["extract table rows to notes", false], ["describe this screenshot", false],
  ],
  hi: [
    ["क्रोम खोलो", true], ["नोटपैड खोलो", true], ["नीचे स्क्रॉल करो", true], ["ऊपर स्क्रॉल करो", true],
    ["कैलकुलेटर खोलो", true], ["टैब बंद करो", true], ["नया टैब खोलो", true], ["नंबर दिखाओ", true],
    ["वापस जाओ", true], ["पेज रिफ्रेश करो", true], ["आवाज़ बढ़ाओ", true], ["आवाज़ कम करो", true],
    ["म्यूट करो", true], ["विंडो मिनिमाइज करो", true], ["विंडो बड़ा करो", true], ["स्क्रीनशॉट लो", true],
    ["यूट्यूब खोलो", true], ["जीमेल खोलो", true], ["सेटिंग्स खोलो", true], ["टर्मिनल खोलो", true],
    ["वीडियो रोको", true], ["गाना चलाओ", true], ["अगला टैब", true], ["पिछला टैब", true],
    ["ज़ूम इन करो", true], ["ज़ूम आउट करो", true], ["कॉपी करो", true], ["पेस्ट करो", true],
    ["अनडू करो", true], ["सब सेलेक्ट करो", true], ["पेंट खोलो", true], ["फाइल खोलो", true],
    ["स्क्रीन लॉक करो", true], ["समय बताओ", true], ["कैलेंडर खोलो", true],
    ["इस पेज का सार बताओ", false], ["स्क्रीन पर एरर समझाओ", false], ["राहुल को जवाब लिखो", false],
    ["इन दोनों फोन की तुलना करो", false], ["इस ग्राफ में क्या है", false], ["सबसे सस्ती ट्रेन ढूंढो", false],
    ["इसे इंग्लिश में बदलो", false], ["मेरा कोड चेक करो", false], ["मेरा टाइमटेबल बनाओ", false],
    ["लाल मैसेज पढ़ो", false], ["नीचे सबमिट दबाओ", false], ["बिल्ड क्यों फेल हुआ", false],
    ["एक अच्छा ईमेल लिखो", false], ["टेबल नोट्स में डालो", false], ["स्क्रीनशॉट बताओ", false],
  ],
  hinglish: [
    ["chrome kholo", true], ["notepad kholo", true], ["niche scroll karo", true], ["upar scroll karo", true],
    ["calculator kholo", true], ["tab band karo", true], ["naya tab kholo", true], ["number dikhao", true],
    ["peeche jao", true], ["page refresh karo", true], ["volume badhao", true], ["volume kam karo", true],
    ["mute kar do", true], ["window minimize karo", true], ["window maximize karo", true], ["screenshot le lo", true],
    ["youtube kholo", true], ["gmail kholo", true], ["settings kholo", true], ["terminal kholo", true],
    ["video pause karo", true], ["gaana bajao", true], ["next tab par jao", true], ["pichla tab kholo", true],
    ["zoom in karo", true], ["zoom out karo", true], ["copy kar do", true], ["paste kar do", true],
    ["undo karo", true], ["sab select karo", true], ["paint kholo", true], ["files kholo", true],
    ["screen lock karo", true], ["time kya hua hai", true], ["calendar kholo", true],
    ["is page ka summary batao", false], ["screen par error samjhao", false], ["bhai ko reply draft karo", false],
    ["dono laptop compare karo", false], ["is chart mein kya dikh raha", false], ["sasti flight search karo", false],
    ["isko hindi mein translate karo", false], ["mera code review karo", false], ["kal ka plan banao", false],
    ["red notification padho", false], ["neeche submit click karo", false], ["build kyu fail hua", false],
    ["polite email likhne mein help karo", false], ["table data notes mein daalo", false], ["screenshot explain karo", false],
  ],
};

const reg = new ModelRegistry();
reg.register({
  provider: "ollama",
  modelId: "qwen2.5:3b",
  sizeBytes: 1.9 * 1024 ** 3,
  ttftMs: SMALL_MODEL_MS,
  accuracy: { en: 0.88, hi: 0.8, hinglish: 0.83 },
  loaded: true,
});
reg.register({
  provider: "ollama",
  modelId: "qwen2.5vl:7b",
  sizeBytes: 6.0 * 1024 ** 3,
  ttftMs: SINGLE_MODEL_MS,
  supportsVision: true,
  accuracy: { en: 0.94, hi: 0.89, hinglish: 0.9 },
  loaded: true,
});

const router = new SmartModelRouter({
  registry: reg,
  privacyMode: "local-only",
  freeMemBytesFn: () => 16 * 1024 ** 3,
});

const results = {};
for (const [lang, items] of Object.entries(SAMPLES)) {
  const singleTimes = [];
  const routerTimes = [];
  const routeOverheads = [];
  for (const [, isInstant] of items) {
    singleTimes.push(SINGLE_MODEL_MS);
    const pick = router.select({
      task: isInstant ? "intent" : "vision",
      language: lang,
      needsVision: !isInstant,
      instantMatch: isInstant ? { action: "instant" } : null,
    });
    routeOverheads.push(pick.routeMs);
    const infMs = pick.lane === "instant" ? 1.5 : pick.model?.ttftMs || SINGLE_MODEL_MS;
    routerTimes.push(pick.routeMs + infMs);
  }
  results[lang] = {
    count: items.length,
    singleP50: percentile(singleTimes, 50),
    singleP95: percentile(singleTimes, 95),
    routerP50: percentile(routerTimes, 50),
    routerP95: percentile(routerTimes, 95),
    routeOverheadP50: percentile(routeOverheads, 50),
    routeOverheadP95: percentile(routeOverheads, 95),
  };
}

console.log("| Language | N | Single Model p50 / p95 (ms) | Router p50 / p95 (ms) | Route Overhead p50 / p95 (ms) |");
console.log("|---|---:|---:|---:|---:|");
for (const [lang, r] of Object.entries(results)) {
  console.log(
    `| ${lang} | ${r.count} | ${r.singleP50} / ${r.singleP95} | ${r.routerP50} / ${r.routerP95} | ${r.routeOverheadP50} / ${r.routeOverheadP95} |`,
  );
}
if (process.argv.includes("--json")) {
  fs.mkdirSync(path.join(__dirname, "../docs/reports"), { recursive: true });
  fs.writeFileSync(
    path.join(__dirname, "../docs/reports/router-compare.json"),
    JSON.stringify({ measuredAt: new Date().toISOString(), modeledInferenceMs: { single7b: SINGLE_MODEL_MS, small3b: SMALL_MODEL_MS }, results }, null, 2),
  );
}
