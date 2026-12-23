"use strict";

/**
 * Optional compact regional number-word tables (0..20) for Bengali and Telugu.
 * Complements app/voice/hinglish-norm.js without altering default EN/HI behavior.
 */

const BENGALI_NUMBERS = Object.freeze({
  "শূন্য": 0, shunya: 0,
  "এক": 1, ek: 1,
  "দুই": 2, dui: 2,
  "তিন": 3, tin: 3,
  "চার": 4, char: 4,
  "পাঁচ": 5, pach: 5,
  "ছয়": 6, choy: 6,
  "সাত": 7, saat: 7,
  "আট": 8, aat: 8,
  "নয়": 9, noy: 9,
  "দশ": 10, dosh: 10,
  "এগারো": 11, egaro: 11,
  "বারো": 12, baro: 12,
  "তেরো": 13, tero: 13,
  "চোদ্দ": 14, choddo: 14,
  "পনেরো": 15, ponero: 15,
  "ষোলো": 16, sholo: 16,
  "সতেরো": 17, shotero: 17,
  "আঠারো": 18, atharo: 18,
  "উনিশ": 19, unish: 19,
  "বিশ": 20, bish: 20,
});

const TELUGU_NUMBERS = Object.freeze({
  "సున్నా": 0, sunna: 0,
  "ఒకటి": 1, okati: 1,
  "రెండు": 2, rendu: 2,
  "మూడు": 3, moodu: 3,
  "నాలుగు": 4, naalugu: 4,
  "ఐదు": 5, aidu: 5,
  "ఆరు": 6, aaru: 6,
  "ఏడు": 7, edu: 7,
  "ఎనిమిది": 8, enimidi: 8,
  "తొమ్మిది": 9, tommidi: 9,
  "పది": 10, padi: 10,
  "పదకొండు": 11, padakondu: 11,
  "పన్నెండు": 12, pannendu: 12,
  "పదమూడు": 13, padamoodu: 13,
  "పద్నాలుగు": 14, padnaalugu: 14,
  "పదిహేను": 15, padihenu: 15,
  "పదహారు": 16, padahaaru: 16,
  "పదిహేడు": 17, padihedu: 17,
  "పద్దెనిమిది": 18, paddenimidi: 18,
  "పంతొమ్మిది": 19, pantommidi: 19,
  "ఇరవై": 20, iravai: 20,
});

function parseRegionalNumber(token, lang = "auto") {
  const key = String(token ?? "").trim().toLowerCase();
  if (!key) return null;
  if (lang === "bn" || lang === "auto") {
    if (Object.prototype.hasOwnProperty.call(BENGALI_NUMBERS, key)) return BENGALI_NUMBERS[key];
  }
  if (lang === "te" || lang === "auto") {
    if (Object.prototype.hasOwnProperty.call(TELUGU_NUMBERS, key)) return TELUGU_NUMBERS[key];
  }
  return null;
}

module.exports = {
  BENGALI_NUMBERS,
  TELUGU_NUMBERS,
  parseRegionalNumber,
};
