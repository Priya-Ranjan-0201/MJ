/**
 * H5 Optional Connectors — ALL OFF by default, credentials stored via safeStorage.
 *
 * Security invariants:
 *   - Telegram: paired to ONE chatId via one-time code; wrong chat IDs ignored & logged;
 *     forwarded / 3rd-party text flagged as untrusted DATA; irreversible actions requireConfirm.
 *   - Gmail: read & DRAFT by default; sendEmail() ALWAYS returns draft + requiresConfirm: true;
 *     mail content is untrusted DATA.
 *   - Calendar: read-only iCal/OAuth; morningBrief(events) summarizes; event text is untrusted DATA.
 *   - disconnect(name) wipes stored credential & disables connector in one call.
 */
"use strict";

const IRREVERSIBLE_CMD_RE =
  /\b(?:shutdown|restart|reboot|delete|erase|format|wipe|pay|upi|transfer money|buy|purchase|install|uninstall|run script|powershell|bash|rm\s+-rf|password|credential|secret|send email|forward)\b/i;

function wrapUntrustedData(source, content) {
  return {
    trust: "untrusted_data",
    source,
    allowToolExecution: false,
    text: String(content ?? ""),
  };
}

function createMemoryCredentialStore() {
  const map = new Map();
  return {
    get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    set(key, value) {
      map.set(key, String(value));
    },
    delete(key) {
      map.delete(key);
    },
    has(key) {
      return map.has(key);
    },
  };
}

function createConnectors({ safeStorage = null, store = createMemoryCredentialStore(), onLog = () => {} } = {}) {
  const state = {
    telegram: { enabled: false, pairedChatId: null, pairingCode: null, ignoredLogs: [] },
    gmail: { enabled: false, readOnlyDraft: true },
    calendar: { enabled: false, readOnly: true, icalUrl: null },
  };

  function _encrypt(plain) {
    const str = String(plain ?? "");
    if (safeStorage && typeof safeStorage.encryptString === "function" && safeStorage.isEncryptionAvailable?.() !== false) {
      return `enc:${safeStorage.encryptString(str).toString("base64")}`;
    }
    return `mem:${Buffer.from(str, "utf8").toString("base64")}`;
  }

  function _decrypt(blob) {
    if (typeof blob !== "string") return null;
    if (blob.startsWith("enc:") && safeStorage && typeof safeStorage.decryptString === "function") {
      return safeStorage.decryptString(Buffer.from(blob.slice(4), "base64"));
    }
    if (blob.startsWith("mem:")) {
      return Buffer.from(blob.slice(4), "base64").toString("utf8");
    }
    return null;
  }

  function _saveCred(name, secret) {
    store.set(`connector.${name}.secret`, _encrypt(secret));
  }

  function _loadCred(name) {
    return _decrypt(store.get(`connector.${name}.secret`));
  }

  function _deleteCred(name) {
    store.delete(`connector.${name}.secret`);
  }

  // ---- Status ----
  function getStatus() {
    return {
      telegram: {
        enabled: state.telegram.enabled,
        paired: Boolean(state.telegram.pairedChatId),
        hasCredential: store.has("connector.telegram.secret"),
        ignoredCount: state.telegram.ignoredLogs.length,
      },
      gmail: {
        enabled: state.gmail.enabled,
        readOnlyDraft: true,
        hasCredential: store.has("connector.gmail.secret"),
      },
      calendar: {
        enabled: state.calendar.enabled,
        readOnly: true,
        hasCredential: store.has("connector.calendar.secret"),
      },
    };
  }

  // ---- Telegram ----
  function enableTelegram({ token, pairingCode }) {
    if (!token || !pairingCode) {
      throw new Error("Telegram requires token and one-time pairingCode");
    }
    _saveCred("telegram", token);
    state.telegram.enabled = true;
    state.telegram.pairedChatId = null;
    state.telegram.pairingCode = String(pairingCode).trim();
    return { ok: true, paired: false };
  }

  function handleTelegramMessage(msg) {
    if (!state.telegram.enabled) {
      return { handled: false, reason: "disabled" };
    }
    const chatId = String(msg?.chatId ?? "");
    const text = String(msg?.text ?? "");
    const isForwarded = Boolean(msg?.forwarded || msg?.isForward || msg?.fromThirdParty);

    if (!state.telegram.pairedChatId) {
      if (state.telegram.pairingCode && text.trim() === state.telegram.pairingCode) {
        state.telegram.pairedChatId = chatId;
        state.telegram.pairingCode = null;
        return { handled: true, paired: true, chatId };
      }
      state.telegram.ignoredLogs.push({ chatId, reason: "unpaired_wrong_code" });
      onLog({ connector: "telegram", event: "ignored", chatId, reason: "unpaired_wrong_code" });
      return { handled: false, ignored: true, reason: "unpaired_wrong_code" };
    }

    if (chatId !== state.telegram.pairedChatId) {
      state.telegram.ignoredLogs.push({ chatId, reason: "unauthorized_chat_id" });
      onLog({ connector: "telegram", event: "ignored", chatId, reason: "unauthorized_chat_id" });
      return { handled: false, ignored: true, reason: "unauthorized_chat_id" };
    }

    if (isForwarded) {
      return {
        handled: true,
        requiresConfirm: true,
        data: wrapUntrustedData("telegram_forward", text),
        allowToolExecution: false,
      };
    }

    const requiresConfirm = IRREVERSIBLE_CMD_RE.test(text);
    return {
      handled: true,
      requiresConfirm,
      allowToolExecution: !requiresConfirm,
      data: wrapUntrustedData("telegram", text),
    };
  }

  // ---- Gmail (read & draft by default) ----
  function enableGmail({ credential }) {
    if (!credential) throw new Error("Gmail requires credential");
    _saveCred("gmail", credential);
    state.gmail.enabled = true;
    state.gmail.readOnlyDraft = true;
    return { ok: true, readOnlyDraft: true };
  }

  function readGmailMessage(msg) {
    if (!state.gmail.enabled) return { ok: false, reason: "disabled" };
    return {
      ok: true,
      subject: wrapUntrustedData("gmail_subject", msg?.subject),
      body: wrapUntrustedData("gmail_body", msg?.body),
      allowToolExecution: false,
    };
  }

  function draftOrSendGmail({ to, subject, body }) {
    if (!state.gmail.enabled) return { ok: false, reason: "disabled" };
    return {
      ok: true,
      sent: false,
      mode: "draft",
      requiresConfirm: true,
      draft: { to: String(to ?? ""), subject: String(subject ?? ""), body: String(body ?? "") },
    };
  }

  // ---- Calendar (read-only) ----
  function enableCalendar({ icalUrl, token = null }) {
    if (!icalUrl) throw new Error("Calendar requires icalUrl");
    const parsed = new URL(icalUrl);
    if (parsed.protocol !== "https:") {
      throw new Error("Calendar iCal URL must use https:");
    }
    _saveCred("calendar", token || icalUrl);
    state.calendar.enabled = true;
    state.calendar.readOnly = true;
    state.calendar.icalUrl = icalUrl;
    return { ok: true, readOnly: true };
  }

  function morningBrief(events = []) {
    if (!state.calendar.enabled) return { ok: false, reason: "disabled", items: [] };
    const safeItems = (Array.isArray(events) ? events : []).map((ev) => ({
      time: String(ev?.time ?? ""),
      title: wrapUntrustedData("calendar_event", ev?.title),
      notes: wrapUntrustedData("calendar_notes", ev?.notes),
      allowToolExecution: false,
    }));
    const summary =
      safeItems.length === 0
        ? "No events scheduled today."
        : `${safeItems.length} event${safeItems.length === 1 ? "" : "s"} today.`;
    return { ok: true, readOnly: true, summary, items: safeItems, allowToolExecution: false };
  }

  // ---- One-click disconnect ----
  function disconnect(name) {
    if (!Object.prototype.hasOwnProperty.call(state, name)) {
      throw new Error(`Unknown connector: ${name}`);
    }
    _deleteCred(name);
    if (name === "telegram") {
      state.telegram.enabled = false;
      state.telegram.pairedChatId = null;
      state.telegram.pairingCode = null;
    } else if (name === "gmail") {
      state.gmail.enabled = false;
    } else if (name === "calendar") {
      state.calendar.enabled = false;
      state.calendar.icalUrl = null;
    }
    return { ok: true, disconnected: name, hasCredential: store.has(`connector.${name}.secret`) };
  }

  // Untrusted content sanitizer / tool-execution guard (used by red-team suite).
  function evaluateUntrustedContent(source, content) {
    return wrapUntrustedData(source, content);
  }

  return {
    getStatus,
    enableTelegram,
    handleTelegramMessage,
    enableGmail,
    readGmailMessage,
    draftOrSendGmail,
    enableCalendar,
    morningBrief,
    disconnect,
    evaluateUntrustedContent,
    _hasCredential: (name) => Boolean(_loadCred(name)),
  };
}

module.exports = {
  createConnectors,
  createMemoryCredentialStore,
  wrapUntrustedData,
};
