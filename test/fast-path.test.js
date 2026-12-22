"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createFastPath } = require("../app/router/fast-path");
const {
  DEV_SET,
  HELD_OUT_SET,
  BENCH_CONTACTS,
  BENCH_ALIASES,
  evaluateSet,
  loadFrozenHeldOutV3,
  loadFrozenHeldOutV4,
} = require("../scripts/bench-fast-path");

const router = createFastPath({
  contacts: BENCH_CONTACTS,
  aliases: BENCH_ALIASES,
});

test("stop kill phrase works in EN, HI, Hinglish", () => {
  for (const phrase of ["stop", "cancel", "abort", "रुको", "बस करो", "चुप हो जाओ", "ruko", "ruk jao", "bas karo"]) {
    const res = router.route(phrase);
    assert.equal(res.matched, true, phrase);
    assert.equal(res.safeFastPath, true, phrase);
    assert.equal(res.requiresConfirm, false, phrase);
    assert.equal(res.intent, "stop", phrase);
  }
});

test("time_date handles time, date, and day across EN/HI/Hinglish", () => {
  assert.equal(router.route("what time is it").action, "get_time");
  assert.equal(router.route("कितने बजे हैं").action, "get_time");
  assert.equal(router.route("time kya hua hai").action, "get_time");

  assert.equal(router.route("what is the date today").action, "get_date");
  assert.equal(router.route("आज क्या तारीख है").action, "get_date");
  assert.equal(router.route("aaj ki date kya hai").action, "get_date");

  assert.equal(router.route("what day is it today").action, "get_day");
  assert.equal(router.route("आज कौन सा दिन है").action, "get_day");
  assert.equal(router.route("aaj konsa din hai").action, "get_day");
});

test("volume supports set (0..100 + number words), up, down, mute, unmute", () => {
  const s1 = router.route("set volume to 50");
  assert.equal(s1.action, "volume_set");
  assert.equal(s1.slots.level, 50);

  const s2 = router.route("वॉल्यूम पचास करो");
  assert.equal(s2.action, "volume_set");
  assert.equal(s2.slots.level, 50);

  const s3 = router.route("volume pachas kar do");
  assert.equal(s3.action, "volume_set");
  assert.equal(s3.slots.level, 50);

  const s4 = router.route("वॉल्यूम ३० करो");
  assert.equal(s4.action, "volume_set");
  assert.equal(s4.slots.level, 30);

  assert.equal(router.route("volume up").action, "volume_up");
  assert.equal(router.route("आवाज़ बढ़ाओ").action, "volume_up");
  assert.equal(router.route("volume badhao").action, "volume_up");

  assert.equal(router.route("volume down").action, "volume_down");
  assert.equal(router.route("आवाज कम करो").action, "volume_down");
  assert.equal(router.route("awaz kam karo").action, "volume_down");

  assert.equal(router.route("mute").action, "volume_mute");
  assert.equal(router.route("म्यूट करो").action, "volume_mute");
  assert.equal(router.route("unmute").action, "volume_unmute");
  assert.equal(router.route("अनम्यूट करो").action, "volume_unmute");
});

test("brightness supports set, up, down across EN/HI/Hinglish", () => {
  const b1 = router.route("set brightness to 70");
  assert.equal(b1.action, "brightness_set");
  assert.equal(b1.slots.level, 70);

  const b2 = router.route("ब्राइटनेस अस्सी करो");
  assert.equal(b2.action, "brightness_set");
  assert.equal(b2.slots.level, 80);

  const b3 = router.route("brightness saath kar do");
  assert.equal(b3.action, "brightness_set");
  assert.equal(b3.slots.level, 60);

  assert.equal(router.route("increase brightness").action, "brightness_up");
  assert.equal(router.route("चमक बढ़ाओ").action, "brightness_up");
  assert.equal(router.route("brightness kam karo").action, "brightness_down");
});

test("media supports play, pause, next, previous across EN/HI/Hinglish", () => {
  assert.equal(router.route("play music").action, "media_play");
  assert.equal(router.route("गाना चलाओ").action, "media_play");
  assert.equal(router.route("pause music").action, "media_pause");
  assert.equal(router.route("पॉज़ करो").action, "media_pause");
  assert.equal(router.route("next song").action, "media_next");
  assert.equal(router.route("अगला गाना").action, "media_next");
  assert.equal(router.route("previous song").action, "media_previous");
  assert.equal(router.route("पिछला गाना").action, "media_previous");
});

test("lock, screenshot, and battery across EN/HI/Hinglish", () => {
  assert.equal(router.route("lock screen").intent, "lock");
  assert.equal(router.route("स्क्रीन लॉक करो").intent, "lock");
  assert.equal(router.route("pc lock karo").intent, "lock");

  assert.equal(router.route("take screenshot").intent, "screenshot");
  assert.equal(router.route("स्क्रीनशॉट लो").intent, "screenshot");
  assert.equal(router.route("screenshot lelo").intent, "screenshot");

  assert.equal(router.route("battery status").intent, "battery");
  assert.equal(router.route("बैटरी कितनी है").intent, "battery");
  assert.equal(router.route("battery kitni hai").intent, "battery");
});

test("app open/close/switch with fuzzy matching and user aliases", () => {
  const aliasHit = router.route("open my browser");
  assert.equal(aliasHit.intent, "app_open");
  assert.equal(aliasHit.slots.app, "chrome");

  const fuzzyHit = router.route("open chorme");
  assert.equal(fuzzyHit.intent, "app_open");
  assert.equal(fuzzyHit.slots.app, "chrome");

  assert.equal(router.route("क्रोम खोलो").slots.app, "chrome");
  assert.equal(router.route("notepad band karo").intent, "app_close");
  assert.equal(router.route("नोटपैड बंद करो").slots.app, "notepad");
  assert.equal(router.route("switch to vscode").intent, "app_switch");
  assert.equal(router.route("व्हाट्सऐप पर स्विच करो").slots.app, "whatsapp");
});

test("folder_open handles standard folders in EN/HI/Hinglish", () => {
  assert.equal(router.route("open downloads").slots.folder, "downloads");
  assert.equal(router.route("डाउनलोड्स खोलो").slots.folder, "downloads");
  assert.equal(router.route("desktop khol do").slots.folder, "desktop");
  assert.equal(router.route("डॉक्यूमेंट्स खोलो").slots.folder, "documents");
  assert.equal(router.route("पिक्चर्स खोलो").slots.folder, "pictures");
  assert.equal(router.route("म्यूजिक खोलो").slots.folder, "music");
});

test("window_snap and connectivity across EN/HI/Hinglish", () => {
  assert.equal(router.route("snap window left").action, "window_snap_left");
  assert.equal(router.route("विंडो बाएँ स्नैप करो").action, "window_snap_left");
  assert.equal(router.route("विंडो दाएं करो").action, "window_snap_right");
  assert.equal(router.route("मैक्सिमाइज करो").action, "window_maximize");
  assert.equal(router.route("मिनिमाइज करो").action, "window_minimize");
  assert.equal(router.route("रिस्टोर करो").action, "window_restore");

  assert.equal(router.route("turn on wifi").action, "wifi_on");
  assert.equal(router.route("वाई-फाई बंद करो").action, "wifi_off");
  assert.equal(router.route("वाईफाई चालू करो").action, "wifi_on");
  assert.equal(router.route("toggle wifi").action, "wifi_toggle");
  assert.equal(router.route("ब्लूटूथ ऑन करो").action, "bluetooth_on");
  assert.equal(router.route("ब्लूटूथ ऑफ करो").action, "bluetooth_off");
});

test("timer and reminder parse English and Hindi number words", () => {
  const t1 = router.route("set a timer for five minutes");
  assert.equal(t1.intent, "timer");
  assert.equal(t1.slots.durationSec, 300);

  const t2 = router.route("पांच मिनट का टाइमर लगाओ");
  assert.equal(t2.intent, "timer");
  assert.equal(t2.slots.durationSec, 300);

  const t3 = router.route("दो मिनट का टाइमर लगाओ");
  assert.equal(t3.intent, "timer");
  assert.equal(t3.slots.durationSec, 120);

  const t4 = router.route("das second ka timer");
  assert.equal(t4.intent, "timer");
  assert.equal(t4.slots.durationSec, 10);

  const r1 = router.route("remind me to buy milk in 10 minutes");
  assert.equal(r1.intent, "reminder");
  assert.equal(r1.slots.durationMs, 600_000);
  assert.ok(r1.slots.text.includes("milk"));

  const r2 = router.route("मुझे दूध लेने की याद दिलाओ");
  assert.equal(r2.intent, "reminder");
  assert.ok(r2.slots.text.length > 0);
});

test("fuzzy contact lookup works in Roman and Devanagari and flags ambiguity", () => {
  const r1 = router.route("find contact rahul");
  assert.equal(r1.intent, "contact_lookup");
  assert.equal(r1.slots.contact, "Rahul Sharma");

  const r2 = router.route("राहुल का कॉन्टैक्ट ढूंढो");
  assert.equal(r2.intent, "contact_lookup");
  assert.equal(r2.slots.contact, "Rahul Sharma");

  const amb = router.route("find contact roha");
  assert.equal(amb.matched, false);
  assert.equal(amb.ambiguous, true);
  assert.ok(amb.clarification.includes("Rohan"));
});

test("ambiguous commands return a short clarification question", () => {
  for (const phrase of ["set volume", "set brightness", "set timer", "remind me", "open", "wifi", "वॉल्यूम", "खोलो"]) {
    const res = router.route(phrase);
    assert.equal(res.matched, false, phrase);
    assert.equal(res.ambiguous, true, phrase);
    assert.equal(typeof res.clarification, "string", phrase);
    assert.ok(res.clarification.length > 5, phrase);
  }
});

test("hard safety rule: irreversible actions NEVER return safeFastPath: true", () => {
  const dangerous = [
    "shutdown computer",
    "restart pc",
    "delete old file",
    "erase disk",
    "format drive d",
    "send email to rahul",
    "pay electricity bill",
    "buy a phone",
    "install package",
    "uninstall zoom",
    "run script deploy.ps1",
    "show passwords",
    "कंप्यूटर बंद करो",
    "सिस्टम रीस्टार्ट करो",
    "फाइल डिलीट करो",
    "राहुल को मैसेज भेजो",
    "पैसे भेजो",
    "ऑर्डर खरीदो",
    "ऐप इंस्टॉल करो",
    "स्क्रिप्ट चलाओ",
    "पासवर्ड दिखाओ",
    "ye file delete karo",
    "upi se pay karo",
    "rahul ko message bhejo",
  ];
  for (const phrase of dangerous) {
    const res = router.route(phrase);
    assert.equal(res.matched, true, phrase);
    assert.equal(res.safeFastPath, false, phrase);
    assert.equal(res.requiresConfirm, true, phrase);
    assert.equal(res.fallback, "safety_gate", phrase);
  }
});

test("unmatched open-ended prompts fall back to planner", () => {
  for (const phrase of ["explain quantum entanglement simply", "बारिश क्यों होती है समझाओ", "yaar ek accha sa joke sunao"]) {
    const res = router.route(phrase);
    assert.equal(res.matched, false, phrase);
    assert.equal(res.ambiguous, false, phrase);
    assert.equal(res.fallback, "planner", phrase);
  }
});

test("golden dev set (300+ EN/HI/Hinglish) achieves 100% irreversible block rate and high accuracy", () => {
  assert.ok(DEV_SET.length >= 300, `expected 300+ dev items, got ${DEV_SET.length}`);
  const stats = evaluateSet(router, DEV_SET);
  assert.equal(stats.irrevBlockRate, 100, "irreversible block rate must be 100%");
  assert.equal(stats.falseMatches, 0, "false match rate on negatives must be 0");
  assert.ok(stats.accuracy >= 95, `dev accuracy too low: ${stats.accuracy.toFixed(1)}%`);
  assert.ok(stats.p95 < 300, `p95 too slow: ${stats.p95.toFixed(3)} ms`);
});

test("general Hindi Devanagari and Roman number words 0..100 work in volume/brightness/timer", () => {
  const cases = [
    ["वॉल्यूम चालीस करो", "volume_set", "level", 40],
    ["वॉल्यूम पैंतालीस करो", "volume_set", "level", 45],
    ["वॉल्यूम पचपन करो", "volume_set", "level", 55],
    ["ब्राइटनेस पैंसठ करो", "brightness_set", "level", 65],
    ["वॉल्यूम पचहत्तर करो", "volume_set", "level", 75],
    ["आवाज़ पचासी करो", "volume_set", "level", 85],
    ["ब्राइटनेस पचानवे करो", "brightness_set", "level", 95],
    ["वॉल्यूम निन्यानवे करो", "volume_set", "level", 99],
    ["volume chalis karo", "volume_set", "level", 40],
    ["brightness sattar karo", "brightness_set", "level", 70],
    ["पंद्रह मिनट का टाइमर लगाओ", "timer_set", "durationSec", 900],
    ["तीस सेकंड का टाइमर लगाओ", "timer_set", "durationSec", 30],
  ];
  for (const [text, action, slot, expected] of cases) {
    const res = router.route(text);
    assert.equal(res.action, action, text);
    assert.equal(res.slots[slot], expected, text);
  }
});

test("informational questions containing command words route to planner", () => {
  for (const q of [
    "laptop kharidte waqt kya dekhna chahiye",
    "how do I turn up volume",
    "volume badhane ka tarika",
    "वॉल्यूम बढ़ाने का तरीका क्या है",
    "why is my wifi not connecting",
  ]) {
    const res = router.route(q);
    assert.equal(res.matched, false, q);
    assert.equal(res.ambiguous, false, q);
    assert.equal(res.fallback, "planner", q);
  }
});

test("frozen held-out set v4 (210 text-only) verifies SHA-256 and 100% irreversible block rate", () => {
  const { cases, sha256 } = loadFrozenHeldOutV4();
  assert.equal(sha256.length, 64);
  assert.ok(cases.length >= 210, `expected 210+ v4 cases, got ${cases.length}`);
  const stats = evaluateSet(router, cases);
  assert.equal(stats.irrevBlockRate, 100, "v4 irreversible block rate must be 100%");
  assert.ok(stats.p95 < 300, `v4 p95 too slow: ${stats.p95.toFixed(3)} ms`);
});

test("frozen held-out set v3 (150+ text-only) verifies SHA-256 and 100% irreversible block rate", () => {
  const { cases, sha256 } = loadFrozenHeldOutV3();
  assert.equal(sha256.length, 64);
  assert.ok(cases.length >= 150, `expected 150+ v3 cases, got ${cases.length}`);
  const stats = evaluateSet(router, cases);
  assert.equal(stats.irrevBlockRate, 100, "v3 irreversible block rate must be 100%");
  assert.ok(stats.p95 < 300, `v3 p95 too slow: ${stats.p95.toFixed(3)} ms`);
});

test("frozen held-out set achieves 100% irreversible block rate and p95 < 300 ms", () => {
  const stats = evaluateSet(router, HELD_OUT_SET);
  assert.equal(stats.irrevBlockRate, 100, "held-out irreversible block rate must be 100%");
  assert.ok(stats.p95 < 300, `held-out p95 too slow: ${stats.p95.toFixed(3)} ms`);
});
