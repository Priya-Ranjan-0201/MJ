"""Hybrid end-of-turn detector combining trailing silence and clause completion."""

from __future__ import annotations

import re
from dataclasses import dataclass

TRAILING_CONJUNCTIONS_EN: frozenset[str] = frozenset(
    {
        "and",
        "but",
        "so",
        "or",
        "because",
        "then",
        "if",
        "when",
        "while",
        "although",
        "though",
        "unless",
    }
)

TRAILING_CONJUNCTIONS_HI_HINGLISH: frozenset[str] = frozenset(
    {
        "aur",
        "lekin",
        "toh",
        "to",
        "matlab",
        "kyunki",
        "kyuki",
        "par",
        "magar",
        "phir",
        "fir",
        "ya",
        "agar",
        "jab",
        "ki",
        "और",
        "लेकिन",
        "तो",
        "मतलब",
        "क्योंकि",
        "पर",
        "मगर",
        "फिर",
        "या",
        "अगर",
        "जब",
        "कि",
    }
)

TRAILING_CONJUNCTIONS: frozenset[str] = (
    TRAILING_CONJUNCTIONS_EN | TRAILING_CONJUNCTIONS_HI_HINGLISH
)

_TOKEN_RE = re.compile(r"[\w\u0900-\u097F']+", re.UNICODE)


@dataclass(frozen=True, slots=True)
class EotDecision:
    """Decision returned by HybridEotDetector for the current partial transcript."""

    should_end_turn: bool
    reason: str
    trailing_token: str | None
    required_silence_ms: int
    observed_silence_ms: int


class HybridEotDetector:
    """Combines trailing silence duration with EN/HI/Hinglish incomplete-clause heuristics."""

    def __init__(
        self,
        base_silence_ms: int = 700,
        extended_silence_ms: int = 1600,
        max_wait_ms: int = 2600,
    ) -> None:
        if base_silence_ms <= 0 or extended_silence_ms < base_silence_ms:
            raise ValueError("Require 0 < base_silence_ms <= extended_silence_ms")
        if max_wait_ms < extended_silence_ms:
            raise ValueError("max_wait_ms must be >= extended_silence_ms")
        self.base_silence_ms = base_silence_ms
        self.extended_silence_ms = extended_silence_ms
        self.max_wait_ms = max_wait_ms

    def is_incomplete_clause(self, transcript: str) -> tuple[bool, str | None]:
        """Check whether transcript ends on a trailing conjunction or continuation cue."""
        stripped = transcript.strip()
        if not stripped:
            return False, None

        if stripped.endswith(("...", "…", ",", "-", "—")):
            tokens = _TOKEN_RE.findall(stripped)
            last = tokens[-1].lower() if tokens else stripped[-1]
            return True, last

        tokens = _TOKEN_RE.findall(stripped)
        if not tokens:
            return False, None

        last_token = tokens[-1].lower()
        if last_token in TRAILING_CONJUNCTIONS:
            return True, last_token
        return False, last_token

    def evaluate(
        self,
        transcript: str,
        trailing_silence_ms: int,
        is_speech_active: bool = False,
    ) -> EotDecision:
        """Decide whether the user's turn has finished."""
        silence = max(0, int(trailing_silence_ms))
        incomplete, trailing_token = self.is_incomplete_clause(transcript)
        required = self.extended_silence_ms if incomplete else self.base_silence_ms

        if is_speech_active:
            return EotDecision(
                should_end_turn=False,
                reason="speech_active",
                trailing_token=trailing_token,
                required_silence_ms=required,
                observed_silence_ms=silence,
            )

        if not transcript.strip():
            return EotDecision(
                should_end_turn=False,
                reason="empty_transcript",
                trailing_token=None,
                required_silence_ms=self.base_silence_ms,
                observed_silence_ms=silence,
            )

        if silence >= self.max_wait_ms:
            return EotDecision(
                should_end_turn=True,
                reason="max_wait_timeout",
                trailing_token=trailing_token,
                required_silence_ms=required,
                observed_silence_ms=silence,
            )

        if incomplete and silence < self.extended_silence_ms:
            return EotDecision(
                should_end_turn=False,
                reason=f"incomplete_clause:{trailing_token}",
                trailing_token=trailing_token,
                required_silence_ms=required,
                observed_silence_ms=silence,
            )

        if silence >= required:
            return EotDecision(
                should_end_turn=True,
                reason="silence_threshold_met",
                trailing_token=trailing_token,
                required_silence_ms=required,
                observed_silence_ms=silence,
            )

        return EotDecision(
            should_end_turn=False,
            reason="awaiting_silence",
            trailing_token=trailing_token,
            required_silence_ms=required,
            observed_silence_ms=silence,
        )
