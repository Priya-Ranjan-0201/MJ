"""Thread-safe emergency kill switch for MJ.

Immediately sets an abort flag (threading.Event), drains all registered queues,
and invokes registered cancellation callbacks so active work halts cleanly.
"""

from __future__ import annotations

import collections
import logging
import queue
import threading
import time
from collections.abc import Callable
from typing import Any

logger = logging.getLogger(__name__)


class KillSwitchTriggeredError(RuntimeError):
    """Raised when an operation is blocked or aborted by the emergency kill switch."""


class KillSwitch:
    """Thread-safe emergency abort controller."""

    def __init__(self) -> None:
        self._event = threading.Event()
        self._lock = threading.RLock()
        self._queues: list[queue.Queue[Any] | collections.deque[Any]] = []
        self._callbacks: list[Callable[[], None]] = []
        self._reason: str | None = None
        self._triggered_at: float | None = None

    @property
    def is_triggered(self) -> bool:
        return self._event.is_set()

    @property
    def reason(self) -> str | None:
        with self._lock:
            return self._reason

    @property
    def triggered_at(self) -> float | None:
        with self._lock:
            return self._triggered_at

    def register_queue(self, q: queue.Queue[Any] | collections.deque[Any]) -> None:
        with self._lock:
            if q not in self._queues:
                self._queues.append(q)

    def unregister_queue(self, q: queue.Queue[Any] | collections.deque[Any]) -> None:
        with self._lock:
            if q in self._queues:
                self._queues.remove(q)

    def register_callback(self, callback: Callable[[], None]) -> None:
        with self._lock:
            if callback not in self._callbacks:
                self._callbacks.append(callback)

    def unregister_callback(self, callback: Callable[[], None]) -> None:
        with self._lock:
            if callback in self._callbacks:
                self._callbacks.remove(callback)

    def trigger(self, reason: str = "emergency_stop") -> int:
        """Abort active work, clear all registered queues, and run callbacks.

        Returns the total number of items cleared from registered queues.
        """
        with self._lock:
            if not self._event.is_set():
                self._reason = reason
                self._triggered_at = time.monotonic()
            self._event.set()
            queues_snapshot = list(self._queues)
            callbacks_snapshot = list(self._callbacks)

        drained = 0
        for q in queues_snapshot:
            if isinstance(q, queue.Queue):
                while True:
                    try:
                        q.get_nowait()
                        drained += 1
                    except queue.Empty:
                        break
                    else:
                        try:
                            q.task_done()
                        except ValueError:
                            pass
            elif isinstance(q, collections.deque):
                with self._lock:
                    drained += len(q)
                    q.clear()

        for cb in callbacks_snapshot:
            try:
                cb()
            except Exception:
                logger.exception("KillSwitch cancel callback raised during emergency abort")

        return drained

    def reset(self) -> None:
        """Clear the abort flag so MJ can resume normal operation."""
        with self._lock:
            self._event.clear()
            self._reason = None
            self._triggered_at = None

    def check(self) -> None:
        """Raise KillSwitchTriggeredError if the kill switch is active."""
        if self._event.is_set():
            raise KillSwitchTriggeredError(
                f"Kill switch active: {self.reason or 'emergency_stop'}"
            )

    def wait(self, timeout: float | None = None) -> bool:
        """Block until triggered or timeout expires. Returns True if triggered."""
        return self._event.wait(timeout=timeout)


__all__ = ["KillSwitch", "KillSwitchTriggeredError"]
