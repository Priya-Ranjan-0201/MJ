"use strict";

const { romanize } = require("../hinglish");

const DEVANAGARI_RE = /[\u0900-\u097F]/;

// Hindi numerals ०-९ -> 0-9
function normalizeDevanagariDigits(text) {
  return String(text || "").replace(/[\u0966-\u096F]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x0966),
  );
}

// Hindi & English number words covering 0..100 (Roman + Devanagari).
const NUMBER_WORDS = new Map(
  Object.entries({
    // 0
    zero: 0,
    shunya: 0,
    sifar: 0,
    शून्य: 0,
    सिफर: 0,
    ज़ीरो: 0,
    जीरो: 0,
    // 1-20
    ek: 1,
    one: 1,
    एक: 1,
    do: 2,
    two: 2,
    दो: 2,
    teen: 3,
    three: 3,
    तीन: 3,
    char: 4,
    chaar: 4,
    four: 4,
    चार: 4,
    panch: 5,
    paanch: 5,
    five: 5,
    पांच: 5,
    पाँच: 5,
    chhe: 6,
    che: 6,
    chhah: 6,
    six: 6,
    छह: 6,
    छे: 6,
    saat: 7,
    sat: 7,
    seven: 7,
    सात: 7,
    aath: 8,
    ath: 8,
    eight: 8,
    आठ: 8,
    nau: 9,
    nine: 9,
    नौ: 9,
    das: 10,
    ten: 10,
    दस: 10,
    gyarah: 11,
    eleven: 11,
    ग्यारह: 11,
    barah: 12,
    twelve: 12,
    बारह: 12,
    terah: 13,
    thirteen: 13,
    तेरह: 13,
    chaudah: 14,
    choudah: 14,
    fourteen: 14,
    चौदह: 14,
    pandrah: 15,
    fifteen: 15,
    पंद्रह: 15,
    पन्द्रह: 15,
    solah: 16,
    sixteen: 16,
    सोलह: 16,
    satrah: 17,
    seventeen: 17,
    सत्रह: 17,
    atharah: 18,
    eighteen: 18,
    अठारह: 18,
    unnis: 19,
    unnees: 19,
    nineteen: 19,
    उन्नीस: 19,
    bees: 20,
    bis: 20,
    twenty: 20,
    बीस: 20,
    // Tens & complete 21..100 (Roman + Devanagari + spelling variants)
    ikkis: 21,
    ikkees: 21,
    इक्कीस: 21,
    bais: 22,
    baais: 22,
    बाईस: 22,
    teis: 23,
    तेईस: 23,
    chaubis: 24,
    चौबीस: 24,
    pachchis: 25,
    pachis: 25,
    पच्चीस: 25,
    chhabbis: 26,
    chabbis: 26,
    छब्बीस: 26,
    sattais: 27,
    सत्ताईस: 27,
    atthais: 28,
    अट्ठाईस: 28,
    अठाईस: 28,
    untis: 29,
    untees: 29,
    उनतीस: 29,
    tees: 30,
    tis: 30,
    thirty: 30,
    तीस: 30,
    ikatis: 31,
    iktis: 31,
    इकतीस: 31,
    battis: 32,
    बत्तीस: 32,
    taintis: 33,
    tetis: 33,
    तैंतीस: 33,
    chauntis: 34,
    chautis: 34,
    चौंतीस: 34,
    paintis: 35,
    पैंतीस: 35,
    chhattis: 36,
    छत्तीस: 36,
    saintis: 37,
    सैंतीस: 37,
    adtis: 38,
    artis: 38,
    अड़तीस: 38,
    अडतीस: 38,
    untalis: 39,
    unatalis: 39,
    उनतालीस: 39,
    chalis: 40,
    chaalis: 40,
    forty: 40,
    चालीस: 40,
    iktalis: 41,
    ikatalis: 41,
    इकतालीस: 41,
    bayalis: 42,
    biyalis: 42,
    बयालीस: 42,
    taintalis: 43,
    tetalis: 43,
    तैंतालीस: 43,
    chauwalis: 44,
    chawalis: 44,
    चवालीस: 44,
    paintalis: 45,
    पैंतालीस: 45,
    chhiyalis: 46,
    chiyalis: 46,
    छियालीस: 46,
    saintalis: 47,
    सैंतालीस: 47,
    adtalis: 48,
    artalis: 48,
    अड़तालीस: 48,
    अडतालीस: 48,
    unchas: 49,
    unachas: 49,
    उनचास: 49,
    pachas: 50,
    pachaas: 50,
    fifty: 50,
    पचास: 50,
    ikyavan: 51,
    ikavan: 51,
    इक्यावन: 51,
    bavan: 52,
    baavan: 52,
    बावन: 52,
    tirpan: 53,
    तिरेपन: 53,
    तिरपन: 53,
    chauvan: 54,
    chauwan: 54,
    चौवन: 54,
    pachpan: 55,
    पचपन: 55,
    chhappan: 56,
    chappan: 56,
    छप्पन: 56,
    sattavan: 57,
    सत्तावन: 57,
    atthavan: 58,
    अट्ठावन: 58,
    अठावन: 58,
    unsath: 59,
    उनसठ: 59,
    saath: 60,
    sath: 60,
    sixty: 60,
    साठ: 60,
    iksath: 61,
    इकसठ: 61,
    basath: 62,
    baasath: 62,
    बासठ: 62,
    tirsath: 63,
    तिरसठ: 63,
    तिरेसठ: 63,
    chaunsath: 64,
    chausath: 64,
    चौंसठ: 64,
    painsath: 65,
    पैंसठ: 65,
    chhiyasath: 66,
    chiyasath: 66,
    छियासठ: 66,
    sadsath: 67,
    sarsath: 67,
    सड़सठ: 67,
    सडसठ: 67,
    adsath: 68,
    arsath: 68,
    अड़सठ: 68,
    अडसठ: 68,
    unhattar: 69,
    उनहत्तर: 69,
    sattar: 70,
    seventy: 70,
    सत्तर: 70,
    ikhattar: 71,
    इकहत्तर: 71,
    bahattar: 72,
    बहत्तर: 72,
    tihattar: 73,
    तिहत्तर: 73,
    chauhattar: 74,
    चौहत्तर: 74,
    pachhattar: 75,
    पचहत्तर: 75,
    chhihattar: 76,
    छहत्तर: 76,
    सत्हत्तर: 77,
    sathattar: 77,
    satattar: 77,
    सतहत्तर: 77,
    athhattar: 78,
    अठहत्तर: 78,
    unasi: 79,
    unassi: 79,
    उनासी: 79,
    उन्यासी: 79,
    assi: 80,
    eighty: 80,
    अस्सी: 80,
    ikyasi: 81,
    इक्यासी: 81,
    bayasi: 82,
    biyasi: 82,
    बयासी: 82,
    tirasi: 83,
    तिरासी: 83,
    chaurasi: 84,
    चौरासी: 84,
    pachasi: 85,
    पचासी: 85,
    chhiyasi: 86,
    chiyasi: 86,
    छियासी: 86,
    satasi: 87,
    सतासी: 87,
    सत्तासी: 87,
    athasi: 88,
    अठासी: 88,
    अट्ठासी: 88,
    navasi: 89,
    nawasi: 89,
    नवासी: 89,
    nabbe: 90,
    ninety: 90,
    नब्बे: 90,
    ikyanve: 91,
    ikyanabe: 91,
    इक्यानवे: 91,
    banve: 92,
    baanve: 92,
    बानवे: 92,
    tiranve: 93,
    तिरानवे: 93,
    chauranve: 94,
    चौरानवे: 94,
    pachanve: 95,
    पचानवे: 95,
    पच्चानवे: 95,
    chhiyanve: 96,
    छियानवे: 96,
    sattanve: 97,
    सत्तानवे: 97,
    atthanve: 98,
    अट्ठानवे: 98,
    अठानवे: 98,
    ninyanve: 99,
    ninanve: 99,
    निन्यानवे: 99,
    sau: 100,
    sow: 100,
    hundred: 100,
    सौ: 100,
  }),
);

// Common Roman -> Devanagari dictionary for bidirectional normalization.
const ROMAN_TO_DEVANAGARI = new Map(
  Object.entries({
    ruko: "रुको",
    ruk: "रुक",
    bas: "बस",
    karo: "करो",
    band: "बंद",
    kholo: "खोलो",
    khol: "खोल",
    bhejo: "भेजो",
    likho: "लिखो",
    padho: "पढ़ो",
    dekho: "देखो",
    batao: "बताओ",
    bolo: "बोलो",
    chup: "चुप",
    hai: "है",
    hain: "हैं",
    nahi: "नहीं",
    haan: "हाँ",
    kya: "क्या",
    mera: "मेरा",
    meri: "मेरी",
    ko: "को",
    se: "से",
    mein: "में",
    par: "पर",
    aur: "और",
    kam: "कम",
    zyada: "ज्यादा",
    jyada: "ज्यादा",
    badhao: "बढ़ाओ",
    ghatao: "घटाओ",
    niche: "नीचे",
    upar: "ऊपर",
    aage: "आगे",
    peeche: "पीछे",
    ek: "एक",
    teen: "तीन",
    char: "चार",
    panch: "पांच",
    das: "दस",
    bees: "बीस",
    pachas: "पचास",
    sau: "सौ",
    namaste: "नमस्ते",
    dhanyawad: "धन्यवाद",
    shukriya: "शुक्रिया",
    theek: "ठीक",
    message: "मैसेज",
    email: "ईमेल",
    call: "कॉल",
    volume: "वॉल्यूम",
    chrome: "क्रोम",
    whatsapp: "व्हाट्सऐप",
    youtube: "यूट्यूब",
    screenshot: "स्क्रीनशॉट",
  }),
);

// Extra Devanagari -> Roman overrides on top of app/hinglish.js
const EXTRA_ROMAN = new Map(
  Object.entries({
    रुको: "ruko",
    रुक: "ruk",
    बस: "bas",
    बंद: "band",
    भेजो: "bhejo",
    लिखो: "likho",
    पढ़ो: "padho",
    चुप: "chup",
    जाओ: "jao",
    वॉल्यूम: "volume",
    कॉल: "call",
    व्हाट्सऐप: "whatsapp",
    स्क्रीनशॉट: "screenshot",
    कम: "kam",
    ज्यादा: "zyada",
    ज़्यादा: "zyada",
    बढ़ाओ: "badhao",
    घटाओ: "ghatao",
    नीचे: "niche",
    ऊपर: "upar",
    आगे: "aage",
    पीछे: "peeche",
    नमस्ते: "namaste",
    धन्यवाद: "dhanyawad",
    शुक्रिया: "shukriya",
  }),
);

function toRoman(text) {
  if (typeof text !== "string") return "";
  let out = normalizeDevanagariDigits(text.normalize("NFC"));
  for (const [dev, rom] of EXTRA_ROMAN.entries()) {
    out = out.replaceAll(dev, rom);
  }
  if (DEVANAGARI_RE.test(out)) {
    out = romanize(out);
  }
  return out.replace(/\s+/g, " ").trim();
}

function toDevanagari(text) {
  if (typeof text !== "string") return "";
  const normalized = normalizeDevanagariDigits(text.normalize("NFC"));
  return normalized
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const bare = token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      const mapped = ROMAN_TO_DEVANAGARI.get(bare);
      return mapped || token;
    })
    .join(" ");
}

/**
 * Convert Hindi/Devanagari digits and number words (ek/एक..sau/सौ) into ASCII digits.
 */
function normalizeNumbers(text) {
  if (typeof text !== "string") return "";
  let out = normalizeDevanagariDigits(text.normalize("NFC"));
  out = out.replace(/[\p{L}\p{M}]+/gu, (word) => {
    const lower = word.toLowerCase();
    // Avoid turning English pronoun/verb "do" when used in "khol do" / "band do".
    if (lower === "do") return word;
    if (NUMBER_WORDS.has(word)) return String(NUMBER_WORDS.get(word));
    if (NUMBER_WORDS.has(lower)) return String(NUMBER_WORDS.get(lower));
    return word;
  });
  return out.replace(/\s+/g, " ").trim();
}

function parseNumberWord(word) {
  if (typeof word !== "string") return null;
  const clean = normalizeDevanagariDigits(word.normalize("NFC"))
    .trim()
    .toLowerCase();
  if (/^\d+$/.test(clean)) return Number(clean);
  if (NUMBER_WORDS.has(clean)) return NUMBER_WORDS.get(clean);
  return null;
}

const CODE_SWITCH_RULES = [
  {
    pattern: /\b(?:(.+?)\s+(?:khol(?:o)?|open\s+kar(?:o|do)?)(?:\s+do)?)\b/i,
    canonical: (m) => `open ${m[1].trim()}`,
    intent: "open",
  },
  {
    pattern: /\b(?:(.+?)\s+(?:band\s+kar(?:o|do)?|close\s+kar(?:o|do)?))\b/i,
    canonical: (m) => `close ${m[1].trim()}`,
    intent: "close",
  },
  {
    pattern: /\b(?:volume|sound|awaz)\s+(?:kam|down|slow|low|ghatao)(?:\s+kar(?:o|do)?)?\b/i,
    canonical: () => "volume down",
    intent: "volume_down",
  },
  {
    pattern: /\b(?:volume|sound|awaz)\s+(?:badhao|zyada|jyada|up|high|tez)(?:\s+kar(?:o|do)?)?\b/i,
    canonical: () => "volume up",
    intent: "volume_up",
  },
  {
    pattern: /\bscroll\s+(?:niche|neeche|down)(?:\s+kar(?:o|do)?)?\b/i,
    canonical: () => "scroll down",
    intent: "scroll_down",
  },
  {
    pattern: /\bscroll\s+(?:upar|up)(?:\s+kar(?:o|do)?)?\b/i,
    canonical: () => "scroll up",
    intent: "scroll_up",
  },
  {
    pattern: /\bscreenshot\s+(?:lo|lelo|le\s+lo|lo\s+na|take|banao)\b/i,
    canonical: () => "take screenshot",
    intent: "screenshot",
  },
  {
    pattern: /\b(.+?)\s+ko\s+(?:message|msg)\s+(?:bhejo|send\s+karo|karo)\b/i,
    canonical: (m) => `send message to ${m[1].trim()}`,
    intent: "send_message",
  },
  {
    pattern: /\b(.+?)\s+ko\s+call\s+(?:karo|lagao)\b/i,
    canonical: (m) => `call ${m[1].trim()}`,
    intent: "call",
  },
];

function normalizeForMatch(text) {
  return toRoman(String(text || ""))
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}|/\\`~@#$%^&*_+=।॥]+/g, " ")
    .replace(/\b(please|plz|yaar|bhai|zara|jara|na|ji|hey\s+mj)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePhrase(text) {
  const original = String(text || "");
  const roman = toRoman(original);
  const withNumbers = normalizeNumbers(roman);
  const cleaned = normalizeForMatch(withNumbers);

  for (const rule of CODE_SWITCH_RULES) {
    const match = rule.pattern.exec(cleaned);
    if (match) {
      return {
        original,
        roman,
        normalized: rule.canonical(match).replace(/\s+/g, " ").trim(),
        intent: rule.intent,
        matchedRule: true,
      };
    }
  }
  return {
    original,
    roman,
    normalized: cleaned,
    intent: null,
    matchedRule: false,
  };
}

function levenshtein(a, b) {
  const s = String(a || "");
  const t = String(b || "");
  if (s === t) return 0;
  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;
  const prev = new Array(t.length + 1);
  const curr = new Array(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

/**
 * Bilingual contact matcher supporting Roman, Devanagari, aliases, and fuzzy match.
 */
function matchContact(query, contacts = [], { minScore = 0.68 } = {}) {
  const qNorm = normalizeForMatch(query);
  if (!qNorm || !Array.isArray(contacts) || contacts.length === 0) {
    return { match: null, score: 0, ambiguous: false, candidates: [] };
  }

  const scored = contacts
    .map((contact) => {
      const item =
        typeof contact === "string"
          ? { name: contact, aliases: [] }
          : contact;
      const names = [
        item.name,
        item.hindiName,
        ...(Array.isArray(item.aliases) ? item.aliases : []),
      ].filter(Boolean);

      let best = 0;
      for (const candidate of names) {
        const cNorm = normalizeForMatch(candidate);
        if (!cNorm) continue;
        if (cNorm === qNorm) {
          best = 1;
          break;
        }
        if (cNorm.includes(qNorm) || qNorm.includes(cNorm)) {
          const ratio =
            Math.min(cNorm.length, qNorm.length) /
            Math.max(cNorm.length, qNorm.length);
          best = Math.max(best, 0.78 + 0.18 * ratio);
        }
        const dist = levenshtein(qNorm, cNorm);
        const maxLen = Math.max(qNorm.length, cNorm.length);
        const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
        best = Math.max(best, sim);
      }
      return { contact: item, score: Number(best.toFixed(4)) };
    })
    .filter((entry) => entry.score >= minScore)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { match: null, score: 0, ambiguous: false, candidates: [] };
  }
  const top = scored[0];
  const ambiguous =
    scored.length > 1 && top.score - scored[1].score < 0.08 && top.score < 0.99;

  return {
    match: ambiguous ? null : top.contact,
    score: top.score,
    ambiguous,
    candidates: scored.slice(0, 3),
  };
}

const KILL_PHRASES = new Set([
  "stop",
  "stop it",
  "stop now",
  "cancel",
  "abort",
  "ruko",
  "ruk",
  "ruk jao",
  "ruko na",
  "bas karo",
  "bas kar",
  "bas",
  "band karo",
  "chup",
  "chup ho jao",
  "quiet",
  "halt",
  "freeze",
  "stop mj",
  "mj stop",
  "hey mj stop",
]);

/**
 * Instant kill-phrase detector covering English, Hinglish, and Devanagari.
 * Matches only standalone/command kill utterances to avoid false triggers.
 */
function isKillPhrase(text) {
  if (typeof text !== "string") return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  const norm = toRoman(trimmed)
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}|/\\`~@#$%^&*_+=।॥]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return false;
  if (KILL_PHRASES.has(norm)) return true;

  // Strip polite fillers like "please" / "abhi" / "mj" around the kill phrase.
  const stripped = norm
    .replace(/\b(please|plz|abhi|now|immediately|mj|hey\s+mj|yaar|bhai|na|ji)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return KILL_PHRASES.has(stripped);
}

module.exports = {
  DEVANAGARI_RE,
  NUMBER_WORDS,
  normalizeDevanagariDigits,
  toRoman,
  toDevanagari,
  normalizeNumbers,
  parseNumberWord,
  normalizeForMatch,
  normalizePhrase,
  levenshtein,
  matchContact,
  isKillPhrase,
};
