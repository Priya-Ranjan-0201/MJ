"use strict";

/**
 * Local file indexer/searcher + pluggable web search interface with
 * network-permission guard for local-only mode and ambiguity clarification.
 */

const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  ".venv",
  "__pycache__",
]);

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".json",
  ".js",
  ".cjs",
  ".mjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".py",
  ".css",
  ".html",
  ".htm",
  ".xml",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".csv",
  ".log",
  ".ps1",
  ".sh",
  ".sql",
]);

function tokenize(text) {
  return String(text ?? "")
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/)
    .filter((t) => t.length >= 2);
}

function isSafeWebUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Build an in-memory lightweight index of files under rootDirs.
 */
function indexLocalFiles(rootDirs, options = {}) {
  const roots = Array.isArray(rootDirs) ? rootDirs : [rootDirs];
  const maxFiles = options.maxFiles ?? 5000;
  const maxDepth = options.maxDepth ?? 6;
  const maxContentBytes = options.maxContentBytes ?? 128 * 1024;
  const maxSnippetChars = options.maxSnippetChars ?? 4000;
  const skipDirs = options.skipDirs || DEFAULT_SKIP_DIRS;
  const entries = [];

  const walk = (dir, depth) => {
    if (depth > maxDepth || entries.length >= maxFiles) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (entries.length >= maxFiles) break;
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        if (!skipDirs.has(item.name)) walk(fullPath, depth + 1);
        continue;
      }
      if (!item.isFile()) continue;
      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }
      const ext = path.extname(item.name).toLowerCase();
      let content = "";
      if (TEXT_EXTENSIONS.has(ext) && stat.size <= maxContentBytes) {
        try {
          content = fs.readFileSync(fullPath, "utf8").slice(0, maxSnippetChars);
        } catch {
          content = "";
        }
      }
      entries.push({
        name: item.name,
        basename: path.basename(item.name, ext).toLowerCase(),
        ext,
        path: fullPath,
        dir,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        content,
        contentLower: content.toLowerCase(),
      });
    }
  };

  for (const root of roots) {
    if (root && typeof root === "string") walk(path.resolve(root), 0);
  }

  return {
    indexedAt: Date.now(),
    roots: roots.map((r) => path.resolve(String(r))),
    count: entries.length,
    entries,
  };
}

function makeSnippet(content, queryLower) {
  if (!content) return "";
  const idx = content.toLowerCase().indexOf(queryLower);
  if (idx < 0) return content.slice(0, 120).replace(/\s+/g, " ").trim();
  const start = Math.max(0, idx - 40);
  const end = Math.min(content.length, idx + queryLower.length + 80);
  return content.slice(start, end).replace(/\s+/g, " ").trim();
}

/**
 * Search a local index created by indexLocalFiles() with optional date/type filters.
 */
function searchLocalIndex(index, query, filters = {}) {
  const entries = Array.isArray(index?.entries) ? index.entries : [];
  const qLower = String(query ?? "").toLowerCase().trim();
  const tokens = tokenize(qLower);
  const limit = filters.limit ?? 20;
  const exts = Array.isArray(filters.extensions || filters.types)
    ? new Set(
        (filters.extensions || filters.types).map((e) =>
          String(e).toLowerCase().startsWith(".")
            ? String(e).toLowerCase()
            : `.${String(e).toLowerCase()}`,
        ),
      )
    : null;
  const afterMs = filters.modifiedAfter
    ? new Date(filters.modifiedAfter).getTime()
    : null;
  const beforeMs = filters.modifiedBefore
    ? new Date(filters.modifiedBefore).getTime()
    : null;
  const now = Date.now();
  const results = [];

  for (const entry of entries) {
    if (exts && !exts.has(entry.ext)) continue;
    if (afterMs && entry.mtimeMs < afterMs) continue;
    if (beforeMs && entry.mtimeMs > beforeMs) continue;
    if (filters.minSize !== undefined && entry.size < filters.minSize) continue;
    if (filters.maxSize !== undefined && entry.size > filters.maxSize) continue;
    if (
      filters.pathPrefix &&
      !entry.path.toLowerCase().startsWith(String(filters.pathPrefix).toLowerCase())
    ) {
      continue;
    }

    let score = 0;
    const nameLower = entry.name.toLowerCase();
    const pathLower = entry.path.toLowerCase();

    if (qLower) {
      if (nameLower === qLower || entry.basename === qLower) score += 100;
      else if (nameLower.includes(qLower)) score += 60;
      if (entry.contentLower.includes(qLower)) score += 35;
      for (const tok of tokens) {
        if (nameLower.includes(tok)) score += 18;
        if (pathLower.includes(tok)) score += 6;
        if (entry.contentLower.includes(tok)) score += 8;
      }
      if (score === 0) continue;
    } else {
      score = 1;
    }

    // Gentle recency tie-breaker (up to +5 pts for files modified within 30 days).
    const ageDays = Math.max(0, (now - entry.mtimeMs) / 86_400_000);
    if (ageDays < 30) score += (1 - ageDays / 30) * 5;

    results.push({
      source: "local",
      title: entry.name,
      path: entry.path,
      ext: entry.ext,
      size: entry.size,
      modifiedAt: new Date(entry.mtimeMs).toISOString(),
      snippet: makeSnippet(entry.content, tokens[0] || qLower),
      score: Number(score.toFixed(2)),
    });
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

function parseDuckDuckGoHtml(html, limit = 10) {
  const results = [];
  const re =
    /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = re.exec(String(html || ""))) !== null && results.length < limit) {
    const rawUrl = match[1].replace(/&amp;/g, "&");
    const title = match[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (isSafeWebUrl(rawUrl) && title) {
      results.push({ source: "web", provider: "duckduckgo", title, url: rawUrl, snippet: "" });
    }
  }
  return results;
}

/**
 * Create a pluggable web search adapter guarded by local-only network permissions.
 */
function createWebSearchAdapter(options = {}) {
  const provider = String(options.provider || "brave").toLowerCase();
  const fetchFn = options.fetchFn || (typeof fetch === "function" ? fetch : null);
  const apiKey = options.apiKey || "";
  const baseUrl = options.baseUrl || "";
  const localOnly = options.localOnly === true;
  const allowNetwork = options.allowNetwork !== false && !localOnly;

  async function search(query, opts = {}) {
    if (!allowNetwork || opts.localOnly === true || opts.allowNetwork === false) {
      return {
        blocked: true,
        provider,
        reason: "local_only_mode",
        message: "Web search is disabled in local-only mode. Allow network access to search online.",
        results: [],
      };
    }
    const q = String(query ?? "").trim();
    if (!q) return { blocked: false, provider, results: [] };
    if (!fetchFn) {
      return {
        blocked: true,
        provider,
        reason: "no_fetch_adapter",
        message: "No network fetch adapter is configured.",
        results: [],
      };
    }

    const limit = opts.limit ?? 10;
    let res;
    if (provider === "brave") {
      if (!apiKey) {
        return { blocked: true, provider, reason: "missing_api_key", results: [] };
      }
      const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${limit}`;
      res = await fetchFn(url, {
        headers: { "X-Subscription-Token": apiKey, Accept: "application/json" },
      });
      const data = await res.json();
      const items = (data?.web?.results || [])
        .filter((r) => isSafeWebUrl(r.url))
        .map((r, i) => ({
          source: "web",
          provider: "brave",
          title: r.title || "",
          url: r.url,
          snippet: r.description || "",
          score: 50 - i,
        }));
      return { blocked: false, provider, results: items };
    }

    if (provider === "tavily") {
      if (!apiKey) {
        return { blocked: true, provider, reason: "missing_api_key", results: [] };
      }
      res = await fetchFn("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: apiKey, query: q, max_results: limit }),
      });
      const data = await res.json();
      const items = (data?.results || [])
        .filter((r) => isSafeWebUrl(r.url))
        .map((r, i) => ({
          source: "web",
          provider: "tavily",
          title: r.title || "",
          url: r.url,
          snippet: r.content || "",
          score: typeof r.score === "number" ? r.score * 50 : 50 - i,
        }));
      return { blocked: false, provider, results: items };
    }

    if (provider === "searxng") {
      const host = baseUrl || "http://localhost:8080";
      const url = `${host.replace(/\/$/, "")}/search?q=${encodeURIComponent(q)}&format=json`;
      res = await fetchFn(url, { headers: { Accept: "application/json" } });
      const data = await res.json();
      const items = (data?.results || [])
        .slice(0, limit)
        .filter((r) => isSafeWebUrl(r.url))
        .map((r, i) => ({
          source: "web",
          provider: "searxng",
          title: r.title || "",
          url: r.url,
          snippet: r.content || "",
          score: 50 - i,
        }));
      return { blocked: false, provider, results: items };
    }

    if (provider === "duckduckgo") {
      const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
      res = await fetchFn(url, { headers: { Accept: "text/html" } });
      const html = await res.text();
      return {
        blocked: false,
        provider,
        results: parseDuckDuckGoHtml(html, limit).map((r, i) => ({
          ...r,
          score: 45 - i,
        })),
      };
    }

    return {
      blocked: true,
      provider,
      reason: "unsupported_provider",
      message: `Unsupported search provider: ${provider}`,
      results: [],
    };
  }

  return { provider, isNetworkAllowed: () => allowNetwork, search };
}

/**
 * Return a single plain-language clarifying question when search results are ambiguous.
 */
function buildClarifyingQuestion(results, query) {
  if (!Array.isArray(results) || results.length < 2) return null;
  const top = results[0];
  const second = results[1];
  if (Math.abs((top.score || 0) - (second.score || 0)) > 15) return null;

  if (top.source === "local" && second.source === "local") {
    if (top.ext && second.ext && top.ext !== second.ext) {
      return `I found multiple matches for "${query}". Did you mean the ${top.ext} file or the ${second.ext} file?`;
    }
    const dirA = path.basename(path.dirname(top.path || ""));
    const dirB = path.basename(path.dirname(second.path || ""));
    if (dirA && dirB && dirA !== dirB) {
      return `I found "${top.title}" in both ${dirA} and ${dirB}. Which folder should I open?`;
    }
  }
  if (top.source !== second.source) {
    return `Should I open the local file "${top.title}" or search the web for "${query}"?`;
  }
  return `I found ${results.length} close matches for "${query}". Did you mean "${top.title}" or "${second.title}"?`;
}

module.exports = {
  TEXT_EXTENSIONS,
  isSafeWebUrl,
  indexLocalFiles,
  searchLocalIndex,
  parseDuckDuckGoHtml,
  createWebSearchAdapter,
  buildClarifyingQuestion,
};
