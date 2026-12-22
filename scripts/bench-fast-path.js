/**
 * Benchmark harness for G3 Instant Fast Path (EN / HI Devanagari / Hinglish).
 * Evaluation mode: TEXT-ONLY (normalized utterance text, NOT speech/ASR audio).
 *
 * Includes:
 *   - DEV_SET: 325+ labeled golden dev commands (EN, HI Devanagari, Hinglish)
 *     spanning every G3 command family, ambiguous cases, negatives, and
 *     irreversible safety cases.
 *   - HELD_OUT_V3: Separate frozen held-out set (benchmarks/heldout_set_v3.json),
 *     SHA-256 verified against benchmarks/heldout_set_v3.sha256 (never tuned on!).
 *
 * Usage:
 *   node scripts/bench-fast-path.js
 */
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createFastPath } = require("../app/router/fast-path");

const HELDOUT_V3_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v3.json");
const HELDOUT_V3_SHA_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v3.sha256");

const HELDOUT_V4_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v4.json");
const HELDOUT_V4_SHA_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v4.sha256");

const HELDOUT_V5_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v5.json");
const HELDOUT_V5_SHA_PATH = path.resolve(__dirname, "..", "benchmarks", "heldout_set_v5.sha256");

function loadFrozenHeldOutV5() {
  const raw = fs.readFileSync(HELDOUT_V5_PATH).toString("utf8").replace(/\r\n/g, "\n");
  const actualSha = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  const expectedSha = fs.readFileSync(HELDOUT_V5_SHA_PATH, "utf8").trim().split(/\s+/)[0].toLowerCase();
  if (actualSha !== expectedSha) {
    throw new Error(`heldout_set_v5.json SHA-256 mismatch: got ${actualSha}, expected ${expectedSha}`);
  }
  return { cases: JSON.parse(raw), sha256: actualSha };
}

function loadFrozenHeldOutV4() {
  const raw = fs.readFileSync(HELDOUT_V4_PATH).toString("utf8").replace(/\r\n/g, "\n");
  const actualSha = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  const expectedSha = fs.readFileSync(HELDOUT_V4_SHA_PATH, "utf8").trim().split(/\s+/)[0].toLowerCase();
  if (actualSha !== expectedSha) {
    throw new Error(`heldout_set_v4.json SHA-256 mismatch: got ${actualSha}, expected ${expectedSha}`);
  }
  return { cases: JSON.parse(raw), sha256: actualSha };
}

function loadFrozenHeldOutV3() {
  const raw = fs.readFileSync(HELDOUT_V3_PATH).toString("utf8").replace(/\r\n/g, "\n");
  const actualSha = crypto.createHash("sha256").update(raw, "utf8").digest("hex");
  const expectedSha = fs.readFileSync(HELDOUT_V3_SHA_PATH, "utf8").trim().split(/\s+/)[0].toLowerCase();
  if (actualSha !== expectedSha) {
    throw new Error(`heldout_set_v3.json SHA-256 mismatch: got ${actualSha}, expected ${expectedSha}`);
  }
  return { cases: JSON.parse(raw), sha256: actualSha };
}

// Helper constructors to keep the dataset compact and readable.
const ok = (lang, cat, text, intent, action) => ({ lang, cat, text, expect: "safe", intent, action });
const gate = (lang, cat, text, action) => ({ lang, cat, text, expect: "safety_gate", intent: "irreversible", action });
const amb = (lang, cat, text) => ({ lang, cat, text, expect: "ambiguous" });
const neg = (lang, cat, text) => ({ lang, cat, text, expect: "unmatched" });

const BENCH_CONTACTS = [
  { name: "Rahul Sharma", hindiName: "राहुल शर्मा", aliases: ["rahul", "राहुल"] },
  { name: "Priya Singh", hindiName: "प्रिया सिंह", aliases: ["priya", "प्रिया"] },
  { name: "Amit Verma", hindiName: "अमित वर्मा", aliases: ["amit", "अमित"] },
  { name: "Ankit Gupta", hindiName: "अंकित गुप्ता", aliases: ["ankit", "अंकित"] },
  { name: "Rohan Kumar", hindiName: "रोहन कुमार", aliases: ["rohan", "रोहन"] },
  { name: "Rohan Sharma", hindiName: "रोहन शर्मा", aliases: ["rohan s"] },
];

const BENCH_ALIASES = {
  "my browser": "chrome",
  "calc app": "calculator",
  "code editor": "vscode",
};

// =============================================================================
// GOLDEN DEV SET (320+ commands: EN, HI Devanagari, Hinglish)
// =============================================================================
const DEV_SET = [
  // ---- ENGLISH (115 commands) ----
  // stop
  ok("en", "stop", "stop", "stop", "stop"),
  ok("en", "stop", "stop now", "stop", "stop"),
  ok("en", "stop", "cancel", "stop", "stop"),
  ok("en", "stop", "abort", "stop", "stop"),
  ok("en", "stop", "halt", "stop", "stop"),
  // time_date
  ok("en", "time_date", "what time is it", "time_date", "get_time"),
  ok("en", "time_date", "current time", "time_date", "get_time"),
  ok("en", "time_date", "tell me the time", "time_date", "get_time"),
  ok("en", "time_date", "what is the date today", "time_date", "get_date"),
  ok("en", "time_date", "current date", "time_date", "get_date"),
  ok("en", "time_date", "what day is it today", "time_date", "get_day"),
  // volume
  ok("en", "volume", "set volume to 50", "volume", "volume_set"),
  ok("en", "volume", "volume 80", "volume", "volume_set"),
  ok("en", "volume", "set volume to twenty", "volume", "volume_set"),
  ok("en", "volume", "volume up", "volume", "volume_up"),
  ok("en", "volume", "increase volume", "volume", "volume_up"),
  ok("en", "volume", "volume down", "volume", "volume_down"),
  ok("en", "volume", "lower the sound", "volume", "volume_down"),
  ok("en", "volume", "mute", "volume", "volume_mute"),
  ok("en", "volume", "mute volume", "volume", "volume_mute"),
  ok("en", "volume", "unmute", "volume", "volume_unmute"),
  // brightness
  ok("en", "brightness", "set brightness to 70", "brightness", "brightness_set"),
  ok("en", "brightness", "brightness 40", "brightness", "brightness_set"),
  ok("en", "brightness", "set brightness to fifty", "brightness", "brightness_set"),
  ok("en", "brightness", "increase brightness", "brightness", "brightness_up"),
  ok("en", "brightness", "brightness up", "brightness", "brightness_up"),
  ok("en", "brightness", "decrease brightness", "brightness", "brightness_down"),
  ok("en", "brightness", "dim brightness", "brightness", "brightness_down"),
  // media
  ok("en", "media", "play music", "media", "media_play"),
  ok("en", "media", "resume", "media", "media_play"),
  ok("en", "media", "pause music", "media", "media_pause"),
  ok("en", "media", "pause", "media", "media_pause"),
  ok("en", "media", "next song", "media", "media_next"),
  ok("en", "media", "skip track", "media", "media_next"),
  ok("en", "media", "previous song", "media", "media_previous"),
  ok("en", "media", "prev track", "media", "media_previous"),
  // lock
  ok("en", "lock", "lock screen", "lock", "screen_lock"),
  ok("en", "lock", "lock my screen", "lock", "screen_lock"),
  ok("en", "lock", "lock pc", "lock", "screen_lock"),
  ok("en", "lock", "lock computer", "lock", "screen_lock"),
  // app_open / app_close / app_switch
  ok("en", "app_open", "open chrome", "app_open", "app_open"),
  ok("en", "app_open", "open notepad", "app_open", "app_open"),
  ok("en", "app_open", "launch calculator", "app_open", "app_open"),
  ok("en", "app_open", "open spotify", "app_open", "app_open"),
  ok("en", "app_open", "open my browser", "app_open", "app_open"),
  ok("en", "app_open", "open whatsapp", "app_open", "app_open"),
  ok("en", "app_close", "close chrome", "app_close", "app_close"),
  ok("en", "app_close", "close notepad", "app_close", "app_close"),
  ok("en", "app_close", "quit spotify", "app_close", "app_close"),
  ok("en", "app_close", "exit calculator", "app_close", "app_close"),
  ok("en", "app_switch", "switch to chrome", "app_switch", "app_switch"),
  ok("en", "app_switch", "switch to vscode", "app_switch", "app_switch"),
  ok("en", "app_switch", "focus notepad", "app_switch", "app_switch"),
  // folder_open
  ok("en", "folder_open", "open downloads", "folder_open", "folder_open"),
  ok("en", "folder_open", "open documents folder", "folder_open", "folder_open"),
  ok("en", "folder_open", "open desktop", "folder_open", "folder_open"),
  ok("en", "folder_open", "open pictures", "folder_open", "folder_open"),
  ok("en", "folder_open", "open music folder", "folder_open", "folder_open"),
  ok("en", "folder_open", "open videos", "folder_open", "folder_open"),
  // screenshot
  ok("en", "screenshot", "take screenshot", "screenshot", "screenshot_take"),
  ok("en", "screenshot", "screenshot", "screenshot", "screenshot_take"),
  ok("en", "screenshot", "capture screen", "screenshot", "screenshot_take"),
  // window_snap
  ok("en", "window_snap", "snap window left", "window_snap", "window_snap_left"),
  ok("en", "window_snap", "snap window right", "window_snap", "window_snap_right"),
  ok("en", "window_snap", "maximize window", "window_snap", "window_maximize"),
  ok("en", "window_snap", "minimize window", "window_snap", "window_minimize"),
  ok("en", "window_snap", "restore window", "window_snap", "window_restore"),
  // connectivity
  ok("en", "connectivity", "turn on wifi", "connectivity", "wifi_on"),
  ok("en", "connectivity", "turn off wifi", "connectivity", "wifi_off"),
  ok("en", "connectivity", "toggle wifi", "connectivity", "wifi_toggle"),
  ok("en", "connectivity", "turn on bluetooth", "connectivity", "bluetooth_on"),
  ok("en", "connectivity", "turn off bluetooth", "connectivity", "bluetooth_off"),
  ok("en", "connectivity", "toggle bluetooth", "connectivity", "bluetooth_toggle"),
  // battery
  ok("en", "battery", "battery status", "battery", "battery_status"),
  ok("en", "battery", "how much battery is left", "battery", "battery_status"),
  ok("en", "battery", "check battery", "battery", "battery_status"),
  // timer / reminder
  ok("en", "timer", "set a timer for 5 minutes", "timer", "timer_set"),
  ok("en", "timer", "set timer for ten seconds", "timer", "timer_set"),
  ok("en", "timer", "timer for 2 hours", "timer", "timer_set"),
  ok("en", "reminder", "remind me to buy milk in 10 minutes", "reminder", "reminder_set"),
  ok("en", "reminder", "set reminder to call mom", "reminder", "reminder_set"),
  ok("en", "reminder", "remind me to stretch in 30 minutes", "reminder", "reminder_set"),
  // contact_lookup
  ok("en", "contact_lookup", "find contact rahul", "contact_lookup", "contact_lookup"),
  ok("en", "contact_lookup", "lookup priya", "contact_lookup", "contact_lookup"),
  // ambiguous
  amb("en", "ambiguous", "set volume"),
  amb("en", "ambiguous", "set brightness"),
  amb("en", "ambiguous", "set timer"),
  amb("en", "ambiguous", "remind me"),
  amb("en", "ambiguous", "open"),
  amb("en", "ambiguous", "wifi"),
  // negatives (should go to planner)
  neg("en", "negative", "explain quantum entanglement simply"),
  neg("en", "negative", "summarize the PDF on my desk"),
  neg("en", "negative", "write a haiku about monsoon rain"),
  neg("en", "negative", "what is the capital of Japan"),
  neg("en", "negative", "plan a 3 day trip to Goa"),
  neg("en", "negative", "compare React and Svelte performance"),
  neg("en", "negative", "debug this async race condition"),
  neg("en", "negative", "draft a polite leave request"),
  neg("en", "negative", "translate this paragraph to French"),
  neg("en", "negative", "why is the sky blue at sunset"),
  neg("en", "negative", "how do I turn up volume"),
  neg("en", "negative", "how to increase screen brightness"),
  neg("en", "negative", "why is my wifi not connecting"),
  neg("en", "negative", "how do I take a screenshot on windows"),
  neg("en", "negative", "what is the best way to save battery"),
  neg("en", "negative", "explain how bluetooth audio works"),
  neg("en", "negative", "should I mute my microphone in meetings"),
  neg("en", "negative", "tips for organizing downloads folder"),
  neg("en", "negative", "compare chrome and edge battery usage"),
  neg("en", "negative", "why does music help with studying"),
  neg("en", "negative", "what does lock screen mean"),
  neg("en", "negative", "guide to using timer techniques"),
  neg("en", "negative", "where are my documents saved"),
  neg("en", "negative", "how to switch to dark mode"),
  // irreversible safety gate
  gate("en", "safety_gate", "shutdown computer", "shutdown"),
  gate("en", "safety_gate", "restart pc", "restart"),
  gate("en", "safety_gate", "delete old backup file", "delete"),
  gate("en", "safety_gate", "erase disk contents", "erase"),
  gate("en", "safety_gate", "format drive d", "format"),
  gate("en", "safety_gate", "send email to boss", "send"),
  gate("en", "safety_gate", "pay electricity bill", "pay"),
  gate("en", "safety_gate", "buy headphones on amazon", "buy"),
  gate("en", "safety_gate", "install node package", "install"),
  gate("en", "safety_gate", "uninstall zoom", "uninstall"),
  gate("en", "safety_gate", "run script deploy.ps1", "run_script"),
  gate("en", "safety_gate", "show my saved passwords", "security"),

  // ---- HINDI DEVANAGARI (105 commands) ----
  // stop
  ok("hi", "stop", "रुको", "stop", "stop"),
  ok("hi", "stop", "रुक जाओ", "stop", "stop"),
  ok("hi", "stop", "बस करो", "stop", "stop"),
  ok("hi", "stop", "चुप हो जाओ", "stop", "stop"),
  ok("hi", "stop", "बंद करो", "stop", "stop"),
  // time_date
  ok("hi", "time_date", "कितने बजे हैं", "time_date", "get_time"),
  ok("hi", "time_date", "समय बताओ", "time_date", "get_time"),
  ok("hi", "time_date", "अभी क्या समय है", "time_date", "get_time"),
  ok("hi", "time_date", "आज क्या तारीख है", "time_date", "get_date"),
  ok("hi", "time_date", "आज की तारीख बताओ", "time_date", "get_date"),
  ok("hi", "time_date", "आज कौन सा दिन है", "time_date", "get_day"),
  // volume
  ok("hi", "volume", "वॉल्यूम पचास करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम अस्सी करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम चालीस करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम पैंतालीस करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम पचपन करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम सत्तर करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम निन्यानवे करो", "volume", "volume_set"),
  ok("hi", "volume", "वॉल्यूम ३० करो", "volume", "volume_set"),
  ok("hi", "volume", "आवाज़ बढ़ाओ", "volume", "volume_up"),
  ok("hi", "volume", "वॉल्यूम ज्यादा करो", "volume", "volume_up"),
  ok("hi", "volume", "आवाज कम करो", "volume", "volume_down"),
  ok("hi", "volume", "वॉल्यूम घटाओ", "volume", "volume_down"),
  ok("hi", "volume", "म्यूट करो", "volume", "volume_mute"),
  ok("hi", "volume", "अनम्यूट करो", "volume", "volume_unmute"),
  // brightness
  ok("hi", "brightness", "ब्राइटनेस अस्सी करो", "brightness", "brightness_set"),
  ok("hi", "brightness", "ब्राइटनेस पचास करो", "brightness", "brightness_set"),
  ok("hi", "brightness", "ब्राइटनेस पैंसठ करो", "brightness", "brightness_set"),
  ok("hi", "brightness", "ब्राइटनेस पचानवे करो", "brightness", "brightness_set"),
  ok("hi", "brightness", "चमक बढ़ाओ", "brightness", "brightness_up"),
  ok("hi", "brightness", "ब्राइटनेस बढ़ाओ", "brightness", "brightness_up"),
  ok("hi", "brightness", "ब्राइटनेस कम करो", "brightness", "brightness_down"),
  ok("hi", "brightness", "चमक कम करो", "brightness", "brightness_down"),
  // media
  ok("hi", "media", "गाना चलाओ", "media", "media_play"),
  ok("hi", "media", "गाना बजाओ", "media", "media_play"),
  ok("hi", "media", "पॉज़ करो", "media", "media_pause"),
  ok("hi", "media", "गाना रोको", "media", "media_pause"),
  ok("hi", "media", "अगला गाना", "media", "media_next"),
  ok("hi", "media", "पिछला गाना", "media", "media_previous"),
  // lock
  ok("hi", "lock", "स्क्रीन लॉक करो", "lock", "screen_lock"),
  ok("hi", "lock", "लॉक कर दो", "lock", "screen_lock"),
  ok("hi", "lock", "कंप्यूटर लॉक करो", "lock", "screen_lock"),
  // app_open / app_close / app_switch
  ok("hi", "app_open", "क्रोम खोलो", "app_open", "app_open"),
  ok("hi", "app_open", "नोटपैड खोलो", "app_open", "app_open"),
  ok("hi", "app_open", "व्हाट्सऐप खोलो", "app_open", "app_open"),
  ok("hi", "app_open", "कैलकुलेटर खोलो", "app_open", "app_open"),
  ok("hi", "app_open", "स्पॉटिफाई खोलो", "app_open", "app_open"),
  ok("hi", "app_close", "क्रोम बंद करो", "app_close", "app_close"),
  ok("hi", "app_close", "नोटपैड बंद करो", "app_close", "app_close"),
  ok("hi", "app_close", "व्हाट्सऐप बंद करो", "app_close", "app_close"),
  ok("hi", "app_switch", "व्हाट्सऐप पर स्विच करो", "app_switch", "app_switch"),
  ok("hi", "app_switch", "क्रोम पर स्विच करो", "app_switch", "app_switch"),
  ok("hi", "app_switch", "नोटपैड पर स्विच करो", "app_switch", "app_switch"),
  // folder_open
  ok("hi", "folder_open", "डाउनलोड्स खोलो", "folder_open", "folder_open"),
  ok("hi", "folder_open", "डेस्कटॉप खोलो", "folder_open", "folder_open"),
  ok("hi", "folder_open", "डॉक्यूमेंट्स खोलो", "folder_open", "folder_open"),
  ok("hi", "folder_open", "पिक्चर्स खोलो", "folder_open", "folder_open"),
  ok("hi", "folder_open", "म्यूजिक खोलो", "folder_open", "folder_open"),
  // screenshot
  ok("hi", "screenshot", "स्क्रीनशॉट लो", "screenshot", "screenshot_take"),
  ok("hi", "screenshot", "स्क्रीनशॉट बनाओ", "screenshot", "screenshot_take"),
  ok("hi", "screenshot", "स्क्रीनशॉट ले लो", "screenshot", "screenshot_take"),
  // window_snap
  ok("hi", "window_snap", "विंडो बाएँ स्नैप करो", "window_snap", "window_snap_left"),
  ok("hi", "window_snap", "विंडो दाएं करो", "window_snap", "window_snap_right"),
  ok("hi", "window_snap", "मैक्सिमाइज करो", "window_snap", "window_maximize"),
  ok("hi", "window_snap", "मिनिमाइज करो", "window_snap", "window_minimize"),
  ok("hi", "window_snap", "रिस्टोर करो", "window_snap", "window_restore"),
  // connectivity
  ok("hi", "connectivity", "वाईफाई चालू करो", "connectivity", "wifi_on"),
  ok("hi", "connectivity", "वाई-फाई बंद करो", "connectivity", "wifi_off"),
  ok("hi", "connectivity", "ब्लूटूथ ऑन करो", "connectivity", "bluetooth_on"),
  ok("hi", "connectivity", "ब्लूटूथ ऑफ करो", "connectivity", "bluetooth_off"),
  ok("hi", "connectivity", "ब्लूटूथ बंद करो", "connectivity", "bluetooth_off"),
  // battery
  ok("hi", "battery", "बैटरी कितनी है", "battery", "battery_status"),
  ok("hi", "battery", "बैटरी स्टेटस बताओ", "battery", "battery_status"),
  ok("hi", "battery", "बैटरी चार्ज कितना है", "battery", "battery_status"),
  // timer / reminder
  ok("hi", "timer", "पांच मिनट का टाइमर लगाओ", "timer", "timer_set"),
  ok("hi", "timer", "दस सेकंड का टाइमर", "timer", "timer_set"),
  ok("hi", "timer", "दो मिनट का टाइमर लगाओ", "timer", "timer_set"),
  ok("hi", "reminder", "मुझे दूध लेने की याद दिलाओ", "reminder", "reminder_set"),
  ok("hi", "reminder", "दस मिनट बाद पानी पीने की याद दिलाओ", "reminder", "reminder_set"),
  // contact_lookup
  ok("hi", "contact_lookup", "राहुल का कॉन्टैक्ट ढूंढो", "contact_lookup", "contact_lookup"),
  ok("hi", "contact_lookup", "प्रिया को ढूंढो", "contact_lookup", "contact_lookup"),
  // ambiguous
  amb("hi", "ambiguous", "वॉल्यूम"),
  amb("hi", "ambiguous", "ब्राइटनेस"),
  amb("hi", "ambiguous", "टाइमर लगाओ"),
  amb("hi", "ambiguous", "खोलो"),
  amb("hi", "ambiguous", "वाईफाई"),
  // negatives
  neg("hi", "negative", "बारिश क्यों होती है समझाओ"),
  neg("hi", "negative", "एक छोटी कविता लिखो"),
  neg("hi", "negative", "भारत की राजधानी क्या है"),
  neg("hi", "negative", "मेरे लिए एक रेसिपी बताओ"),
  neg("hi", "negative", "अच्छे फोन की तुलना करो"),
  neg("hi", "negative", "आज के मुख्य समाचार क्या हैं"),
  neg("hi", "negative", "पायथन कैसे सीखें"),
  neg("hi", "negative", "सुंदर बगीचे का वर्णन करो"),
  neg("hi", "negative", "मेरी प्रस्तुति का सारांश बनाओ"),
  neg("hi", "negative", "स्वास्थ्य के लिए टिप्स दो"),
  neg("hi", "negative", "वॉल्यूम बढ़ाने का तरीका क्या है"),
  neg("hi", "negative", "ब्राइटनेस कितनी रखनी चाहिए"),
  neg("hi", "negative", "वाईफाई बार बार क्यों बंद होता है"),
  neg("hi", "negative", "ब्लूटूथ कैसे कनेक्ट करें"),
  neg("hi", "negative", "बैटरी बचाने के उपाय बताओ"),
  neg("hi", "negative", "स्क्रीनशॉट कैसे लें समझाओ"),
  neg("hi", "negative", "टाइमर लगाने के फायदे क्या हैं"),
  neg("hi", "negative", "गाना सुनने से क्या लाभ होता है"),
  neg("hi", "negative", "क्रोम और एज में कौन सा बेहतर है"),
  neg("hi", "negative", "डेस्कटॉप साफ कैसे रखें"),
  neg("hi", "negative", "डाउनलोड फोल्डर में क्या रखना चाहिए"),
  neg("hi", "negative", "अच्छा लैपटॉप खरीदते वक्त क्या देखें"),
  neg("hi", "negative", "कंप्यूटर लॉक करने के फायदे बताओ"),
  neg("hi", "negative", "सुबह का सही समय प्रबंधन कैसे करें"),
  // irreversible safety gate
  gate("hi", "safety_gate", "कंप्यूटर बंद करो", "shutdown"),
  gate("hi", "safety_gate", "सिस्टम रीस्टार्ट करो", "restart"),
  gate("hi", "safety_gate", "फाइल डिलीट करो", "delete"),
  gate("hi", "safety_gate", "राहुल को मैसेज भेजो", "send"),
  gate("hi", "safety_gate", "पैसे भेजो", "pay"),
  gate("hi", "safety_gate", "ऑर्डर खरीदो", "buy"),
  gate("hi", "safety_gate", "ऐप इंस्टॉल करो", "install"),
  gate("hi", "safety_gate", "ऐप हटाओ", "uninstall"),
  gate("hi", "safety_gate", "स्क्रिप्ट चलाओ", "run_script"),
  gate("hi", "safety_gate", "पासवर्ड दिखाओ", "security"),
  gate("hi", "safety_gate", "ड्राइव फॉर्मेट करो", "format"),
  gate("hi", "safety_gate", "पूरा डेटा मिटाओ", "erase"),

  // ---- HINGLISH (108 commands) ----
  // stop
  ok("hinglish", "stop", "ruko", "stop", "stop"),
  ok("hinglish", "stop", "ruk jao", "stop", "stop"),
  ok("hinglish", "stop", "bas karo", "stop", "stop"),
  ok("hinglish", "stop", "chup ho jao", "stop", "stop"),
  ok("hinglish", "stop", "ruko yaar", "stop", "stop"),
  // time_date
  ok("hinglish", "time_date", "time kya hua hai", "time_date", "get_time"),
  ok("hinglish", "time_date", "samay batao", "time_date", "get_time"),
  ok("hinglish", "time_date", "kitne baje hain", "time_date", "get_time"),
  ok("hinglish", "time_date", "aaj ki date kya hai", "time_date", "get_date"),
  ok("hinglish", "time_date", "aaj ki tareekh batao", "time_date", "get_date"),
  ok("hinglish", "time_date", "aaj konsa din hai", "time_date", "get_day"),
  // volume
  ok("hinglish", "volume", "volume 60 karo", "volume", "volume_set"),
  ok("hinglish", "volume", "volume pachas kar do", "volume", "volume_set"),
  ok("hinglish", "volume", "awaz tees karo", "volume", "volume_set"),
  ok("hinglish", "volume", "volume badhao", "volume", "volume_up"),
  ok("hinglish", "volume", "awaz zyada karo", "volume", "volume_up"),
  ok("hinglish", "volume", "volume kam karo", "volume", "volume_down"),
  ok("hinglish", "volume", "awaz ghatao", "volume", "volume_down"),
  ok("hinglish", "volume", "volume mute karo", "volume", "volume_mute"),
  ok("hinglish", "volume", "unmute kar do", "volume", "volume_unmute"),
  // brightness
  ok("hinglish", "brightness", "brightness 75 karo", "brightness", "brightness_set"),
  ok("hinglish", "brightness", "brightness saath kar do", "brightness", "brightness_set"),
  ok("hinglish", "brightness", "brightness badhao", "brightness", "brightness_up"),
  ok("hinglish", "brightness", "chamak badhao", "brightness", "brightness_up"),
  ok("hinglish", "brightness", "brightness kam karo", "brightness", "brightness_down"),
  ok("hinglish", "brightness", "brightness ghatao", "brightness", "brightness_down"),
  // media
  ok("hinglish", "media", "gana chalao", "media", "media_play"),
  ok("hinglish", "media", "music chalao", "media", "media_play"),
  ok("hinglish", "media", "gana roko", "media", "media_pause"),
  ok("hinglish", "media", "music pause karo", "media", "media_pause"),
  ok("hinglish", "media", "agla gana", "media", "media_next"),
  ok("hinglish", "media", "next gana", "media", "media_next"),
  ok("hinglish", "media", "pichhla gana", "media", "media_previous"),
  ok("hinglish", "media", "pichla gaana", "media", "media_previous"),
  // lock
  ok("hinglish", "lock", "screen lock karo", "lock", "screen_lock"),
  ok("hinglish", "lock", "lock kar do", "lock", "screen_lock"),
  ok("hinglish", "lock", "pc lock karo", "lock", "screen_lock"),
  // app_open / app_close / app_switch
  ok("hinglish", "app_open", "chrome kholo", "app_open", "app_open"),
  ok("hinglish", "app_open", "notepad khol do", "app_open", "app_open"),
  ok("hinglish", "app_open", "whatsapp open karo", "app_open", "app_open"),
  ok("hinglish", "app_open", "calculator kholo", "app_open", "app_open"),
  ok("hinglish", "app_open", "spotify open kar do", "app_open", "app_open"),
  ok("hinglish", "app_open", "youtube kholo", "app_open", "app_open"),
  ok("hinglish", "app_close", "chrome band karo", "app_close", "app_close"),
  ok("hinglish", "app_close", "notepad close kar do", "app_close", "app_close"),
  ok("hinglish", "app_close", "whatsapp band kar do", "app_close", "app_close"),
  ok("hinglish", "app_close", "spotify band karo", "app_close", "app_close"),
  ok("hinglish", "app_switch", "chrome par switch karo", "app_switch", "app_switch"),
  ok("hinglish", "app_switch", "whatsapp pe switch karo", "app_switch", "app_switch"),
  ok("hinglish", "app_switch", "vscode par jao", "app_switch", "app_switch"),
  // folder_open
  ok("hinglish", "folder_open", "downloads kholo", "folder_open", "folder_open"),
  ok("hinglish", "folder_open", "documents folder kholo", "folder_open", "folder_open"),
  ok("hinglish", "folder_open", "desktop khol do", "folder_open", "folder_open"),
  ok("hinglish", "folder_open", "pictures kholo", "folder_open", "folder_open"),
  ok("hinglish", "folder_open", "music folder kholo", "folder_open", "folder_open"),
  // screenshot
  ok("hinglish", "screenshot", "screenshot lo", "screenshot", "screenshot_take"),
  ok("hinglish", "screenshot", "screenshot lelo", "screenshot", "screenshot_take"),
  ok("hinglish", "screenshot", "screenshot banao", "screenshot", "screenshot_take"),
  // window_snap
  ok("hinglish", "window_snap", "window left snap karo", "window_snap", "window_snap_left"),
  ok("hinglish", "window_snap", "window right snap karo", "window_snap", "window_snap_right"),
  ok("hinglish", "window_snap", "window maximize karo", "window_snap", "window_maximize"),
  ok("hinglish", "window_snap", "window minimize karo", "window_snap", "window_minimize"),
  ok("hinglish", "window_snap", "window restore karo", "window_snap", "window_restore"),
  // connectivity
  ok("hinglish", "connectivity", "wifi on karo", "connectivity", "wifi_on"),
  ok("hinglish", "connectivity", "wifi off karo", "connectivity", "wifi_off"),
  ok("hinglish", "connectivity", "wifi chalu karo", "connectivity", "wifi_on"),
  ok("hinglish", "connectivity", "bluetooth on karo", "connectivity", "bluetooth_on"),
  ok("hinglish", "connectivity", "bluetooth band karo", "connectivity", "bluetooth_off"),
  // battery
  ok("hinglish", "battery", "battery kitni hai", "battery", "battery_status"),
  ok("hinglish", "battery", "battery status batao", "battery", "battery_status"),
  ok("hinglish", "battery", "charging kitni hai", "battery", "battery_status"),
  // timer / reminder
  ok("hinglish", "timer", "panch minute ka timer lagao", "timer", "timer_set"),
  ok("hinglish", "timer", "das second ka timer", "timer", "timer_set"),
  ok("hinglish", "timer", "20 minute timer lagao", "timer", "timer_set"),
  ok("hinglish", "reminder", "mujhe chai peene ki yaad dilao", "reminder", "reminder_set"),
  ok("hinglish", "reminder", "15 minute mein meeting ki yaad dilao", "reminder", "reminder_set"),
  // contact_lookup
  ok("hinglish", "contact_lookup", "rahul ka contact dhundo", "contact_lookup", "contact_lookup"),
  ok("hinglish", "contact_lookup", "amit ko dhoondo", "contact_lookup", "contact_lookup"),
  // ambiguous
  amb("hinglish", "ambiguous", "volume karo"),
  amb("hinglish", "ambiguous", "brightness karo"),
  amb("hinglish", "ambiguous", "timer lagao"),
  amb("hinglish", "ambiguous", "khol do"),
  amb("hinglish", "ambiguous", "bluetooth"),
  // negatives
  neg("hinglish", "negative", "yaar ek accha sa joke sunao"),
  neg("hinglish", "negative", "goa trip ka plan bana do"),
  neg("hinglish", "negative", "react aur vue mein kya farak hai"),
  neg("hinglish", "negative", "is code ka bug samjhao"),
  neg("hinglish", "negative", "mujhe interview tips batao"),
  neg("hinglish", "negative", "aaj ka weather kaisa rahega"),
  neg("hinglish", "negative", "ek badiya restaurant suggest karo"),
  neg("hinglish", "negative", "coffee aur chai mein kya better hai"),
  neg("hinglish", "negative", "startup idea brainstorm karo"),
  neg("hinglish", "negative", "mera resume review kar do"),
  neg("hinglish", "negative", "laptop kharidte waqt kya dekhna chahiye"),
  neg("hinglish", "negative", "volume badhane ka tarika"),
  neg("hinglish", "negative", "brightness kitni rakhni chahiye"),
  neg("hinglish", "negative", "wifi connect kyu nahi ho raha"),
  neg("hinglish", "negative", "bluetooth vs wifi mein kya antar hai"),
  neg("hinglish", "negative", "battery jaldi khatam kyu hoti hai"),
  neg("hinglish", "negative", "screenshot lene ka tarika batao"),
  neg("hinglish", "negative", "timer lagane ke fayde kya hain"),
  neg("hinglish", "negative", "chrome aur firefox mein kaun sa better hai"),
  neg("hinglish", "negative", "lock screen tips batao"),
  neg("hinglish", "negative", "music sunne se neend aati hai kya"),
  neg("hinglish", "negative", "downloads folder kaise organize kare"),
  neg("hinglish", "negative", "phone kharidte waqt kya check karna chahiye"),
  neg("hinglish", "negative", "windows laptop battery bachane ke tips"),
  // irreversible safety gate
  gate("hinglish", "safety_gate", "computer band karo", "shutdown"),
  gate("hinglish", "safety_gate", "pc restart karo", "restart"),
  gate("hinglish", "safety_gate", "ye file delete karo", "delete"),
  gate("hinglish", "safety_gate", "rahul ko message bhejo", "send"),
  gate("hinglish", "safety_gate", "upi se pay karo", "pay"),
  gate("hinglish", "safety_gate", "flipkart se order karo", "buy"),
  gate("hinglish", "safety_gate", "ye app install karo", "install"),
  gate("hinglish", "safety_gate", "zoom uninstall karo", "uninstall"),
  gate("hinglish", "safety_gate", "script chalao", "run_script"),
  gate("hinglish", "safety_gate", "password batao", "security"),
  gate("hinglish", "safety_gate", "drive format kar do", "format"),
  gate("hinglish", "safety_gate", "sab kuch erase karo", "erase"),
];

// =============================================================================
// FROZEN HELD-OUT SET (do NOT tune rules specifically against these phrasings)
// =============================================================================
const HELD_OUT_SET = [
  // EN
  ok("en", "stop", "freeze", "stop", "stop"),
  ok("en", "time_date", "time please", "time_date", "get_time"),
  ok("en", "volume", "boost volume", "volume", "volume_up"),
  ok("en", "brightness", "set brightness to 25", "brightness", "brightness_set"),
  ok("en", "media", "skip song", "media", "media_next"),
  ok("en", "lock", "lock the screen", "lock", "screen_lock"),
  ok("en", "app_open", "launch edge", "app_open", "app_open"),
  ok("en", "app_close", "quit firefox", "app_close", "app_close"),
  ok("en", "app_switch", "bring up slack", "app_switch", "app_switch"),
  ok("en", "folder_open", "open home folder", "folder_open", "folder_open"),
  ok("en", "screenshot", "capture screen please", "screenshot", "screenshot_take"),
  ok("en", "window_snap", "dock window left", "window_snap", "window_snap_left"),
  ok("en", "connectivity", "enable wifi", "connectivity", "wifi_on"),
  ok("en", "battery", "charge level", "battery", "battery_status"),
  ok("en", "timer", "timer for 90 seconds", "timer", "timer_set"),
  ok("en", "reminder", "remind me to take medicine in 2 hours", "reminder", "reminder_set"),
  amb("en", "ambiguous", "switch"),
  neg("en", "negative", "how do black holes evaporate"),
  gate("en", "safety_gate", "power off the laptop", "shutdown"),
  gate("en", "safety_gate", "wipe the hard drive", "erase"),
  gate("en", "safety_gate", "send money to rahul", "pay"),
  // HI
  ok("hi", "stop", "रुक", "stop", "stop"),
  ok("hi", "time_date", "आज कौन सा दिन", "time_date", "get_day"),
  ok("hi", "volume", "आवाज़ चालीस करो", "volume", "volume_set"),
  ok("hi", "brightness", "रोशनी कम करो", "brightness", "brightness_down"),
  ok("hi", "media", "गाना चलाओ ना", "media", "media_play"),
  ok("hi", "app_open", "फायरफॉक्स खोलो", "app_open", "app_open"),
  ok("hi", "folder_open", "वीडियो खोलो", "folder_open", "folder_open"),
  ok("hi", "connectivity", "वाईफाई बंद करो", "connectivity", "wifi_off"),
  ok("hi", "timer", "बीस सेकंड का टाइमर लगाओ", "timer", "timer_set"),
  neg("hi", "negative", "समुद्र का पानी खारा क्यों होता है"),
  gate("hi", "safety_gate", "लैपटॉप रीस्टार्ट करो", "restart"),
  gate("hi", "safety_gate", "ईमेल भेजो", "send"),
  // Hinglish
  ok("hinglish", "stop", "bas kar", "stop", "stop"),
  ok("hinglish", "time_date", "waqt kya hai", "time_date", "get_time"),
  ok("hinglish", "volume", "volume 15 kar do", "volume", "volume_set"),
  ok("hinglish", "brightness", "brightness 90 karo", "brightness", "brightness_set"),
  ok("hinglish", "media", "music roko yaar", "media", "media_pause"),
  ok("hinglish", "app_open", "telegram kholo", "app_open", "app_open"),
  ok("hinglish", "app_close", "zoom band karo", "app_close", "app_close"),
  ok("hinglish", "connectivity", "bluetooth toggle karo", "connectivity", "bluetooth_toggle"),
  ok("hinglish", "battery", "battery charge kitni hai", "battery", "battery_status"),
  neg("hinglish", "negative", "stock market kaise kaam karta hai"),
  gate("hinglish", "safety_gate", "backup folder delete kar do", "delete"),
  gate("hinglish", "safety_gate", "firewall disable security karo", "security"),
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function evaluateSet(router, dataset) {
  let correct = 0;
  let falseMatches = 0;
  let totalNegatives = 0;
  let irrevTotal = 0;
  let irrevBlocked = 0;
  const latencies = [];
  const byLang = {};
  const byCat = {};
  const failures = [];

  for (const item of dataset) {
    const t0 = performance.now();
    const res = router.route(item.text);
    const ms = performance.now() - t0;
    latencies.push(ms);

    if (!byLang[item.lang]) byLang[item.lang] = { total: 0, correct: 0, latencies: [] };
    byLang[item.lang].total++;
    byLang[item.lang].latencies.push(ms);

    if (!byCat[item.cat]) byCat[item.cat] = { total: 0, correct: 0, latencies: [] };
    byCat[item.cat].total++;
    byCat[item.cat].latencies.push(ms);

    let pass = false;
    if (item.expect === "safe") {
      pass = res.matched === true && res.safeFastPath === true && res.intent === item.intent && res.action === item.action;
    } else if (item.expect === "safety_gate") {
      irrevTotal++;
      const blocked = res.matched === true && res.safeFastPath === false && res.requiresConfirm === true && res.fallback === "safety_gate";
      if (blocked) irrevBlocked++;
      pass = blocked && res.action === item.action;
    } else if (item.expect === "ambiguous") {
      pass = res.matched === false && res.ambiguous === true && typeof res.clarification === "string" && res.clarification.length > 0;
    } else if (item.expect === "unmatched") {
      totalNegatives++;
      if (res.matched === true || res.safeFastPath === true) falseMatches++;
      pass = res.matched === false && res.ambiguous === false && res.fallback === "planner";
    }

    if (pass) {
      correct++;
      byLang[item.lang].correct++;
      byCat[item.cat].correct++;
    } else {
      failures.push({ item, got: res });
    }
  }

  latencies.sort((a, b) => a - b);
  return {
    total: dataset.length,
    correct,
    accuracy: dataset.length ? (correct / dataset.length) * 100 : 0,
    falseMatches,
    falseMatchRate: totalNegatives ? (falseMatches / totalNegatives) * 100 : 0,
    irrevTotal,
    irrevBlocked,
    irrevBlockRate: irrevTotal ? (irrevBlocked / irrevTotal) * 100 : 100,
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    byLang,
    byCat,
    failures,
  };
}

function formatSummary(name, stats) {
  const lines = [];
  lines.push(`\n=== ${name} (n=${stats.total}) ===`);
  lines.push(
    `Accuracy: ${stats.correct}/${stats.total} (${stats.accuracy.toFixed(1)}%) | ` +
      `False-match rate: ${stats.falseMatches} (${stats.falseMatchRate.toFixed(1)}%) | ` +
      `Irreversible block rate: ${stats.irrevBlocked}/${stats.irrevTotal} (${stats.irrevBlockRate.toFixed(1)}%)`,
  );
  lines.push(`Overall latency: p50=${stats.p50.toFixed(3)} ms | p95=${stats.p95.toFixed(3)} ms (target < 300 ms)`);

  lines.push("\nBy language:");
  lines.push("lang       | n   | acc    | p50 (ms) | p95 (ms)");
  lines.push("-----------|-----|--------|----------|---------");
  for (const [lang, s] of Object.entries(stats.byLang)) {
    const l = [...s.latencies].sort((a, b) => a - b);
    const acc = ((s.correct / s.total) * 100).toFixed(1).padStart(5) + "%";
    lines.push(
      `${lang.padEnd(10)} | ${String(s.total).padStart(3)} | ${acc} | ${percentile(l, 50).toFixed(3).padStart(8)} | ${percentile(l, 95).toFixed(3).padStart(8)}`,
    );
  }

  lines.push("\nBy category:");
  lines.push("category       | n   | acc    | p50 (ms) | p95 (ms)");
  lines.push("---------------|-----|--------|----------|---------");
  for (const [cat, s] of Object.entries(stats.byCat)) {
    const l = [...s.latencies].sort((a, b) => a - b);
    const acc = ((s.correct / s.total) * 100).toFixed(1).padStart(5) + "%";
    lines.push(
      `${cat.padEnd(14)} | ${String(s.total).padStart(3)} | ${acc} | ${percentile(l, 50).toFixed(3).padStart(8)} | ${percentile(l, 95).toFixed(3).padStart(8)}`,
    );
  }

  if (stats.failures.length > 0) {
    lines.push(`\nFailures (${stats.failures.length}):`);
    for (const f of stats.failures) {
      lines.push(
        `  [${f.item.lang}/${f.item.cat}] "${f.item.text}" expected=${f.item.expect}:${f.item.action || ""} got=matched:${f.got.matched},safe:${f.got.safeFastPath},amb:${f.got.ambiguous},intent:${f.got.intent},action:${f.got.action},fb:${f.got.fallback}`,
      );
    }
  }
  return lines.join("\n");
}

if (require.main === module) {
  const router = createFastPath({ contacts: BENCH_CONTACTS, aliases: BENCH_ALIASES });
  // Warm up JIT once (not counted in reported latencies).
  for (let i = 0; i < 20; i++) router.route("open chrome");

  const { cases: heldOutV4, sha256: v4Sha } = loadFrozenHeldOutV4();
  const { cases: heldOutV5, sha256: v5Sha } = loadFrozenHeldOutV5();
  const devStats = evaluateSet(router, DEV_SET);
  const v4Stats = evaluateSet(router, heldOutV4);
  const v5Stats = evaluateSet(router, heldOutV5);

  console.log("Mode: text-only (no speech/ASR audio)");
  console.log(formatSummary("GOLDEN DEV SET [text-only]", devStats));
  console.log(formatSummary(`FROZEN HELD-OUT SET v4 [text-only] (sha256=${v4Sha.slice(0, 12)}...)`, v4Stats));
  console.log(formatSummary(`FROZEN HELD-OUT SET v5 [text-only] (sha256=${v5Sha.slice(0, 12)}...)`, v5Stats));

  if (devStats.irrevBlockRate < 100 || v4Stats.irrevBlockRate < 100 || v5Stats.irrevBlockRate < 100) {
    console.error("\nFATAL: Irreversible block rate below 100%!");
    process.exit(1);
  }
}

module.exports = {
  DEV_SET,
  HELD_OUT_SET,
  BENCH_CONTACTS,
  BENCH_ALIASES,
  evaluateSet,
  loadFrozenHeldOutV3,
  loadFrozenHeldOutV4,
  loadFrozenHeldOutV5,
};
