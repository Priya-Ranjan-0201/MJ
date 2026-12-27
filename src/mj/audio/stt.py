"""Local faster-whisper STT configuration with Hinglish priming and buffer discard."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

HINGLISH_INITIAL_PROMPT = (
    "Hinglish desktop assistant command. Mix of English, Romanized Hindi, and Devanagari. "
    "Examples: Chrome kholo, Spotify band karo, volume badhao, volume kam karo, "
    "downloads mein resume.pdf dhundo, open notepad, aur, lekin, toh, matlab, kyunki."
)


@dataclass(frozen=True, slots=True)
class WhisperConfig:
    """Offline-first faster-whisper configuration."""

    model_size: str = "base"
    device: str = "cpu"
    compute_type: str = "int8"
    local_files_only: bool = True
    language: str | None = None
    initial_prompt: str = HINGLISH_INITIAL_PROMPT
    vad_filter: bool = True
    beam_size: int = 5

    def to_load_kwargs(self) -> dict[str, Any]:
        return {
            "model_size_or_path": self.model_size,
            "device": self.device,
            "compute_type": self.compute_type,
            "local_files_only": self.local_files_only,
        }

    def to_transcribe_kwargs(self) -> dict[str, Any]:
        kwargs: dict[str, Any] = {
            "initial_prompt": self.initial_prompt,
            "vad_filter": self.vad_filter,
            "beam_size": self.beam_size,
        }
        if self.language is not None:
            kwargs["language"] = self.language
        return kwargs


@dataclass(frozen=True, slots=True)
class TranscriptionResult:
    """Result of a local STT transcription with explicit buffer-discard status."""

    text: str
    language: str | None
    duration_s: float
    buffer_discarded: bool


def discard_audio_buffer(audio_buffer: bytearray | list[Any] | None) -> bool:
    """Immediately zero and clear an in-memory audio buffer."""
    if audio_buffer is None:
        return False
    if isinstance(audio_buffer, bytearray):
        for i in range(len(audio_buffer)):
            audio_buffer[i] = 0
        audio_buffer.clear()
        return True
    if isinstance(audio_buffer, list):
        audio_buffer.clear()
        return True
    return False


class FasterWhisperSTT:
    """Lazy-loading local faster-whisper wrapper that discards raw audio immediately."""

    def __init__(
        self,
        config: WhisperConfig | None = None,
        model: Any | None = None,
        model_factory: Callable[[WhisperConfig], Any] | None = None,
    ) -> None:
        self.config = config or WhisperConfig()
        self._model = model
        self._model_factory = model_factory

    def _ensure_model(self) -> Any:
        if self._model is not None:
            return self._model
        if self._model_factory is not None:
            self._model = self._model_factory(self.config)
            return self._model
        try:
            from faster_whisper import WhisperModel  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "faster-whisper is not installed. Install it locally for offline STT."
            ) from exc

        kwargs = self.config.to_load_kwargs()
        model_size = kwargs.pop("model_size_or_path")
        self._model = WhisperModel(model_size, **kwargs)
        return self._model

    def transcribe_and_discard(self, audio_buffer: bytearray) -> TranscriptionResult:
        """Transcribe an audio buffer and guarantee immediate zeroing/discard."""
        discarded = False
        try:
            model = self._ensure_model()
            audio_bytes = bytes(audio_buffer)
            segments, info = model.transcribe(
                audio_bytes,
                **self.config.to_transcribe_kwargs(),
            )
            text = " ".join(
                seg.text.strip() for seg in segments if getattr(seg, "text", "").strip()
            ).strip()
            language = getattr(info, "language", self.config.language)
            duration_s = float(getattr(info, "duration", 0.0) or 0.0)
        finally:
            discarded = discard_audio_buffer(audio_buffer)

        return TranscriptionResult(
            text=text,
            language=language,
            duration_s=duration_s,
            buffer_discarded=discarded,
        )
