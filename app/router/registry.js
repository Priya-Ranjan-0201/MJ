/**
 * MJ Model Registry (local Ollama + cloud providers).
 * Stores measured capabilities, latency stats, accuracy, privacy class, and health.
 */
"use strict";

class ModelRegistry {
  constructor() {
    this.models = new Map(); // key: `${provider}:${modelId}`
  }

  static key(provider, modelId) {
    return `${provider}:${modelId}`;
  }

  register(entry) {
    const provider = String(entry.provider || "").trim();
    const modelId = String(entry.modelId || "").trim();
    if (!provider || !modelId) throw new Error("provider and modelId are required");
    const k = ModelRegistry.key(provider, modelId);
    const prev = this.models.get(k);
    const rec = {
      key: k,
      provider,
      modelId,
      runtime: entry.runtime || (provider === "ollama" ? "local" : "cloud"),
      family: String(entry.family || ""),
      sizeBytes: Number(entry.sizeBytes || 0),
      sizeGB: Math.round((Number(entry.sizeBytes || 0) / 1024 ** 3) * 100) / 100,
      contextLength: Number(entry.contextLength || 4096),
      supportsVision: Boolean(entry.supportsVision),
      supportsTools: Boolean(entry.supportsTools),
      languagesTested: Array.isArray(entry.languagesTested) ? entry.languagesTested : ["en"],
      ttftMs: Number(entry.ttftMs ?? prev?.ttftMs ?? (provider === "ollama" ? 800 : 1200)),
      tokPerSec: Number(entry.tokPerSec ?? prev?.tokPerSec ?? 25),
      accuracy: {
        en: 0.7,
        hi: 0.6,
        hinglish: 0.65,
        ...(prev?.accuracy || {}),
        ...(entry.accuracy || {}),
      },
      costPerRequest: entry.runtime === "local" || provider === "ollama" ? 0 : Number(entry.costPerRequest ?? 0.002),
      privacy: entry.privacy || (provider === "ollama" ? "local" : "cloud"),
      healthy: entry.healthy !== false,
      failures: Number(prev?.failures || 0),
      cooldownUntil: Number(prev?.cooldownUntil || 0),
      recentLatencies: prev?.recentLatencies || [],
      loaded: Boolean(entry.loaded),
    };
    this.models.set(k, rec);
    return rec;
  }

  list() {
    return [...this.models.values()];
  }

  get(key) {
    return this.models.get(key) || null;
  }

  recordSuccess(key, latencyMs) {
    const m = this.models.get(key);
    if (!m) return;
    m.failures = 0;
    m.cooldownUntil = 0;
    m.healthy = true;
    m.recentLatencies.push(Number(latencyMs));
    if (m.recentLatencies.length > 20) m.recentLatencies.shift();
    const avg = m.recentLatencies.reduce((a, b) => a + b, 0) / m.recentLatencies.length;
    m.ttftMs = Math.round(avg * 10) / 10;
  }

  recordFailure(key, { failureThreshold = 3, cooldownMs = 60_000, now = Date.now() } = {}) {
    const m = this.models.get(key);
    if (!m) return;
    m.failures += 1;
    if (m.failures >= failureThreshold) {
      m.healthy = false;
      m.cooldownUntil = now + cooldownMs;
    }
  }

  isAvailable(m, now = Date.now()) {
    if (!m) return false;
    if (m.cooldownUntil && now < m.cooldownUntil) return false;
    if (m.cooldownUntil && now >= m.cooldownUntil) {
      m.cooldownUntil = 0;
      m.healthy = true;
      m.failures = 0;
    }
    return m.healthy;
  }

  async discoverFromOllama(ollamaClient) {
    const status = await ollamaClient.checkStatus();
    if (!status.running) return { running: false, added: 0, error: status.error || null };
    const loadedNames = new Set(status.loaded.map((l) => l.name || l.model));
    let added = 0;
    for (const item of status.installed) {
      let info = { supportsVision: false, supportsTools: false, contextLength: 4096 };
      try {
        info = await ollamaClient.show(item.name);
      } catch {
        // Keep safe defaults if /api/show fails on one model
      }
      this.register({
        provider: "ollama",
        modelId: item.name,
        runtime: "local",
        privacy: "local",
        sizeBytes: item.sizeBytes,
        family: info.family || item.family || "unknown",
        contextLength: info.contextLength,
        supportsVision: info.supportsVision,
        supportsTools: info.supportsTools,
        loaded: loadedNames.has(item.name),
      });
      added++;
    }
    return { running: true, added };
  }
}

module.exports = { ModelRegistry };
