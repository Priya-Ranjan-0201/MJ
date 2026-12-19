/**
 * Ollama native REST API client (http://localhost:11434 by default).
 *
 * Uses official endpoints:
 *   GET  /api/tags  — list installed models
 *   GET  /api/ps    — list loaded models
 *   POST /api/show  — inspect model size/capabilities/details
 *   POST /api/chat  — streaming chat with keep_alive
 */
"use strict";

const DEFAULT_HOST = "http://localhost:11434";

function isLocalHost(hostUrl) {
  try {
    const u = new URL(hostUrl);
    return ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  } catch {
    return false;
  }
}

class OllamaClient {
  constructor({
    host = DEFAULT_HOST,
    fetchImpl = fetch,
    timeoutMs = 10_000,
    keepAlive = "15m",
    allowRemote = false,
  } = {}) {
    this.host = String(host || DEFAULT_HOST).replace(/\/+$/, "");
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.keepAlive = keepAlive;
    this.allowRemote = Boolean(allowRemote);
  }

  _assertAllowedHost() {
    if (!isLocalHost(this.host) && !this.allowRemote) {
      throw new Error(`Remote Ollama host ${this.host} blocked until user allows it.`);
    }
  }

  async _json(pathname, init = {}, timeoutMs = this.timeoutMs) {
    this._assertAllowedHost();
    const res = await this.fetch(this.host + pathname, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Ollama ${pathname} HTTP ${res.status}`);
    return await res.json();
  }

  async listInstalled() {
    try {
      const data = await this._json("/api/tags", { method: "GET" });
      if (!Array.isArray(data?.models)) return [];
      return data.models.map((m) => ({
        name: String(m.name || m.model || ""),
        sizeBytes: Number(m.size || 0),
        modifiedAt: m.modified_at || null,
        digest: m.digest || "",
        details: m.details || {},
      })).filter((m) => m.name);
    } catch {
      return [];
    }
  }

  async listLoaded() {
    try {
      const data = await this._json("/api/ps", { method: "GET" });
      return Array.isArray(data?.models) ? data.models : [];
    } catch {
      return [];
    }
  }

  async show(model) {
    const data = await this._json("/api/show", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
    });
    const caps = Array.isArray(data?.capabilities) ? data.capabilities : [];
    const family = String(data?.details?.family || "").toLowerCase();
    const nameLower = String(model || "").toLowerCase();
    const supportsVision =
      caps.includes("vision") ||
      /vl|vision|llava|gemma3|minicpm|moondream/.test(`${family} ${nameLower}`);
    const supportsTools = caps.includes("tools");
    return {
      model,
      capabilities: caps,
      supportsVision,
      supportsTools,
      contextLength: Number(data?.model_info?.["llama.context_length"] || 4096),
      details: data?.details || {},
    };
  }

  async warm(model) {
    this._assertAllowedHost();
    try {
      await this._json("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: [], keep_alive: this.keepAlive }),
      });
      return true;
    } catch {
      return false;
    }
  }

  async unload(model) {
    this._assertAllowedHost();
    try {
      await this._json("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: [], keep_alive: 0 }),
      });
      return true;
    } catch {
      return false;
    }
  }

  async chat(model, messages, { stream = false, format = null, signal = null } = {}) {
    this._assertAllowedHost();
    const body = { model, messages, stream, keep_alive: this.keepAlive };
    if (format) body.format = format;
    const combinedSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
      : AbortSignal.timeout(this.timeoutMs);
    const res = await this.fetch(this.host + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: combinedSignal,
    });
    if (!res.ok) throw new Error(`Ollama /api/chat HTTP ${res.status}`);
    if (!stream) return await res.json();
    return res.body;
  }

  async checkStatus() {
    this._assertAllowedHost();
    try {
      const [installed, loaded] = await Promise.all([
        this.listInstalled(),
        this.listLoaded(),
      ]);
      // Distinguish unreachable server from empty model list
      const ping = await this.fetch(this.host + "/api/tags", {
        method: "GET",
        signal: AbortSignal.timeout(Math.min(this.timeoutMs, 3000)),
      });
      if (!ping.ok) return { running: false, installed: [], loaded: [], host: this.host };
      return { running: true, installed, loaded, host: this.host };
    } catch (err) {
      return { running: false, installed: [], loaded: [], host: this.host, error: err.message };
    }
  }
}

module.exports = { OllamaClient, isLocalHost, DEFAULT_HOST };
