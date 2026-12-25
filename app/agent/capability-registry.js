"use strict";

/**
 * CapabilityRegistry & Memory Diagnostics (`FIX-01`)
 *
 * Ensures heavy modules (click-grounding, ocr, stt-engine, tts) are loaded
 * lazily ONLY when invoked, returning a cached promise per capability.
 */

const fs = require("node:fs");
const path = require("node:path");

class CapabilityRegistry {
  constructor() {
    this._loaders = new Map();
    this._cache = new Map();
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

  resolve(name) {
    if (this._cache.has(name)) {
      return this._cache.get(name);
    }
    const loader = this._loaders.get(name);
    if (!loader) {
      return Promise.reject(new Error(`Unknown capability: "${name}"`));
    }
    const promise = Promise.resolve().then(() => loader());
    this._cache.set(name, promise);
    promise.catch(() => {
      // Allow retry if a transient lazy-load fails.
      if (this._cache.get(name) === promise) this._cache.delete(name);
    });
    return promise;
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
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.appendFileSync(outFile, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

module.exports = {
  CapabilityRegistry,
  logMemorySample,
};
