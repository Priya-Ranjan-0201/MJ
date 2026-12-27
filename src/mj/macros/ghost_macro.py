"""Semantic non-sensitive workflow recorder (Ghost Macro).

Security & privacy invariants:
- Never records keystrokes or steps inside password managers, terminals,
  shells, private browsing, or authentication/banking windows.
- Strips secret-like keys from step parameters before storage.
- Persists macros cleanly as JSON (atomic write).
- Supports safe dry-run preview without executing any side effects.
- Supports single-command deletion by step ID or index.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

DEFAULT_MACROS_PATH: Path = Path.home() / ".mj" / "ghost_macros.json"

KEYSTROKE_ACTIONS: frozenset[str] = frozenset(
    {
        "keystroke",
        "keypress",
        "type_text",
        "input_text",
        "hotkey_secret",
        "paste_secret",
    }
)

SENSITIVE_PARAM_KEYS: frozenset[str] = frozenset(
    {
        "password",
        "passwd",
        "pwd",
        "passphrase",
        "secret",
        "token",
        "api_key",
        "apikey",
        "access_token",
        "refresh_token",
        "private_key",
        "otp",
        "totp",
        "pin",
        "cvv",
        "ssn",
        "card_number",
    }
)

SENSITIVE_WINDOW_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "password_manager",
        re.compile(
            r"\b(1password|bitwarden|keepass\w*|lastpass|dashlane|keeper|"
            r"enpass|roboform|nordpass|proton\s*pass|keychain|"
            r"credential\s*manager|password\s*manager)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "terminal",
        re.compile(
            r"\b(terminal|powershell|pwsh|cmd\.exe|command\s*prompt|"
            r"windows\s*terminal|wt\.exe|iterm\d*|alacritty|kitty|wezterm|"
            r"konsole|gnome-terminal|git\s*bash|bash|zsh|fish|wsl|hyper)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "auth_or_sensitive",
        re.compile(
            r"\b(passwords?|passphrase|private\s*key|incognito|inprivate|"
            r"private\s*browsing|sign\s*in|log\s*in|login|2fa|mfa|otp|"
            r"authenticator|sudo|uac|vault|ssh|gpg|recovery\s*key|"
            r"seed\s*phrase|banking|checkout|credit\s*card|cvv)\b",
            re.IGNORECASE,
        ),
    ),
)

_STATE_CHANGING_ACTIONS: frozenset[str] = frozenset(
    {"delete", "remove", "send", "submit", "execute", "install", "write_file"}
)


class GhostMacroError(Exception):
    """Base error for Ghost Macro operations."""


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


def classify_sensitivity_reason(
    app_name: str,
    window_title: str = "",
    *,
    extra_patterns: tuple[re.Pattern[str], ...] = (),
) -> str | None:
    """Return a sensitivity category string if the window is sensitive, else None."""
    combined = f"{app_name} {window_title}".strip()
    if not combined:
        return None
    for category, pattern in SENSITIVE_WINDOW_PATTERNS:
        if pattern.search(combined):
            return category
    for pattern in extra_patterns:
        if pattern.search(combined):
            return "custom_sensitive"
    return None


def is_sensitive_window(
    app_name: str,
    window_title: str = "",
    *,
    extra_patterns: tuple[re.Pattern[str], ...] = (),
) -> bool:
    """Return True if the app/window matches any sensitive category."""
    return (
        classify_sensitivity_reason(
            app_name,
            window_title,
            extra_patterns=extra_patterns,
        )
        is not None
    )


def _sanitize_parameters(parameters: dict[str, Any] | None) -> dict[str, Any]:
    if not parameters:
        return {}
    cleaned: dict[str, Any] = {}
    for key, value in parameters.items():
        if str(key).strip().lower() in SENSITIVE_PARAM_KEYS:
            continue
        cleaned[str(key)] = value
    return cleaned


@dataclass
class MacroStep:
    """Single semantic step inside a recorded workflow."""

    step_id: str
    action: str
    target: str
    parameters: dict[str, Any] = field(default_factory=dict)
    app_name: str = ""
    window_title: str = ""
    description: str = ""
    timestamp: str = field(default_factory=_utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return {
            "step_id": self.step_id,
            "action": self.action,
            "target": self.target,
            "parameters": self.parameters,
            "app_name": self.app_name,
            "window_title": self.window_title,
            "description": self.description,
            "timestamp": self.timestamp,
        }

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> MacroStep:
        return cls(
            step_id=str(raw["step_id"]),
            action=str(raw["action"]),
            target=str(raw["target"]),
            parameters=dict(raw.get("parameters", {})),
            app_name=str(raw.get("app_name", "")),
            window_title=str(raw.get("window_title", "")),
            description=str(raw.get("description", "")),
            timestamp=str(raw.get("timestamp", _utc_now_iso())),
        )


@dataclass
class MacroWorkflow:
    """Collection of ordered semantic steps persisted as JSON."""

    macro_id: str
    name: str
    description: str = ""
    steps: list[MacroStep] = field(default_factory=list)
    created_at: str = field(default_factory=_utc_now_iso)
    updated_at: str = field(default_factory=_utc_now_iso)
    version: int = 1

    def to_dict(self) -> dict[str, Any]:
        return {
            "macro_id": self.macro_id,
            "name": self.name,
            "description": self.description,
            "steps": [step.to_dict() for step in self.steps],
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "version": self.version,
        }

    @classmethod
    def from_dict(cls, raw: dict[str, Any]) -> MacroWorkflow:
        return cls(
            macro_id=str(raw["macro_id"]),
            name=str(raw["name"]),
            description=str(raw.get("description", "")),
            steps=[MacroStep.from_dict(s) for s in raw.get("steps", [])],
            created_at=str(raw.get("created_at", _utc_now_iso())),
            updated_at=str(raw.get("updated_at", _utc_now_iso())),
            version=int(raw.get("version", 1)),
        )


@dataclass(frozen=True)
class DryRunPreview:
    """Side-effect-free preview of a Ghost Macro workflow."""

    macro_id: str
    name: str
    total_steps: int
    lines: list[str]
    requires_confirmation: bool
    warnings: list[str]


class GhostMacroRecorder:
    """Records non-sensitive semantic workflows with JSON persistence."""

    def __init__(
        self,
        storage_path: str | Path | None = None,
        *,
        extra_sensitive_patterns: tuple[str, ...] = (),
    ) -> None:
        self.storage_path = (
            Path(storage_path) if storage_path is not None else DEFAULT_MACROS_PATH
        )
        self._extra_patterns = tuple(
            re.compile(pat, re.IGNORECASE) for pat in extra_sensitive_patterns
        )
        self._macros: dict[str, MacroWorkflow] = {}
        self._active: MacroWorkflow | None = None
        self.skipped_sensitive_count: int = 0
        self.skipped_reasons: list[str] = []
        self.load()

    @property
    def is_recording(self) -> bool:
        return self._active is not None

    def load(self) -> dict[str, MacroWorkflow]:
        if not self.storage_path.exists():
            self._macros = {}
            return dict(self._macros)
        raw = json.loads(self.storage_path.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise GhostMacroError(
                f"Invalid macro store in '{self.storage_path}': expected JSON object."
            )
        macros: dict[str, MacroWorkflow] = {}
        for macro_id, entry in raw.get("macros", raw).items():
            if isinstance(entry, dict) and "macro_id" in entry and "name" in entry:
                macros[str(macro_id)] = MacroWorkflow.from_dict(entry)
        self._macros = macros
        return dict(self._macros)

    def save(self) -> Path:
        payload = {
            "version": 1,
            "macros": {mid: macro.to_dict() for mid, macro in self._macros.items()},
        }
        _atomic_write_json(self.storage_path, payload)
        return self.storage_path

    def start_recording(self, name: str, *, description: str = "") -> str:
        if self._active is not None:
            raise GhostMacroError(
                f"Already recording macro '{self._active.name}' ({self._active.macro_id})."
            )
        if not name or not name.strip():
            raise GhostMacroError("Macro name must be non-empty.")
        macro_id = uuid.uuid4().hex[:12]
        self._active = MacroWorkflow(
            macro_id=macro_id,
            name=name.strip(),
            description=description.strip(),
        )
        self.skipped_sensitive_count = 0
        self.skipped_reasons = []
        return macro_id

    def record_step(
        self,
        action: str,
        target: str,
        *,
        app_name: str = "",
        window_title: str = "",
        parameters: dict[str, Any] | None = None,
        description: str = "",
    ) -> MacroStep | None:
        """Record a semantic step unless the active window is sensitive.

        Returns ``None`` (and records nothing) if the window is a password
        manager, terminal, or other sensitive context.
        """
        if self._active is None:
            raise GhostMacroError("No active recording session. Call start_recording() first.")

        normalized_action = action.strip().lower()
        reason = classify_sensitivity_reason(
            app_name,
            window_title,
            extra_patterns=self._extra_patterns,
        )
        if reason is not None:
            self.skipped_sensitive_count += 1
            self.skipped_reasons.append(reason)
            return None

        # Never record raw keystroke text even if a caller mislabels parameters.
        if normalized_action in KEYSTROKE_ACTIONS:
            safe_params = {
                k: v
                for k, v in _sanitize_parameters(parameters).items()
                if k.lower() not in {"text", "keys", "keystrokes", "value", "input"}
            }
        else:
            safe_params = _sanitize_parameters(parameters)

        step = MacroStep(
            step_id=uuid.uuid4().hex[:10],
            action=normalized_action,
            target=target.strip(),
            parameters=safe_params,
            app_name=app_name.strip(),
            window_title=window_title.strip(),
            description=description.strip(),
        )
        self._active.steps.append(step)
        self._active.updated_at = _utc_now_iso()
        return step

    def stop_recording(self, *, save: bool = True) -> MacroWorkflow:
        if self._active is None:
            raise GhostMacroError("No active recording session to stop.")
        workflow = self._active
        self._active = None
        workflow.updated_at = _utc_now_iso()
        self._macros[workflow.macro_id] = workflow
        if save:
            self.save()
        return workflow

    def get_macro(self, macro_id: str) -> MacroWorkflow:
        macro = self._macros.get(macro_id)
        if macro is None:
            raise GhostMacroError(f"Macro '{macro_id}' not found.")
        return macro

    def list_macros(self) -> list[MacroWorkflow]:
        return list(self._macros.values())

    def delete_step(self, macro_id: str, step_id_or_index: str | int) -> MacroStep:
        """Delete a single command/step from a macro by step_id or 0-based index."""
        macro = self.get_macro(macro_id)
        removed: MacroStep | None = None

        if isinstance(step_id_or_index, int):
            if step_id_or_index < 0 or step_id_or_index >= len(macro.steps):
                raise GhostMacroError(
                    f"Step index {step_id_or_index} out of range for macro '{macro_id}'."
                )
            removed = macro.steps.pop(step_id_or_index)
        else:
            for idx, step in enumerate(macro.steps):
                if step.step_id == step_id_or_index:
                    removed = macro.steps.pop(idx)
                    break
            if removed is None:
                raise GhostMacroError(
                    f"Step '{step_id_or_index}' not found in macro '{macro_id}'."
                )

        macro.updated_at = _utc_now_iso()
        self.save()
        return removed

    def delete_macro(self, macro_id: str) -> bool:
        if macro_id not in self._macros:
            return False
        del self._macros[macro_id]
        self.save()
        return True

    def dry_run(self, macro_id: str) -> DryRunPreview:
        """Produce a side-effect-free human-readable preview of a macro."""
        macro = self.get_macro(macro_id)
        lines: list[str] = []
        warnings: list[str] = []
        requires_confirmation = False

        for idx, step in enumerate(macro.steps, start=1):
            label = step.description or f"{step.action} -> {step.target}"
            app_ctx = f" [{step.app_name}]" if step.app_name else ""
            param_ctx = f" params={json.dumps(step.parameters, sort_keys=True)}" if step.parameters else ""
            lines.append(f"{idx}. [{step.step_id}] {label}{app_ctx}{param_ctx}")

            if step.action in _STATE_CHANGING_ACTIONS:
                requires_confirmation = True
                warnings.append(
                    f"Step {idx} ({step.action}) may modify external state and requires confirmation."
                )
            if is_sensitive_window(
                step.app_name,
                step.window_title,
                extra_patterns=self._extra_patterns,
            ):
                requires_confirmation = True
                warnings.append(
                    f"Step {idx} references a sensitive window context ({step.app_name})."
                )

        if not lines:
            lines.append("(no steps recorded)")

        return DryRunPreview(
            macro_id=macro.macro_id,
            name=macro.name,
            total_steps=len(macro.steps),
            lines=lines,
            requires_confirmation=requires_confirmation,
            warnings=warnings,
        )
