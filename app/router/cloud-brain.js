"use strict";

const DEFAULT_PROVIDERS = Object.freeze({
  nvidia: {
    id: "nvidia",
    label: "NVIDIA NIM",
    baseUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
    models: ["meta/llama-3.1-70b-instruct", "mistralai/mixtral-8x22b-instruct-v0.1"],
    costPer1kUsd: 0.0008,
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1/chat/completions",
    models: ["google/gemini-2.0-flash-001", "meta-llama/llama-3.1-70b-instruct"],
    costPer1kUsd: 0.0006,
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    models: ["gemini-2.0-flash", "gemini-1.5-flash"],
    costPer1kUsd: 0.0005,
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    baseUrl: "https://api.openai.com/v1/chat/completions",
    models: ["gpt-4o-mini", "gpt-4o"],
    costPer1kUsd: 0.0006,
  },
});

const SECRET_PATTERNS = [
  { name: "google_key", re: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { name: "openai_key", re: /\bsk-[0-9A-Za-z_-]{16,}\b/g },
  { name: "github_token", re: /\bgh[pousr]_[0-9A-Za-z]{20,}\b/g },
  { name: "bearer", re: /\bBearer\s+[0-9A-Za-z._-]{16,}\b/gi },
  { name: "password", re: /(password\s*[:=]\s*)(\S+)/gi, repl: "$1[REDACTED]" },
];

function defaultRedact(text) {
  let out = String(text ?? "");
  let count = 0;
  for (const p of SECRET_PATTERNS) {
    out = out.replace(p.re, (...args) => {
      count++;
      if (p.repl) return args[1] + "[REDACTED]";
      return `[REDACTED:${p.name}]`;
    });
  }
  return { text: out, count };
}

function swapIdentifiers(text, identifiers = {}) {
  let out = String(text ?? "");
  const map = [];
  let idx = 0;
  for (const [label, value] of Object.entries(identifiers || {})) {
    const clean = String(value || "").trim();
    if (!clean) continue;
    const token = `{{${String(label).toUpperCase()}_${idx++}}}`;
    const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    if (re.test(out)) {
      out = out.replace(re, token);
      map.push([token, clean]);
    }
  }
  return { text: out, map };
}

function restoreIdentifiers(text, map = []) {
  let out = String(text ?? "");
  for (const [token, original] of map) {
    out = out.split(token).join(original);
  }
  return out;
}

function isRemovedModelError(status, message = "") {
  const s = String(message || "").toLowerCase();
  if (status === 404 || status === 410) return true;
  return /model[_\s-]?(not[_\s-]?found|deprecated|decommissioned|removed|does not exist)/.test(s);
}

function adviseLocalVsCloud({ ramGb = 8, vramGb = 0, task = "general" } = {}) {
  const ram = Number(ramGb) || 0;
  const vram = Number(vramGb) || 0;
  if (vram >= 8 || ram >= 24) {
    return {
      recommended: "local",
      reason: `System (${ram} GB RAM, ${vram} GB VRAM) can comfortably run fast local models for ${task}.`,
    };
  }
  if (ram >= 12 || vram >= 4) {
    return {
      recommended: "hybrid",
      reason: `Use local fast path + small Ollama model for routine ${task}, and optional cloud fallback for heavy reasoning.`,
    };
  }
  return {
    recommended: "cloud_optional",
    reason: `Limited local memory (${ram} GB RAM, ${vram} GB VRAM): keep fast path local and enable an optional cloud key for complex ${task}.`,
  };
}

function createCloudBrain({
  fetchFn = globalThis.fetch,
  getApiKey = () => null,
  redactFn = defaultRedact,
  privacyMode = "ask-before-cloud",
  providerChain = ["nvidia", "openrouter", "gemini", "openai"],
  customModels = {},
  ollamaFn = null,
  rulesFn = null,
  dailyRequestCap = 100,
  dailyCostCapUsd = 1.0,
  timeoutMs = 10000,
  identifiers = {},
} = {}) {
  let mode = ["local-only", "ask-before-cloud", "cloud-allowed"].includes(privacyMode)
    ? privacyMode
    : "ask-before-cloud";
  let requestsToday = 0;
  let costTodayUsd = 0;
  const providers = {};
  for (const [id, cfg] of Object.entries(DEFAULT_PROVIDERS)) {
    providers[id] = {
      ...cfg,
      models: Array.isArray(customModels[id]) && customModels[id].length > 0
        ? [...customModels[id]]
        : [...cfg.models],
      removedModels: [],
    };
  }

  function setPrivacyMode(next) {
    if (["local-only", "ask-before-cloud", "cloud-allowed"].includes(next)) {
      mode = next;
    }
    return mode;
  }

  function setModels(providerId, modelList) {
    if (!providers[providerId] || !Array.isArray(modelList)) return false;
    providers[providerId].models = modelList.filter((m) => typeof m === "string" && m.trim());
    return true;
  }

  function getUsage() {
    return { requestsToday, costTodayUsd: Number(costTodayUsd.toFixed(6)), dailyRequestCap, dailyCostCapUsd, privacyMode: mode };
  }

  function resetDailyUsage() {
    requestsToday = 0;
    costTodayUsd = 0;
  }

  async function runFallbackChain(prompt, meta, errors) {
    if (typeof ollamaFn === "function") {
      try {
        const res = await ollamaFn(prompt, meta);
        if (res && String(res.text || "").trim()) {
          return { ok: true, provider: "ollama", model: res.model || "local", text: String(res.text), fallback: true, errors };
        }
      } catch (err) {
        errors.push({ provider: "ollama", error: String(err?.message || "ollama_failed") });
      }
    }
    if (typeof rulesFn === "function") {
      const res = await rulesFn(prompt, meta);
      return { ok: true, provider: "rules", model: "rules-only", text: String(res?.text || res || ""), fallback: true, errors };
    }
    return { ok: false, provider: "none", error: "all_providers_failed", errors };
  }

  async function complete({
    prompt = "",
    system = "",
    allowCloudVision = false,
    hasScreenshot = false,
    hasAudio = false,
    approvedForCloud = false,
    identifiers: callIdentifiers = {},
  } = {}) {
    const errors = [];
    // Never send screenshots/audio unless explicitly allowed.
    const stripMedia = !allowCloudVision && (hasScreenshot || hasAudio);
    const meta = { stripMedia, hasScreenshot: allowCloudVision && hasScreenshot, hasAudio: allowCloudVision && hasAudio };

    // Hard block all network in local-only mode.
    if (mode === "local-only") {
      return runFallbackChain(prompt, meta, [{ provider: "cloud", error: "blocked_by_local_only" }]);
    }
    if (mode === "ask-before-cloud" && !approvedForCloud) {
      return { ok: false, needsApproval: true, reason: "ask_before_cloud", provider: "cloud" };
    }
    if (requestsToday >= dailyRequestCap || costTodayUsd >= dailyCostCapUsd) {
      return runFallbackChain(prompt, meta, [{ provider: "cloud", error: "daily_cap_exceeded" }]);
    }

    const r = redactFn(prompt);
    const redactedText = typeof r === "string" ? r : String(r?.text ?? prompt);
    const redactionCount = typeof r === "object" && r ? Number(r.count || 0) : 0;
    const swapped = swapIdentifiers(redactedText, { ...identifiers, ...callIdentifiers });

    const messages = [];
    if (system) messages.push({ role: "system", content: String(system) });
    messages.push({ role: "user", content: swapped.text });

    for (const providerId of providerChain) {
      const cfg = providers[providerId];
      if (!cfg || cfg.models.length === 0) continue;
      const apiKey = await getApiKey(providerId);
      if (!apiKey) {
        errors.push({ provider: providerId, error: "missing_key" });
        continue;
      }
      const model = cfg.models[0];
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const resp = await fetchFn(cfg.baseUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({ model, messages }),
          signal: ac.signal,
        });
        clearTimeout(timer);
        if (!resp || !resp.ok) {
          const status = resp ? resp.status : 0;
          let errText = "";
          try { errText = await resp.text(); } catch {}
          if (isRemovedModelError(status, errText)) {
            if (!cfg.removedModels.includes(model)) cfg.removedModels.push(model);
            errors.push({ provider: providerId, model, status, error: "model_removed" });
          } else {
            errors.push({ provider: providerId, model, status, error: status === 429 ? "rate_limited" : `http_${status}` });
          }
          continue;
        }
        const json = await resp.json();
        const rawText = json?.choices?.[0]?.message?.content;
        if (!rawText || !String(rawText).trim()) {
          errors.push({ provider: providerId, model, error: "empty_reply" });
          continue;
        }
        const tokens = Number(json?.usage?.total_tokens || Math.ceil((swapped.text.length + String(rawText).length) / 4));
        const estCost = (tokens / 1000) * cfg.costPer1kUsd;
        requestsToday++;
        costTodayUsd += estCost;
        return {
          ok: true,
          provider: providerId,
          model,
          text: restoreIdentifiers(String(rawText), swapped.map),
          redactionCount,
          stripMedia,
          fallback: false,
          errors,
        };
      } catch (err) {
        clearTimeout(timer);
        errors.push({
          provider: providerId,
          model,
          error: err?.name === "AbortError" ? "timeout" : String(err?.message || "fetch_error"),
        });
      }
    }

    return runFallbackChain(prompt, meta, errors);
  }

  return {
    complete,
    setPrivacyMode,
    setModels,
    getUsage,
    resetDailyUsage,
    getProviders: () => JSON.parse(JSON.stringify(providers)),
    adviseLocalVsCloud,
  };
}

module.exports = {
  DEFAULT_PROVIDERS,
  defaultRedact,
  swapIdentifiers,
  restoreIdentifiers,
  isRemovedModelError,
  adviseLocalVsCloud,
  createCloudBrain,
};
