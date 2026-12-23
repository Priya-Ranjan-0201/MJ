/**
 * H6 Secret & PII Redaction Engine — pure JS, zero dependencies.
 *
 * Redacts:
 *   - PEM private keys
 *   - API keys / tokens (AIza..., sk-..., ghp_..., gho_..., xox..., Bearer ...)
 *   - Passwords near "password" / "passwd" / "pwd" / "पासवर्ड"
 *   - OTP / verification codes near OTP/code keywords
 *   - Luhn-valid payment card numbers (13..19 digits)
 *   - Aadhaar-style 12-digit numbers & bank-account-like numbers near account keywords
 *   - Optional email addresses & phone numbers ({ includeContactPII: true })
 */
"use strict";

function passesLuhn(digits) {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const RULES = [
  {
    category: "private_key",
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    placeholder: "[REDACTED:PRIVATE_KEY]",
  },
  {
    category: "api_key",
    re: /\b(?:AIza[0-9A-Za-z_-]{35,}|sk-(?:proj-)?[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{30,}|gho_[0-9A-Za-z]{30,}|xox[baprs]-[0-9A-Za-z-]{16,})\b/g,
    placeholder: "[REDACTED:API_KEY]",
  },
  {
    category: "bearer_token",
    re: /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
    replace: (_m, prefix) => `${prefix}[REDACTED:TOKEN]`,
  },
  {
    category: "password",
    re: /((?:[A-Za-z0-9_]*_)?(?:password|passwd|pwd)|पासवर्ड)\s*(?:is|[:=])\s*["']?([^\s"']{4,})["']?/gi,
    replace: (_m, label) => `${label}=[REDACTED:PASSWORD]`,
  },
  {
    category: "otp",
    re: /\b((?:otp|verification code|one[- ]time password|security code|pin code)\s*(?:is|[:=-])?\s*)(\d{4,8})\b/gi,
    replace: (_m, prefix) => `${prefix}[REDACTED:OTP]`,
  },
  {
    category: "bank_account",
    re: /\b((?:account|acct|a\/c|iban)[\s_-]*(?:(?:no\.?|number|#)\s*)?(?:[:=]\s*)?)([A-Z]{2}\d{2}[A-Z0-9]{10,24}|\d{9,18})\b/gi,
    replace: (_m, prefix) => `${prefix}[REDACTED:BANK_ACCOUNT]`,
  },
];

const CARD_CANDIDATE_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const AADHAAR_RE =
  /(?<![0-9A-Za-z-])([2-9]\d{3})[ -](\d{4})[ -](\d{4})(?![0-9A-Za-z-])|(?<![0-9A-Za-z-])([2-9]\d{11})(?![0-9A-Za-z-])/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const PHONE_RE = /(?:\+91[\s-]?|0)?\b[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s-]?\(?\d{3}\)?[\s-]?\d{3}[\s-]?\d{4}\b/g;

function redactSecrets(input, { includeContactPII = false } = {}) {
  if (typeof input !== "string" || input.length === 0) {
    return { text: String(input ?? ""), count: 0, categories: [] };
  }

  let text = input;
  let count = 0;
  const catSet = new Set();

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    text = text.replace(rule.re, (...args) => {
      count++;
      catSet.add(rule.category);
      return rule.replace ? rule.replace(...args) : rule.placeholder;
    });
  }

  // Luhn-valid payment cards (avoid flagging random non-Luhn numbers/timestamps).
  CARD_CANDIDATE_RE.lastIndex = 0;
  text = text.replace(CARD_CANDIDATE_RE, (match) => {
    const digits = match.replace(/[^\d]/g, "");
    if (!passesLuhn(digits)) return match;
    count++;
    catSet.add("card_number");
    return "[REDACTED:CARD]";
  });

  // Aadhaar-style 12-digit numbers (starts with 2-9).
  // Context check: ignore unlabelled tracking/order/invoice/shipment/serial references.
  const NON_ID_CONTEXT_RE =
    /\b(?:tracking|shipment|parcel|order|invoice|receipt|serial|ticket|ref(?:erence)?)[\s_-]*(?:no\.?|number|id|ref|#)?\s*[:=-]?\s*$/i;
  AADHAAR_RE.lastIndex = 0;
  text = text.replace(AADHAAR_RE, (match, _g1, _g2, _g3, _g4, offset, whole) => {
    if (match.includes("[REDACTED:")) return match;
    const prefix = String(whole).slice(Math.max(0, offset - 32), offset);
    if (NON_ID_CONTEXT_RE.test(prefix)) return match;
    count++;
    catSet.add("aadhaar_id");
    return "[REDACTED:ID_NUMBER]";
  });

  if (includeContactPII) {
    EMAIL_RE.lastIndex = 0;
    text = text.replace(EMAIL_RE, () => {
      count++;
      catSet.add("email");
      return "[REDACTED:EMAIL]";
    });
    PHONE_RE.lastIndex = 0;
    text = text.replace(PHONE_RE, () => {
      count++;
      catSet.add("phone");
      return "[REDACTED:PHONE]";
    });
  }

  return { text, count, categories: [...catSet] };
}

module.exports = {
  redactSecrets,
  passesLuhn,
};
