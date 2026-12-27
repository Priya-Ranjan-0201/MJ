"""Failure-mode tests for SQLite WAL UndoLog with HMAC integrity verification."""

from __future__ import annotations

import hashlib
import sqlite3
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from mj.safety import UndoActionError, UndoIntegrityError, UndoLog

HMAC_KEY = b"unit-test-hmac-key-0123456789abcd"


def test_wal_mode_and_file_move_undo(tmp_path: Path) -> None:
    db_path = tmp_path / "undo_history.db"
    src = tmp_path / "original.txt"
    dst = tmp_path / "moved" / "renamed.txt"
    src.write_text("hello mj", encoding="utf-8")
    dst.parent.mkdir(parents=True)
    src.rename(dst)

    with UndoLog(db_path, hmac_key=HMAC_KEY) as log:
        assert log.journal_mode() == "wal"
        entry = log.record(
            "file_move",
            str(dst),
            {"src": str(src), "dst": str(dst)},
        )
        assert log.verify_entry(entry) is True
        res = log.undo(entry.action_id)
        assert res.reverted is True
        assert src.exists()
        assert src.read_text(encoding="utf-8") == "hello mj"
        assert not dst.exists()
        # Idempotent double-undo returns reverted=False
        second = log.undo(entry.action_id)
        assert second.reverted is False


def test_note_create_undo_and_modified_content_refusal(tmp_path: Path) -> None:
    note = tmp_path / "note.md"
    content = b"Buy milk"
    note.write_bytes(content)
    digest = hashlib.sha256(content).hexdigest()

    with UndoLog(tmp_path / "undo.db", hmac_key=HMAC_KEY) as log:
        entry = log.record(
            "note_create",
            str(note),
            {"note_path": str(note), "content_sha256": digest},
        )
        # Modify the note after creation — undo must refuse unsafe deletion.
        note.write_bytes(b"User added important text")
        with pytest.raises(UndoActionError):
            log.undo(entry.action_id)
        assert note.exists()

        # Restore original content — undo now succeeds cleanly.
        note.write_bytes(content)
        res = log.undo(entry.action_id)
        assert res.reverted is True
        assert not note.exists()


def test_volume_change_undo_invokes_callback(tmp_path: Path) -> None:
    levels: list[int | float] = []
    with UndoLog(
        tmp_path / "undo.db",
        hmac_key=HMAC_KEY,
        volume_setter=levels.append,
    ) as log:
        entry = log.record("volume_change", "system_volume", {"previous_level": 65})
        res = log.undo_last()
        assert res is not None
        assert res.action_id == entry.action_id
        assert res.reverted is True
        assert levels == [65]


def test_hmac_tamper_detection_blocks_read_and_undo(tmp_path: Path) -> None:
    db_path = tmp_path / "undo.db"
    with UndoLog(db_path, hmac_key=HMAC_KEY) as log:
        entry = log.record(
            "volume_change",
            "system_volume",
            {"previous_level": 50},
        )

    # Simulate an attacker mutating the payload directly in SQLite.
    conn = sqlite3.connect(str(db_path))
    conn.execute(
        "UPDATE undo_history SET payload_json = ? WHERE action_id = ?;",
        ('{"previous_level":100}', entry.action_id),
    )
    conn.commit()
    conn.close()

    with UndoLog(db_path, hmac_key=HMAC_KEY) as log:
        with pytest.raises(UndoIntegrityError):
            log.get(entry.action_id)
        with pytest.raises(UndoIntegrityError):
            log.undo(entry.action_id)


def test_prune_removes_old_and_excess_entries(tmp_path: Path) -> None:
    db_path = tmp_path / "undo.db"
    with UndoLog(db_path, hmac_key=HMAC_KEY) as log:
        for i in range(6):
            log.record("volume_change", f"v{i}", {"previous_level": i * 10})

        # Backdate first 2 entries beyond 30 days.
        old_ts = (datetime.now(UTC) - timedelta(days=45)).isoformat()
        conn = sqlite3.connect(str(db_path))
        conn.execute(
            "UPDATE undo_history SET created_at = ? WHERE seq IN (1, 2);",
            (old_ts,),
        )
        conn.commit()
        conn.close()

        removed = log.prune(max_age_days=30, max_entries=3)
        assert removed == 3
        remaining = log.list_entries(limit=10, include_undone=True, verify=False)
        assert len(remaining) == 3
