"""Allowlist-driven local MCP client adapter with SHA-256 schema pinning.

Security invariants:
- Disabled by default (``enabled=False``) with an empty server allowlist.
- Only explicitly registered and allowlisted ``server:tool`` pairs can run.
- Every tool's canonical ``name``, ``description``, and ``inputSchema`` are
  pinned with SHA-256 (default ``~/.mj/mcp_pins.json``).
- Execution is hard-blocked if a tool is unpinned (in strict mode) or if any
  pinned field silently mutates.
- Zero shell execution (no ``eval``, ``exec``, ``os.system``, or ``shell=True``).
"""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

DEFAULT_PINS_PATH: Path = Path.home() / ".mj" / "mcp_pins.json"
ALLOWED_LOCAL_TRANSPORTS: frozenset[str] = frozenset({"stdio", "local", "in_memory"})


class MCPError(Exception):
    """Base error for MCP bridge operations."""


class MCPDisabledError(MCPError):
    """Raised when the MCP bridge or a target server is disabled."""


class MCPAllowlistError(MCPError):
    """Raised when a server or tool is not on the explicit allowlist."""


class MCPToolNotFoundError(MCPError):
    """Raised when a requested tool schema is not registered."""


class MCPSchemaPinError(MCPError):
    """Raised when schema pinning fails or a tool is not pinned."""


class MCPSchemaMutationError(MCPSchemaPinError):
    """Raised when a tool's live schema hash differs from its pinned SHA-256."""

    def __init__(
        self,
        tool_key: str,
        expected_hash: str,
        actual_hash: str,
    ) -> None:
        self.tool_key = tool_key
        self.expected_hash = expected_hash
        self.actual_hash = actual_hash
        super().__init__(
            f"Schema mutation detected for '{tool_key}': "
            f"expected sha256={expected_hash}, got sha256={actual_hash}. "
            "Execution hard-blocked."
        )


def _utc_now_iso() -> str:
    return datetime.now(tz=UTC).isoformat()


def _atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(payload, indent=2, sort_keys=True, ensure_ascii=False)
    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{path.name}.",
        suffix=".tmp",
        dir=str(path.parent),
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(serialized)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise


@dataclass(frozen=True)
class MCPToolSchema:
    """Canonical representation of an MCP tool definition."""

    server: str
    name: str
    description: str
    input_schema: dict[str, Any] = field(default_factory=dict)

    @property
    def tool_key(self) -> str:
        return f"{self.server}:{self.name}"

    def canonical_payload(self) -> bytes:
        """Return deterministic UTF-8 JSON bytes for hashing."""
        doc = {
            "description": self.description,
            "inputSchema": self.input_schema,
            "name": self.name,
        }
        return json.dumps(
            doc,
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        ).encode("utf-8")

    def compute_hash(self) -> str:
        """Return SHA-256 hex digest of the canonical tool schema."""
        return hashlib.sha256(self.canonical_payload()).hexdigest()


@dataclass(frozen=True)
class MCPServerConfig:
    """Allowlist configuration for a single local MCP server."""

    name: str
    enabled: bool = False
    allowed_tools: frozenset[str] = field(default_factory=frozenset)
    command: str | None = None
    args: tuple[str, ...] = ()
    transport: str = "stdio"
    description: str = ""

    def __post_init__(self) -> None:
        if not self.name or not self.name.strip():
            raise ValueError("MCP server name must be non-empty.")
        if self.transport not in ALLOWED_LOCAL_TRANSPORTS:
            raise ValueError(
                f"Unsupported MCP transport '{self.transport}'. "
                f"Only local transports are allowed: {sorted(ALLOWED_LOCAL_TRANSPORTS)}"
            )


@dataclass(frozen=True)
class MCPPinRecord:
    """Stored SHA-256 schema pin entry."""

    tool_key: str
    server: str
    name: str
    sha256: str
    pinned_at: str

    def to_dict(self) -> dict[str, str]:
        return {
            "server": self.server,
            "name": self.name,
            "sha256": self.sha256,
            "pinned_at": self.pinned_at,
        }

    @classmethod
    def from_dict(cls, tool_key: str, raw: dict[str, Any]) -> MCPPinRecord:
        if not isinstance(raw, dict):
            raise MCPSchemaPinError(f"Invalid pin record format for '{tool_key}'.")
        sha256 = raw.get("sha256")
        server = raw.get("server")
        name = raw.get("name")
        pinned_at = raw.get("pinned_at", "")
        if not all(isinstance(v, str) and v for v in (sha256, server, name)):
            raise MCPSchemaPinError(f"Corrupt pin record fields for '{tool_key}'.")
        return cls(
            tool_key=tool_key,
            server=server,
            name=name,
            sha256=sha256,
            pinned_at=str(pinned_at),
        )


@dataclass(frozen=True)
class MCPCallResult:
    """Result returned by an allowed, pin-verified local MCP tool call."""

    server: str
    tool: str
    ok: bool
    data: Any
    schema_hash: str


class SchemaPinStore:
    """Persistent SHA-256 schema pin registry (JSON, fail-closed)."""

    def __init__(self, pins_path: str | Path | None = None) -> None:
        self.pins_path = Path(pins_path) if pins_path is not None else DEFAULT_PINS_PATH
        self._pins: dict[str, MCPPinRecord] = {}
        self.reload()

    def reload(self) -> None:
        """Load pin records from disk; fail closed if the file is corrupted."""
        if not self.pins_path.exists():
            self._pins = {}
            return
        try:
            raw_text = self.pins_path.read_text(encoding="utf-8")
            parsed = json.loads(raw_text)
        except (OSError, json.JSONDecodeError) as exc:
            raise MCPSchemaPinError(
                f"Failed to read MCP schema pin store '{self.pins_path}': {exc}"
            ) from exc

        if not isinstance(parsed, dict):
            raise MCPSchemaPinError(
                f"Invalid MCP pin store root in '{self.pins_path}': expected JSON object."
            )

        pins: dict[str, MCPPinRecord] = {}
        for tool_key, entry in parsed.items():
            pins[str(tool_key)] = MCPPinRecord.from_dict(str(tool_key), entry)
        self._pins = pins

    def _persist(self) -> None:
        payload = {key: rec.to_dict() for key, rec in self._pins.items()}
        _atomic_write_json(self.pins_path, payload)

    def get_pin(self, server: str, name: str) -> MCPPinRecord | None:
        return self._pins.get(f"{server}:{name}")

    def list_pins(self) -> dict[str, MCPPinRecord]:
        return dict(self._pins)

    def pin(self, tool: MCPToolSchema, *, overwrite: bool = False) -> MCPPinRecord:
        """Pin a tool schema's SHA-256 hash to disk.

        Refuses to silently overwrite an existing pin with a different hash
        unless ``overwrite=True``.
        """
        actual_hash = tool.compute_hash()
        existing = self._pins.get(tool.tool_key)
        if existing is not None and existing.sha256 != actual_hash and not overwrite:
            raise MCPSchemaMutationError(
                tool.tool_key,
                expected_hash=existing.sha256,
                actual_hash=actual_hash,
            )

        record = MCPPinRecord(
            tool_key=tool.tool_key,
            server=tool.server,
            name=tool.name,
            sha256=actual_hash,
            pinned_at=_utc_now_iso(),
        )
        self._pins[tool.tool_key] = record
        self._persist()
        return record

    def unpin(self, server: str, name: str) -> bool:
        """Remove a stored pin; returns True if a record was removed."""
        key = f"{server}:{name}"
        if key not in self._pins:
            return False
        del self._pins[key]
        self._persist()
        return True

    def verify(self, tool: MCPToolSchema) -> MCPPinRecord:
        """Verify that a tool matches its stored SHA-256 schema pin."""
        existing = self._pins.get(tool.tool_key)
        if existing is None:
            raise MCPSchemaPinError(
                f"Tool '{tool.tool_key}' is not pinned in '{self.pins_path}'. "
                "Pin it explicitly before execution."
            )
        actual_hash = tool.compute_hash()
        if actual_hash != existing.sha256:
            raise MCPSchemaMutationError(
                tool.tool_key,
                expected_hash=existing.sha256,
                actual_hash=actual_hash,
            )
        return existing


ToolHandler = Callable[[str, dict[str, Any]], Any]


class MCPBridge:
    """Allowlist-driven local MCP client adapter.

    Defaults to ``enabled=False`` and an empty server registry so no external
    MCP tool can run without explicit opt-in and SHA-256 schema pinning.
    """

    def __init__(
        self,
        *,
        enabled: bool = False,
        servers: dict[str, MCPServerConfig] | None = None,
        pins_path: str | Path | None = None,
        require_pinned: bool = True,
    ) -> None:
        self.enabled = enabled
        self.require_pinned = require_pinned
        self.pin_store = SchemaPinStore(pins_path=pins_path)
        self._servers: dict[str, MCPServerConfig] = {}
        self._tools: dict[str, dict[str, MCPToolSchema]] = {}
        self._handlers: dict[str, ToolHandler] = {}

        if servers:
            for cfg in servers.values():
                self.register_server(cfg)

    @classmethod
    def from_config_file(
        cls,
        config_path: str | Path,
        *,
        pins_path: str | Path | None = None,
        require_pinned: bool = True,
    ) -> MCPBridge:
        """Load an MCPBridge from a JSON configuration file."""
        path = Path(config_path)
        if not path.exists():
            return cls(enabled=False, pins_path=pins_path, require_pinned=require_pinned)
        raw = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise MCPError(f"Invalid MCP config file '{path}': expected JSON object.")

        enabled = bool(raw.get("enabled", False))
        bridge = cls(enabled=enabled, pins_path=pins_path, require_pinned=require_pinned)
        servers_raw = raw.get("servers", {})
        if not isinstance(servers_raw, dict):
            raise MCPError(f"Invalid 'servers' section in '{path}': expected JSON object.")

        for name, entry in servers_raw.items():
            if not isinstance(entry, dict):
                raise MCPError(f"Invalid server entry '{name}' in '{path}'.")
            allowed_tools = entry.get("allowed_tools", [])
            if not isinstance(allowed_tools, list):
                raise MCPError(f"Server '{name}' allowed_tools must be a list.")
            args = entry.get("args", [])
            if not isinstance(args, list):
                raise MCPError(f"Server '{name}' args must be a list.")
            cfg = MCPServerConfig(
                name=str(name),
                enabled=bool(entry.get("enabled", False)),
                allowed_tools=frozenset(str(t) for t in allowed_tools),
                command=entry.get("command"),
                args=tuple(str(a) for a in args),
                transport=str(entry.get("transport", "stdio")),
                description=str(entry.get("description", "")),
            )
            bridge.register_server(cfg)
        return bridge

    def register_server(
        self,
        config: MCPServerConfig,
        *,
        tools: list[MCPToolSchema] | None = None,
        handler: ToolHandler | None = None,
    ) -> None:
        self._servers[config.name] = config
        self._tools.setdefault(config.name, {})
        if handler is not None:
            self._handlers[config.name] = handler
        if tools is not None:
            self.register_tools(config.name, tools)

    def register_tools(self, server: str, tools: list[MCPToolSchema]) -> None:
        if server not in self._servers:
            raise MCPAllowlistError(f"Server '{server}' is not registered.")
        bucket = self._tools.setdefault(server, {})
        for tool in tools:
            if tool.server != server:
                raise MCPError(
                    f"Tool '{tool.name}' belongs to server '{tool.server}', not '{server}'."
                )
            bucket[tool.name] = tool

    def _require_allowlisted_server(self, server: str) -> MCPServerConfig:
        cfg = self._servers.get(server)
        if cfg is None:
            raise MCPAllowlistError(f"MCP server '{server}' is not on the allowlist.")
        if not cfg.enabled:
            raise MCPDisabledError(f"MCP server '{server}' is disabled.")
        return cfg

    def _require_allowlisted_tool(self, server: str, tool_name: str) -> MCPToolSchema:
        cfg = self._require_allowlisted_server(server)
        if tool_name not in cfg.allowed_tools:
            raise MCPAllowlistError(
                f"Tool '{server}:{tool_name}' is not in the server's explicit allowlist."
            )
        tool = self._tools.get(server, {}).get(tool_name)
        if tool is None:
            raise MCPToolNotFoundError(f"Tool '{server}:{tool_name}' is not registered.")
        return tool

    def pin_tool(
        self,
        server: str,
        tool_name: str,
        *,
        overwrite: bool = False,
    ) -> MCPPinRecord:
        """Compute and persist the SHA-256 pin for an allowlisted tool."""
        tool = self._require_allowlisted_tool(server, tool_name)
        return self.pin_store.pin(tool, overwrite=overwrite)

    def verify_tool(self, server: str, tool_name: str) -> MCPPinRecord:
        """Verify an allowlisted tool against its stored SHA-256 pin."""
        tool = self._require_allowlisted_tool(server, tool_name)
        return self.pin_store.verify(tool)

    def list_allowed_tools(self, server: str | None = None) -> list[MCPToolSchema]:
        """Return currently registered tools that are allowlisted on enabled servers."""
        result: list[MCPToolSchema] = []
        server_names = [server] if server is not None else sorted(self._servers)
        for name in server_names:
            cfg = self._servers.get(name)
            if cfg is None or not cfg.enabled:
                continue
            bucket = self._tools.get(name, {})
            for tool_name in sorted(cfg.allowed_tools):
                tool = bucket.get(tool_name)
                if tool is not None:
                    result.append(tool)
        return result

    def call_tool(
        self,
        server: str,
        tool_name: str,
        arguments: dict[str, Any] | None = None,
    ) -> MCPCallResult:
        """Execute an allowlisted local MCP tool after SHA-256 schema verification."""
        if not self.enabled:
            raise MCPDisabledError("MCP bridge is disabled by default.")

        tool = self._require_allowlisted_tool(server, tool_name)
        schema_hash = tool.compute_hash()

        if self.require_pinned:
            self.pin_store.verify(tool)
        else:
            existing = self.pin_store.get_pin(server, tool_name)
            if existing is not None and existing.sha256 != schema_hash:
                raise MCPSchemaMutationError(
                    tool.tool_key,
                    expected_hash=existing.sha256,
                    actual_hash=schema_hash,
                )

        if arguments is None:
            args_dict: dict[str, Any] = {}
        elif isinstance(arguments, dict):
            args_dict = dict(arguments)
        else:
            raise MCPError("MCP tool arguments must be a dictionary or None.")

        handler = self._handlers.get(server)
        if handler is None:
            raise MCPError(f"No local handler attached for MCP server '{server}'.")

        data = handler(tool_name, args_dict)
        return MCPCallResult(
            server=server,
            tool=tool_name,
            ok=True,
            data=data,
            schema_hash=schema_hash,
        )
