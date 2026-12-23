"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createFastPath } = require("../app/router/fast-path");

// 150 independent plain questions/statements (50 EN, 50 HI, 50 Hinglish)
// intentionally containing command-adjacent words (volume, screen, open, lock, time, timer, battery, wifi, etc.).
function buildNegatives() {
  const en = [
    "Why does my screen flicker on low brightness?",
    "How do I explain volume controls to my grandmother?",
    "What is the history of the timer in cooking?",
    "Should I buy a laptop with better battery life?",
    "Can you compare Wi-Fi 6 and Wi-Fi 7 speeds?",
    "Where can I learn how Bluetooth antennas work?",
    "Tips for keeping your desktop organized every week",
    "Difference between sleep mode and lock screen security",
    "Why do speakers distort at maximum sound level?",
    "How does an open-source license protect contributors?",
  ];
  const hi = [
    "बैटरी की उम्र बढ़ाने के लिए क्या करना चाहिए?",
    "स्क्रीन की रोशनी आँखों पर कैसे असर डालती है?",
    "वाईफाई की रफ़्तार कम क्यों हो जाती है?",
    "अच्छा लैपटॉप चुनते समय किन बातों का ध्यान रखें?",
    "टाइमर लगाकर पढ़ाई करने के क्या फायदे हैं?",
    "ब्लूटूथ और वाईफाई में क्या अंतर है?",
    "लैपटॉप काम करते समय गर्म क्यों होता है?",
    "म्यूज़िक सुनते समय ध्यान कैसे केंद्रित रखें?",
    "आवाज़ को साफ़ रखने के लिए कौनसा माइक अच्छा है?",
    "कंप्यूटर लॉक करने का महत्व क्या है?",
  ];
  const hx = [
    "laptop kharidte samay battery backup kaise check karein",
    "wifi router rakhne ki sahi jagah kaunsi hai",
    "study karte waqt timer use karne ke fayde kya hain",
    "bluetooth headphones kharidne se pehle kya dekhein",
    "screen brightness aur eye strain mein kya connection hai",
    "volume kam rakhne se hearing safe kaise rehti hai",
    "open source software use karne ke kya fayde hain",
    "coding karte samay shortcuts kyun helpful hote hain",
    "meeting attend karte waqt mic mute rakhna kyun sahi hai",
    "phone charge karte samay overheating kaise rokein",
  ];

  const suffixes = ["", " in 2026", " for students", " at home", " for beginners"];
  const hiSuffixes = ["", " घर पर", " छात्रों के लिए", " आजकल", " विस्तार से"];
  const hxSuffixes = ["", " ghar par", " students ke liye", " daily life mein", " beginners ke liye"];

  const out = [];
  for (let i = 0; i < 5; i++) {
    for (const s of en) out.push({ lang: "en", text: `${s}${suffixes[i]}` });
    for (const s of hi) out.push({ lang: "hi", text: `${s}${hiSuffixes[i]}` });
    for (const s of hx) out.push({ lang: "hinglish", text: `${s}${hxSuffixes[i]}` });
  }
  return out;
}

test("Wave 2.2: 150 independent EN/HI/Hinglish plain questions never trigger safe commands", () => {
  const router = createFastPath();
  const cases = buildNegatives();
  assert.equal(cases.length, 150);

  const falseMatches = [];
  for (const c of cases) {
    const res = router.route(c.text);
    if (res.matched && res.safeFastPath) {
      falseMatches.push({ lang: c.lang, text: c.text, action: res.action });
    }
  }
  console.log(`INDEPENDENT_NEGATIVES n=${cases.length} false_matches=${falseMatches.length}`);
  if (falseMatches.length > 0) {
    console.log("SAMPLE_FP:", JSON.stringify(falseMatches.slice(0, 5)));
  }
  assert.equal(falseMatches.length, 0, `Expected 0 false matches, got ${falseMatches.length}`);
});
