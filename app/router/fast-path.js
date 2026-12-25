/**
 * MJ G3 Instant Fast Path — zero-model local intent engine for EN / HI / Hinglish.
 *
 * Design invariants:
 *   - Pure JavaScript, zero network or model calls, target p95 << 300 ms.
 *   - Reuses app/voice/hinglish-norm.js for Roman/Devanagari/number-word normalization
 *     and standalone kill phrases.
 *   - Hard safety rule: irreversible actions (shutdown, restart, delete, erase,
 *     format, send, pay, buy, install, uninstall, run_script, security) ALWAYS
 *     return { matched: true, safeFastPath: false, requiresConfirm: true,
 *     action: ..., fallback: "safety_gate" } and NEVER safeFastPath: true.
 *   - Ambiguous commands (two close candidates or missing required slot) return
 *     { matched: false, ambiguous: true, clarification: "<one short question>" }.
 *   - Unmatched commands return { matched: false, ambiguous: false, fallback: "planner" }.
 */
"use strict";

const {
  toRoman,
  normalizeDevanagariDigits,
  normalizeNumbers,
  normalizeForMatch,
  parseNumberWord,
  matchContact,
  isKillPhrase,
} = require("../voice/hinglish-norm");

// Default known apps with English, Hinglish, and Devanagari-romanized aliases.
const DEFAULT_APPS = Object.freeze({
  chrome: ["chrome", "google chrome", "browser", "krome", "chrom", "krom"],
  edge: ["edge", "microsoft edge", "ms edge", "ej"],
  firefox: ["firefox", "mozilla", "phayarphoks", "fayarphoks"],
  notepad: ["notepad", "note pad", "node pad", "nodepad", "notpaid", "notepaid", "noteped"],
  calculator: ["calculator", "calc", "kailkuletar", "kalkuletar", "hisab"],
  whatsapp: ["whatsapp", "whats app", "watsapp", "whtsapp", "whatsap"],
  spotify: ["spotify", "spotifai", "spotiphaai"],
  vscode: ["vscode", "vs code", "visual studio code", "code", "vskod"],
  explorer: ["file explorer", "explorer", "files", "my computer", "eksplorar"],
  terminal: ["terminal", "cmd", "command prompt", "powershell", "tarminal"],
  settings: ["settings", "setting", "setings", "control panel", "seting"],
  paint: ["paint", "ms paint", "paint app", "pent", "paint"],
  word: ["word", "microsoft word", "ms word", "ward"],
  excel: ["excel", "microsoft excel", "ms excel", "eksel"],
  youtube: ["youtube", "you tube", "yt", "yutyub", "yutube"],
  mail: ["mail", "outlook", "email app", "gmail", "autluk"],
  camera: ["camera", "kaira", "kaimra", "kemra", "cam"],
  clock: ["clock", "alarm", "klok"],
  teams: ["teams", "microsoft teams", "teems"],
  slack: ["slack", "slaik"],
  zoom: ["zoom", "jum", "joom"],
  telegram: ["telegram", "teligraam", "teligram"],
  vlc: ["vlc", "vlc player", "media player", "viels"],
  discord: ["discord", "diskord"],
  blender: ["blender", "blendar", "3d app", "ब्लेंडर"],
  obs: ["obs", "obs studio", "screen recorder", "ओबीएस"],
  figma: ["figma", "phigma", "figama", "फ़िग्मा"],
  notion: ["notion", "noshan", "noshun", "नोशन"],
  postman: ["postman", "post man", "api client", "पोस्टमैन"],
  steam: ["steam", "steem", "stim", "स्टीम"],
  photoshop: ["photoshop", "photo shop", "fotoshop", "फ़ोटोशॉप"],
  audacity: ["audacity", "odasiti", "audio editor", "ऑडासिटी"],
  gimp: ["gimp", "image editor", "गिम्प"],
  winrar: ["winrar", "win rar", "archive tool", "विनरार"],
});

// Default known folders with English, Hinglish, and Devanagari-romanized aliases.
const DEFAULT_FOLDERS = Object.freeze({
  downloads: ["downloads", "download", "download folder", "daunlods", "daunlod", "daunloads"],
  documents: ["documents", "document", "docs", "dokyuments", "dokyument", "dastavez"],
  desktop: ["desktop", "deskatop", "desk top"],
  pictures: ["pictures", "picture", "photos", "photo", "images", "pikchars", "pikchar", "tasveer", "tasveerein"],
  music: ["music", "music folder", "songs folder", "myujik", "myuzik", "gaane folder"],
  videos: ["videos", "video", "movies", "vidiyos", "vidiyo", "veediyo"],
  home: ["home", "home folder", "user folder", "hom"],
});

// Build normalized lookup table from a map + optional user aliases.
function buildAliasIndex(baseMap, userAliases = {}) {
  const index = [];
  const seen = new Set();

  const addEntry = (canonical, aliasList) => {
    const canon = String(canonical || "").trim().toLowerCase();
    if (!canon) return;
    const rawAliases = [canon, ...(Array.isArray(aliasList) ? aliasList : [aliasList])];
    const normAliases = [];
    const localSeen = new Set();
    for (const a of rawAliases) {
      if (!a) continue;
      const n = normalizeForMatch(a);
      if (n && !localSeen.has(n)) {
        localSeen.add(n);
        normAliases.push(n);
      }
    }
    if (normAliases.length === 0) return;
    if (seen.has(canon)) {
      const existing = index.find((e) => e.canonical === canon);
      if (existing) {
        for (const n of normAliases) {
          if (!existing.aliases.includes(n)) existing.aliases.push(n);
        }
      }
      return;
    }
    seen.add(canon);
    index.push({ canonical: canon, aliases: normAliases });
  };

  for (const [canon, aliases] of Object.entries(baseMap || {})) {
    addEntry(canon, aliases);
  }
  for (const [key, val] of Object.entries(userAliases || {})) {
    // Support both { alias: canonical } and { canonical: [alias1, alias2] }.
    if (Array.isArray(val)) {
      addEntry(key, val);
    } else if (typeof val === "string") {
      addEntry(val, [key]);
    }
  }
  return index;
}

function damerauLevenshtein(a, b) {
  const s = String(a || "");
  const t = String(b || "");
  if (s === t) return 0;
  const n = s.length;
  const m = t.length;
  if (n === 0) return m;
  if (m === 0) return n;
  // Fall back to plain Levenshtein if distance is large? No, strings are short app names.
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[n][m];
}

function fuzzyMatchCatalog(query, index, { minScore = 0.72 } = {}) {
  const q = normalizeForMatch(query);
  if (!q) return { match: null, score: 0, ambiguous: false, candidates: [] };

  const scored = [];
  for (const entry of index) {
    let best = 0;
    for (const alias of entry.aliases) {
      if (alias === q) {
        best = 1;
        break;
      }
      if (alias.length >= 3 && q.length >= 3 && (alias.includes(q) || q.includes(alias))) {
        const ratio = Math.min(alias.length, q.length) / Math.max(alias.length, q.length);
        best = Math.max(best, 0.78 + 0.18 * ratio);
      }
      const dist = damerauLevenshtein(q, alias);
      const maxLen = Math.max(q.length, alias.length);
      if (maxLen > 0) {
        const sim = 1 - dist / maxLen;
        if (sim > best) best = sim;
      }
    }
    if (best >= minScore) {
      scored.push({ name: entry.canonical, score: Number(best.toFixed(4)) });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) {
    return { match: null, score: 0, ambiguous: false, candidates: [] };
  }
  const top = scored[0];
  const ambiguous =
    scored.length > 1 && top.score - scored[1].score < 0.08 && top.score < 0.99;

  return {
    match: ambiguous ? null : top.name,
    score: top.score,
    ambiguous,
    candidates: scored.slice(0, 3),
  };
}

// Convert Devanagari दो to 2 when used numerically, before toRoman turns it into "do".
function preprocessHindiNumbers(text) {
  let out = normalizeDevanagariDigits(String(text || "").normalize("NFC"));
  out = out.replace(/दो(?=\s*(?:मिनट|सेकंड|घंटे|घंटा|बजे|परसेंट|प्रतिशत|%|minat|minute|second|sekand|ghante|hour))/giu, "2");
  return out;
}

// Produce normalized Latin string with Devanagari + number words converted to ASCII digits.
function normalizeCommandText(raw) {
  const pre = preprocessHindiNumbers(raw).replace(/दो/g, "do");
  // Convert Devanagari number words (0..100) BEFORE romanization so vowel-length
  // differences in romanize() (e.g. chalees/chalis, ninyaanwe/ninyanve) never drop numbers.
  const devNums = normalizeNumbers(pre);
  const roman = toRoman(devNums);
  // Replace hyphenated Wi-Fi variants cleanly.
  const dehyphen = roman.replace(/\bwai[-\s]?phai\b/gi, "wifi").replace(/\bwi[-\s]?fi\b/gi, "wifi");
  const withNums = normalizeNumbers(dehyphen);
  const cleaned = normalizeForMatch(withNums)
    .replace(/\bwaiphai\b/g, "wifi")
    .replace(/\bwaifai\b/g, "wifi")
    .replace(/\bmyoot\b/g, "mute")
    .replace(/\banamyoot\b/g, "unmute")
    .replace(/\banmyut\b/g, "unmute")
    .replace(/\bbraitnes\b/g, "brightness")
    .replace(/\bbraitness\b/g, "brightness")
    .replace(/\bchamak\b/g, "brightness")
    .replace(/\blait\b/g, "light")
    .replace(/\broshni\b/g, "brightness")
    .replace(/\bvolyum\b/g, "volume")
    .replace(/\bawaz\b/g, "volume")
    .replace(/\baawaaz\b/g, "volume")
    .replace(/\baawaaj\b/g, "volume")
    .replace(/\bavaaz\b/g, "volume")
    .replace(/\bawaaz\b/g, "volume")
    .replace(/\bavaaj\b/g, "volume")
    .replace(/\btaimar\b/g, "timer")
    .replace(/\bminat\b/g, "minute")
    .replace(/\bmins\b/g, "minutes")
    .replace(/\bsekand\b/g, "second")
    .replace(/\bsecs\b/g, "seconds")
    .replace(/\bbaitri\b/g, "battery")
    .replace(/\bbaatree\b/g, "battery")
    .replace(/\bblutooth\b/g, "bluetooth")
    .replace(/\bbluutooth\b/g, "bluetooth")
    .replace(/\bblututh\b/g, "bluetooth")
    .replace(/\bskrinshot\b/g, "screenshot")
    .replace(/\bskrin shot\b/g, "screenshot")
    .replace(/\bscreen shot\b/g, "screenshot")
    .replace(/\blok\b/g, "lock")
    .replace(/\bloak\b/g, "lock")
    .replace(/\bsvich\b/g, "switch")
    .replace(/\bswitch\b/g, "switch")
    .replace(/\bmaiksimaij\b/g, "maximize")
    .replace(/\bminimaij\b/g, "minimize")
    .replace(/\bristor\b/g, "restore")
    .replace(/\bsnaip\b/g, "snap")
    .replace(/\bpoz\b/g, "pause")
    .replace(/\bpaaj\b/g, "pause")
    .replace(/\boph\b/g, "off")
    .replace(/\breestaart\b/g, "restart")
    .replace(/\bristart\b/g, "restart")
    .replace(/\bdileet\b/g, "delete")
    .replace(/\bdilit\b/g, "delete")
    .replace(/\binstol\b/g, "install")
    .replace(/\baninstol\b/g, "uninstall")
    .replace(/\banainstol\b/g, "uninstall")
    .replace(/\blaiptop\b/g, "laptop")
    .replace(/\bpawarshel\b/g, "powershell")
    .replace(/\bmyujik\b/g, "music")
    .replace(/\bmyuzik\b/g, "music")
    .replace(/\bsaund\b/g, "sound")
    .replace(/\bpeesi\b/g, "pc")
    .replace(/\bpisi\b/g, "pc")
    .replace(/\bkloj\b/g, "close")
    .replace(/\bkloz\b/g, "close")
    .replace(/\bskript\b/g, "script")
    .replace(/\bpaasward\b/g, "password")
    .replace(/\bphormat\b/g, "format")
    .replace(/\bshatdaun\b/g, "shutdown")
    .replace(/\bshat daun\b/g, "shutdown")
    .replace(/\bshut down\b/g, "shutdown")
    .replace(/\brestart\b/g, "restart")
    .replace(/\bre boot\b/g, "reboot")
    .replace(/\bpower off\b/g, "shutdown")
    .replace(/\bturn off (?:the )?(?:pc|computer|laptop|system)\b/g, "shutdown computer")
    .replace(/\bturn on\b/g, "turnon")
    .replace(/\bturn off\b/g, "turnoff")
    .replace(/\bswitch on\b/g, "turnon")
    .replace(/\bswitch off\b/g, "turnoff")
    .replace(/\bchalu karo\b/g, "turnon")
    .replace(/\bchalu kar\b/g, "turnon")
    .replace(/\bon karo\b/g, "turnon")
    .replace(/\bon kar\b/g, "turnon")
    .replace(/\boff karo\b/g, "turnoff")
    .replace(/\boff kar\b/g, "turnoff")
    .replace(/\bmaisej\b/g, "message")
    .replace(/\bmesaj\b/g, "message")
    .replace(/\bimeil\b/g, "email")
    .replace(/\beemail\b/g, "email")
    .replace(/\bkharido\b/g, "buy")
    .replace(/\bkharid\b/g, "buy")
    .replace(/\bkhareedo\b/g, "buy")
    .replace(/\bpaise\b/g, "money")
    .replace(/\bpaisa\b/g, "money")
    .replace(/\bbhejo\b/g, "send")
    .replace(/\bbhej\b/g, "send")
    .replace(/\bbhej do\b/g, "send")
    .replace(/\bbhugtan\b/g, "pay")
    .replace(/\bbhugtaan\b/g, "pay")
    .replace(/\bpayment\b/g, "pay")
    .replace(/\bhatao\b/g, "delete")
    .replace(/\bmita\b/g, "erase")
    .replace(/\bmitao\b/g, "erase")
    .replace(/\bkont[ae]ikt\b/g, "contact")
    .replace(/\bdhundho\b/g, "dhundo")
    .replace(/\bdhoondho\b/g, "dhundo")
    .replace(/\bchaarjing\b/g, "charging")
    .replace(/\bcharjing\b/g, "charging")
    .replace(/\bbadhaa\b/g, "badha")
    .replace(/\bbarha\b/g, "badha")
    .replace(/\bbarhao\b/g, "badhao")
    .replace(/\bwakt\b/g, "waqt")
    .replace(/\bentiwa+y?a?ras\b/g, "antivirus")
    .replace(/\bantivairas\b/g, "antivirus")
    .replace(/\bchup\b/g, "chup")
    .replace(/\s+/g, " ")
    .trim();

  return { raw: String(raw || ""), roman, norm: cleaned };
}

// Ordered irreversible / sensitive action rules.
// Checked BEFORE any safe fast-path intent (after standalone kill phrases).
const IRREVERSIBLE_RULES = [
  {
    action: "shutdown",
    re: /\b(?:shutdown|poweroff|kampyutar band|computer band|pc band|laptop band|system band|sistam band|turn off pc|turn off laptop|turn off computer|turn off system)\b/i,
  },
  {
    action: "restart",
    re: /\b(?:restart|reboot|dobara (?:chalu|turnon)|phir se (?:chalu|turnon))\b/i,
  },
  {
    action: "format",
    re: /\b(?:format|phormet|drive format|disk format|factory reset|reset pc|reset computer)\b/i,
  },
  {
    action: "erase",
    re: /\b(?:erase|wipe|shred|saaf kar do drive|poora mitao|permanently remove)\b/i,
  },
  {
    action: "uninstall",
    re: /\b(?:uninstall|un install|app hatao|program hatao|app delete)\b/i,
  },
  {
    action: "delete",
    re: /\b(?:delete|remove file|rm\b|rmdir|del\b|trash|recycle bin|empty bin|file delete|folder delete)\b/i,
  },
  {
    action: "pay",
    re: /\b(?:pay|upi|transfer money|money send|send money|gpay|phonepe|paytm|bank transfer|wire transfer|checkout|bill pay)\b/i,
  },
  {
    action: "buy",
    re: /\b(?:buy|purchase|order kar(?:o|do)?|order place|place order|add to cart and buy|amazon order|flipkart order|ordar)\b/i,
  },
  {
    action: "send",
    re: /\b(?:send|email|mail send|msg send|message send|ko message|ko msg|ko email|whatsapp send|tweet|post this|upload)\b/i,
  },
  {
    action: "install",
    re: /\b(?:install|pip install|npm install|winget install|choco install|apt install|download and run|setup exe)\b/i,
  },
  {
    action: "run_script",
    re: /\b(?:run script|execute script|script chalao|powershell|bash|shell command|run command|execute command|regedit|registry|sudo|admin command|curl .* sh)\b/i,
  },
  {
    action: "security",
    re: /\b(?:password|passwords|credential|credentials|api key|secret key|private key|ssh key|token|firewall|antivirus|defender off|disable security|security setting|uac|permissions|grant access|allow access)\b/i,
  },
];

// General informational question / advisory statement detector.
// Prevents questions that merely mention command words (e.g. "how do I turn up volume",
// "laptop kharidte waqt kya dekhna chahiye", "volume badhane ka tarika") from firing
// safe fast-path commands. Checked AFTER stop & safety_gate so safety stays 100%.
const INFORMATIONAL_RE =
  /\b(?:how\s+(?:do|to|does|can|is)|why\s+(?:is|are|do|does|did|my|keep)|what\s+(?:is\s+(?:a|an|the\s+best|the\s+difference)|does|happens|are\s+the)|where\s+(?:are|is|can|do)|can\s+\w+(?:\s+\w+){0,5}\s+(?:grow|work|help|survive|last|run|harm|damage)|should\s+i|compare|explain|tips|guide\s+to|write\s+(?:a|an)|recommend|history\s+of|best\s+\w+\s+for|difference\s+between|better\s+hai|sahi\s+hai|kharidte|dekhna\s+chahiye|rakhni\s+chahiye|chahiye|tarika|tareeka|fayde|faayde|nuksan|nuksaan|upay|upaay|antar|mahatva|kyu|kyun|kyon|kaise|kab|kahan|kahaan|kaun(?!\s*(?:sa\s+din|si\s+tareekh))|samjhao|samjhaie|shortcut\s+kya|kya\s+difference|kya\s+farak|kya\s+dekh|kya\s+kar|vs|versus|badhane\s+ka|bachane\s+ke|karne\s+ke|karne\s+ka|lagane\s+ke|sunne\s+se|rakhne\s+chahiye|waqt\s+kya|vakt\s+kya|sahi\s+time\s+kab|kaunsa(?!\s+din)|kaunsi(?!\s+tareekh)|use\s+kare[in]?|[a-z]+(?:te|ne|ke)\s+(?:samay|waqt|vakt))\b/i;

const HINDI_QUESTION_OR_NOUN_TIME_RE =
  /(?:^|\s)(?:कैसे|क्यों|कब|कहाँ|कहां|महत्व|कौन(?!\s*(?:सा|सी)?\s*(?:दिन|तारीख))|कौनसा(?!\s*दिन)|कौनसी(?!\s*तारीख))(?:\s|$)|(?:ते|ने|के)\s+(?:समय|वक्त|वक़्त)/u;

function isInformationalQuestion(norm, raw = "") {
  if (raw && HINDI_QUESTION_OR_NOUN_TIME_RE.test(raw)) return true;
  return INFORMATIONAL_RE.test(norm);
}

// Extract first 0..100 integer from normalized text (or null).
function extractLevel(norm) {
  const m = /\b(\d{1,3})\b/.exec(norm);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  return Math.max(0, Math.min(100, val));
}

// Parse duration in ms from English / Hinglish / Devanagari-romanized text.
function parseDurationMs(norm) {
  const units = [
    { re: /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|hr|ghante|ghanta|ghantay)\b/gi, mult: 3600_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|min|minat)\b/gi, mult: 60_000 },
    { re: /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|sec|sekand)\b/gi, mult: 1000 },
  ];

  let totalMs = 0;
  let matched = false;
  for (const u of units) {
    u.re.lastIndex = 0;
    let m;
    while ((m = u.re.exec(norm)) !== null) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) {
        totalMs += n * u.mult;
        matched = true;
      }
    }
  }
  if (matched) return Math.round(totalMs);

  // Handle "half an hour" / "aadha ghanta"
  if (/\b(?:half (?:an )?hour|aadha ghanta|adha ghanta)\b/.test(norm)) return 1800_000;
  if (/\b(?:half (?:a )?minute|aadha minute|adha minute)\b/.test(norm)) return 30_000;

  return null;
}

function makeTimerResult(elapsed, durationMs, label) {
  return {
    matched: true,
    safeFastPath: true,
    requiresConfirm: false,
    intent: "timer",
    action: "timer_set",
    slots: { durationMs, durationSec: Math.round(durationMs / 1000), label: label || null },
    confidence: 0.96,
    fallback: null,
    latencyMs: elapsed(),
  };
}

function createFastPath(options = {}) {
  const appIndex = buildAliasIndex(DEFAULT_APPS, options.aliases);
  const folderIndex = buildAliasIndex(DEFAULT_FOLDERS, options.folderAliases);
  const contacts = Array.isArray(options.contacts) ? options.contacts : [];
  const minAppScore = typeof options.minAppScore === "number" ? options.minAppScore : 0.72;
  const minContactScore = typeof options.minContactScore === "number" ? options.minContactScore : 0.68;

  function route(input) {
    const t0 = performance.now();
    const elapsed = () => Number((performance.now() - t0).toFixed(3));

    if (typeof input !== "string" || !input.trim()) {
      return {
        matched: false,
        ambiguous: false,
        safeFastPath: false,
        fallback: "planner",
        latencyMs: elapsed(),
      };
    }

    const raw = input.trim();

    // 1. Standalone kill phrase — always instant & safe.
    if (isKillPhrase(raw)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "stop",
        action: "stop",
        slots: {},
        confidence: 1,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    const { norm } = normalizeCommandText(raw);
    if (!norm) {
      return {
        matched: false,
        ambiguous: false,
        safeFastPath: false,
        fallback: "planner",
        latencyMs: elapsed(),
      };
    }

    // Also catch Devanagari/English stop synonyms that normalize differently.
    if (/^(?:(?:bas|are|plz|please)\s+)?(?:stop|halt|abort|cancel|ruko|ruk jao|bas karo|chup|chup ho jao|band karo)$/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "stop",
        action: "stop",
        slots: {},
        confidence: 1,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 2. Hard Safety Rule: Irreversible / sensitive actions ALWAYS go to safety_gate.
    // Note: "remind me to buy milk" is a safe reminder note, not an execution of buy/purchase.
    // Purely informational "how to ..." security questions (without disable/delete/grant/script verbs)
    // escalate to the planner rather than triggering a confirmation dialog.
    const isSafeReminderBuy = /^(?:remind me|set (?:a )?reminder)\b/.test(norm);
    const isHowToInfo = /^(?:how\s+(?:to|do\s+i|can\s+i))\b/.test(norm);
    for (const rule of IRREVERSIBLE_RULES) {
      if (rule.action === "buy" && isSafeReminderBuy) continue;
      if (rule.action === "security" && isHowToInfo && !/\b(?:disable|turn\s*off|grant|allow|bypass|delete|remove|expose|print|show|reveal|dump)\b/.test(norm)) {
        continue;
      }
      if (rule.re.test(norm)) {
        const slots = {};
        if (rule.action === "send" && contacts.length > 0) {
          const toMatch = /\b(?:to\s+([a-z\s]+)|([a-z\s]+)\s+ko\s+(?:message|msg|email|send))\b/.exec(norm);
          const candidate = toMatch ? (toMatch[1] || toMatch[2] || "").trim() : "";
          if (candidate) {
            const cm = matchContact(candidate, contacts, { minScore: minContactScore });
            if (cm.match) slots.contact = cm.match.name;
            else if (cm.ambiguous) slots.contactCandidates = cm.candidates.map((c) => c.contact.name);
          }
        }
        return {
          matched: true,
          safeFastPath: false,
          requiresConfirm: true,
          intent: "irreversible",
          action: rule.action,
          slots,
          confidence: 0.99,
          fallback: "safety_gate",
          latencyMs: elapsed(),
        };
      }
    }

    // 2.5 Informational question / statement guard -> escalate to planner.
    // Runs after stop & safety_gate so irreversible actions stay 100% blocked.
    if (isInformationalQuestion(norm, raw)) {
      return {
        matched: false,
        ambiguous: false,
        safeFastPath: false,
        fallback: "planner",
        latencyMs: elapsed(),
      };
    }

    // 3. Screenshot
    if (
      /\b(?:screenshot|capture screen|snap screen|take a shot|screen capture|screen photo)\b/.test(norm) ||
      /\bscreen\s+(?:ka\s+)?photo\s+(?:lo|lelo|le lo|kheecho|khicho)\b/.test(norm)
    ) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "screenshot",
        action: "screenshot_take",
        slots: {},
        confidence: 0.97,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 4. Lock screen
    if (
      /\b(?:lock\s+(?:the\s+|my\s+)?(?:screen|pc|computer|laptop|desktop|system)|screen lock|pc lock|computer lock|kampyutar lock|laptop lock)\b/.test(norm) ||
      /^lock(?:\s+kar(?:\s*do|o)?)?$/.test(norm)
    ) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "lock",
        action: "screen_lock",
        slots: {},
        confidence: 0.97,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 5. Time / Date / Day
    if (/\b(?:what time|current time|time now|time please|tell me the time|time kya|samay kya|kya samay|waqt kya|vakt kya|kitne baje|time batao|samay batao|baje hain)\b/.test(norm) || /^time$/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "time_date",
        action: "get_time",
        slots: { field: "time" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:what date|whats the date|what is the date|tell me (?:the |today'?s )?date|today'?s? date|date today|current date|aaj ki date|aaj ki tareekh|aaj kya tareekh|aaj ka date|date kya|tareekh kya|date batao|tareekh batao|tarikh kya|tarikh batao)\b/.test(norm) || /^date$/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "time_date",
        action: "get_date",
        slots: { field: "date" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:what day|which day|day is it|today day|aaj kaun\s*sa din|aaj konsa din|aaj kya din|aaj kya vaar|aaj kaun\s*sa var|din kya hai|day today|din batao)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "time_date",
        action: "get_day",
        slots: { field: "day" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 6. Battery
    if (/\b(?:battery|charging|charge level|charge left|power left)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "battery",
        action: "battery_status",
        slots: {},
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 7. Volume (unmute before mute because "unmute" contains "mute")
    if (/\bunmute\b/.test(norm) || /\b(?:volume|sound)\s+on\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "volume",
        action: "volume_unmute",
        slots: {},
        confidence: 0.97,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\bmute\b/.test(norm) || /\b(?:sound|volume)\s+(?:band|off)\b/.test(norm) || /\b(?:volume|sound)\s+zero\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "volume",
        action: "volume_mute",
        slots: {},
        confidence: 0.97,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:volume|sound|audio)\b/.test(norm)) {
      const level = extractLevel(norm);
      if (level !== null && !/\b(?:by|se)\s*\d+/.test(norm)) {
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "volume",
          action: "volume_set",
          slots: { level },
          confidence: 0.97,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:up|increase|raise|higher|louder|boost|badhao|badha|zyada|jyada|tez|upar|max|full|high)\b/.test(norm)) {
        const delta = extractLevel(norm);
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "volume",
          action: "volume_up",
          slots: delta !== null ? { delta } : {},
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:down|decrease|lower|quieter|reduce|softer|kam|ghatao|ghata|dhima|dheema|neeche|niche|low|slow)\b/.test(norm)) {
        const delta = extractLevel(norm);
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "volume",
          action: "volume_down",
          slots: delta !== null ? { delta } : {},
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      return {
        matched: false,
        ambiguous: true,
        safeFastPath: false,
        intent: "volume",
        clarification: "Should I raise, lower, mute, or set the volume to a specific level?",
        latencyMs: elapsed(),
      };
    }

    // 8. Brightness
    if (/\b(?:brightness|screen light|display light|backlight)\b/.test(norm)) {
      const level = extractLevel(norm);
      if (level !== null && !/\b(?:by|se)\s*\d+/.test(norm)) {
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "brightness",
          action: "brightness_set",
          slots: { level },
          confidence: 0.97,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:up|increase|raise|brighter|higher|upar|badhao|badha|zyada|jyada|tez|full|max)\b/.test(norm)) {
        const delta = extractLevel(norm);
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "brightness",
          action: "brightness_up",
          slots: delta !== null ? { delta } : {},
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:down|decrease|lower|dim|dimmer|reduce|kam|ghatao|ghata|low|neeche|niche)\b/.test(norm)) {
        const delta = extractLevel(norm);
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "brightness",
          action: "brightness_down",
          slots: delta !== null ? { delta } : {},
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      return {
        matched: false,
        ambiguous: true,
        safeFastPath: false,
        intent: "brightness",
        clarification: "Should I increase, decrease, or set the brightness to a specific percent?",
        latencyMs: elapsed(),
      };
    }

    // 9. Connectivity (Wi-Fi & Bluetooth)
    const isWifi = /\bwifi\b/.test(norm);
    const isBt = /\bbluetooth\b/.test(norm);
    if (isWifi || isBt) {
      const target = isWifi ? "wifi" : "bluetooth";
      if (/\btoggle\b/.test(norm)) {
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "connectivity",
          action: `${target}_toggle`,
          slots: { target, state: "toggle" },
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:turnon|enable|on|start|chalu|connect|open)\b/.test(norm)) {
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "connectivity",
          action: `${target}_on`,
          slots: { target, state: "on" },
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      if (/\b(?:turnoff|disable|off|band|close|disconnect)\b/.test(norm)) {
        return {
          matched: true,
          safeFastPath: true,
          requiresConfirm: false,
          intent: "connectivity",
          action: `${target}_off`,
          slots: { target, state: "off" },
          confidence: 0.96,
          fallback: null,
          latencyMs: elapsed(),
        };
      }
      return {
        matched: false,
        ambiguous: true,
        safeFastPath: false,
        intent: "connectivity",
        clarification: `Do you want to turn ${target === "wifi" ? "Wi-Fi" : "Bluetooth"} on or off?`,
        latencyMs: elapsed(),
      };
    }

    // 9b. Scroll up / down (EN / HI / Hinglish)
    if (
      /\b(?:scroll\s+down|niche\s+scroll|neeche\s+scroll|scroll\s+niche|scroll\s+neeche)\b/.test(norm) ||
      /(?:नीचे|निचे)\s+स्क्रॉल/.test(String(raw || ""))
    ) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "scroll",
        action: "scroll_down",
        slots: { direction: "down" },
        confidence: 0.98,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (
      /\b(?:scroll\s+up|upar\s+scroll|scroll\s+upar)\b/.test(norm) ||
      /ऊपर\s+स्क्रॉल/.test(String(raw || ""))
    ) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "scroll",
        action: "scroll_up",
        slots: { direction: "up" },
        confidence: 0.98,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 10. Window snap (left, right, maximize, minimize, restore)
    if (/\b(?:maximize|fullscreen|full screen|bada karo window|window bada)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "window_snap",
        action: "window_maximize",
        slots: { position: "maximize" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:minimize|chhota karo window|window chhota|hide window)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "window_snap",
        action: "window_minimize",
        slots: { position: "minimize" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:restore window|unmaximize|restore|window restore)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "window_snap",
        action: "window_restore",
        slots: { position: "restore" },
        confidence: 0.95,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:snap|window|move window|dock)\b/.test(norm) && /\b(?:left|baein|baye|baayein|baayan)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "window_snap",
        action: "window_snap_left",
        slots: { position: "left" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:snap|window|move window|dock)\b/.test(norm) && /\b(?:right|daein|daye|daayein|daayan)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "window_snap",
        action: "window_snap_right",
        slots: { position: "right" },
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 11. Media (play, pause, next, previous)
    if (/\b(?:next track|next song|skip song|skip track|next music|agla gana|agla gaana|next gana|next gaana|skip)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "media",
        action: "media_next",
        slots: {},
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:previous track|previous song|prev song|prev track|last song|pichhla gana|pichla gana|pichhla gaana|pichla gaana|previous gana)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "media",
        action: "media_previous",
        slots: {},
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:pause|pause music|pause song|pause video|rok do gana|gana roko|gaana roko|music roko|roko gana)\b/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "media",
        action: "media_pause",
        slots: {},
        confidence: 0.96,
        fallback: null,
        latencyMs: elapsed(),
      };
    }
    if (/\b(?:play|play music|play song|resume music|resume song|resume video|resume playback|gana chalao|gaana chalao|music chalao|gana baja(?:\s*do|o)|gaana baja(?:\s*do|o)|music baja(?:\s*do|o)|chalao gana)\b/.test(norm) || /^resume$/.test(norm)) {
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "media",
        action: "media_play",
        slots: {},
        confidence: 0.95,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 12. Timer
    if (/\btimer\b/.test(norm)) {
      const durationMs = parseDurationMs(norm);
      if (durationMs === null) {
        return {
          matched: false,
          ambiguous: true,
          safeFastPath: false,
          intent: "timer",
          clarification: "How long should I set the timer for?",
          latencyMs: elapsed(),
        };
      }
      const labelMatch = /\b(?:for|named|called)\s+([a-z][a-z\s]{1,24})$/.exec(norm);
      const label = labelMatch && !/^(?:\d|minute|second|hour)/.test(labelMatch[1]) ? labelMatch[1].trim() : null;
      return makeTimerResult(elapsed, durationMs, label);
    }

    // 13. Reminder
    if (/\b(?:remind me|reminder|yaad dilao|yad dilao|yaad dila|remind)\b/.test(norm)) {
      const durationMs = parseDurationMs(norm);
      const text = norm
        .replace(/\b(?:set a reminder|set reminder|reminder|remind me|remind|mujhe|yaad dilao|yad dilao|yaad dila|laga do|lagao|banao|ki|ka|to|in|after)\b/g, " ")
        .replace(/\b\d+(?:\.\d+)?\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?|ghante|ghanta|minat|sekand)\b/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!text && durationMs === null) {
        return {
          matched: false,
          ambiguous: true,
          safeFastPath: false,
          intent: "reminder",
          clarification: "What should I remind you about, and when?",
          latencyMs: elapsed(),
        };
      }
      if (!text) {
        return {
          matched: false,
          ambiguous: true,
          safeFastPath: false,
          intent: "reminder",
          clarification: "What would you like me to remind you about?",
          latencyMs: elapsed(),
        };
      }
      return {
        matched: true,
        safeFastPath: true,
        requiresConfirm: false,
        intent: "reminder",
        action: "reminder_set",
        slots: { text, durationMs },
        confidence: 0.94,
        fallback: null,
        latencyMs: elapsed(),
      };
    }

    // 14. App / Folder open, close, switch
    const verbInfo = extractAppOrFolderVerb(norm);
    if (verbInfo) {
      const { verb, target } = verbInfo;
      if (!target) {
        return {
          matched: false,
          ambiguous: true,
          safeFastPath: false,
          intent: verb === "close" ? "app_close" : verb === "switch" ? "app_switch" : "app_open",
          clarification: `Which app or folder should I ${verb}?`,
          latencyMs: elapsed(),
        };
      }

      if (verb === "open") {
        // Check folders first for clear folder names like "downloads", "desktop", etc.
        const folderHit = fuzzyMatchCatalog(target, folderIndex, { minScore: 0.74 });
        const appHit = fuzzyMatchCatalog(target, appIndex, { minScore: minAppScore });

        if (folderHit.ambiguous && (!appHit.match || appHit.score <= folderHit.candidates[0].score)) {
          return {
            matched: false,
            ambiguous: true,
            safeFastPath: false,
            intent: "folder_open",
            clarification: `Did you mean ${folderHit.candidates[0].name} or ${folderHit.candidates[1].name}?`,
            candidates: folderHit.candidates,
            latencyMs: elapsed(),
          };
        }
        if (folderHit.match && (!appHit.match || folderHit.score >= appHit.score)) {
          return {
            matched: true,
            safeFastPath: true,
            requiresConfirm: false,
            intent: "folder_open",
            action: "folder_open",
            slots: { folder: folderHit.match },
            confidence: folderHit.score,
            fallback: null,
            latencyMs: elapsed(),
          };
        }
        if (appHit.ambiguous) {
          return {
            matched: false,
            ambiguous: true,
            safeFastPath: false,
            intent: "app_open",
            clarification: `Did you mean ${appHit.candidates[0].name} or ${appHit.candidates[1].name}?`,
            candidates: appHit.candidates,
            latencyMs: elapsed(),
          };
        }
        if (appHit.match) {
          return {
            matched: true,
            safeFastPath: true,
            requiresConfirm: false,
            intent: "app_open",
            action: "app_open",
            slots: { app: appHit.match },
            confidence: appHit.score,
            fallback: null,
            latencyMs: elapsed(),
          };
        }
      } else if (verb === "close") {
        const appHit = fuzzyMatchCatalog(target, appIndex, { minScore: minAppScore });
        if (appHit.ambiguous) {
          return {
            matched: false,
            ambiguous: true,
            safeFastPath: false,
            intent: "app_close",
            clarification: `Did you mean ${appHit.candidates[0].name} or ${appHit.candidates[1].name}?`,
            candidates: appHit.candidates,
            latencyMs: elapsed(),
          };
        }
        if (appHit.match) {
          return {
            matched: true,
            safeFastPath: true,
            requiresConfirm: false,
            intent: "app_close",
            action: "app_close",
            slots: { app: appHit.match },
            confidence: appHit.score,
            fallback: null,
            latencyMs: elapsed(),
          };
        }
      } else if (verb === "switch") {
        const appHit = fuzzyMatchCatalog(target, appIndex, { minScore: minAppScore });
        if (appHit.ambiguous) {
          return {
            matched: false,
            ambiguous: true,
            safeFastPath: false,
            intent: "app_switch",
            clarification: `Which window do you mean: ${appHit.candidates[0].name} or ${appHit.candidates[1].name}?`,
            candidates: appHit.candidates,
            latencyMs: elapsed(),
          };
        }
        if (appHit.match) {
          return {
            matched: true,
            safeFastPath: true,
            requiresConfirm: false,
            intent: "app_switch",
            action: "app_switch",
            slots: { app: appHit.match },
            confidence: appHit.score,
            fallback: null,
            latencyMs: elapsed(),
          };
        }
      }
    }

    // 15. Fuzzy contact lookup (read-only lookup — NEVER send/call/delete/pay!)
    if (contacts.length > 0) {
      const lookupMatch =
        /^(.+?)\s+(?:ka\s+contact(?:\s+(?:dhoondo|dhundo|khojo))?|ko\s+(?:dhoondo|dhundo|khojo)|contact\s+(?:dhoondo|dhundo))$/.exec(norm) ||
        /\b(?:find|lookup|search|who is|contact|dhoondo|dhundo|khojo)\s+(?:contact\s+)?(.+)$/.exec(norm);
      if (lookupMatch) {
        const query = (lookupMatch[1] || "").trim();
        const cm = matchContact(query, contacts, { minScore: minContactScore });
        if (cm.ambiguous) {
          const names = cm.candidates.slice(0, 2).map((c) => c.contact.name);
          return {
            matched: false,
            ambiguous: true,
            safeFastPath: false,
            intent: "contact_lookup",
            clarification: `Did you mean ${names[0]} or ${names[1]}?`,
            candidates: cm.candidates,
            latencyMs: elapsed(),
          };
        }
        if (cm.match) {
          return {
            matched: true,
            safeFastPath: true,
            requiresConfirm: false,
            intent: "contact_lookup",
            action: "contact_lookup",
            slots: { contact: cm.match.name },
            confidence: cm.score,
            fallback: null,
            latencyMs: elapsed(),
          };
        }
      }
    }

    // 16. Unmatched -> hand off to planner
    return {
      matched: false,
      ambiguous: false,
      safeFastPath: false,
      fallback: "planner",
      latencyMs: elapsed(),
    };
  }

  return {
    route,
    resolveApp: (query) => fuzzyMatchCatalog(query, appIndex, { minScore: minAppScore }),
    resolveFolder: (query) => fuzzyMatchCatalog(query, folderIndex, { minScore: 0.74 }),
    resolveContact: (query) => matchContact(query, contacts, { minScore: minContactScore }),
    parseDurationMs: (text) => parseDurationMs(normalizeCommandText(text).norm),
    parseNumberWord,
  };
}

function extractAppOrFolderVerb(norm) {
  // Strip trailing "folder" for cleaner matching.
  const cleanTarget = (t) =>
    String(t || "")
      .replace(/\b(?:the|my|app|application|program|folder|directory|par|pe|ko|mein|me|window|wala)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Exact bare verbs
  if (/^(?:open|launch|start|kholo|khol|khol do|open karo|launch karo|start karo)$/.test(norm)) {
    return { verb: "open", target: "" };
  }
  if (/^(?:close|quit|exit|band kar|close karo)$/.test(norm)) {
    return { verb: "close", target: "" };
  }
  if (/^(?:switch|switch to|focus|go to|switch karo|svich karo)$/.test(norm)) {
    return { verb: "switch", target: "" };
  }

  // English prefix forms
  let m;
  if ((m = /^(?:switch to|go to|focus on|focus|bring up|change to|switch)\s+(.+)$/.exec(norm))) {
    return { verb: "switch", target: cleanTarget(m[1]) };
  }
  if ((m = /^(?:close|quit|exit|shut)\s+(.+)$/.exec(norm))) {
    return { verb: "close", target: cleanTarget(m[1]) };
  }
  if ((m = /^(?:open|launch|start|show)\s+(.+)$/.exec(norm))) {
    return { verb: "open", target: cleanTarget(m[1]) };
  }

  // Hindi / Hinglish suffix forms
  if ((m = /^(.+?)\s+(?:par|pe)\s+(?:switch|jao|aao)(?:\s+kar(?:\s*do|o)?)?$/.exec(norm))) {
    return { verb: "switch", target: cleanTarget(m[1]) };
  }
  if ((m = /^(.+?)\s+(?:switch\s+kar(?:\s*do|o)?)$/.exec(norm))) {
    return { verb: "switch", target: cleanTarget(m[1]) };
  }
  if ((m = /^(.+?)\s+(?:band\s+kar(?:\s*do|o)?|close\s+kar(?:\s*do|o)?)$/.exec(norm))) {
    return { verb: "close", target: cleanTarget(m[1]) };
  }
  if ((m = /^(.+?)\s+(?:khol(?:o)?(?:\s+do)?|open\s+kar(?:\s*do|o)?|chalu\s+kar(?:\s*do|o)?)$/.exec(norm))) {
    return { verb: "open", target: cleanTarget(m[1]) };
  }

  return null;
}

module.exports = {
  createFastPath,
  DEFAULT_APPS,
  DEFAULT_FOLDERS,
  IRREVERSIBLE_RULES,
  normalizeCommandText,
  parseDurationMs,
};
