"use strict";

/**
 * MJ Storage Manager & Retention Helper.
 *
 * - Measures real byte sizes across MJ data folders (logs, history,
 *   screenshots, recordings, cache, models).
 * - Enforces configurable log rotation (default 50 MB) and history retention
 *   (default 30 days).
 * - Hard fail-closed confirmation: deletePath() strictly requires exact
 *   boolean `confirmed === true`.
 */

const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = Object.freeze({
  maxLogBytes: 50 * 1024 * 1024, // 50 MB
  historyRetentionDays: 30,
  screenshotsEnabled: false,
  speechIdleUnloadMin: 10,
  liteSpeechIdleUnloadMin: 3,
  ollamaKeepAliveMin: 10,
});

function getDirSizeSync(targetPath) {
  if (!targetPath || !fs.existsSync(targetPath)) return { bytes: 0, files: 0 };
  let stat;
  try {
    stat = fs.lstatSync(targetPath);
  } catch {
    return { bytes: 0, files: 0 };
  }
  if (stat.isFile()) return { bytes: stat.size, files: 1 };
  if (!stat.isDirectory()) return { bytes: 0, files: 0 };

  let bytes = 0;
  let files = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(targetPath, { withFileTypes: true });
  } catch {
    return { bytes: 0, files: 0 };
  }
  for (const entry of entries) {
    const full = path.join(targetPath, entry.name);
    if (entry.isDirectory()) {
      const sub = getDirSizeSync(full);
      bytes += sub.bytes;
      files += sub.files;
    } else if (entry.isFile()) {
      try {
        bytes += fs.statSync(full).size;
        files += 1;
      } catch {
        // skip unreadable file
      }
    }
  }
  return { bytes, files };
}

function listStorageUsage(rootDir) {
  const categories = ["logs", "history", "screenshots", "recordings", "cache", "models"];
  const items = categories.map((name) => {
    const dir = path.join(rootDir, name);
    const { bytes, files } = getDirSizeSync(dir);
    return { name, path: dir, bytes, files, mb: Number((bytes / (1024 * 1024)).toFixed(2)) };
  });
  const totalBytes = items.reduce((acc, i) => acc + i.bytes, 0);
  return {
    rootDir,
    totalBytes,
    totalMb: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    items,
  };
}

function rotateLogs(logsDir, maxBytes = DEFAULTS.maxLogBytes) {
  if (!logsDir || !fs.existsSync(logsDir)) return { ok: true, removed: 0, remainingBytes: 0 };
  const files = fs
    .readdirSync(logsDir)
    .map((name) => {
      const full = path.join(logsDir, name);
      try {
        const st = fs.statSync(full);
        return st.isFile() ? { full, size: st.size, mtimeMs: st.mtimeMs } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.mtimeMs - b.mtimeMs); // oldest first

  let total = files.reduce((s, f) => s + f.size, 0);
  let removed = 0;
  for (const f of files) {
    if (total <= maxBytes) break;
    try {
      fs.unlinkSync(f.full);
      total -= f.size;
      removed += 1;
    } catch {
      // skip locked file
    }
  }
  return { ok: true, removed, remainingBytes: total };
}

function deleteWithConfirm(targetPath, options = {}) {
  if (options.confirmed !== true) {
    return { ok: false, error: "confirmation_required", deleted: false };
  }
  if (typeof targetPath !== "string" || !targetPath.trim()) {
    return { ok: false, error: "invalid_path", deleted: false };
  }
  const resolved = path.resolve(targetPath);
  if (options.allowedRoot) {
    const root = path.resolve(options.allowedRoot);
    if (!resolved.startsWith(root + path.sep) && resolved !== root) {
      return { ok: false, error: "outside_allowed_root", deleted: false };
    }
  }
  if (!fs.existsSync(resolved)) {
    return { ok: true, deleted: false, reason: "already_absent" };
  }
  fs.rmSync(resolved, { recursive: true, force: true });
  return { ok: true, deleted: true, path: resolved };
}

module.exports = {
  DEFAULTS,
  getDirSizeSync,
  listStorageUsage,
  rotateLogs,
  deleteWithConfirm,
};
