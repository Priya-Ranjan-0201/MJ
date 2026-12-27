"""HUD state machine, thread-safe event queue, and Quarantined Reader handoff.

Designed to work cleanly without PySide6 installed (graceful headless fallback,
no hard Qt import crash).
"""

from __future__ import annotations

import queue
import threading
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import urlparse

try:
    import PySide6 as _PYSIDE6  # type: ignore[import-not-found]

    HAS_PYSIDE6 = True
except ImportError:
    _PYSIDE6 = None
    HAS_PYSIDE6 = False

AMBER_ACCENT_HEX = "#F59E0B"
ALLOWED_DROP_SCHEMES: frozenset[str] = frozenset({"http", "https"})
MAX_DROP_BYTES = 1_048_576  # 1 MiB


class HUDState(StrEnum):
    """Finite HUD overlay states."""

    IDLE = "IDLE"
    LISTENING = "LISTENING"
    THINKING = "THINKING"
    SPEAKING = "SPEAKING"
    AWAITING_CONFIRMATION = "AWAITING_CONFIRMATION"
    ERROR = "ERROR"
    MUTED = "MUTED"


def _utc_now_iso() -> str:
    return datetime.now(tz=UTC).isoformat()


@dataclass(frozen=True)
class ConfirmationCard:
    """Amber preview card displayed while in ``AWAITING_CONFIRMATION``."""

    card_id: str
    title: str
    summary: str
    action_preview: str
    risk_tier: int = 2
    accent_color: str = AMBER_ACCENT_HEX
    timeout_seconds: float = 30.0
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class DroppedItemPayload:
    """Sanitized drag-and-drop payload handed off to the Quarantined Reader."""

    source_kind: str
    display_label: str
    content: str
    mime_type: str
    size_bytes: int
    quarantined: bool = True


@dataclass(frozen=True)
class HUDEvent:
    """Immutable state transition event pushed onto the thread-safe HUD queue."""

    state: HUDState
    message: str = ""
    confirmation_card: ConfirmationCard | None = None
    error_detail: str = ""
    timestamp: str = field(default_factory=_utc_now_iso)


class QuarantinedReaderHandoff(Protocol):
    """Protocol implemented by the tool-less Quarantined Reader."""

    def inspect(self, payload: DroppedItemPayload) -> Any:
        """Analyze untrusted dropped content without emitting OS tool calls."""
        ...


HUDListener = Callable[[HUDEvent], None]


class HUDStateMachine:
    """Thread-safe HUD state machine backed by a FIFO event queue."""

    def __init__(self, initial_state: HUDState = HUDState.IDLE) -> None:
        self._lock = threading.RLock()
        self._state: HUDState = initial_state
        self._active_confirmation: ConfirmationCard | None = None
        self._last_error: str = ""
        self._history: list[HUDEvent] = []
        self._listeners: list[HUDListener] = []
        self.event_queue: queue.Queue[HUDEvent] = queue.Queue()

    @property
    def state(self) -> HUDState:
        with self._lock:
            return self._state

    @property
    def active_confirmation(self) -> ConfirmationCard | None:
        with self._lock:
            return self._active_confirmation

    @property
    def last_error(self) -> str:
        with self._lock:
            return self._last_error

    @property
    def history(self) -> list[HUDEvent]:
        with self._lock:
            return list(self._history)

    def subscribe(self, listener: HUDListener) -> None:
        with self._lock:
            self._listeners.append(listener)

    def post_state(
        self,
        state: HUDState,
        message: str = "",
        *,
        confirmation_card: ConfirmationCard | None = None,
        error_detail: str = "",
    ) -> HUDEvent:
        """Thread-safely enqueue a HUD state transition."""
        if state == HUDState.AWAITING_CONFIRMATION and confirmation_card is None:
            raise ValueError(
                "AWAITING_CONFIRMATION state requires a ConfirmationCard preview."
            )
        event = HUDEvent(
            state=state,
            message=message,
            confirmation_card=confirmation_card,
            error_detail=error_detail,
        )
        self.event_queue.put(event)
        return event

    def drain_events(self) -> list[HUDEvent]:
        """Apply all queued events in FIFO order and notify subscribers."""
        applied: list[HUDEvent] = []
        while True:
            try:
                event = self.event_queue.get_nowait()
            except queue.Empty:
                break

            with self._lock:
                self._state = event.state
                if event.state == HUDState.AWAITING_CONFIRMATION:
                    self._active_confirmation = event.confirmation_card
                else:
                    self._active_confirmation = None
                if event.state == HUDState.ERROR:
                    self._last_error = event.error_detail or event.message
                self._history.append(event)
                listeners = list(self._listeners)

            for listener in listeners:
                listener(event)
            applied.append(event)
        return applied

    def request_confirmation(
        self,
        title: str,
        summary: str,
        action_preview: str,
        *,
        risk_tier: int = 2,
        timeout_seconds: float = 30.0,
        metadata: dict[str, Any] | None = None,
    ) -> ConfirmationCard:
        """Enqueue an amber confirmation preview card transition."""
        card = ConfirmationCard(
            card_id=uuid.uuid4().hex[:12],
            title=title,
            summary=summary,
            action_preview=action_preview,
            risk_tier=risk_tier,
            accent_color=AMBER_ACCENT_HEX,
            timeout_seconds=timeout_seconds,
            metadata=dict(metadata) if metadata else {},
        )
        self.post_state(
            HUDState.AWAITING_CONFIRMATION,
            message=summary,
            confirmation_card=card,
        )
        self.drain_events()
        return card

    def resolve_confirmation(self, card_id: str, *, approved: bool) -> bool:
        """Resolve the active confirmation card and transition back to IDLE."""
        with self._lock:
            if (
                self._state != HUDState.AWAITING_CONFIRMATION
                or self._active_confirmation is None
                or self._active_confirmation.card_id != card_id
            ):
                return False
        outcome = "Confirmed" if approved else "Cancelled"
        self.post_state(HUDState.IDLE, message=f"{outcome} action ({card_id}).")
        self.drain_events()
        return True

    def toggle_mute(self) -> HUDState:
        """Toggle between MUTED and IDLE."""
        next_state = HUDState.IDLE if self.state == HUDState.MUTED else HUDState.MUTED
        self.post_state(next_state, message=f"HUD {next_state.value.lower()}.")
        self.drain_events()
        return next_state


class HUDOverlayController:
    """High-level HUD controller with safe optional PySide6 detection."""

    def __init__(
        self,
        *,
        reader_handoff: QuarantinedReaderHandoff | None = None,
        prefer_qt: bool = True,
    ) -> None:
        self.state_machine = HUDStateMachine()
        self.reader_handoff = reader_handoff
        self.backend: str = "pyside6" if (prefer_qt and HAS_PYSIDE6) else "headless"

    def handle_drop(
        self,
        raw_data: str,
        *,
        source_kind: str = "text",
        mime_type: str = "text/plain",
        max_bytes: int = MAX_DROP_BYTES,
    ) -> tuple[DroppedItemPayload, Any]:
        """Validate dropped content and safely hand it off to Quarantined Reader.

        Dropped content is strictly treated as untrusted data (``quarantined=True``)
        and is never executed.
        """
        if source_kind not in {"file", "url", "text"}:
            raise ValueError(
                f"Unsupported drop source_kind '{source_kind}'. Expected 'file', 'url', or 'text'."
            )
        if "\x00" in raw_data:
            raise ValueError("Dropped payload contains null bytes and was rejected.")

        encoded_size = len(raw_data.encode("utf-8"))
        if encoded_size > max_bytes:
            raise ValueError(
                f"Dropped payload exceeds size limit ({encoded_size} > {max_bytes} bytes)."
            )

        if source_kind == "url":
            parsed = urlparse(raw_data.strip())
            if parsed.scheme.lower() not in ALLOWED_DROP_SCHEMES:
                raise ValueError(
                    f"Blocked URL scheme '{parsed.scheme}'. Only http/https are allowed."
                )
            display_label = parsed.netloc or raw_data[:64]
            content = raw_data.strip()
        elif source_kind == "file":
            display_label = Path(raw_data).name or "dropped_file"
            content = raw_data
        else:
            stripped = raw_data.strip()
            display_label = stripped[:48] + ("..." if len(stripped) > 48 else "")
            content = raw_data

        payload = DroppedItemPayload(
            source_kind=source_kind,
            display_label=display_label,
            content=content,
            mime_type=mime_type,
            size_bytes=encoded_size,
            quarantined=True,
        )

        result = None
        if self.reader_handoff is not None:
            result = self.reader_handoff.inspect(payload)
        return payload, result
