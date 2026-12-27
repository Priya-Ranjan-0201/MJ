"""Sentence-chunked streaming TTS interface with barge-in interruption."""

from __future__ import annotations

import re
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Protocol

# Split on English/Hindi sentence terminators while keeping the delimiter attached.
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?।॥])\s+")


@dataclass(frozen=True, slots=True)
class TTSChunk:
    """Single sentence chunk emitted to a TTS backend."""

    index: int
    text: str
    is_final: bool


@dataclass(frozen=True, slots=True)
class TTSResult:
    """Summary of a streaming speak() invocation."""

    spoken_chunks: tuple[TTSChunk, ...]
    interrupted: bool
    remaining_chunks: tuple[TTSChunk, ...]


class TTSBackend(Protocol):
    """Protocol implemented by concrete local TTS backends (e.g., Piper, SAPI)."""

    def speak_chunk(self, text: str, cancel_event: threading.Event) -> None: ...


def split_into_sentences(text: str) -> list[str]:
    """Split EN/HI/Hinglish text into clean non-empty sentence chunks."""
    cleaned = " ".join(text.split())
    if not cleaned:
        return []
    parts = _SENTENCE_SPLIT_RE.split(cleaned)
    return [p.strip() for p in parts if p.strip()]


class StreamingTTS:
    """Sentence-chunked streaming TTS controller with thread-safe barge-in."""

    def __init__(self, backend: TTSBackend | None = None) -> None:
        self._backend = backend
        self._barge_in_event = threading.Event()
        self._lock = threading.Lock()
        self._speaking = False

    @property
    def is_interrupted(self) -> bool:
        return self._barge_in_event.is_set()

    @property
    def is_speaking(self) -> bool:
        with self._lock:
            return self._speaking

    def barge_in(self) -> None:
        """Signal immediate interruption (e.g., user started speaking)."""
        self._barge_in_event.set()

    def reset(self) -> None:
        """Clear the barge-in event before starting a new response."""
        self._barge_in_event.clear()

    def iter_chunks(self, text: str) -> Iterator[TTSChunk]:
        """Yield sentence chunks for streaming synthesis."""
        sentences = split_into_sentences(text)
        total = len(sentences)
        for idx, sentence in enumerate(sentences):
            yield TTSChunk(index=idx, text=sentence, is_final=(idx == total - 1))

    def speak(self, text: str, *, auto_reset: bool = True) -> TTSResult:
        """Speak text sentence-by-sentence, halting promptly on barge-in."""
        if auto_reset:
            self.reset()

        chunks = list(self.iter_chunks(text))
        spoken: list[TTSChunk] = []
        remaining: list[TTSChunk] = []
        interrupted = False

        with self._lock:
            self._speaking = True
        try:
            for idx, chunk in enumerate(chunks):
                if self._barge_in_event.is_set():
                    interrupted = True
                    remaining = chunks[idx:]
                    break
                if self._backend is not None:
                    self._backend.speak_chunk(chunk.text, self._barge_in_event)
                spoken.append(chunk)
                if self._barge_in_event.is_set():
                    interrupted = True
                    remaining = chunks[idx + 1 :]
                    break
        finally:
            with self._lock:
                self._speaking = False

        return TTSResult(
            spoken_chunks=tuple(spoken),
            interrupted=interrupted,
            remaining_chunks=tuple(remaining),
        )
