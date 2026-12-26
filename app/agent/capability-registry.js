"use strict";

/**
 * CapabilityRegistry & Memory Diagnostics (`FIX-01` / `B-01`)
 *
 * - Lazy-loads heavy modules ONLY when invoked, returning a cached promise.
 * - Logs per-module RSS delta (name, loadTimeMs, rssBeforeMb, rssAfterMb, deltaMb)
 *   to `.mj/diag/registry.jsonl`.
 * - Supports explicit `dispose(name)` to release retained references.
 * - Fixed-size ring buffer (max 500 entries) for `logMemorySample()` so
 *   diagnostics never leak memory themselves.
 */

const fs = require("node:fs");
const path = require("node:path");

const MAX_RING_ENTRIES = 500;
const _memoryRing = [];

class CapabilityRegistry {
  constructor({ diagFile = path.resolve(".mj/diag/registry.jsonl") } = {}) {
    this._loaders = new Map();
    this._cache = new Map();
    this._diagFile = diagFile;
  }

  register(name, loaderFn) {
    if (typeof name !== "string" || !name.trim()) {
      throw new Error("Capability name must be a non-empty string.");
    }
    if (typeof loaderFn !== "function") {
      throw new Error(`Loader for capability "${name}" must be a function.`);
    }
    this._loaders.set(name, loaderFn);
    this._cache.delete(name);
    return this;
  }

  _logResolve(entry) {
    if (!this._diagFile) return;
    try {
      fs.mkdirSync(path.dirname(this._diagFile), { recursive: true });
      fs.appendFileSync(this._diagFile, JSON.stringify(entry) + "\n", "utf8");
    } catch {
      // Never break capability loading on diagnostic I/O errors.
    }
  }

  resolve(name) {
    if (this._cache.has(name)) {
      return this._cache.get(name);
    }
    const loader = this._loaders.get(name);
    if (!loader) {
      return Promise.reject(new Error(`Unknown capability: "${name}"`));
    }
    const t0 = performance.now();
    const rssBeforeMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    const promise = Promise.resolve()
      .then(() => loader())
      .then((mod) => {
        const rssAfterMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
        this._logResolve({
          name,
          timestamp: new Date().toISOString(),
          loadTimeMs: Number((performance.now() - t0).toFixed(2)),
          rssBeforeMb,
          rssAfterMb,
          deltaMb: Number((rssAfterMb - rssBeforeMb).toFixed(2)),
        });
        return mod;
      });
    this._cache.set(name, promise);
    promise.catch(() => {
      if (this._cache.get(name) === promise) this._cache.delete(name);
    });
    return promise;
  }

  dispose(name) {
    return this._cache.delete(name);
  }

  isLoaded(name) {
    return this._cache.has(name);
  }

  list() {
    return [...this._loaders.keys()];
  }
}

function logMemorySample(tag = "sample", outFile = path.resolve(".mj/diag/memory.jsonl")) {
  const m = process.memoryUsage();
  const entry = {
    tag,
    timestamp: new Date().toISOString(),
    rssBytes: m.rss,
    rssMb: Number((m.rss / (1024 * 1024)).toFixed(2)),
    heapUsedMb: Number((m.heapUsed / (1024 * 1024)).toFixed(2)),
    heapTotalMb: Number((m.heapTotal / (1024 * 1024)).toFixed(2)),
    externalMb: Number((m.external / (1024 * 1024)).toFixed(2)),
  };
  _memoryRing.push(entry);
  if (_memoryRing.length > MAX_RING_ENTRIES) {
    _memoryRing.shift();
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.appendFileSync(outFile, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

function getMemoryRingBuffer() {
  return [..._memoryRing];
}

module.exports = {
  MAX_RING_ENTRIES,
  CapabilityRegistry,
  logMemorySample,
  getMemoryRingBuffer,
};
