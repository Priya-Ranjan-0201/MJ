(function (root, factory) {
  "use strict";
  const prompts = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = prompts;
  }
  if (root && typeof root === "object") {
    root.MJ_VOICE_ID_PROMPTS = prompts.ENROLLMENT_PROMPTS;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ENROLLMENT_PROMPTS = Object.freeze({
    en: Object.freeze([
      "Hey MJ, open my notes and read today's reminders.",
      "Please scroll down slowly and check the latest message.",
      "Pause everything for a moment, then summarize what is on screen.",
    ]),
    hi: Object.freeze([
      "अरे एमजे, मेरे नोट्स खोलो और आज के रिमाइंडर पढ़ो।",
      "कृपया थोड़ा नीचे स्क्रॉल करो और नया संदेश दिखाओ।",
      "एक पल के लिए रुको और फिर स्क्रीन पर जो है उसका सारांश बताओ।",
    ]),
  });

  return Object.freeze({ ENROLLMENT_PROMPTS });
});
