"use strict";

/**
 * Schema-validated tool registry, PowerShell/CMD runner adapter, safe file ops
 * (Recycle Bin by default), system/window/browser ops, routines/macros,
 * visible multi-step plan runner, and dry-run explainer.
 */

const { spawn } = require("node:child_process");
const path = require("node:path");

const DANGEROUS_COMMAND_RE =
  /(?:rm\s+-[a-z]*(?:rf|fr)\b|\bformat(?:\.com|\.exe)?\s+[a-z]:|\bdiskpart\b|\bbcdedit\b|\bvssadmin\s+delete\b|powershell(?:\.exe)?\s+(?:-\w+\s+)*-e(?:nc(?:odedcommand)?)?\s|\breg\s+delete\b|\bremove-item\b[^\r\n]*-recurse[^\r\n]*-force)/i;

const IRREVERSIBLE_TOOLS = new Set([
  "fs.delete_permanent",
  "system.shutdown",
  "system.restart",
  "system.winget_uninstall",
  "shell.run",
]);

function hasPathTraversal(value) {
  const s = String(value ?? "");
  return /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(s) || s.includes("\0");
}

function validateAgainstSchema(args = {}, schema = {}) {
  const errors = [];
  const props = schema.properties || {};
  const required = Array.isArray(schema.required) ? schema.required : [];

  for (const key of required) {
    if (args[key] === undefined || args[key] === null || args[key] === "") {
      errors.push(`Missing required parameter "${key}"`);
    }
  }

  for (const [key, value] of Object.entries(args)) {
    const def = props[key];
    if (!def) {
      if (schema.additionalProperties === false) {
        errors.push(`Unknown parameter "${key}"`);
      }
      continue;
    }
    if (value === undefined || value === null) continue;
    if (def.type === "array") {
      if (!Array.isArray(value)) errors.push(`Parameter "${key}" must be an array`);
    } else if (def.type && typeof value !== def.type) {
      errors.push(`Parameter "${key}" must be of type ${def.type}`);
    }
    if (Array.isArray(def.enum) && !def.enum.includes(value)) {
      errors.push(`Parameter "${key}" must be one of: ${def.enum.join(", ")}`);
    }
    if (typeof value === "number") {
      if (def.minimum !== undefined && value < def.minimum) {
        errors.push(`Parameter "${key}" must be >= ${def.minimum}`);
      }
      if (def.maximum !== undefined && value > def.maximum) {
        errors.push(`Parameter "${key}" must be <= ${def.maximum}`);
      }
    }
    if (def.safePath && typeof value === "string" && hasPathTraversal(value)) {
      errors.push(`Parameter "${key}" contains disallowed path traversal`);
    }
  }

  return { valid: errors.length === 0, errors };
}

function summarizeOutput(stdout, stderr, maxChars = 400) {
  const outLines = String(stdout || "").trim().split(/\r?\n/).filter(Boolean);
  const errLines = String(stderr || "").trim().split(/\r?\n/).filter(Boolean);
  const combined = outLines.join("\n").slice(0, maxChars);
  return {
    stdoutLines: outLines.length,
    stderrLines: errLines.length,
    preview: combined,
    errorPreview: errLines.join("\n").slice(0, Math.floor(maxChars / 2)),
  };
}

/**
 * Create a PowerShell / CMD runner adapter using shell: false with streamed output summary.
 */
function createShellRunner(options = {}) {
  const spawnFn = options.spawnFn || spawn;
  const defaultTimeoutMs = options.timeoutMs ?? 15_000;

  async function run({ shell = "powershell", command, args = [], timeoutMs = defaultTimeoutMs, onChunk }) {
    const cmd = String(command ?? "").trim();
    if (!cmd) throw new Error("Command cannot be empty.");
    if (DANGEROUS_COMMAND_RE.test(cmd)) {
      return {
        blocked: true,
        exitCode: -1,
        reason: "Command blocked by deterministic shell safety pattern.",
        stdout: "",
        stderr: "",
        summary: summarizeOutput("", "Blocked by safety pattern."),
      };
    }

    const exe =
      shell === "cmd"
        ? "cmd.exe"
        : shell === "powershell"
          ? "powershell.exe"
          : String(shell);
    const argv =
      shell === "cmd"
        ? ["/d", "/s", "/c", cmd, ...args]
        : shell === "powershell"
          ? ["-NoProfile", "-NonInteractive", "-Command", cmd, ...args]
          : [cmd, ...args];

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      const child = spawnFn(exe, argv, { shell: false, windowsHide: true });

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill("SIGTERM");
        } catch {
          // Process may already have exited.
        }
      }, timeoutMs);

      child.stdout?.on("data", (chunk) => {
        const text = String(chunk);
        stdout += text;
        if (typeof onChunk === "function") onChunk({ stream: "stdout", text });
      });
      child.stderr?.on("data", (chunk) => {
        const text = String(chunk);
        stderr += text;
        if (typeof onChunk === "function") onChunk({ stream: "stderr", text });
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        resolve({
          blocked: false,
          exitCode: -1,
          timedOut,
          stdout,
          stderr: err.message,
          summary: summarizeOutput(stdout, err.message),
        });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          blocked: false,
          exitCode: code ?? -1,
          timedOut,
          stdout,
          stderr,
          summary: summarizeOutput(stdout, stderr),
        });
      });
    });
  }

  return { run };
}

/**
 * Create the schema-validated tool registry with built-in safe file, system,
 * window, browser, and routine tools.
 */
function createToolRegistry(adapters = {}) {
  const tools = new Map();
  const routines = new Map();

  function register(def) {
    if (!def || !def.name || typeof def.handler !== "function") {
      throw new Error("Tool definition requires name and handler.");
    }
    tools.set(def.name, {
      name: def.name,
      description: def.description || "",
      category: def.category || "general",
      reversible: def.reversible !== false && !IRREVERSIBLE_TOOLS.has(def.name),
      irreversible: Boolean(def.irreversible || IRREVERSIBLE_TOOLS.has(def.name)),
      inputSchema: def.inputSchema || { type: "object", properties: {} },
      handler: def.handler,
    });
  }

  function get(name) {
    return tools.get(name) || null;
  }

  function list() {
    return [...tools.values()].map(({ handler: _handler, ...meta }) => meta);
  }

  async function invoke(name, args = {}, context = {}) {
    const tool = tools.get(name);
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    const check = validateAgainstSchema(args, tool.inputSchema);
    if (!check.valid) {
      const err = new Error(`Invalid arguments for "${name}": ${check.errors.join("; ")}`);
      err.validationErrors = check.errors;
      throw err;
    }
    return tool.handler(args, context);
  }

  // --- Safe file ops (defaulting deletes to Recycle Bin) ---
  const fileAdapter = adapters.files || {};
  register({
    name: "fs.delete",
    description: "Move a file or folder to the Recycle Bin (safe default delete).",
    category: "files",
    reversible: true,
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: {
        path: { type: "string", safePath: true, description: "Target path to recycle." },
      },
      additionalProperties: false,
    },
    handler: async ({ path: targetPath }) => {
      if (typeof fileAdapter.moveToRecycleBin === "function") {
        await fileAdapter.moveToRecycleBin(path.resolve(targetPath));
      }
      return { recycled: true, permanent: false, path: targetPath };
    },
  });

  register({
    name: "fs.move",
    description: "Move or rename a file safely.",
    category: "files",
    reversible: true,
    inputSchema: {
      type: "object",
      required: ["from", "to"],
      properties: {
        from: { type: "string", safePath: true },
        to: { type: "string", safePath: true },
      },
      additionalProperties: false,
    },
    handler: async ({ from, to }) => {
      if (typeof fileAdapter.move === "function") {
        await fileAdapter.move(from, to);
      }
      return { moved: true, from, to, undo: { action: "fs.move", args: { from: to, to: from } } };
    },
  });

  register({
    name: "fs.copy",
    description: "Copy a file to a destination path.",
    category: "files",
    reversible: true,
    inputSchema: {
      type: "object",
      required: ["from", "to"],
      properties: {
        from: { type: "string", safePath: true },
        to: { type: "string", safePath: true },
      },
      additionalProperties: false,
    },
    handler: async ({ from, to }) => {
      if (typeof fileAdapter.copy === "function") {
        await fileAdapter.copy(from, to);
      }
      return { copied: true, from, to };
    },
  });

  // --- Shell runner ---
  const shellRunner = adapters.shell || createShellRunner();
  register({
    name: "shell.run",
    description: "Execute a PowerShell or CMD command safely with streamed summary.",
    category: "system",
    irreversible: true,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        shell: { type: "string", enum: ["powershell", "cmd"] },
        command: { type: "string" },
        timeoutMs: { type: "number", minimum: 100, maximum: 120_000 },
      },
      additionalProperties: false,
    },
    handler: async (args) => shellRunner.run(args),
  });

  // --- System controls ---
  const sys = adapters.system || {};
  const systemSpecs = [
    ["system.volume", "Set or adjust system volume (0-100).", true, {
      level: { type: "number", minimum: 0, maximum: 100 },
      mute: { type: "boolean" },
    }, []],
    ["system.brightness", "Set screen brightness (0-100).", true, {
      level: { type: "number", minimum: 0, maximum: 100 },
    }, ["level"]],
    ["system.wifi", "Toggle Wi-Fi on or off.", true, {
      enabled: { type: "boolean" },
    }, ["enabled"]],
    ["system.bluetooth", "Toggle Bluetooth on or off.", true, {
      enabled: { type: "boolean" },
    }, ["enabled"]],
    ["system.battery", "Read battery percentage and charging status.", true, {}, []],
    ["system.lock", "Lock the workstation.", true, {}, []],
    ["system.sleep", "Put the computer to sleep.", true, {}, []],
    ["system.shutdown", "Shut down the computer (requires spoken confirm).", false, {
      delaySeconds: { type: "number", minimum: 0, maximum: 3600 },
    }, []],
    ["system.restart", "Restart the computer (requires spoken confirm).", false, {
      delaySeconds: { type: "number", minimum: 0, maximum: 3600 },
    }, []],
    ["system.processes", "List running processes.", true, {
      filter: { type: "string" },
    }, []],
    ["system.winget", "Search or install packages via winget.", false, {
      action: { type: "string", enum: ["search", "list", "install", "upgrade"] },
      packageId: { type: "string" },
    }, ["action"]],
  ];

  for (const [name, description, reversible, properties, required] of systemSpecs) {
    register({
      name,
      description,
      category: "system",
      reversible,
      irreversible: !reversible,
      inputSchema: { type: "object", required, properties, additionalProperties: false },
      handler: async (args) => {
        if (typeof sys[name] === "function") return sys[name](args);
        return { simulated: true, tool: name, args };
      },
    });
  }

  // --- Window & browser ops ---
  const win = adapters.window || {};
  register({
    name: "window.manage",
    description: "Focus, minimize, maximize, snap, or close a window.",
    category: "window",
    reversible: true,
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: {
          type: "string",
          enum: ["focus", "minimize", "maximize", "restore", "snap_left", "snap_right", "close"],
        },
        title: { type: "string" },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      if (typeof win.manage === "function") return win.manage(args);
      return { simulated: true, tool: "window.manage", args };
    },
  });

  register({
    name: "browser.open",
    description: "Open a safe http/https URL in the browser.",
    category: "browser",
    reversible: true,
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: { type: "string" },
        newTab: { type: "boolean" },
      },
      additionalProperties: false,
    },
    handler: async ({ url, newTab = true }) => {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error(`Blocked URL protocol: ${parsed.protocol}`);
      }
      if (typeof win.openUrl === "function") return win.openUrl(url, { newTab });
      return { simulated: true, tool: "browser.open", url, newTab };
    },
  });

  // --- Routines / macros ---
  function saveRoutine(name, steps) {
    if (!name || !Array.isArray(steps) || steps.length === 0) {
      throw new Error("Routine requires a name and non-empty steps array.");
    }
    routines.set(name, { name, steps: steps.map((s) => ({ ...s })), createdAt: Date.now() });
    return routines.get(name);
  }

  function listRoutines() {
    return [...routines.values()];
  }

  function getRoutine(name) {
    return routines.get(name) || null;
  }

  return {
    register,
    get,
    list,
    invoke,
    saveRoutine,
    listRoutines,
    getRoutine,
  };
}

/**
 * Explain what MJ would do for a list of planned steps WITHOUT executing anything.
 */
function explainDryRun(steps = [], registry = null) {
  const plan = Array.isArray(steps) ? steps : [steps];
  const lines = [];
  const items = plan.map((step, index) => {
    const tool = registry ? registry.get(step.tool) : null;
    const irreversible = Boolean(
      tool?.irreversible || IRREVERSIBLE_TOOLS.has(step.tool),
    );
    const desc =
      step.description || tool?.description || `Run ${step.tool || step.action}`;
    const line = `${index + 1}. ${desc}${irreversible ? " (would ask for \"yes, confirm\")" : ""}`;
    lines.push(line);
    return {
      step: index + 1,
      tool: step.tool || step.action || "unknown",
      args: step.args || {},
      description: desc,
      wouldExecute: false,
      requiresConfirmation: irreversible,
    };
  });

  return {
    dryRun: true,
    executed: false,
    stepCount: items.length,
    items,
    summary:
      items.length === 0
        ? "Nothing to do for that request."
        : `If you asked me to do that, here is what I would do (nothing has been run):\n${lines.join("\n")}`,
  };
}

/**
 * Execute a visible multi-step plan with optional safety review and progress updates.
 */
async function runPlan(steps = [], options = {}) {
  const { registry, safetyReviewer, onStepUpdate, signal } = options;
  const results = [];

  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) {
      return { completed: false, aborted: true, stoppedAt: i, results };
    }
    const step = steps[i];
    const emit = (status, extra = {}) => {
      if (typeof onStepUpdate === "function") {
        onStepUpdate({ index: i, total: steps.length, step, status, ...extra });
      }
    };

    emit("pending");

    if (typeof safetyReviewer === "function") {
      const verdict = await safetyReviewer(step);
      if (!verdict?.allowed) {
        emit("blocked", { reason: verdict?.reason || "Blocked by safety review" });
        return {
          completed: false,
          blocked: true,
          stoppedAt: i,
          verdict,
          results,
        };
      }
    }

    emit("running");
    try {
      const output = registry
        ? await registry.invoke(step.tool, step.args || {})
        : await step.run?.();
      results.push({ index: i, tool: step.tool, ok: true, output });
      emit("done", { output });
    } catch (err) {
      results.push({ index: i, tool: step.tool, ok: false, error: err.message });
      emit("failed", { error: err.message });
      return { completed: false, failed: true, stoppedAt: i, error: err.message, results };
    }
  }

  return { completed: true, results };
}

module.exports = {
  DANGEROUS_COMMAND_RE,
  IRREVERSIBLE_TOOLS,
  validateAgainstSchema,
  createShellRunner,
  createToolRegistry,
  explainDryRun,
  runPlan,
};
