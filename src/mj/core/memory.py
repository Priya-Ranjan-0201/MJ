"""Bounded sliding-window conversation memory with rolling summary."""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

Role = Literal["user", "assistant", "system"]

MIN_WINDOW_TURNS = 6
MAX_WINDOW_TURNS = 8
DEFAULT_WINDOW_TURNS = 8
DEFAULT_MAX_SUMMARY_CHARS = 1200


@dataclass(slots=True)
class Turn:
    """Single conversation turn stored inside the bounded sliding window."""

    role: Role
    content: str
    timestamp: float = field(default_factory=time.time)
    metadata: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "role": self.role,
            "content": self.content,
            "timestamp": self.timestamp,
            "metadata": dict(self.metadata),
        }


def default_rolling_summarizer(
    previous_summary: str,
    evicted_turns: list[Turn],
    max_chars: int = DEFAULT_MAX_SUMMARY_CHARS,
) -> str:
    """Deterministically fold evicted turns into a bounded rolling summary."""
    snippets: list[str] = []
    if previous_summary.strip():
        snippets.append(previous_summary.strip())

    for turn in evicted_turns:
        compact = " ".join(turn.content.split())
        if len(compact) > 120:
            compact = f"{compact[:117]}..."
        snippets.append(f"{turn.role}: {compact}")

    combined = " | ".join(snippets)
    if len(combined) > max_chars:
        return f"...{combined[-(max_chars - 3):]}"
    return combined


class RollingMemory:
    """Maintains a bounded sliding window (6-8 turns) plus a rolling summary."""

    def __init__(
        self,
        max_turns: int = DEFAULT_WINDOW_TURNS,
        max_summary_chars: int = DEFAULT_MAX_SUMMARY_CHARS,
        summarizer: Callable[[str, list[Turn]], str] | None = None,
    ) -> None:
        if not (MIN_WINDOW_TURNS <= max_turns <= MAX_WINDOW_TURNS):
            raise ValueError(
                f"max_turns must be between {MIN_WINDOW_TURNS} and {MAX_WINDOW_TURNS}, got {max_turns}"
            )
        if max_summary_chars < 64:
            raise ValueError("max_summary_chars must be at least 64")

        self.max_turns = max_turns
        self.max_summary_chars = max_summary_chars
        self._summarizer = summarizer
        self._window: deque[Turn] = deque()
        self._summary = ""
        self._total_evicted = 0

    @property
    def summary(self) -> str:
        return self._summary

    @property
    def total_evicted(self) -> int:
        return self._total_evicted

    @property
    def turns(self) -> list[Turn]:
        return list(self._window)

    def __len__(self) -> int:
        return len(self._window)

    def add_turn(
        self,
        role: Role,
        content: str,
        metadata: dict[str, Any] | None = None,
    ) -> list[Turn]:
        """Append a turn and evict oldest turns into the rolling summary if over capacity."""
        turn = Turn(role=role, content=content, metadata=dict(metadata or {}))
        self._window.append(turn)

        evicted: list[Turn] = []
        while len(self._window) > self.max_turns:
            evicted.append(self._window.popleft())

        if evicted:
            self._total_evicted += len(evicted)
            if self._summarizer is not None:
                updated = self._summarizer(self._summary, evicted)
            else:
                updated = default_rolling_summarizer(
                    self._summary, evicted, max_chars=self.max_summary_chars
                )
            if len(updated) > self.max_summary_chars:
                updated = f"...{updated[-(self.max_summary_chars - 3):]}"
            self._summary = updated

        return evicted

    def get_context(self) -> dict[str, Any]:
        """Return structured context containing rolling summary and active turns."""
        return {
            "summary": self._summary,
            "turns": [t.to_dict() for t in self._window],
            "total_evicted": self._total_evicted,
        }

    def format_prompt_context(self) -> str:
        """Render rolling summary and recent turns into a compact prompt block."""
        lines: list[str] = []
        if self._summary:
            lines.append(f"Summary of earlier turns: {self._summary}")
        for turn in self._window:
            lines.append(f"{turn.role}: {turn.content}")
        return "\n".join(lines)

    def clear(self) -> None:
        """Reset window, rolling summary, and eviction counters."""
        self._window.clear()
        self._summary = ""
        self._total_evicted = 0
