"use strict";

/**
 * Encrypted local memory store (AES-256-GCM via Node stdlib crypto)
 * and privacy retention controls (audio never saved, screenshots in memory only).
 */

const crypto = require("node:crypto");

const MEMORY_SECTIONS = [
  "aliases",
  "contacts",
  "folders",
  "style",
  "languagePrefs",
  "routines",
];

const RETENTION_OPTIONS = {
  off: 0,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

function createEmptyMemory() {
  return {
    aliases: {},
    contacts: {},
    folders: {},
    style: {},
    languagePrefs: { primary: "en", hinglish: true },
    routines: {},
  };
}

function deriveKey(passphrase, salt) {
  return crypto.scryptSync(String(passphrase), salt, 32);
}

function encryptPayload(data, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    alg: "aes-256-gcm",
    kdf: "scrypt",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

function decryptPayload(envelope, passphrase) {
  if (!envelope || envelope.alg !== "aes-256-gcm") {
    throw new Error("Unsupported encrypted memory format.");
  }
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

/**
 * Create an encrypted local memory store with view/edit/delete/eraseEverything.
 */
function createEncryptedMemoryStore(options = {}) {
  const passphrase = options.passphrase || crypto.randomBytes(32).toString("hex");
  let data = createEmptyMemory();
  let erasedCount = 0;

  function assertSection(section) {
    if (!MEMORY_SECTIONS.includes(section)) {
      throw new Error(`Invalid memory section: ${section}`);
    }
  }

  function view(section) {
    if (section) {
      assertSection(section);
      return structuredClone(data[section]);
    }
    return structuredClone(data);
  }

  function get(section, key) {
    assertSection(section);
    return data[section][key] !== undefined ? structuredClone(data[section][key]) : undefined;
  }

  function set(section, key, value) {
    assertSection(section);
    if (!key) throw new Error("Memory key is required.");
    data[section][String(key)] = structuredClone(value);
    return get(section, key);
  }

  function remove(section, key) {
    assertSection(section);
    const existed = Object.prototype.hasOwnProperty.call(data[section], key);
    delete data[section][key];
    return existed;
  }

  function exportEncrypted() {
    return encryptPayload(data, passphrase);
  }

  function importEncrypted(envelope) {
    const decoded = decryptPayload(envelope, passphrase);
    data = { ...createEmptyMemory(), ...decoded };
    return view();
  }

  function eraseEverything() {
    data = createEmptyMemory();
    erasedCount++;
    return { erased: true, erasedCount, data: view() };
  }

  return {
    view,
    get,
    set,
    edit: set,
    delete: remove,
    exportEncrypted,
    importEncrypted,
    eraseEverything,
  };
}

/**
 * Default privacy policy: audio never saved, screenshots kept in memory only.
 */
function createPrivacySettings(overrides = {}) {
  const retention = Object.prototype.hasOwnProperty.call(
    RETENTION_OPTIONS,
    overrides.retention,
  )
    ? overrides.retention
    : "off";

  return {
    retention,
    audioNeverSaved: overrides.audioNeverSaved !== false,
    screenshotInMemoryOnly: overrides.screenshotInMemoryOnly !== false,
    shareControlNames: overrides.shareControlNames === true,
    localOnly: overrides.localOnly === true,
  };
}

/**
 * Drop expired history records according to privacy retention window ("off" / "7d" / "30d").
 */
function pruneExpiredRecords(records = [], retention = "off", now = Date.now()) {
  if (!Array.isArray(records)) return [];
  if (retention === "off") return [];
  const windowMs = RETENTION_OPTIONS[retention];
  if (!windowMs) return [];
  const cutoff = now - windowMs;
  return records.filter((rec) => {
    const ts = typeof rec.ts === "number" ? rec.ts : Date.parse(rec.ts);
    return Number.isFinite(ts) && ts >= cutoff;
  });
}

function exportPrivacyBundle(memoryStore, history = [], settings = createPrivacySettings()) {
  return {
    exportedAt: new Date().toISOString(),
    settings,
    memory: memoryStore ? memoryStore.view() : null,
    history: Array.isArray(history) ? history : [],
  };
}

module.exports = {
  MEMORY_SECTIONS,
  RETENTION_OPTIONS,
  encryptPayload,
  decryptPayload,
  createEncryptedMemoryStore,
  createPrivacySettings,
  pruneExpiredRecords,
  exportPrivacyBundle,
};
