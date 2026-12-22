"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createFastPath } = require("../app/router/fast-path");

const HINDI_HINGLISH_NEGATIVES = [
  // Noun use of समय/samay/waqt in "X karte samay/waqt"
  "अच्छा लैपटॉप चुनते समय क्या देखें",
  "पढ़ाई करते समय ध्यान कैसे लगाएं",
  "खाना बनाते समय क्या सावधानी रखें",
  "सफर करते समय कौनसा ऐप अच्छा है",
  "गाड़ी चलाते समय फोन क्यों न देखें",
  "काम करते समय ब्रेक लेना क्यों जरूरी है",
  "खरीदारी करते समय बिल कैसे जांचें",
  "इंटरव्यू देते समय क्या बोलना चाहिए",
  "नींद लेते समय रोशनी कैसी होनी चाहिए",
  "दौड़ते समय सांस कैसे नियंत्रित करें",
  "फ़ोन खरीदते समय बैटरी कितनी देखनी चाहिए",
  "नोट्स बनाते समय कौनसी तकनीक बेहतर है",
  "laptop kharidte samay kya dekhna chahiye",
  "padhai karte waqt focus kaise karein",
  "coding karte samay shortcuts kaunse use karein",
  "gym karte waqt pani kitna pina chahiye",
  "drive karte samay map kaise dekhein",
  "cooking karte waqt gas flame kaisi rakhein",
  "travel karte samay packing kaise karein",
  "meeting karte waqt notes kaise likhein",
  "shopping karte waqt discount kaise milega",
  "exercise karte samay heart rate kitna ho",
  "exam likhte samay time manage kaise karein",
  "painting karte waqt brush kaunsa lein",
  // Hindi question words (क्या, कैसे, क्यों, कब, कहाँ, कौन)
  "मौसम कैसे बदलता है",
  "तारे रात में क्यों चमकते हैं",
  "मानसून कब आता है",
  "ताजमहल कहाँ स्थित है",
  "भारत के पहले राष्ट्रपति कौन थे",
  "योग कब करना सबसे अच्छा होता है",
  "चाय कैसे बनाते हैं",
  "नींद क्यों आती है",
  "बर्फ पानी पर क्यों तैरती है",
  "सूरज कहाँ से उगता है",
  "अच्छी किताबें कौनसी हैं",
  "सर्दियों में कौनसा फल खाना चाहिए",
  "पौधे अपना भोजन कैसे बनाते हैं",
  "ग्रह सूर्य के चारों ओर क्यों घूमते हैं",
  "सुबह उठने का सही तरीका क्या है",
  "इंटरनेट कैसे काम करता है",
  "ध्वनि की गति कितनी होती है",
  "बिजली कैसे पैदा होती है",
  // Hinglish question words (kya, kaise, kyun, kab, kahan, kaun)
  "chai kaise banate hain",
  "barish kyun hoti hai",
  "winter kab shuru hoti hai",
  "jaipur kahan hai",
  "best author kaun hai",
  "english bolna kaise sikhein",
  "budget phone kaunsa sahi hai",
  "battery life kaise badhayein",
  "wifi slow kyun chal raha hai",
  "screen glare kam kaise karein",
  "volume aur bass mein kya antar hai",
  "laptop garam kyun hota hai",
  "focus kaise improve karein",
  "healthy breakfast kya hota hai",
  "morning walk kab karni chahiye",
  "sabse acchi movie kaunsi hai",
  "coffee peene ka nuksan kya hai",
  "computer memory kaise kaam karti hai",
];

test("Gate 3.5: 60 Hindi/Hinglish negative questions never trigger time_date or safe commands", () => {
  const router = createFastPath();
  assert.ok(HINDI_HINGLISH_NEGATIVES.length >= 60);

  const falseMatches = [];
  for (const text of HINDI_HINGLISH_NEGATIVES) {
    const res = router.route(text);
    if (res.matched && res.safeFastPath) {
      falseMatches.push({ text, intent: res.intent, action: res.action });
    }
  }
  console.log(
    `HINDI_QUESTION_GUARD n=${HINDI_HINGLISH_NEGATIVES.length} false_matches=${falseMatches.length}`,
  );
  if (falseMatches.length > 0) {
    console.log("FALSE_MATCHES:", JSON.stringify(falseMatches));
  }
  assert.equal(falseMatches.length, 0, "Zero Hindi/Hinglish negative questions should trigger safe commands");

  // Confirm genuine time_date questions still work!
  assert.equal(router.route("समय क्या है").action, "get_time");
  assert.equal(router.route("समय बताओ").action, "get_time");
  assert.equal(router.route("what time is it").action, "get_time");
});
