"use strict";

/**
 * MCP tool schema exporter (wrapping power-tools), external MCP client adapter,
 * and folder plugin manifest validator routing every plugin call through safety-monitor.
 */

const ALLOWED_PLUGIN_PERMISSIONS = new Set([
  "files:read",
  "files:write",
  "window:control",
  "browser:open",
  "network:http",
  "system:read",
  "system:control",
  "clipboard:read",
  "clipboard:write",
]);

/**
 * Export tools from power-tools registry as MCP-compliant tool descriptors.
 */
function exportMcpTools(toolRegistry) {
  if (!toolRegistry || typeof toolRegistry.list !== "function") {
    throw new Error("Expected a tool registry with list().");
  }
  return toolRegistry.list().map((tool) => ({
    name: tool.name,
    description: tool.description || "",
    inputSchema: tool.inputSchema || { type: "object", properties: {} },
    annotations: {
      readOnlyHint: tool.category === "browser" ? false : Boolean(tool.reversible && !tool.irreversible),
      destructiveHint: Boolean(tool.irreversible),
    },
  }));
}

/**
 * Validate a folder plugin manifest requiring declared least-privilege permissions.
 */
function validatePluginManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["Manifest must be an object."] };
  }
  if (!manifest.name || typeof manifest.name !== "string") {
    errors.push("Manifest requires a string \"name\".");
  }
  if (!manifest.version || typeof manifest.version !== "string") {
    errors.push("Manifest requires a string \"version\".");
  }
  if (!manifest.entry || typeof manifest.entry !== "string") {
    errors.push("Manifest requires a string \"entry\".");
  } else if (/(?:^|[\\/])\.\.(?:[\\/]|$)/.test(manifest.entry)) {
    errors.push("Manifest \"entry\" must not contain path traversal.");
  }
  if (!Array.isArray(manifest.permissions)) {
    errors.push("Manifest requires an explicit \"permissions\" array.");
  } else {
    for (const perm of manifest.permissions) {
      if (!ALLOWED_PLUGIN_PERMISSIONS.has(perm)) {
        errors.push(`Unknown or disallowed plugin permission: "${perm}".`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * External MCP client adapter interface with optional safety-monitor routing.
 */
function createMcpClient(options = {}) {
  const { transport, safetyMonitor } = options;
  if (!transport || typeof transport.request !== "function") {
    throw new Error("MCP client requires a transport with request(method, params).");
  }

  async function listTools() {
    const res = await transport.request("tools/list", {});
    return Array.isArray(res?.tools) ? res.tools : [];
  }

  async function callTool(name, args = {}, context = {}) {
    if (safetyMonitor && typeof safetyMonitor.reviewAction === "function") {
      const verdict = safetyMonitor.reviewAction(
        { tool: `mcp.${name}`, args, source: "mcp" },
        context,
      );
      if (!verdict.allowed) {
        return { blocked: true, verdict };
      }
    }
    const result = await transport.request("tools/call", { name, arguments: args });
    return { blocked: false, result };
  }

  return { listTools, callTool };
}

/**
 * Host for folder plugins ensuring every plugin invocation passes manifest
 * permission checks AND safety-monitor review.
 */
function createPluginHost(options = {}) {
  const { safetyMonitor } = options;
  const plugins = new Map();

  function registerPlugin(manifest, handlers = {}) {
    const check = validatePluginManifest(manifest);
    if (!check.valid) {
      const err = new Error(`Invalid plugin manifest: ${check.errors.join("; ")}`);
      err.validationErrors = check.errors;
      throw err;
    }
    plugins.set(manifest.name, {
      manifest: { ...manifest, permissions: [...manifest.permissions] },
      handlers,
    });
    return manifest.name;
  }

  async function invokePlugin(pluginName, actionName, args = {}, meta = {}) {
    const entry = plugins.get(pluginName);
    if (!entry) throw new Error(`Plugin not registered: ${pluginName}`);
    const requiredPermission = meta.permission || null;
    if (
      requiredPermission &&
      !entry.manifest.permissions.includes(requiredPermission)
    ) {
      return {
        blocked: true,
        reason: `Plugin "${pluginName}" lacks declared permission "${requiredPermission}".`,
      };
    }

    if (safetyMonitor && typeof safetyMonitor.reviewAction === "function") {
      const verdict = safetyMonitor.reviewAction(
        {
          tool: actionName,
          args,
          plugin: pluginName,
          source: "plugin",
          irreversible: meta.irreversible === true,
        },
        meta.context || {},
      );
      if (!verdict.allowed) {
        return { blocked: true, reason: verdict.reason, verdict };
      }
    }

    const fn = entry.handlers[actionName];
    if (typeof fn !== "function") {
      throw new Error(`Plugin "${pluginName}" has no handler "${actionName}".`);
    }
    const output = await fn(args);
    return { blocked: false, output };
  }

  return {
    registerPlugin,
    invokePlugin,
    listPlugins: () => [...plugins.values()].map((p) => p.manifest),
  };
}

module.exports = {
  ALLOWED_PLUGIN_PERMISSIONS,
  exportMcpTools,
  validatePluginManifest,
  createMcpClient,
  createPluginHost,
};
