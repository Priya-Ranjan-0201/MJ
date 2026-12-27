"use strict";

/**
 * Electron <-> Python v3.0 Security Bridge.
 *
 * Enforces:
 * - Strict loopback-only (127.0.0.1 / localhost / ::1) HTTP endpoints (no creds).
 * - Safe process spawning with `shell: false` and validated argument arrays.
 * - Routing privileged actions through Python `mj.safety.permission_gate`
 *   (TIER_0 safe / TIER_1 reversible + UndoLog / TIER_2 hard stop requiring
 *   exact boolean `true`).
 * - Kill-switch abort across active Python subprocesses.
 */

const path = require("node:path");
const { spawn } = require("node:child_process");

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const SHELL_META_RE = /[;&|`<>]|\$\(|[\r\n\0]/;
const MODULE_NAME_RE = /^mj(\.[a-zA-Z0-9_]+)+$/;
const CONFIRM_CARD_COLOR = "#F59E0B";

/**
 * Validate that a URL is strictly an HTTP loopback URL with no credentials or control chars.
 * @param {string} rawUrl
 * @returns {{ ok: boolean, url?: string, error?: string }}
 */
function validateLoopbackUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, error: "empty_url" };
  }
  if (/[\r\n\0]/.test(rawUrl)) {
    return { ok: false, error: "control_char_rejected" };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "invalid_url" };
  }
  if (parsed.protocol !== "http:") {
    return { ok: false, error: "non_http_scheme_rejected" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "embedded_credentials_rejected" };
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname)) {
    return { ok: false, error: "non_loopback_host_rejected" };
  }
  return { ok: true, url: parsed.origin };
}

/**
 * Validate an explicit argument array so no shell metacharacters or control chars enter spawn().
 * @param {unknown} args
 * @returns {{ ok: boolean, args?: string[], error?: string }}
 */
function validateArgArray(args) {
  if (!Array.isArray(args)) {
    return { ok: false, error: "args_must_be_array" };
  }
  const clean = [];
  for (const item of args) {
    if (typeof item !== "string") {
      return { ok: false, error: "arg_must_be_string" };
    }
    if (SHELL_META_RE.test(item)) {
      return { ok: false, error: "shell_metachar_rejected" };
    }
    clean.push(item);
  }
  return { ok: true, args: clean };
}

/**
 * Validate a Python module name under the `mj.*` namespace.
 * @param {string} moduleName
 * @returns {{ ok: boolean, error?: string }}
 */
function validateModuleName(moduleName) {
  if (typeof moduleName !== "string" || !MODULE_NAME_RE.test(moduleName)) {
    return { ok: false, error: "invalid_module_name" };
  }
  return { ok: true };
}

function createPythonSecurityBridge(options = {}) {
  const pythonBin = options.pythonBin || process.env.MJ_PYTHON || "python";
  const repoRoot = options.repoRoot || path.resolve(__dirname, "..", "..");
  const srcDir = path.join(repoRoot, "src");
  const spawnFn = options.spawnFn || spawn;
  const activeChildren = new Set();
  const pendingConfirmations = new Map();

  function buildPythonEnv(extraEnv = {}) {
    const existingPath = process.env.PYTHONPATH || "";
    const sep = path.delimiter;
    const pythonPath = existingPath ? `${srcDir}${sep}${existingPath}` : srcDir;
    return { ...process.env, ...extraEnv, PYTHONPATH: pythonPath };
  }

  /**
   * Spawn a Python module with `shell: false` and explicit validated args.
   */
  function spawnPythonModule(moduleName, args = [], spawnOpts = {}) {
    const modCheck = validateModuleName(moduleName);
    if (!modCheck.ok) {
      throw new Error(`Python bridge rejected module: ${modCheck.error}`);
    }
    const argCheck = validateArgArray(args);
    if (!argCheck.ok) {
      throw new Error(`Python bridge rejected arguments: ${argCheck.error}`);
    }
    const child = spawnFn(pythonBin, ["-m", moduleName, ...argCheck.args], {
      shell: false,
      windowsHide: true,
      cwd: repoRoot,
      env: buildPythonEnv(spawnOpts.env),
      stdio: spawnOpts.stdio || ["pipe", "pipe", "pipe"],
    });
    if (child && typeof child.once === "function") {
      activeChildren.add(child);
      child.once("exit", () => activeChildren.delete(child));
      child.once("error", () => activeChildren.delete(child));
    }
    return child;
  }

  /**
   * Evaluate a proposed action through Python `mj.safety.permission_gate`.
   * TIER_2 actions strictly require `confirmed === true` (exact boolean).
   */
  async function evaluatePermissionGate(request = {}) {
    const tool = typeof request.tool === "string" ? request.tool.trim() : "";
    const tier = Number.isInteger(request.tier) ? request.tier : 2;
    const confirmed = request.confirmed === true;
    const timeoutMs = Number.isFinite(request.timeoutMs) ? Math.min(Math.max(request.timeoutMs, 1000), 15000) : 5000;

    if (!tool || SHELL_META_RE.test(tool)) {
      return { ok: false, error: "invalid_tool_name" };
    }
    if (tier < 0 || tier > 2) {
      return { ok: false, error: "invalid_tier" };
    }

    const args = {
      tool,
      tier,
      confirmed,
      summary: typeof request.summary === "string" ? request.summary.slice(0, 240) : tool,
    };

    if (tier === 2 && !confirmed) {
      const token = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const card = {
        token,
        state: "AWAITING_CONFIRMATION",
        accent: CONFIRM_CARD_COLOR,
        title: "Confirm Destructive Action",
        summary: args.summary,
        tool,
        tier: 2,
        requiresBooleanTrue: true,
      };
      pendingConfirmations.set(token, card);
      return { ok: false, ...card };
    }

    const pyScript = [
      "import json, sys",
      "from mj.safety.permission_gate import PermissionGate, ActionTier",
      "from mj.safety.schemas import ToolCall",
      "payload = json.load(sys.stdin)",
      "tier_enum = ActionTier(int(payload['tier']))",
      "gate = PermissionGate()",
      "call = ToolCall(tool_name=payload['tool'], arguments={'summary': payload.get('summary', '')}, tier=tier_enum, requires_confirmation=(tier_enum == ActionTier.TIER_2))",
      "def _noop(c): return {'executed': True, 'tool': c.tool_name}",
      "def _confirm(c): return payload.get('confirmed') is True",
      "res = gate.execute(call, _noop, confirm_fn=_confirm)",
      "print(json.dumps({'ok': True, 'decision': 'allowed', 'tier': int(tier_enum), 'result': res}))",
    ].join("\n");

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let settled = false;
      const child = spawnFn(pythonBin, ["-c", pyScript], {
        shell: false,
        windowsHide: true,
        cwd: repoRoot,
        env: buildPythonEnv(),
        stdio: ["pipe", "pipe", "pipe"],
      });
      activeChildren.add(child);
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          child.kill();
        } catch {
          // ignore kill error
        }
        activeChildren.delete(child);
        resolve({ ok: false, error: "permission_gate_timeout" });
      }, timeoutMs);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });
      child.once("error", (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeChildren.delete(child);
        resolve({ ok: false, error: "python_spawn_failed", detail: String(err.message || err) });
      });
      child.once("close", (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        activeChildren.delete(child);
        if (code !== 0) {
          resolve({ ok: false, error: "permission_gate_denied", code, detail: stderr.trim().slice(0, 300) });
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(parsed);
        } catch {
          resolve({ ok: false, error: "invalid_gate_response" });
        }
      });

      child.stdin.write(JSON.stringify(args));
      child.stdin.end();
    });
  }

  function confirmPendingAction(token, confirmed) {
    if (typeof token !== "string" || !pendingConfirmations.has(token)) {
      return { ok: false, error: "unknown_confirmation_token" };
    }
    const card = pendingConfirmations.get(token);
    if (confirmed !== true) {
      pendingConfirmations.delete(token);
      return { ok: false, state: "CANCELLED", error: "explicit_boolean_true_required", token };
    }
    pendingConfirmations.delete(token);
    return { ok: true, state: "CONFIRMED", token, tool: card.tool, tier: card.tier };
  }

  function cancelPendingAction(token) {
    if (typeof token === "string") {
      pendingConfirmations.delete(token);
    }
    return { ok: true, state: "CANCELLED" };
  }

  function triggerKillSwitch() {
    let killed = 0;
    for (const child of activeChildren) {
      try {
        child.kill();
        killed += 1;
      } catch {
        // continue aborting remaining children
      }
    }
    activeChildren.clear();
    const cancelledConfirmations = pendingConfirmations.size;
    pendingConfirmations.clear();
    return {
      ok: true,
      aborted: true,
      killedProcesses: killed,
      cancelledConfirmations,
    };
  }

  return {
    CONFIRM_CARD_COLOR,
    validateLoopbackUrl,
    validateArgArray,
    validateModuleName,
    spawnPythonModule,
    evaluatePermissionGate,
    confirmPendingAction,
    cancelPendingAction,
    triggerKillSwitch,
  };
}

module.exports = {
  CONFIRM_CARD_COLOR,
  LOOPBACK_HOSTS,
  validateLoopbackUrl,
  validateArgArray,
  validateModuleName,
  createPythonSecurityBridge,
};
