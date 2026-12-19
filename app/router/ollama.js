/**
 * Ollama native REST API client (http://localhost:11434 by default).
 *
 * Uses official Ollama REST endpoints (verified against client 0.40.22):
 *   GET  /api/version — server version string
 *   GET  /api/tags    — list installed models
 *   GET  /api/ps      — list loaded models in memory
 *   POST /api/show    — inspect model capabilities & details
 *   POST /api/chat    — streaming/non-streaming chat with keep_alive
 *   POST /api/pull    — streaming model download (cancellable via AbortSignal)
 */
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const DEFAULT_HOST = "http://localhost:11434";

function isLocalHost(hostUrl) {
  try {
    const u = new URL(hostUrl);
    return ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  } catch {
    return false;
  }
}

function normalizeHost(hostUrl) {
  const raw = String(hostUrl || DEFAULT_HOST).trim();
  if (!raw) return DEFAULT_HOST;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
  try {
    const u = new URL(withScheme);
    return `${u.protocol}//${u.host}`;
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

function friendlyOllamaError(err, statusCode = 0, host = DEFAULT_HOST) {
  const raw = String(err?.message || err || "").toLowerCase();
  const code = String(err?.code || err?.cause?.code || "").toLowerCase();

  if (raw.includes("remote ollama host") || code === "remote_blocked") {
    return {
      code: "remote_blocked",
      message: `Remote Ollama host (${host}) is blocked until you explicitly allow non-local hosts.`,
      fix: "Use http://localhost:11434 or turn on remote hosts in Settings.",
    };
  }
  if (code === "eaddrinuse" || raw.includes("address already in use") || raw.includes("eaddrinuse")) {
    return {
      code: "port_in_use",
      message: `Port in ${host} is already being used by another program.`,
      fix: "Close the conflicting app or point MJ to a different Ollama port.",
    };
  }
  if (statusCode === 404 || (raw.includes("model") && raw.includes("not found"))) {
    return {
      code: "model_not_found",
      message: "That Ollama model is not installed locally.",
      fix: "Download it from Recommended models below or run `ollama pull <model>`.",
    };
  }
  if (
    raw.includes("out of memory") ||
    raw.includes("cuda error") ||
    raw.includes("requires more system memory") ||
    raw.includes("oom") ||
    statusCode === 507
  ) {
    return {
      code: "out_of_memory",
      message: "Not enough RAM or GPU memory to load this model.",
      fix: "Choose a smaller model (e.g. 1.5B–3B) or close heavy apps.",
    };
  }
  if (
    err?.name === "TimeoutError" ||
    err?.name === "AbortError" ||
    raw.includes("timeout") ||
    raw.includes("timed out") ||
    raw.includes("aborted")
  ) {
    return {
      code: "timeout",
      message: `Ollama at ${host} took too long to respond.`,
      fix: "Wait for the model to finish loading, or try a smaller model.",
    };
  }
  if (
    err instanceof SyntaxError ||
    raw.includes("unexpected token") ||
    raw.includes("invalid json") ||
    raw.includes("bad response")
  ) {
    return {
      code: "bad_response",
      message: `Received an unexpected response from ${host}.`,
      fix: "Check that the URL points to an Ollama server (not another web app).",
    };
  }
  if (
    code === "econnrefused" ||
    code === "enotfound" ||
    code === "econnreset" ||
    raw.includes("econnrefused") ||
    raw.includes("fetch failed") ||
    raw.includes("could not connect") ||
    raw.includes("network")
  ) {
    return {
      code: "not_running",
      message: `Ollama is not responding at ${host}.`,
      fix: "Start the Ollama app or run `ollama serve` in a terminal, then click Refresh.",
    };
  }
  return {
    code: "unknown",
    message: statusCode
      ? `Ollama returned HTTP ${statusCode}.`
      : "Could not communicate with Ollama.",
    fix: "Check that Ollama is running and up to date, then try again.",
  };
}

function detectInstalledOllama({
  platform = process.platform,
  env = process.env,
  existsSync = fs.existsSync,
  execFn = execFileSync,
} = {}) {
  const candidates = [];
  if (platform === "win32") {
    if (env.LOCALAPPDATA) {
      candidates.push(path.join(env.LOCALAPPDATA, "Programs", "Ollama", "ollama.exe"));
    }
    candidates.push("D:\\Ollama\\ollama.exe", "C:\\Program Files\\Ollama\\ollama.exe");
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Ollama.app/Contents/Resources/ollama",
      "/usr/local/bin/ollama",
      "/opt/homebrew/bin/ollama",
    );
  } else {
    candidates.push("/usr/local/bin/ollama", "/usr/bin/ollama");
  }
  for (const p of candidates) {
    if (p && existsSync(p)) return { installed: true, path: p };
  }
  try {
    const out = execFn(platform === "win32" ? "where" : "which", ["ollama"], {
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 1500,
    });
    const first = String(out || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first) return { installed: true, path: first };
  } catch {
    // Not on PATH
  }
  return { installed: false, path: null };
}

class OllamaClient {
  constructor({
    host = DEFAULT_HOST,
    fetchImpl = fetch,
    timeoutMs = 15_000,
    keepAlive = "15m",
    allowRemote = false,
  } = {}) {
    this.host = normalizeHost(host);
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.keepAlive = keepAlive;
    this.allowRemote = Boolean(allowRemote);
  }

  _assertAllowedHost() {
    if (!isLocalHost(this.host) && !this.allowRemote) {
      const e = new Error(`Remote Ollama host ${this.host} blocked until user allows it.`);
      e.code = "remote_blocked";
      throw e;
    }
  }

  async _json(pathname, init = {}, timeoutMs = this.timeoutMs) {
    this._assertAllowedHost();
    let res;
    try {
      res = await this.fetch(this.host + pathname, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const info = friendlyOllamaError(err, 0, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      throw wrapped;
    }
    if (!res.ok) {
      let bodyText = "";
      try {
        bodyText = typeof res.text === "function" ? await res.text() : "";
      } catch {}
      const info = friendlyOllamaError(new Error(bodyText || `HTTP ${res.status}`), res.status, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      wrapped.status = res.status;
      throw wrapped;
    }
    try {
      return await res.json();
    } catch (err) {
      const info = friendlyOllamaError(err, res.status, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      throw wrapped;
    }
  }

  async getVersion() {
    const data = await this._json("/api/version", { method: "GET" }, Math.min(this.timeoutMs, 3000));
    return String(data?.version || "");
  }

  async listInstalled() {
    const data = await this._json("/api/tags", { method: "GET" }, Math.min(this.timeoutMs, 5000));
    if (!Array.isArray(data?.models)) return [];
    return data.models
      .map((m) => ({
        name: String(m.name || m.model || ""),
        sizeBytes: Number(m.size || 0),
        family: String(m.details?.family || ""),
        parameterSize: String(m.details?.parameter_size || ""),
        quantization: String(m.details?.quantization_level || ""),
        modifiedAt: m.modified_at || null,
        digest: m.digest || "",
        details: m.details || {},
      }))
      .filter((m) => m.name);
  }

  async listLoaded() {
    try {
      const data = await this._json("/api/ps", { method: "GET" }, Math.min(this.timeoutMs, 3000));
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
      family: String(data?.details?.family || ""),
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

  async chat(model, messages, { stream = false, format = null, signal = null, options = null } = {}) {
    this._assertAllowedHost();
    const body = { model, messages, stream, keep_alive: this.keepAlive };
    if (format) body.format = format;
    if (options) body.options = options;
    const combinedSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.timeoutMs)])
      : AbortSignal.timeout(this.timeoutMs);
    let res;
    try {
      res = await this.fetch(this.host + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: combinedSignal,
      });
    } catch (err) {
      const info = friendlyOllamaError(err, 0, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      throw wrapped;
    }
    if (!res.ok) {
      let bodyText = "";
      try {
        bodyText = typeof res.text === "function" ? await res.text() : "";
      } catch {}
      const info = friendlyOllamaError(new Error(bodyText || `HTTP ${res.status}`), res.status, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      wrapped.status = res.status;
      throw wrapped;
    }
    if (!stream) {
      try {
        return await res.json();
      } catch (err) {
        const info = friendlyOllamaError(err, res.status, this.host);
        const wrapped = new Error(info.message);
        wrapped.code = info.code;
        wrapped.fix = info.fix;
        throw wrapped;
      }
    }
    return res.body;
  }

  async chatStream(model, messages, { format = null, signal = null, options = null, onToken = null } = {}) {
    const t0 = performance.now();
    const body = await this.chat(model, messages, { stream: true, format, signal, options });
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";
    let ttftMs = null;
    let last = null;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let obj;
          try {
            obj = JSON.parse(trimmed);
          } catch (err) {
            const info = friendlyOllamaError(err, 200, this.host);
            const wrapped = new Error(info.message);
            wrapped.code = info.code;
            wrapped.fix = info.fix;
            throw wrapped;
          }
          if (obj.error) {
            const info = friendlyOllamaError(new Error(obj.error), 500, this.host);
            const wrapped = new Error(info.message);
            wrapped.code = info.code;
            wrapped.fix = info.fix;
            throw wrapped;
          }
          last = obj;
          const token = String(obj.message?.content || "");
          if (token) {
            if (ttftMs === null) ttftMs = Math.round((performance.now() - t0) * 10) / 10;
            full += token;
            onToken?.(token, full);
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
    const totalMs = Math.round((performance.now() - t0) * 10) / 10;
    return {
      text: full,
      ttftMs: ttftMs ?? totalMs,
      totalMs,
      doneReason: last?.done_reason || (last?.done ? "stop" : ""),
      evalCount: Number(last?.eval_count || 0),
    };
  }

  async pullModel(model, { onProgress = null, signal = null } = {}) {
    this._assertAllowedHost();
    const res = await this.fetch(this.host + "/api/pull", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, stream: true }),
      signal: signal || undefined,
    }).catch((err) => {
      const info = friendlyOllamaError(err, 0, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      throw wrapped;
    });
    if (!res.ok) {
      let bodyText = "";
      try {
        bodyText = await res.text();
      } catch {}
      const info = friendlyOllamaError(new Error(bodyText || `HTTP ${res.status}`), res.status, this.host);
      const wrapped = new Error(info.message);
      wrapped.code = info.code;
      wrapped.fix = info.fix;
      throw wrapped;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let lastStatus = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const obj = JSON.parse(trimmed);
          if (obj.error) {
            const info = friendlyOllamaError(new Error(obj.error), 500, this.host);
            const wrapped = new Error(info.message);
            wrapped.code = info.code;
            wrapped.fix = info.fix;
            throw wrapped;
          }
          lastStatus = String(obj.status || "");
          const total = Number(obj.total || 0);
          const completed = Number(obj.completed || 0);
          const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : null;
          onProgress?.({ status: lastStatus, total, completed, percent, digest: obj.digest || "" });
        }
      }
    } finally {
      reader.releaseLock();
    }
    return { ok: true, model, status: lastStatus || "success" };
  }

  async testConnection(model = "") {
    this._assertAllowedHost();
    const warning = isLocalHost(this.host)
      ? ""
      : `Warning: ${this.host} is not on this computer. Prompts may cross your network.`;
    const t0 = performance.now();
    try {
      const version = await this.getVersion().catch(() => "");
      const installed = await this.listInstalled();
      if (!model) {
        return {
          ok: true,
          version,
          model: "",
          modelCount: installed.length,
          ttftMs: Math.round((performance.now() - t0) * 10) / 10,
          warning,
        };
      }
      const res = await this.chatStream(
        model,
        [{ role: "user", content: "Reply with the single word OK." }],
        { options: { num_predict: 8, temperature: 0 } },
      );
      return {
        ok: true,
        version,
        model,
        modelCount: installed.length,
        ttftMs: res.ttftMs,
        totalMs: res.totalMs,
        reply: res.text.trim().slice(0, 60),
        warning,
      };
    } catch (err) {
      const info = err?.code && err?.fix ? err : friendlyOllamaError(err, err?.status || 0, this.host);
      return {
        ok: false,
        ttftMs: null,
        warning,
        error: info.message,
        errorCode: info.code,
        fix: info.fix,
      };
    }
  }

  async checkLibraryModel(modelName) {
    const base = String(modelName || "").split(":")[0].trim();
    if (!base) return false;
    try {
      const res = await this.fetch(`https://ollama.com/library/${encodeURIComponent(base)}`, {
        method: "HEAD",
        signal: AbortSignal.timeout(4000),
      });
      return res.ok;
    } catch {
      return null; // Unknown (offline) — caller keeps recommendation visible
    }
  }

  async checkStatus() {
    this._assertAllowedHost();
    try {
      const installed = await this.listInstalled();
      const loaded = await this.listLoaded();
      const version = await this.getVersion().catch(() => "");
      return { running: true, version, installed, loaded, host: this.host, isLocal: isLocalHost(this.host) };
    } catch (err) {
      const info = err?.code && err?.fix ? err : friendlyOllamaError(err, err?.status || 0, this.host);
      return {
        running: false,
        version: "",
        installed: [],
        loaded: [],
        host: this.host,
        isLocal: isLocalHost(this.host),
        error: info.message,
        errorCode: info.code,
        fix: info.fix,
      };
    }
  }

  async checkDetailedStatus({ detectInstall = detectInstalledOllama } = {}) {
    const isLocal = isLocalHost(this.host);
    const localWarning = isLocal
      ? ""
      : `Warning: ${this.host} is not local. Requests leave this computer.`;
    try {
      this._assertAllowedHost();
    } catch (err) {
      const info = friendlyOllamaError(err, 0, this.host);
      return {
        state: "installed_not_running",
        running: false,
        installedBinary: null,
        version: "",
        host: this.host,
        isLocal,
        warning: localWarning,
        models: [],
        loadedCount: 0,
        error: info.message,
        errorCode: info.code,
        nextStep: info.fix,
      };
    }

    const basic = await this.checkStatus();
    if (!basic.running) {
      const bin = isLocal ? detectInstall() : { installed: false, path: null };
      const state = isLocal && !bin.installed ? "not_installed" : "installed_not_running";
      return {
        state,
        running: false,
        installedBinary: bin.path,
        version: "",
        host: this.host,
        isLocal,
        warning: localWarning,
        models: [],
        loadedCount: 0,
        error: basic.error || "",
        errorCode: basic.errorCode || "not_running",
        nextStep:
          state === "not_installed"
            ? "Install Ollama from https://ollama.com/download, then click Refresh."
            : "Start the Ollama app or run `ollama serve`, then click Refresh.",
      };
    }

    const loadedNames = new Set(basic.loaded.map((l) => String(l.name || l.model || "")));
    const models = [];
    for (const item of basic.installed) {
      let info = { supportsVision: false, supportsTools: false, family: item.family || "" };
      try {
        const s = await this.show(item.name);
        info = { ...info, ...s };
      } catch {
        const n = item.name.toLowerCase();
        info.supportsVision = /vl|vision|llava|gemma3|minicpm|moondream/.test(n);
      }
      models.push({
        name: item.name,
        sizeBytes: item.sizeBytes,
        sizeGB: Math.round((item.sizeBytes / 1024 ** 3) * 100) / 100,
        family: info.family || item.family || "unknown",
        parameterSize: item.parameterSize || "",
        supportsVision: Boolean(info.supportsVision),
        supportsTools: Boolean(info.supportsTools),
        loaded: loadedNames.has(item.name),
      });
    }

    const state = models.length > 0 ? "running_with_models" : "running_no_models";
    return {
      state,
      running: true,
      installedBinary: isLocal ? detectInstall().path : null,
      version: basic.version,
      host: this.host,
      isLocal,
      warning: localWarning,
      models,
      loadedCount: models.filter((m) => m.loaded).length,
      error: "",
      errorCode: "",
      nextStep:
        state === "running_no_models"
          ? "Download one of the recommended models below to run MJ offline."
          : `${models.length} model(s) ready offline.`,
    };
  }
}

module.exports = {
  OllamaClient,
  isLocalHost,
  normalizeHost,
  friendlyOllamaError,
  detectInstalledOllama,
  DEFAULT_HOST,
};
