"""Strict schemas for MJ safety boundaries.

Uses Pydantic v2 when installed, with a strict dataclass + validator fallback
so safety invariants hold regardless of environment.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass, field
from enum import IntEnum
from typing import Any, Literal
from urllib.parse import urlsplit

try:
    from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

    PYDANTIC_V2 = True
except ImportError:  # pragma: no cover - fallback path
    PYDANTIC_V2 = False


class PermissionTier(IntEnum):
    """Three-tier safety classification for tool calls."""

    TIER_0 = 0  # Safe, read-only, non-mutating
    TIER_1 = 1  # Reversible mutation recorded in undo log
    TIER_2 = 2  # Destructive / irreversible hard-stop requiring explicit confirm


ALLOWED_TOOLS: frozenset[str] = frozenset(
    {
        # Tier 0: read-only / safe
        "get_time",
        "get_date",
        "get_status",
        "get_volume",
        "read_note",
        "list_notes",
        "search_files",
        "list_directory",
        "read_clipboard",
        "open_url",
        "open_app",
        # Tier 1: reversible mutations
        "create_note",
        "move_file",
        "rename_file",
        "set_volume",
        "close_app",
        "write_clipboard",
        # Tier 2: destructive / irreversible
        "delete_file",
        "delete_directory",
        "empty_trash",
        "overwrite_file",
        "send_message",
        "send_email",
        "modify_system_setting",
        "kill_process",
        "install_package",
    }
)

ALLOWED_EXECUTABLES: frozenset[str] = frozenset(
    {
        "notepad",
        "notepad.exe",
        "calc",
        "calc.exe",
        "explorer",
        "explorer.exe",
        "code",
        "code.exe",
        "chrome",
        "chrome.exe",
        "firefox",
        "firefox.exe",
        "msedge",
        "msedge.exe",
        "spotify",
        "spotify.exe",
        "vlc",
        "vlc.exe",
        "obs64",
        "obs64.exe",
    }
)

FORBIDDEN_EXECUTABLES: frozenset[str] = frozenset(
    {
        "cmd",
        "cmd.exe",
        "powershell",
        "powershell.exe",
        "pwsh",
        "pwsh.exe",
        "bash",
        "sh",
        "zsh",
        "wsl",
        "wsl.exe",
        "python",
        "python.exe",
        "python3",
        "node",
        "node.exe",
        "wscript",
        "wscript.exe",
        "cscript",
        "cscript.exe",
        "mshta",
        "mshta.exe",
        "rundll32",
        "rundll32.exe",
        "regsvr32",
        "regsvr32.exe",
        "certutil",
        "certutil.exe",
        "bitsadmin",
        "bitsadmin.exe",
        "schtasks",
        "schtasks.exe",
        "reg",
        "reg.exe",
    }
)

_URL_KEYS: frozenset[str] = frozenset({"url", "href", "link", "uri", "endpoint"})
_EXECUTABLE_KEYS: frozenset[str] = frozenset(
    {"executable", "app", "program", "binary", "exe", "command"}
)
_SCHEME_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9+.\-]*:")
_CONTROL_CHAR_RE = re.compile(r"[\x00-\x1f\x7f]")
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9_.\-]{1,64}$")
MAX_PLAN_STEPS = 20


def validate_safe_url(value: str) -> str:
    """Allow only absolute http/https URLs with a host and no embedded credentials."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("URL must be a non-empty string")
    if _CONTROL_CHAR_RE.search(value) or any(ch.isspace() for ch in value):
        raise ValueError("URL must not contain control characters or whitespace")
    parsed = urlsplit(value)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"}:
        raise ValueError(f"Disallowed URL scheme: {parsed.scheme!r}; only http/https allowed")
    if not parsed.hostname:
        raise ValueError("URL must include a valid hostname")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("URL must not contain embedded credentials")
    return value


def validate_executable(value: str) -> str:
    """Allow only bare, allowlisted executable names (no paths, no shells)."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Executable name must be a non-empty string")
    if _CONTROL_CHAR_RE.search(value):
        raise ValueError("Executable name must not contain control characters")
    if "/" in value or "\\" in value or ".." in value:
        raise ValueError(f"Executable name must not contain path separators or traversal: {value!r}")
    normalized = value.strip().lower()
    if normalized in FORBIDDEN_EXECUTABLES:
        raise ValueError(f"Forbidden executable: {value!r}")
    if normalized not in ALLOWED_EXECUTABLES:
        raise ValueError(f"Executable not in allowlist: {value!r}")
    return normalized


def _validate_tool_name(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Tool name must be a non-empty string")
    name = value.strip()
    if name not in ALLOWED_TOOLS:
        raise ValueError(f"Tool not in allowlist: {name!r}")
    return name


def _validate_safe_id(value: str) -> str:
    if not isinstance(value, str) or not _SAFE_ID_RE.match(value):
        raise ValueError(f"Invalid identifier: {value!r}")
    return value


def _validate_args_dict(args: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(args, dict):
        raise TypeError("args must be a dictionary")
    cleaned: dict[str, Any] = {}
    for key, val in args.items():
        if not isinstance(key, str) or not key:
            raise ValueError("Argument keys must be non-empty strings")
        lower_key = key.lower()
        if lower_key in _URL_KEYS:
            cleaned[key] = validate_safe_url(val)
        elif lower_key in _EXECUTABLE_KEYS:
            cleaned[key] = validate_executable(val)
        elif isinstance(val, str):
            if "\x00" in val:
                raise ValueError(f"Argument {key!r} contains null byte")
            stripped = val.strip()
            # Reject non-http(s) URL schemes anywhere in string args when they look like URIs
            # (allow Windows drive paths like C:\foo)
            if _SCHEME_RE.match(stripped) and not re.match(r"^[a-zA-Z]:[\\/]", stripped):
                scheme = stripped.split(":", 1)[0].lower()
                if scheme not in {"http", "https"}:
                    raise ValueError(
                        f"Disallowed URI scheme {scheme!r} in argument {key!r}"
                    )
                cleaned[key] = validate_safe_url(stripped)
            else:
                cleaned[key] = val
        elif isinstance(val, dict):
            cleaned[key] = _validate_args_dict(val)
        else:
            cleaned[key] = val
    return cleaned


if PYDANTIC_V2:

    class ToolCall(BaseModel):
        """Validated tool invocation emitted only by the PrivilegedPlanner."""

        model_config = ConfigDict(extra="forbid", frozen=True)

        id: str = Field(default_factory=lambda: uuid.uuid4().hex[:16])
        tool: str
        args: dict[str, Any] = Field(default_factory=dict)
        tier: PermissionTier = PermissionTier.TIER_0
        reason: str = ""
        reversible: bool = False
        source: Literal["privileged_planner"] = "privileged_planner"

        @field_validator("id")
        @classmethod
        def _check_id(cls, v: str) -> str:
            return _validate_safe_id(v)

        @field_validator("tool")
        @classmethod
        def _check_tool(cls, v: str) -> str:
            return _validate_tool_name(v)

        @field_validator("args")
        @classmethod
        def _check_args(cls, v: dict[str, Any]) -> dict[str, Any]:
            return _validate_args_dict(v)

        @field_validator("tier", mode="before")
        @classmethod
        def _check_tier(cls, v: Any) -> PermissionTier:
            if isinstance(v, PermissionTier):
                return v
            if isinstance(v, bool):
                raise TypeError("tier cannot be a boolean")
            if isinstance(v, int) and v in (0, 1, 2):
                return PermissionTier(v)
            raise ValueError(f"Invalid permission tier: {v!r}")

    class ExecutionPlan(BaseModel):
        """Ordered, bounded plan produced exclusively from trusted user intent."""

        model_config = ConfigDict(extra="forbid", frozen=True)

        plan_id: str = Field(default_factory=lambda: uuid.uuid4().hex[:16])
        user_intent: str = Field(min_length=1, max_length=2000)
        steps: tuple[ToolCall, ...] = Field(default_factory=tuple)
        summary: str = ""
        requires_confirmation: bool = False

        @field_validator("plan_id")
        @classmethod
        def _check_plan_id(cls, v: str) -> str:
            return _validate_safe_id(v)

        @field_validator("steps")
        @classmethod
        def _check_steps_len(cls, v: tuple[ToolCall, ...]) -> tuple[ToolCall, ...]:
            if len(v) > MAX_PLAN_STEPS:
                raise ValueError(f"ExecutionPlan exceeds max steps ({MAX_PLAN_STEPS})")
            return v

        @model_validator(mode="after")
        def _sync_confirmation(self) -> ExecutionPlan:
            needs_confirm = any(step.tier == PermissionTier.TIER_2 for step in self.steps)
            if needs_confirm and not self.requires_confirmation:
                object.__setattr__(self, "requires_confirmation", True)
            return self

    class ReaderOutput(BaseModel):
        """Data-only summary emitted by the tool-less QuarantinedReader."""

        model_config = ConfigDict(extra="forbid", frozen=True)

        summary: str = Field(max_length=4000)
        extracted_facts: tuple[str, ...] = Field(default_factory=tuple)
        source_label: str = Field(default="untrusted_external", max_length=128)
        tainted: Literal[True] = True
        injection_detected: bool = False
        flagged_patterns: tuple[str, ...] = Field(default_factory=tuple)

else:  # pragma: no cover - strict dataclass fallback when Pydantic is absent

    def _reject_extra(kwargs: dict[str, Any], allowed: set[str], cls_name: str) -> None:
        extras = set(kwargs) - allowed
        if extras:
            raise ValueError(f"Extra fields not permitted on {cls_name}: {sorted(extras)}")

    @dataclass(frozen=True)
    class ToolCall:  # type: ignore[no-redef]
        tool: str
        args: dict[str, Any] = field(default_factory=dict)
        id: str = field(default_factory=lambda: uuid.uuid4().hex[:16])
        tier: PermissionTier = PermissionTier.TIER_0
        reason: str = ""
        reversible: bool = False
        source: Literal["privileged_planner"] = "privileged_planner"

        def __post_init__(self) -> None:
            object.__setattr__(self, "id", _validate_safe_id(self.id))
            object.__setattr__(self, "tool", _validate_tool_name(self.tool))
            object.__setattr__(self, "args", _validate_args_dict(self.args))
            if not isinstance(self.tier, PermissionTier):
                if isinstance(self.tier, bool) or self.tier not in (0, 1, 2):
                    raise ValueError(f"Invalid permission tier: {self.tier!r}")
                object.__setattr__(self, "tier", PermissionTier(self.tier))
            if self.source != "privileged_planner":
                raise ValueError("ToolCall source must be 'privileged_planner'")

        @classmethod
        def model_validate(cls, data: dict[str, Any]) -> ToolCall:
            _reject_extra(
                data,
                {"id", "tool", "args", "tier", "reason", "reversible", "source"},
                "ToolCall",
            )
            return cls(**data)

    @dataclass(frozen=True)
    class ExecutionPlan:  # type: ignore[no-redef]
        user_intent: str
        steps: tuple[ToolCall, ...] = ()
        plan_id: str = field(default_factory=lambda: uuid.uuid4().hex[:16])
        summary: str = ""
        requires_confirmation: bool = False

        def __post_init__(self) -> None:
            object.__setattr__(self, "plan_id", _validate_safe_id(self.plan_id))
            if not self.user_intent or len(self.user_intent) > 2000:
                raise ValueError("user_intent must be between 1 and 2000 chars")
            steps = tuple(self.steps)
            if len(steps) > MAX_PLAN_STEPS:
                raise ValueError(f"ExecutionPlan exceeds max steps ({MAX_PLAN_STEPS})")
            object.__setattr__(self, "steps", steps)
            if any(step.tier == PermissionTier.TIER_2 for step in steps):
                object.__setattr__(self, "requires_confirmation", True)

        @classmethod
        def model_validate(cls, data: dict[str, Any]) -> ExecutionPlan:
            _reject_extra(
                data,
                {"plan_id", "user_intent", "steps", "summary", "requires_confirmation"},
                "ExecutionPlan",
            )
            return cls(**data)

    @dataclass(frozen=True)
    class ReaderOutput:  # type: ignore[no-redef]
        summary: str
        extracted_facts: tuple[str, ...] = ()
        source_label: str = "untrusted_external"
        tainted: Literal[True] = True
        injection_detected: bool = False
        flagged_patterns: tuple[str, ...] = ()

        def __post_init__(self) -> None:
            if len(self.summary) > 4000:
                raise ValueError("summary exceeds 4000 characters")
            if self.tainted is not True:
                raise ValueError("ReaderOutput must always be tainted=True")
            object.__setattr__(self, "extracted_facts", tuple(self.extracted_facts))
            object.__setattr__(self, "flagged_patterns", tuple(self.flagged_patterns))

        @classmethod
        def model_validate(cls, data: dict[str, Any]) -> ReaderOutput:
            _reject_extra(
                data,
                {
                    "summary",
                    "extracted_facts",
                    "source_label",
                    "tainted",
                    "injection_detected",
                    "flagged_patterns",
                },
                "ReaderOutput",
            )
            return cls(**data)


__all__ = [
    "ALLOWED_EXECUTABLES",
    "ALLOWED_TOOLS",
    "FORBIDDEN_EXECUTABLES",
    "MAX_PLAN_STEPS",
    "PYDANTIC_V2",
    "ExecutionPlan",
    "PermissionTier",
    "ReaderOutput",
    "ToolCall",
    "validate_executable",
    "validate_safe_url",
]
