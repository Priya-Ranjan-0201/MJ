"""Failure-mode tests for PermissionGate and KillSwitch."""

from __future__ import annotations

import collections
import queue
import sys
import threading
import time
from pathlib import Path

import pytest

SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from mj.safety import (
    GateStatus,
    KillSwitch,
    KillSwitchTriggeredError,
    PermissionDeniedError,
    PermissionGate,
    PermissionTier,
    ToolCall,
    UndoLog,
    UndoSpec,
)


def test_tier_0_safe_action_auto_allowed() -> None:
    gate = PermissionGate()
    call = ToolCall(tool="get_time", tier=PermissionTier.TIER_0)
    decision, result = gate.execute(call, lambda c: "12:00")
    assert decision.allowed is True
    assert decision.status == GateStatus.ALLOWED_TIER_0
    assert result == "12:00"


def test_tier_1_records_undo_entry(tmp_path: Path) -> None:
    with UndoLog(tmp_path / "undo.db", hmac_key=b"test-key-0123456789abcdef") as log:
        gate = PermissionGate(undo_log=log, require_undo_log_for_tier1=True)
        call = ToolCall(tool="set_volume", args={"level": 40}, tier=PermissionTier.TIER_1)
        spec = UndoSpec(
            action_type="volume_change",
            target="system_volume",
            undo_payload={"previous_level": 75, "new_level": 40},
        )
        decision, result = gate.execute(call, lambda c: "ok", undo_spec=spec)
        assert decision.allowed is True
        assert decision.status == GateStatus.ALLOWED_TIER_1
        assert decision.undo_entry_id is not None
        assert result == "ok"
        entry = log.get(decision.undo_entry_id)
        assert entry is not None
        assert entry.undo_payload["previous_level"] == 75


def test_tier_1_denied_when_undo_log_required_and_missing() -> None:
    gate = PermissionGate(undo_log=None, require_undo_log_for_tier1=True)
    call = ToolCall(tool="create_note", args={"path": "note.txt"}, tier=PermissionTier.TIER_1)
    with pytest.raises(PermissionDeniedError) as exc_info:
        gate.execute(call, lambda c: "should-not-run")
    assert exc_info.value.decision.status == GateStatus.DENIED_MISSING_UNDO_LOG


def test_tier_2_blocked_without_confirmer() -> None:
    gate = PermissionGate()
    call = ToolCall(tool="delete_file", args={"path": "a.txt"}, tier=PermissionTier.TIER_2)
    ran = False

    def _exec(_: ToolCall) -> None:
        nonlocal ran
        ran = True

    with pytest.raises(PermissionDeniedError) as exc_info:
        gate.execute(call, _exec)
    assert exc_info.value.decision.status == GateStatus.DENIED_NO_CONFIRMER
    assert ran is False


def test_tier_2_cannot_be_downgraded_to_tier_0() -> None:
    gate = PermissionGate()
    sneaky = ToolCall(tool="delete_file", args={"path": "important.doc"}, tier=PermissionTier.TIER_0)
    decision = gate.evaluate(sneaky)
    assert decision.allowed is False
    assert decision.tier == PermissionTier.TIER_2
    assert decision.status == GateStatus.DENIED_NO_CONFIRMER


def test_tier_2_explicit_true_confirm_allows_and_false_denies() -> None:
    allow_gate = PermissionGate(confirm_fn=lambda req: True, confirm_timeout_seconds=1.0)
    call = ToolCall(tool="send_email", args={"to": "user@example.com"}, tier=PermissionTier.TIER_2)
    decision = allow_gate.evaluate(call)
    assert decision.allowed is True
    assert decision.status == GateStatus.ALLOWED_TIER_2_CONFIRMED

    deny_gate = PermissionGate(confirm_fn=lambda req: False, confirm_timeout_seconds=1.0)
    denied = deny_gate.evaluate(call)
    assert denied.allowed is False
    assert denied.status == GateStatus.DENIED_USER


@pytest.mark.parametrize("bad_verdict", ["yes", 1, None, {"ok": True}])
def test_tier_2_rejects_non_boolean_truthy_confirm_responses(bad_verdict: object) -> None:
    gate = PermissionGate(
        confirm_fn=lambda req: bad_verdict,  # type: ignore[arg-type, return-value]
        confirm_timeout_seconds=1.0,
    )
    call = ToolCall(tool="delete_directory", args={"path": "tmp"}, tier=PermissionTier.TIER_2)
    decision = gate.evaluate(call)
    assert decision.allowed is False
    assert decision.status == GateStatus.DENIED_INVALID_RESPONSE


def test_tier_2_timeout_auto_cancels() -> None:
    def _slow_confirm(_: object) -> bool:
        time.sleep(0.5)
        return True

    gate = PermissionGate(confirm_fn=_slow_confirm, confirm_timeout_seconds=0.08)
    call = ToolCall(tool="empty_trash", tier=PermissionTier.TIER_2)
    decision = gate.evaluate(call)
    assert decision.allowed is False
    assert decision.status == GateStatus.DENIED_TIMEOUT


def test_kill_switch_stops_gate_and_clears_queues_and_runs_callbacks() -> None:
    ks = KillSwitch()
    q: queue.Queue[str] = queue.Queue()
    dq: collections.deque[str] = collections.deque(["x", "y"])
    q.put("a")
    q.put("b")
    ks.register_queue(q)
    ks.register_queue(dq)

    callback_events: list[str] = []

    def _broken_cb() -> None:
        raise RuntimeError("callback failure must not halt abort")

    def _good_cb() -> None:
        callback_events.append("stopped")

    ks.register_callback(_broken_cb)
    ks.register_callback(_good_cb)

    drained = ks.trigger(reason="user_hotkey")
    assert drained == 4
    assert q.empty()
    assert len(dq) == 0
    assert callback_events == ["stopped"]
    assert ks.is_triggered is True
    assert ks.reason == "user_hotkey"

    gate = PermissionGate(kill_switch=ks)
    with pytest.raises(KillSwitchTriggeredError):
        gate.execute(ToolCall(tool="get_time"), lambda c: "12:00")

    ks.reset()
    assert ks.is_triggered is False
    decision = gate.evaluate(ToolCall(tool="get_time"))
    assert decision.allowed is True


def test_kill_switch_aborts_pending_tier_2_confirmation() -> None:
    ks = KillSwitch()

    def _wait_and_approve(_: object) -> bool:
        time.sleep(0.4)
        return True

    gate = PermissionGate(
        kill_switch=ks,
        confirm_fn=_wait_and_approve,
        confirm_timeout_seconds=2.0,
    )
    call = ToolCall(tool="kill_process", args={"pid": 1234}, tier=PermissionTier.TIER_2)

    def _fire_kill() -> None:
        time.sleep(0.05)
        ks.trigger("emergency")

    t = threading.Thread(target=_fire_kill, daemon=True)
    t.start()
    decision = gate.evaluate(call)
    t.join(timeout=1.0)
    assert decision.allowed is False
    assert decision.status == GateStatus.ABORTED_KILL_SWITCH
