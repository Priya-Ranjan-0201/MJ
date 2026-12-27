"""Three-tier permission gate with UndoLog integration and Tier 2 timeout hard-stop.

- Tier 0: Safe / read-only -> auto-allowed (unless KillSwitch active).
- Tier 1: Reversible mutation -> allowed with UndoLog entry recorded.
- Tier 2: Destructive / irreversible -> hard-stop requiring explicit boolean True
  confirmation within `confirm_timeout_seconds`, else auto-cancelled.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from enum import Enum
from typing import Any

from .kill_switch import KillSwitch, KillSwitchTriggeredError
from .schemas import PermissionTier, ToolCall
from .undo_log import UndoLog

DEFAULT_TOOL_TIERS: dict[str, PermissionTier] = {
    # Tier 0
    "get_time": PermissionTier.TIER_0,
    "get_date": PermissionTier.TIER_0,
    "get_status": PermissionTier.TIER_0,
    "get_volume": PermissionTier.TIER_0,
    "read_note": PermissionTier.TIER_0,
    "list_notes": PermissionTier.TIER_0,
    "search_files": PermissionTier.TIER_0,
    "list_directory": PermissionTier.TIER_0,
    "read_clipboard": PermissionTier.TIER_0,
    "open_url": PermissionTier.TIER_0,
    "open_app": PermissionTier.TIER_0,
    # Tier 1
    "create_note": PermissionTier.TIER_1,
    "move_file": PermissionTier.TIER_1,
    "rename_file": PermissionTier.TIER_1,
    "set_volume": PermissionTier.TIER_1,
    "close_app": PermissionTier.TIER_1,
    "write_clipboard": PermissionTier.TIER_1,
    # Tier 2
    "delete_file": PermissionTier.TIER_2,
    "delete_directory": PermissionTier.TIER_2,
    "empty_trash": PermissionTier.TIER_2,
    "overwrite_file": PermissionTier.TIER_2,
    "send_message": PermissionTier.TIER_2,
    "send_email": PermissionTier.TIER_2,
    "modify_system_setting": PermissionTier.TIER_2,
    "kill_process": PermissionTier.TIER_2,
    "install_package": PermissionTier.TIER_2,
}


class GateStatus(str, Enum):
    ALLOWED_TIER_0 = "allowed_tier_0"
    ALLOWED_TIER_1 = "allowed_tier_1"
    ALLOWED_TIER_2_CONFIRMED = "allowed_tier_2_confirmed"
    DENIED_NO_CONFIRMER = "denied_no_confirmer"
    DENIED_USER = "denied_user"
    DENIED_TIMEOUT = "denied_timeout"
    DENIED_INVALID_RESPONSE = "denied_invalid_response"
    DENIED_MISSING_UNDO_LOG = "denied_missing_undo_log"
    ABORTED_KILL_SWITCH = "aborted_kill_switch"


class PermissionDeniedError(PermissionError):
    """Raised by execute() when a ToolCall is blocked by PermissionGate."""

    def __init__(self, decision: GateDecision) -> None:
        self.decision = decision
        super().__init__(f"{decision.status.value}: {decision.reason}")


@dataclass(frozen=True)
class ConfirmationRequest:
    """Amber-card confirmation payload for Tier 2 destructive actions."""

    tool_call: ToolCall
    tier: PermissionTier
    timeout_seconds: float
    summary: str


@dataclass(frozen=True)
class UndoSpec:
    """Undo metadata provided for Tier 1 reversible actions."""

    action_type: str
    target: str
    undo_payload: dict[str, Any]


@dataclass(frozen=True)
class GateDecision:
    allowed: bool
    status: GateStatus
    tier: PermissionTier
    tool_call: ToolCall
    reason: str
    undo_entry_id: str | None = None
    elapsed_ms: float = 0.0


ConfirmFn = Callable[[ConfirmationRequest], bool]


class PermissionGate:
    """Enforces MJ's 3-tier execution policy with non-downgradeable tool tiers."""

    def __init__(
        self,
        *,
        undo_log: UndoLog | None = None,
        kill_switch: KillSwitch | None = None,
        confirm_fn: ConfirmFn | None = None,
        confirm_timeout_seconds: float = 30.0,
        require_undo_log_for_tier1: bool = False,
        tool_tiers: dict[str, PermissionTier] | None = None,
    ) -> None:
        if confirm_timeout_seconds <= 0:
            raise ValueError("confirm_timeout_seconds must be positive")
        self._undo_log = undo_log
        self._kill_switch = kill_switch
        self._confirm_fn = confirm_fn
        self._confirm_timeout_seconds = float(confirm_timeout_seconds)
        self._require_undo_log_for_tier1 = require_undo_log_for_tier1
        self._tool_tiers = dict(DEFAULT_TOOL_TIERS)
        if tool_tiers:
            self._tool_tiers.update(tool_tiers)

    def effective_tier(self, tool_call: ToolCall) -> PermissionTier:
        """Return max(call.tier, policy_tier) so callers cannot downgrade risk."""
        policy_tier = self._tool_tiers.get(tool_call.tool, PermissionTier.TIER_2)
        return PermissionTier(max(int(tool_call.tier), int(policy_tier)))

    def evaluate(
        self,
        tool_call: ToolCall,
        *,
        undo_spec: UndoSpec | None = None,
    ) -> GateDecision:
        """Evaluate a ToolCall against KillSwitch, Tier policy, UndoLog, and confirmation."""
        start = time.monotonic()
        tier = self.effective_tier(tool_call)

        if self._kill_switch is not None and self._kill_switch.is_triggered:
            return GateDecision(
                allowed=False,
                status=GateStatus.ABORTED_KILL_SWITCH,
                tier=tier,
                tool_call=tool_call,
                reason=f"Kill switch active: {self._kill_switch.reason or 'emergency_stop'}",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )

        if tier == PermissionTier.TIER_0:
            return GateDecision(
                allowed=True,
                status=GateStatus.ALLOWED_TIER_0,
                tier=tier,
                tool_call=tool_call,
                reason="Safe read-only action auto-allowed",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )

        if tier == PermissionTier.TIER_1:
            undo_id: str | None = None
            if self._undo_log is not None:
                spec = undo_spec or UndoSpec(
                    action_type=tool_call.tool,
                    target=str(tool_call.args.get("target") or tool_call.args.get("path") or ""),
                    undo_payload=dict(tool_call.args),
                )
                entry = self._undo_log.record(spec.action_type, spec.target, spec.undo_payload)
                undo_id = entry.action_id
            elif self._require_undo_log_for_tier1:
                return GateDecision(
                    allowed=False,
                    status=GateStatus.DENIED_MISSING_UNDO_LOG,
                    tier=tier,
                    tool_call=tool_call,
                    reason="Tier 1 action requires an UndoLog to guarantee reversibility",
                    elapsed_ms=(time.monotonic() - start) * 1000.0,
                )
            return GateDecision(
                allowed=True,
                status=GateStatus.ALLOWED_TIER_1,
                tier=tier,
                tool_call=tool_call,
                reason="Reversible action allowed with undo tracking",
                undo_entry_id=undo_id,
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )

        # Tier 2: destructive hard-stop requiring explicit confirmation with timeout
        if self._confirm_fn is None:
            return GateDecision(
                allowed=False,
                status=GateStatus.DENIED_NO_CONFIRMER,
                tier=tier,
                tool_call=tool_call,
                reason="Tier 2 destructive action blocked: no confirmation handler configured",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )

        request = ConfirmationRequest(
            tool_call=tool_call,
            tier=tier,
            timeout_seconds=self._confirm_timeout_seconds,
            summary=f"Confirm destructive action '{tool_call.tool}' ({tool_call.reason or 'no reason'})",
        )
        return self._await_confirmation(request, start)

    def _await_confirmation(
        self,
        request: ConfirmationRequest,
        start: float,
    ) -> GateDecision:
        done = threading.Event()
        result_box: dict[str, Any] = {}

        def _run_confirm() -> None:
            try:
                result_box["value"] = self._confirm_fn(request)  # type: ignore[misc]
            except Exception as exc:  # noqa: BLE001 - surface confirmer errors as fail-closed denial
                result_box["error"] = exc
            finally:
                done.set()

        thread = threading.Thread(target=_run_confirm, daemon=True)
        thread.start()

        deadline = start + request.timeout_seconds
        poll_interval = min(0.02, request.timeout_seconds / 10.0)

        while not done.is_set():
            if self._kill_switch is not None and self._kill_switch.is_triggered:
                return GateDecision(
                    allowed=False,
                    status=GateStatus.ABORTED_KILL_SWITCH,
                    tier=request.tier,
                    tool_call=request.tool_call,
                    reason="Kill switch triggered during Tier 2 confirmation wait",
                    elapsed_ms=(time.monotonic() - start) * 1000.0,
                )
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return GateDecision(
                    allowed=False,
                    status=GateStatus.DENIED_TIMEOUT,
                    tier=request.tier,
                    tool_call=request.tool_call,
                    reason=f"Confirmation timed out after {request.timeout_seconds:.2f}s (auto-cancelled)",
                    elapsed_ms=(time.monotonic() - start) * 1000.0,
                )
            done.wait(timeout=min(poll_interval, remaining))

        if "error" in result_box:
            return GateDecision(
                allowed=False,
                status=GateStatus.DENIED_INVALID_RESPONSE,
                tier=request.tier,
                tool_call=request.tool_call,
                reason=f"Confirmation handler raised error: {result_box['error']}",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )

        verdict = result_box.get("value")
        # Require exact boolean True — reject truthy strings like "yes" or ints like 1.
        if verdict is True:
            return GateDecision(
                allowed=True,
                status=GateStatus.ALLOWED_TIER_2_CONFIRMED,
                tier=request.tier,
                tool_call=request.tool_call,
                reason="Explicit user confirmation received",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )
        if verdict is False:
            return GateDecision(
                allowed=False,
                status=GateStatus.DENIED_USER,
                tier=request.tier,
                tool_call=request.tool_call,
                reason="User explicitly denied destructive action",
                elapsed_ms=(time.monotonic() - start) * 1000.0,
            )
        return GateDecision(
            allowed=False,
            status=GateStatus.DENIED_INVALID_RESPONSE,
            tier=request.tier,
            tool_call=request.tool_call,
            reason=f"Invalid confirmation response type: {type(verdict).__name__}",
            elapsed_ms=(time.monotonic() - start) * 1000.0,
        )

    def execute(
        self,
        tool_call: ToolCall,
        executor: Callable[[ToolCall], Any],
        *,
        undo_spec: UndoSpec | None = None,
    ) -> tuple[GateDecision, Any]:
        """Evaluate policy, check kill switch, then run executor only if allowed."""
        decision = self.evaluate(tool_call, undo_spec=undo_spec)
        if not decision.allowed:
            if decision.status == GateStatus.ABORTED_KILL_SWITCH:
                raise KillSwitchTriggeredError(decision.reason)
            raise PermissionDeniedError(decision)
        if self._kill_switch is not None:
            self._kill_switch.check()
        return decision, executor(tool_call)


__all__ = [
    "DEFAULT_TOOL_TIERS",
    "ConfirmationRequest",
    "GateDecision",
    "GateStatus",
    "PermissionDeniedError",
    "PermissionGate",
    "UndoSpec",
]
