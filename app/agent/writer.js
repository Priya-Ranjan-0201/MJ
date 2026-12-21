"use strict";

/**
 * Dictation voice-edit commands, email/message draft-to-send state machine,
 * rewrite/summarize helpers, and safe profile form-fill mapper.
 */

const BLOCKED_FORM_FIELDS =
  /\b(?:password|passwd|pwd|cvv|cvc|card\s*number|credit\s*card|debit\s*card|otp|pin|ssn|aadhaar|pan\s*number|routing|account\s*number|secret|token)\b/i;

const EXPLICIT_SEND_CONFIRM_RE =
  /^(?:yes,?\s*(?:send(?:\s+it)?|confirm)|send\s+it|confirm|haan,?\s*bhej\s+do|हाँ,?\s*भेज\s+दो)[.!]*$/i;

function parseVoiceEdit(utterance) {
  const raw = String(utterance ?? "").trim();
  const lower = raw.toLowerCase().replace(/[.!?]+$/, "").trim();
  if (!lower) return { type: "none" };

  if (/^(?:delete|remove)\s+(?:the\s+)?last\s+sentence$|^pichla\s+vakya\s+hatao$/.test(lower)) {
    return { type: "delete_last_sentence" };
  }
  if (/^(?:delete|remove)\s+(?:the\s+)?last\s+word$|^pichla\s+shabd\s+hatao$/.test(lower)) {
    return { type: "delete_last_word" };
  }
  if (/^(?:new\s+paragraph|next\s+paragraph|naya\s+paragraph)$/.test(lower)) {
    return { type: "new_paragraph" };
  }
  if (/^(?:new\s+line|line\s+break|nayi\s+line)$/.test(lower)) {
    return { type: "new_line" };
  }
  if (/^(?:clear\s+(?:all|draft)|erase\s+draft)$/.test(lower)) {
    return { type: "clear" };
  }
  if (/^(?:make\s+it\s+formal|more\s+formal|formal\s+tone)$/.test(lower)) {
    return { type: "rewrite", style: "formal" };
  }
  if (/^(?:make\s+it\s+casual|more\s+casual|friendly\s+tone)$/.test(lower)) {
    return { type: "rewrite", style: "casual" };
  }
  if (/^(?:make\s+it\s+shorter|shorten(?:\s+it)?|concise)$/.test(lower)) {
    return { type: "rewrite", style: "concise" };
  }
  if (/^(?:bullet\s+points?|make\s+bullets?)$/.test(lower)) {
    return { type: "rewrite", style: "bullets" };
  }
  if (/^(?:summarize|summary)$/.test(lower)) {
    return { type: "summarize" };
  }
  const transMatch = lower.match(/^translate\s+(?:it\s+)?to\s+([a-z]+)$/);
  if (transMatch) {
    return { type: "translate", targetLanguage: transMatch[1] };
  }
  return { type: "insert", text: raw };
}

function makeFormal(text) {
  let out = String(text ?? "").trim();
  const replacements = [
    [/\bhey\b/gi, "Hello"],
    [/\bhi\b/gi, "Hello"],
    [/\bthanks\b/gi, "Thank you"],
    [/\bthx\b/gi, "Thank you"],
    [/\bcan't\b/gi, "cannot"],
    [/\bwon't\b/gi, "will not"],
    [/\bdon't\b/gi, "do not"],
    [/\bi'm\b/gi, "I am"],
    [/\bpls\b/gi, "please"],
    [/\basap\b/gi, "as soon as possible"],
    [/\bgonna\b/gi, "going to"],
    [/\bwanna\b/gi, "want to"],
    [/\byeah\b/gi, "yes"],
  ];
  for (const [re, rep] of replacements) out = out.replace(re, rep);
  if (out && !/[.!?]$/.test(out)) out += ".";
  return out;
}

function makeCasual(text) {
  let out = String(text ?? "").trim();
  out = out
    .replace(/\bHello\b/g, "Hey")
    .replace(/\bThank you\b/g, "Thanks")
    .replace(/\bcannot\b/g, "can't")
    .replace(/\bdo not\b/g, "don't")
    .replace(/\bas soon as possible\b/gi, "ASAP");
  return out;
}

function splitSentences(text) {
  return String(text ?? "")
    .match(/[^.!?\n]+[.!?]*/g)
    ?.map((s) => s.trim())
    .filter(Boolean) || [];
}

function summarizeExtractive(text, maxSentences = 2) {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) return sentences.join(" ");
  return sentences.slice(0, maxSentences).join(" ");
}

function toBullets(text) {
  const sentences = splitSentences(text);
  return sentences.map((s) => `- ${s.replace(/[.!?]+$/, "")}`).join("\n");
}

function makeConcise(text) {
  return String(text ?? "")
    .replace(/\b(?:actually|basically|really|very|just|kind of|sort of|in order to)\s+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Apply a parsed voice edit command to current draft text.
 */
async function applyVoiceEdit(currentText, commandOrUtterance, options = {}) {
  const text = String(currentText ?? "");
  const cmd =
    typeof commandOrUtterance === "string"
      ? parseVoiceEdit(commandOrUtterance)
      : commandOrUtterance || { type: "none" };

  if (cmd.type === "none") return { text, applied: false, command: cmd };
  if (cmd.type === "clear") return { text: "", applied: true, command: cmd };
  if (cmd.type === "new_paragraph") {
    return { text: `${text.trimEnd()}\n\n`, applied: true, command: cmd };
  }
  if (cmd.type === "new_line") {
    return { text: `${text.trimEnd()}\n`, applied: true, command: cmd };
  }
  if (cmd.type === "delete_last_word") {
    const updated = text.replace(/\s*\S+\s*$/, "");
    return { text: updated, applied: true, command: cmd };
  }
  if (cmd.type === "delete_last_sentence") {
    const trimmed = text.trimEnd();
    const match = trimmed.match(/^(.*[.!?\n])\s*[^.!?\n]+[.!?]*$/s);
    const updated = match ? match[1].trimEnd() : "";
    return { text: updated, applied: true, command: cmd };
  }
  if (cmd.type === "insert") {
    const sep = text && !/\s$/.test(text) ? " " : "";
    return { text: `${text}${sep}${cmd.text}`, applied: true, command: cmd };
  }
  if (cmd.type === "summarize") {
    if (typeof options.rewriter === "function") {
      const updated = await options.rewriter(text, "summarize");
      return { text: updated, applied: true, command: cmd };
    }
    return { text: summarizeExtractive(text), applied: true, command: cmd };
  }
  if (cmd.type === "rewrite") {
    if (typeof options.rewriter === "function") {
      const updated = await options.rewriter(text, cmd.style);
      return { text: updated, applied: true, command: cmd };
    }
    if (cmd.style === "formal") return { text: makeFormal(text), applied: true, command: cmd };
    if (cmd.style === "casual") return { text: makeCasual(text), applied: true, command: cmd };
    if (cmd.style === "concise") return { text: makeConcise(text), applied: true, command: cmd };
    if (cmd.style === "bullets") return { text: toBullets(text), applied: true, command: cmd };
  }
  if (cmd.type === "translate") {
    if (typeof options.translator === "function") {
      const translated = await options.translator(text, cmd.targetLanguage);
      return { text: translated, applied: true, command: cmd };
    }
    return {
      text,
      applied: false,
      command: cmd,
      reason: `No translator configured for ${cmd.targetLanguage}.`,
    };
  }
  return { text, applied: false, command: cmd };
}

/**
 * Email/message workflow enforcing: draft -> read_back -> voice_confirm -> send.
 * Draft remains visible in every state. First send per recipient always requires confirmation.
 */
function createMessageWorkflow(options = {}) {
  const knownRecipients = new Set(
    (options.knownRecipients || []).map((r) => String(r).toLowerCase().trim()),
  );
  const sendAdapter = options.sendAdapter || null;

  let state = "draft";
  let draft = {
    to: String(options.draft?.to || "").trim(),
    subject: String(options.draft?.subject || "").trim(),
    body: String(options.draft?.body || "").trim(),
    channel: options.draft?.channel || "email",
  };
  let confirmed = false;

  const isFirstSendForRecipient = () => {
    const key = draft.to.toLowerCase().trim();
    return Boolean(key) && !knownRecipients.has(key);
  };

  function getView() {
    return {
      state,
      draft: { ...draft },
      visible: true,
      confirmed,
      firstSendForRecipient: isFirstSendForRecipient(),
    };
  }

  function updateDraft(patch = {}) {
    if (patch.to !== undefined) draft.to = String(patch.to).trim();
    if (patch.subject !== undefined) draft.subject = String(patch.subject).trim();
    if (patch.body !== undefined) draft.body = String(patch.body);
    if (patch.channel !== undefined) draft.channel = String(patch.channel);
    state = "draft";
    confirmed = false;
    return getView();
  }

  function readBack() {
    if (!draft.to || !draft.body) {
      throw new Error("Draft needs both a recipient and message body before read-back.");
    }
    state = "read_back";
    confirmed = false;
    const prefix = draft.channel === "email" && draft.subject ? ` Subject: ${draft.subject}.` : "";
    return {
      ...getView(),
      spokenText: `To ${draft.to}.${prefix} Message: ${draft.body}. Should I send this?`,
    };
  }

  function requestVoiceConfirm() {
    if (state !== "read_back") {
      throw new Error("Must read back the draft before requesting voice confirmation.");
    }
    state = "voice_confirm";
    const first = isFirstSendForRecipient();
    return {
      ...getView(),
      prompt: first
        ? `This is your first message to ${draft.to}. Say "yes, confirm" to send.`
        : `Say "yes, confirm" to send to ${draft.to}.`,
    };
  }

  function confirm(spokenResponse) {
    if (state !== "voice_confirm") {
      throw new Error("Cannot confirm outside voice_confirm state.");
    }
    if (!EXPLICIT_SEND_CONFIRM_RE.test(String(spokenResponse ?? "").trim())) {
      confirmed = false;
      return { ...getView(), accepted: false, reason: "Confirmation phrase did not match." };
    }
    confirmed = true;
    return { ...getView(), accepted: true };
  }

  async function send() {
    if (state !== "voice_confirm" || !confirmed) {
      throw new Error(
        `Cannot send from state "${state}" without explicit confirmation (draft -> read_back -> voice_confirm -> send).`,
      );
    }
    if (typeof sendAdapter === "function") {
      await sendAdapter({ ...draft });
    }
    if (draft.to) knownRecipients.add(draft.to.toLowerCase().trim());
    state = "send";
    return { ...getView(), sent: true };
  }

  function cancel() {
    state = "cancelled";
    confirmed = false;
    return getView();
  }

  return {
    getView,
    updateDraft,
    readBack,
    requestVoiceConfirm,
    confirm,
    send,
    cancel,
    isFirstSendForRecipient,
  };
}

const PROFILE_FIELD_RULES = [
  { key: "fullName", re: /\b(?:full\s*name|your\s*name|^name$)\b/i },
  { key: "firstName", re: /\b(?:first\s*name|given\s*name|fname)\b/i },
  { key: "lastName", re: /\b(?:last\s*name|surname|family\s*name|lname)\b/i },
  { key: "email", re: /\b(?:e-?mail|mail\s*address)\b/i },
  { key: "phone", re: /\b(?:phone|mobile|tel|contact\s*number)\b/i },
  { key: "address", re: /\b(?:street|address|addr)\b/i },
  { key: "city", re: /\b(?:city|town)\b/i },
  { key: "state", re: /\b(?:state|province|region)\b/i },
  { key: "postalCode", re: /\b(?:zip|postal|pin\s*code|postcode)\b/i },
  { key: "country", re: /\b(?:country|nation)\b/i },
  { key: "company", re: /\b(?:company|organization|employer)\b/i },
  { key: "title", re: /\b(?:job\s*title|role|position|designation)\b/i },
  { key: "website", re: /\b(?:website|portfolio|homepage)\b/i },
  { key: "linkedin", re: /\blinkedin\b/i },
  { key: "github", re: /\bgithub\b/i },
];

/**
 * Map a user profile onto form fields while refusing sensitive credential/payment fields.
 */
function mapProfileToFields(profile = {}, fields = []) {
  const mappings = [];
  const skipped = [];

  for (const field of fields) {
    const descriptor = [field.label, field.name, field.id, field.autocomplete, field.placeholder]
      .filter(Boolean)
      .join(" ");
    if (field.type === "password" || BLOCKED_FORM_FIELDS.test(descriptor)) {
      skipped.push({ field: field.id || field.name || descriptor, reason: "sensitive_field" });
      continue;
    }
    const rule = PROFILE_FIELD_RULES.find((r) => r.re.test(descriptor));
    if (!rule || profile[rule.key] === undefined || profile[rule.key] === "") {
      skipped.push({ field: field.id || field.name || descriptor, reason: "no_profile_match" });
      continue;
    }
    mappings.push({
      field: field.id || field.name || field.label,
      profileKey: rule.key,
      value: String(profile[rule.key]),
    });
  }

  return { mappings, skipped };
}

module.exports = {
  parseVoiceEdit,
  applyVoiceEdit,
  makeFormal,
  makeCasual,
  makeConcise,
  summarizeExtractive,
  toBullets,
  createMessageWorkflow,
  mapProfileToFields,
};
