"""Audio pipeline modules: hybrid VAD/EoT, local STT config, and streaming TTS."""

from .stt import (
    HINGLISH_INITIAL_PROMPT,
    FasterWhisperSTT,
    TranscriptionResult,
    WhisperConfig,
    discard_audio_buffer,
)
from .tts import StreamingTTS, TTSBackend, TTSChunk, TTSResult, split_into_sentences
from .vad_eot import EotDecision, HybridEotDetector

__all__ = [
    "HINGLISH_INITIAL_PROMPT",
    "EotDecision",
    "FasterWhisperSTT",
    "HybridEotDetector",
    "StreamingTTS",
    "TTSBackend",
    "TTSChunk",
    "TTSResult",
    "TranscriptionResult",
    "WhisperConfig",
    "discard_audio_buffer",
    "split_into_sentences",
]
