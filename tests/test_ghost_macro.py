"""Tests for GhostMacroRecorder and HUD overlay state machine."""

from __future__ import annotations

import json
import sys
import threading
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from mj.macros import (
    GhostMacroError,
    GhostMacroRecorder,
    classify_sensitivity_reason,
    is_sensitive_window,
)
from mj.ui import (
    AMBER_ACCENT_HEX,
    DroppedItemPayload,
    HUDOverlayController,
    HUDState,
    HUDStateMachine,
)


@pytest.mark.parametrize(
    ("app_name", "window_title", "expected_category"),
    [
        ("1Password", "Personal Vault", "password_manager"),
        ("Bitwarden", "Logins", "password_manager"),
        ("KeePassXC", "passwords.kdbx", "password_manager"),
        ("Windows Terminal", "PowerShell", "terminal"),
        ("pwsh", "C:\\dev", "terminal"),
        ("cmd.exe", "Administrator: Command Prompt", "terminal"),
        ("iTerm2", "zsh", "terminal"),
        ("Chrome", "Sign in - Google Accounts", "auth_or_sensitive"),
        ("Edge", "InPrivate Browsing", "auth_or_sensitive"),
        ("Authy", "2FA Authenticator", "auth_or_sensitive"),
    ],
)
def test_sensitive_window_detection(
    app_name: str, window_title: str, expected_category: str
) -> None:
    assert is_sensitive_window(app_name, window_title) is True
    assert classify_sensitivity_reason(app_name, window_title) == expected_category


def test_non_sensitive_window_allowed() -> None:
    assert is_sensitive_window("Notepad", "meeting_notes.txt") is False
    assert classify_sensitivity_reason("VS Code", "readme.md") is None


def test_never_records_steps_in_sensitive_windows(tmp_path: Path) -> None:
    storage = tmp_path / "macros.json"
    recorder = GhostMacroRecorder(storage_path=storage)
    macro_id = recorder.start_recording("Morning Prep")

    s1 = recorder.record_step(
        "open_app",
        "Notion",
        app_name="Desktop",
        window_title="Home",
        description="Open Notion workspace",
    )
    assert s1 is not None

    # Password manager keystroke MUST be dropped
    blocked_pm = recorder.record_step(
        "type_text",
        "master_input",
        app_name="1Password",
        window_title="Unlock 1Password",
        parameters={"text": "super-secret-master-password"},
    )
    assert blocked_pm is None

    # Terminal keystroke MUST be dropped
    blocked_term = recorder.record_step(
        "keystroke",
        "shell",
        app_name="Windows Terminal",
        window_title="PowerShell 7",
        parameters={"keys": "curl -H 'Authorization: Bearer secret'"},
    )
    assert blocked_term is None

    # Auth window MUST be dropped
    blocked_auth = recorder.record_step(
        "type_text",
        "otp_box",
        app_name="Browser",
        window_title="Login - 2FA Verification",
        parameters={"otp": "123456"},
    )
    assert blocked_auth is None

    workflow = recorder.stop_recording()
    assert len(workflow.steps) == 1
    assert recorder.skipped_sensitive_count == 3

    persisted_text = storage.read_text(encoding="utf-8")
    assert "super-secret-master-password" not in persisted_text
    assert "Bearer secret" not in persisted_text
    assert "123456" not in persisted_text
    assert recorder.get_macro(macro_id).name == "Morning Prep"


def test_secret_and_raw_keystroke_params_stripped(tmp_path: Path) -> None:
    recorder = GhostMacroRecorder(storage_path=tmp_path / "macros.json")
    recorder.start_recording("Safe Notes")
    step = recorder.record_step(
        "type_text",
        "note_body",
        app_name="Notepad",
        window_title="notes.txt",
        parameters={
            "text": "should not persist raw text",
            "password": "hidden",
            "api_key": "sk-test",
            "field_label": "Summary",
        },
    )
    assert step is not None
    assert step.parameters == {"field_label": "Summary"}
    recorder.stop_recording()


def test_json_persistence_and_reload(tmp_path: Path) -> None:
    storage = tmp_path / "macros.json"
    rec1 = GhostMacroRecorder(storage_path=storage)
    mid = rec1.start_recording("Standup", description="Open standup tools")
    rec1.record_step("open_app", "Calendar", app_name="Desktop", window_title="Home")
    rec1.record_step("open_app", "Slack", app_name="Desktop", window_title="Home")
    rec1.stop_recording()

    assert storage.exists()
    data = json.loads(storage.read_text(encoding="utf-8"))
    assert mid in data["macros"]

    rec2 = GhostMacroRecorder(storage_path=storage)
    loaded = rec2.get_macro(mid)
    assert loaded.name == "Standup"
    assert len(loaded.steps) == 2
    assert loaded.steps[0].target == "Calendar"
    assert loaded.steps[1].target == "Slack"


def test_dry_run_preview_flags_state_changing_steps(tmp_path: Path) -> None:
    recorder = GhostMacroRecorder(storage_path=tmp_path / "macros.json")
    mid = recorder.start_recording("Cleanup")
    recorder.record_step("open_app", "Explorer", description="Open Downloads folder")
    recorder.record_step("delete", "temp_export.csv", description="Delete stale export")
    recorder.stop_recording()

    preview = recorder.dry_run(mid)
    assert preview.total_steps == 2
    assert preview.requires_confirmation is True
    assert len(preview.warnings) == 1
    assert "Open Downloads folder" in preview.lines[0]
    assert "Delete stale export" in preview.lines[1]


def test_single_command_deletion_by_id_and_index(tmp_path: Path) -> None:
    storage = tmp_path / "macros.json"
    recorder = GhostMacroRecorder(storage_path=storage)
    mid = recorder.start_recording("Edit Me")
    s1 = recorder.record_step("open_app", "A")
    s2 = recorder.record_step("open_app", "B")
    s3 = recorder.record_step("open_app", "C")
    assert s1 and s2 and s3
    recorder.stop_recording()

    removed_by_id = recorder.delete_step(mid, s2.step_id)
    assert removed_by_id.target == "B"
    assert [s.target for s in recorder.get_macro(mid).steps] == ["A", "C"]

    removed_by_idx = recorder.delete_step(mid, 0)
    assert removed_by_idx.target == "A"
    assert [s.target for s in recorder.get_macro(mid).steps] == ["C"]

    # Persistence check after reload
    reloaded = GhostMacroRecorder(storage_path=storage)
    assert [s.target for s in reloaded.get_macro(mid).steps] == ["C"]

    with pytest.raises(GhostMacroError):
        reloaded.delete_step(mid, "nonexistent-step")


def test_delete_macro(tmp_path: Path) -> None:
    storage = tmp_path / "macros.json"
    recorder = GhostMacroRecorder(storage_path=storage)
    mid = recorder.start_recording("Disposable")
    recorder.stop_recording()

    assert recorder.delete_macro(mid) is True
    assert recorder.delete_macro(mid) is False
    assert recorder.list_macros() == []


def test_hud_state_machine_and_amber_confirmation() -> None:
    sm = HUDStateMachine()
    assert sm.state == HUDState.IDLE

    sm.post_state(HUDState.LISTENING, "Listening...")
    sm.post_state(HUDState.THINKING, "Thinking...")
    sm.post_state(HUDState.SPEAKING, "Speaking...")
    events = sm.drain_events()
    assert [e.state for e in events] == [
        HUDState.LISTENING,
        HUDState.THINKING,
        HUDState.SPEAKING,
    ]
    assert sm.state == HUDState.SPEAKING

    with pytest.raises(ValueError, match="ConfirmationCard"):
        sm.post_state(HUDState.AWAITING_CONFIRMATION)

    card = sm.request_confirmation(
        title="Delete file",
        summary="Confirm moving report.pdf to Recycle Bin",
        action_preview="move report.pdf -> Recycle Bin",
        risk_tier=2,
    )
    assert sm.state == HUDState.AWAITING_CONFIRMATION
    assert card.accent_color == AMBER_ACCENT_HEX
    assert sm.active_confirmation == card

    assert sm.resolve_confirmation(card.card_id, approved=False) is True
    assert sm.state == HUDState.IDLE
    assert sm.active_confirmation is None

    assert sm.toggle_mute() == HUDState.MUTED
    assert sm.toggle_mute() == HUDState.IDLE


def test_hud_thread_safe_queue_and_quarantined_drop() -> None:
    seen: list[DroppedItemPayload] = []

    class FakeReader:
        def inspect(self, payload: DroppedItemPayload) -> str:
            seen.append(payload)
            return f"summary:{payload.display_label}"

    hud = HUDOverlayController(reader_handoff=FakeReader(), prefer_qt=False)
    assert hud.backend == "headless"

    def worker(idx: int) -> None:
        hud.state_machine.post_state(HUDState.LISTENING, f"msg-{idx}")

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(10)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    drained = hud.state_machine.drain_events()
    assert len(drained) == 10

    payload, result = hud.handle_drop(
        "https://example.com/article", source_kind="url", mime_type="text/uri-list"
    )
    assert payload.quarantined is True
    assert result == "summary:example.com"
    assert len(seen) == 1

    with pytest.raises(ValueError, match="Blocked URL scheme"):
        hud.handle_drop("javascript:alert(1)", source_kind="url")
