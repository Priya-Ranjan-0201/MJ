"use strict";

/**
 * Phase 13: External Witness Anchor Publisher (R7, R8, R10, R12)
 *
 * Publishes an MMR ledger root to an external witness (GitHub Gist) outside
 * the agent's local filesystem so tamper-evidence holds even against local
 * disk modification or tail truncation.
 *
 * Failure policy (strict):
 *   - If anchor publication fails, NEVER mark the consent as "anchored".
 *   - Queue locally with status "pending_anchor" so it can be retried.
 */

const fs = require("node:fs");
const path = require("node:path");

async function publishGistAnchor({
  root,
  ledgerSize,
  token = process.env.GITHUB_TOKEN || "",
  gistDescription = "MJ Consent Ledger External Anchor",
  fetchFn = globalThis.fetch,
  anchorsFile = path.resolve(".mj/ledger/anchors.jsonl"),
} = {}) {
  const createdAt = new Date().toISOString();
  const payload = {
    root,
    ledgerSize,
    witness: "github-gist",
    createdAt,
  };

  if (!token || typeof fetchFn !== "function") {
    const queued = { ...payload, status: "pending_anchor", reason: "missing_token_or_fetch" };
    if (anchorsFile) {
      fs.mkdirSync(path.dirname(anchorsFile), { recursive: true });
      fs.appendFileSync(anchorsFile, JSON.stringify(queued) + "\n", "utf8");
    }
    return { ok: false, status: "pending_anchor", anchor: queued };
  }

  try {
    const resp = await fetchFn("https://api.github.com/gists", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "user-agent": "mj-voice-agent-anchor",
      },
      body: JSON.stringify({
        description: gistDescription,
        public: false,
        files: {
          "mj-anchor.json": { content: JSON.stringify(payload, null, 2) },
        },
      }),
    });
    if (!resp || !resp.ok) {
      const queued = { ...payload, status: "pending_anchor", reason: `http_${resp?.status || 0}` };
      if (anchorsFile) {
        fs.mkdirSync(path.dirname(anchorsFile), { recursive: true });
        fs.appendFileSync(anchorsFile, JSON.stringify(queued) + "\n", "utf8");
      }
      return { ok: false, status: "pending_anchor", anchor: queued };
    }
    const data = await resp.json();
    const anchored = {
      ...payload,
      status: "anchored",
      gistId: data.id || null,
      gistUrl: data.html_url || null,
    };
    if (anchorsFile) {
      fs.mkdirSync(path.dirname(anchorsFile), { recursive: true });
      fs.appendFileSync(anchorsFile, JSON.stringify(anchored) + "\n", "utf8");
    }
    return { ok: true, status: "anchored", anchor: anchored };
  } catch (err) {
    const queued = { ...payload, status: "pending_anchor", reason: String(err?.message || err).slice(0, 120) };
    if (anchorsFile) {
      fs.mkdirSync(path.dirname(anchorsFile), { recursive: true });
      fs.appendFileSync(anchorsFile, JSON.stringify(queued) + "\n", "utf8");
    }
    return { ok: false, status: "pending_anchor", anchor: queued };
  }
}

module.exports = {
  publishGistAnchor,
};
