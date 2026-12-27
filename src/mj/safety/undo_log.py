"""SQLite WAL undo history log with HMAC-SHA256 integrity verification.

Default path: ~/.mj/undo_history.db (configurable via db_path).
Built-in inverse handlers:
  - file_move / file_rename: restores moved/renamed file back to original path
  - note_create: deletes a note file created by MJ
  - volume_change: calls an injected volume_setter callback (no shell calls)
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import shutil
import sqlite3
import threading
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Self

DEFAULT_UNDO_DB_PATH = Path.home() / ".mj" / "undo_history.db"


class UndoIntegrityError(RuntimeError):
    """Raised when an undo log entry fails HMAC integrity verification."""


class UndoActionError(RuntimeError):
    """Raised when an undo inverse handler cannot safely revert an action."""


@dataclass(frozen=True)
class UndoEntry:
    action_id: str
    action_type: str
    target: str
    undo_payload: dict[str, Any]
    created_at: str
    status: str
    signature: str


@dataclass(frozen=True)
class UndoResult:
    action_id: str
    action_type: str
    target: str
    reverted: bool
    detail: str


InverseHandler = Callable[[UndoEntry], str]


def _utc_now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _canonical_json(data: dict[str, Any]) -> str:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _compute_signature(
    key: bytes,
    *,
    action_id: str,
    action_type: str,
    target: str,
    payload_json: str,
    created_at: str,
    status: str,
) -> str:
    message = _canonical_json(
        {
            "action_id": action_id,
            "action_type": action_type,
            "target": target,
            "payload_json": payload_json,
            "created_at": created_at,
            "status": status,
        }
    ).encode("utf-8")
    return hmac.new(key, message, hashlib.sha256).hexdigest()


def _load_or_create_key(db_path: Path, explicit_key: bytes | None) -> bytes:
    if explicit_key is not None:
        if len(explicit_key) < 16:
            raise ValueError("HMAC key must be at least 16 bytes")
        return bytes(explicit_key)

    env_key = os.environ.get("MJ_UNDO_HMAC_KEY")
    if env_key:
        raw = env_key.encode("utf-8")
        return hashlib.sha256(raw).digest()

    key_path = db_path.parent / "undo_hmac.key"
    if key_path.exists():
        data = key_path.read_bytes().strip()
        if len(data) >= 32:
            return bytes.fromhex(data.decode("ascii")) if len(data) == 64 else data

    db_path.parent.mkdir(parents=True, exist_ok=True)
    new_key = secrets.token_bytes(32)
    key_path.write_bytes(new_key.hex().encode("ascii"))
    try:
        os.chmod(key_path, 0o600)
    except OSError:
        # Windows ACLs may ignore POSIX chmod; safe to continue.
        pass
    return new_key


class UndoLog:
    """Thread-safe SQLite WAL undo log with per-row HMAC-SHA256 verification."""

    def __init__(
        self,
        db_path: str | Path | None = None,
        *,
        hmac_key: bytes | None = None,
        volume_setter: Callable[[int | float], None] | None = None,
    ) -> None:
        self.db_path = Path(db_path) if db_path is not None else DEFAULT_UNDO_DB_PATH
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._hmac_key = _load_or_create_key(self.db_path, hmac_key)
        self._volume_setter = volume_setter
        self._lock = threading.RLock()
        self._handlers: dict[str, InverseHandler] = {}

        self._conn = sqlite3.connect(
            str(self.db_path),
            check_same_thread=False,
            isolation_level=None,
        )
        self._conn.row_factory = sqlite3.Row
        self._configure_pragmas()
        self._init_schema()
        self._register_default_handlers()

    def _configure_pragmas(self) -> None:
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute("PRAGMA busy_timeout=5000;")
            self._conn.execute("PRAGMA foreign_keys=ON;")

    def _init_schema(self) -> None:
        with self._lock:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS undo_history (
                    seq INTEGER PRIMARY KEY AUTOINCREMENT,
                    action_id TEXT NOT NULL UNIQUE,
                    action_type TEXT NOT NULL,
                    target TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    status TEXT NOT NULL,
                    signature TEXT NOT NULL
                );
                """
            )
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_undo_created_at ON undo_history(created_at);"
            )
            self._conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_undo_status ON undo_history(status);"
            )

    def _register_default_handlers(self) -> None:
        self.register_handler("file_move", self._inverse_file_move)
        self.register_handler("file_rename", self._inverse_file_move)
        self.register_handler("note_create", self._inverse_note_create)
        self.register_handler("volume_change", self._inverse_volume_change)

    def register_handler(self, action_type: str, handler: InverseHandler) -> None:
        with self._lock:
            self._handlers[action_type] = handler

    def _sign_row(
        self,
        *,
        action_id: str,
        action_type: str,
        target: str,
        payload_json: str,
        created_at: str,
        status: str,
    ) -> str:
        return _compute_signature(
            self._hmac_key,
            action_id=action_id,
            action_type=action_type,
            target=target,
            payload_json=payload_json,
            created_at=created_at,
            status=status,
        )

    def _row_to_entry(self, row: sqlite3.Row, *, verify: bool) -> UndoEntry:
        payload_json = row["payload_json"]
        if verify:
            expected = self._sign_row(
                action_id=row["action_id"],
                action_type=row["action_type"],
                target=row["target"],
                payload_json=payload_json,
                created_at=row["created_at"],
                status=row["status"],
            )
            if not hmac.compare_digest(expected, row["signature"]):
                raise UndoIntegrityError(
                    f"HMAC integrity check failed for undo entry {row['action_id']!r}"
                )
        payload = json.loads(payload_json)
        return UndoEntry(
            action_id=row["action_id"],
            action_type=row["action_type"],
            target=row["target"],
            undo_payload=payload,
            created_at=row["created_at"],
            status=row["status"],
            signature=row["signature"],
        )

    def record(
        self,
        action_type: str,
        target: str,
        undo_payload: dict[str, Any],
        *,
        action_id: str | None = None,
    ) -> UndoEntry:
        """Record a reversible action with an HMAC-SHA256 signature."""
        if not action_type or not isinstance(action_type, str):
            raise ValueError("action_type must be a non-empty string")
        if not isinstance(target, str):
            raise TypeError("target must be a string")
        if not isinstance(undo_payload, dict):
            raise TypeError("undo_payload must be a dictionary")

        aid = action_id or uuid.uuid4().hex[:16]
        created_at = _utc_now_iso()
        status = "pending"
        payload_json = _canonical_json(undo_payload)
        sig = self._sign_row(
            action_id=aid,
            action_type=action_type,
            target=target,
            payload_json=payload_json,
            created_at=created_at,
            status=status,
        )

        with self._lock:
            self._conn.execute(
                """
                INSERT INTO undo_history
                    (action_id, action_type, target, payload_json, created_at, status, signature)
                VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (aid, action_type, target, payload_json, created_at, status, sig),
            )

        return UndoEntry(
            action_id=aid,
            action_type=action_type,
            target=target,
            undo_payload=dict(undo_payload),
            created_at=created_at,
            status=status,
            signature=sig,
        )

    def get(self, action_id: str, *, verify: bool = True) -> UndoEntry | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM undo_history WHERE action_id = ?;",
                (action_id,),
            ).fetchone()
        if row is None:
            return None
        return self._row_to_entry(row, verify=verify)

    def list_entries(
        self,
        *,
        limit: int = 50,
        include_undone: bool = False,
        verify: bool = True,
    ) -> list[UndoEntry]:
        with self._lock:
            if include_undone:
                rows = self._conn.execute(
                    "SELECT * FROM undo_history ORDER BY seq DESC LIMIT ?;",
                    (max(1, int(limit)),),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM undo_history WHERE status = 'pending' ORDER BY seq DESC LIMIT ?;",
                    (max(1, int(limit)),),
                ).fetchall()
        return [self._row_to_entry(r, verify=verify) for r in rows]

    def verify_entry(self, entry: UndoEntry) -> bool:
        expected = self._sign_row(
            action_id=entry.action_id,
            action_type=entry.action_type,
            target=entry.target,
            payload_json=_canonical_json(entry.undo_payload),
            created_at=entry.created_at,
            status=entry.status,
        )
        return hmac.compare_digest(expected, entry.signature)

    def undo(self, action_id: str) -> UndoResult:
        """Verify HMAC integrity and invoke the inverse handler for an action."""
        entry = self.get(action_id, verify=True)
        if entry is None:
            raise UndoActionError(f"Undo entry not found: {action_id!r}")
        if entry.status == "undone":
            return UndoResult(
                action_id=entry.action_id,
                action_type=entry.action_type,
                target=entry.target,
                reverted=False,
                detail="Action already undone",
            )

        with self._lock:
            handler = self._handlers.get(entry.action_type)
        if handler is None:
            raise UndoActionError(
                f"No inverse handler registered for action_type={entry.action_type!r}"
            )

        detail = handler(entry)

        new_status = "undone"
        payload_json = _canonical_json(entry.undo_payload)
        new_sig = self._sign_row(
            action_id=entry.action_id,
            action_type=entry.action_type,
            target=entry.target,
            payload_json=payload_json,
            created_at=entry.created_at,
            status=new_status,
        )
        with self._lock:
            self._conn.execute(
                "UPDATE undo_history SET status = ?, signature = ? WHERE action_id = ?;",
                (new_status, new_sig, entry.action_id),
            )

        return UndoResult(
            action_id=entry.action_id,
            action_type=entry.action_type,
            target=entry.target,
            reverted=True,
            detail=detail,
        )

    def undo_last(self) -> UndoResult | None:
        """Undo the most recent pending action, verifying its HMAC first."""
        with self._lock:
            row = self._conn.execute(
                "SELECT action_id FROM undo_history WHERE status = 'pending' ORDER BY seq DESC LIMIT 1;"
            ).fetchone()
        if row is None:
            return None
        return self.undo(row["action_id"])

    def prune(self, *, max_age_days: int = 30, max_entries: int = 500) -> int:
        """Delete old or excess entries for bounded disk retention."""
        deleted = 0
        with self._lock:
            if max_age_days >= 0:
                cutoff = (datetime.now(UTC) - timedelta(days=max_age_days)).isoformat()
                cur = self._conn.execute(
                    "DELETE FROM undo_history WHERE created_at < ?;",
                    (cutoff,),
                )
                deleted += cur.rowcount or 0
            if max_entries >= 0:
                cur = self._conn.execute(
                    """
                    DELETE FROM undo_history
                    WHERE seq NOT IN (
                        SELECT seq FROM undo_history ORDER BY seq DESC LIMIT ?
                    );
                    """,
                    (max_entries,),
                )
                deleted += cur.rowcount or 0
        return deleted

    def _inverse_file_move(self, entry: UndoEntry) -> str:
        src = Path(entry.undo_payload["src"])
        dst = Path(entry.undo_payload["dst"])
        if not dst.exists():
            raise UndoActionError(f"Cannot restore missing destination file: {dst}")
        if src.exists():
            raise UndoActionError(f"Refusing to overwrite existing original path: {src}")
        src.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(dst), str(src))
        return f"Restored {dst} -> {src}"

    def _inverse_note_create(self, entry: UndoEntry) -> str:
        note_path = Path(entry.undo_payload["note_path"])
        if not note_path.exists():
            raise UndoActionError(f"Note file no longer exists: {note_path}")
        if note_path.is_dir():
            raise UndoActionError(f"Refusing to delete directory as note: {note_path}")
        expected_sha256 = entry.undo_payload.get("content_sha256")
        if expected_sha256:
            actual = hashlib.sha256(note_path.read_bytes()).hexdigest()
            if not hmac.compare_digest(actual, expected_sha256):
                raise UndoActionError(
                    f"Note content modified since creation; refusing unsafe delete: {note_path}"
                )
        note_path.unlink()
        return f"Deleted created note: {note_path}"

    def _inverse_volume_change(self, entry: UndoEntry) -> str:
        if self._volume_setter is None:
            raise UndoActionError("No volume_setter callback configured for volume_change undo")
        prev = entry.undo_payload["previous_level"]
        if not isinstance(prev, (int, float)) or not (0 <= prev <= 100):
            raise UndoActionError(f"Invalid previous volume level: {prev!r}")
        self._volume_setter(prev)
        return f"Restored volume to {prev}"

    def journal_mode(self) -> str:
        with self._lock:
            row = self._conn.execute("PRAGMA journal_mode;").fetchone()
        return str(row[0]).lower() if row else ""

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()


__all__ = [
    "DEFAULT_UNDO_DB_PATH",
    "UndoActionError",
    "UndoEntry",
    "UndoIntegrityError",
    "UndoLog",
    "UndoResult",
]
