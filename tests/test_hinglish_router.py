"""Tests for HinglishRouter, RollingMemory, hardware/Ollama checks, VAD/EoT, STT, and TTS."""

from __future__ import annotations

import sys
import threading
from pathlib import Path
from types import SimpleNamespace

import pytest

SRC_DIR = Path(__file__).resolve().parents[1] / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from mj.audio import (
    HINGLISH_INITIAL_PROMPT,
    FasterWhisperSTT,
    HybridEotDetector,
    StreamingTTS,
    WhisperConfig,
    split_into_sentences,
)
from mj.core import (
    HardwareProfile,
    RollingMemory,
    check_ollama_health,
    classify_tier,
    detect_hardware,
    recommend_models,
    validate_ollama_loopback_url,
)
from mj.router import HinglishRouter

# 36 EN / HI / Hinglish test utterances verifying language, response style, and intent.
UTTERANCE_CASES: list[tuple[str, str, str, str | None]] = [
    # English (12)
    ("open chrome", "en", "open_app", "chrome"),
    ("launch spotify", "en", "open_app", "spotify"),
    ("start notepad please", "en", "open_app", "notepad"),
    ("close slack", "en", "close_app", "slack"),
    ("quit firefox", "en", "close_app", "firefox"),
    ("stop discord", "en", "close_app", "discord"),
    ("increase volume by 20", "en", "adjust_volume", "up"),
    ("turn up the sound", "en", "adjust_volume", "up"),
    ("lower the volume", "en", "adjust_volume", "down"),
    ("decrease audio by 15%", "en", "adjust_volume", "down"),
    ("search for budget.xlsx", "en", "search_files", "budget.xlsx"),
    ("what is the capital of India?", "en", "general_query", None),
    # Hindi — Devanagari & pure Romanized Hindi (12)
    ("क्रोम खोलो", "hi", "open_app", "क्रोम"),
    ("नोटपैड खोलो", "hi", "open_app", "नोटपैड"),
    ("स्पॉटिफाई बंद करो", "hi", "close_app", "स्पॉटिफाई"),
    ("आवाज़ बढ़ाओ", "hi", "adjust_volume", "up"),
    ("आवाज़ कम करो", "hi", "adjust_volume", "down"),
    ("मेरा बजट फ़ाइल ढूंढो", "hi", "search_files", "बजट"),
    ("आज मौसम कैसा है?", "hi", "general_query", None),
    ("awaaz badhao", "hi", "adjust_volume", "up"),
    ("awaaz kam karo", "hi", "adjust_volume", "down"),
    ("gaana chalao", "hi", "open_app", "gaana"),
    ("mera naam kya hai", "hi", "general_query", None),
    ("aaj mausam kaisa hai", "hi", "general_query", None),
    # Hinglish — mixed EN + Romanized Hindi / Devanagari (12)
    ("Chrome kholo", "hinglish", "open_app", "Chrome"),
    ("bhai Notepad khol do", "hinglish", "open_app", "Notepad"),
    ("Spotify band karo", "hinglish", "close_app", "Spotify"),
    ("VSCode band kardo", "hinglish", "close_app", "VSCode"),
    ("volume badhao", "hinglish", "adjust_volume", "up"),
    ("volume 25 badhao", "hinglish", "adjust_volume", "up"),
    ("volume kam karo", "hinglish", "adjust_volume", "down"),
    ("sound thoda kam karo", "hinglish", "adjust_volume", "down"),
    ("mute karo please", "hinglish", "adjust_volume", "mute"),
    ("resume.pdf dhundo", "hinglish", "search_files", "resume.pdf"),
    ("downloads mein report.docx dhundo", "hinglish", "search_files", "downloads report.docx"),
    ("आज weather कैसा hai", "hinglish", "general_query", None),
]


@pytest.mark.parametrize(
    ("utterance", "expected_lang", "expected_intent", "expected_detail"),
    UTTERANCE_CASES,
)
def test_hinglish_router_utterances(
    utterance: str,
    expected_lang: str,
    expected_intent: str,
    expected_detail: str | None,
) -> None:
    router = HinglishRouter()
    result = router.route(utterance)

    assert result.language == expected_lang
    assert result.response_language_style == expected_lang
    assert result.intent == expected_intent
    if expected_intent == "adjust_volume":
        assert result.parameters.get("direction") == expected_detail
    elif expected_detail is not None:
        assert result.target is not None
        assert expected_detail.lower() in result.target.lower()


def test_hinglish_router_empty_input() -> None:
    router = HinglishRouter()
    result = router.route("   ")
    assert result.language == "en"
    assert result.response_language_style == "en"
    assert result.intent == "general_query"


def test_rolling_memory_bounded_window_and_summary() -> None:
    mem = RollingMemory(max_turns=6)
    for i in range(10):
        mem.add_turn("user" if i % 2 == 0 else "assistant", f"message {i}")

    assert len(mem) == 6
    assert mem.total_evicted == 4
    assert "message 0" in mem.summary
    assert "message 3" in mem.summary
    ctx = mem.get_context()
    assert len(ctx["turns"]) == 6
    assert ctx["turns"][0]["content"] == "message 4"
    assert "Summary of earlier turns:" in mem.format_prompt_context()

    mem.clear()
    assert len(mem) == 0
    assert mem.summary == ""
    assert mem.total_evicted == 0


def test_rolling_memory_rejects_out_of_bounds_window() -> None:
    with pytest.raises(ValueError):
        RollingMemory(max_turns=5)
    with pytest.raises(ValueError):
        RollingMemory(max_turns=9)


def test_hardware_tiers_and_recommendations() -> None:
    low = HardwareProfile(cpu_count=2, ram_total_gb=8.0, ram_available_gb=3.0, cuda_available=False)
    mid = HardwareProfile(cpu_count=8, ram_total_gb=16.0, ram_available_gb=8.0, cuda_available=False)
    high = HardwareProfile(
        cpu_count=12,
        ram_total_gb=32.0,
        ram_available_gb=20.0,
        cuda_available=True,
        gpu_name="RTX 4090",
        vram_gb=24.0,
    )

    assert classify_tier(low) == "low"
    assert classify_tier(mid) == "mid"
    assert classify_tier(high) == "high"
    assert recommend_models(low).stt_model == "base"
    assert recommend_models(mid).stt_model == "small"
    assert recommend_models(high).stt_model == "medium"

    detected = detect_hardware()
    assert detected.cpu_count >= 1
    assert detected.tier in {"low", "mid", "high"}


def test_ollama_loopback_validation_and_bounded_retry() -> None:
    assert validate_ollama_loopback_url("http://127.0.0.1:11434") == "http://127.0.0.1:11434"
    assert validate_ollama_loopback_url("http://localhost:11434/") == "http://localhost:11434"

    for bad_url in (
        "http://example.com:11434",
        "https://127.0.0.1:11434",
        "http://user:pass@127.0.0.1:11434",
    ):
        with pytest.raises(ValueError):
            validate_ollama_loopback_url(bad_url)

    attempts = 0

    def failing_fetcher(_url: str, _timeout: float) -> dict:
        nonlocal attempts
        attempts += 1
        raise TimeoutError("connection refused")

    status = check_ollama_health(max_retries=10, fetcher=failing_fetcher)
    assert status.healthy is False
    # Capped at max 2 retries => 3 total attempts.
    assert status.attempts == 3
    assert attempts == 3

    def ok_fetcher(_url: str, _timeout: float) -> dict:
        return {"models": [{"name": "qwen2.5:7b-instruct"}]}

    ok_status = check_ollama_health(fetcher=ok_fetcher)
    assert ok_status.healthy is True
    assert ok_status.models == ("qwen2.5:7b-instruct",)
    assert ok_status.attempts == 1


@pytest.mark.parametrize(
    "conj",
    ["and", "but", "so", "aur", "lekin", "toh", "matlab", "kyunki"],
)
def test_vad_eot_incomplete_conjunctions(conj: str) -> None:
    detector = HybridEotDetector(base_silence_ms=700, extended_silence_ms=1600, max_wait_ms=2600)
    transcript = f"open chrome {conj}"

    early = detector.evaluate(transcript, trailing_silence_ms=900)
    assert early.should_end_turn is False
    assert early.trailing_token == conj
    assert early.required_silence_ms == 1600

    later = detector.evaluate(transcript, trailing_silence_ms=1700)
    assert later.should_end_turn is True


def test_vad_eot_complete_clause_and_speech_active() -> None:
    detector = HybridEotDetector()
    active = detector.evaluate("open chrome", trailing_silence_ms=2000, is_speech_active=True)
    assert active.should_end_turn is False

    done = detector.evaluate("open chrome", trailing_silence_ms=750)
    assert done.should_end_turn is True
    assert done.reason == "silence_threshold_met"


def test_stt_hinglish_prompt_and_buffer_discard() -> None:
    cfg = WhisperConfig()
    assert cfg.local_files_only is True
    assert cfg.initial_prompt == HINGLISH_INITIAL_PROMPT
    assert "kholo" in cfg.initial_prompt

    captured: dict = {}

    class FakeModel:
        def transcribe(self, _audio: bytes, **kwargs):
            captured.update(kwargs)
            return [SimpleNamespace(text="Chrome kholo")], SimpleNamespace(
                language="hi", duration=1.4
            )

    buf = bytearray(b"\x01\x02\x03\x04" * 64)
    stt = FasterWhisperSTT(config=cfg, model=FakeModel())
    result = stt.transcribe_and_discard(buf)

    assert result.text == "Chrome kholo"
    assert result.buffer_discarded is True
    assert len(buf) == 0
    assert captured["initial_prompt"] == HINGLISH_INITIAL_PROMPT


def test_stt_discards_buffer_even_on_error() -> None:
    class FailingModel:
        def transcribe(self, _audio: bytes, **_kwargs):
            raise RuntimeError("decode error")

    buf = bytearray(b"\x05\x06\x07\x08" * 16)
    stt = FasterWhisperSTT(model=FailingModel())
    with pytest.raises(RuntimeError, match="decode error"):
        stt.transcribe_and_discard(buf)
    assert len(buf) == 0


def test_tts_sentence_chunking_and_barge_in() -> None:
    chunks = split_into_sentences("Chrome khol raha hoon. Ek second! सब ठीक है।")
    assert chunks == ["Chrome khol raha hoon.", "Ek second!", "सब ठीक है।"]

    spoken_log: list[str] = []
    tts_box: dict[str, StreamingTTS] = {}

    class BargeInBackend:
        def speak_chunk(self, text: str, cancel_event: threading.Event) -> None:
            spoken_log.append(text)
            if len(spoken_log) == 1:
                tts_box["tts"].barge_in()
                assert cancel_event.is_set()

    tts = StreamingTTS(backend=BargeInBackend())
    tts_box["tts"] = tts
    res = tts.speak("First sentence. Second sentence. Third sentence.")

    assert res.interrupted is True
    assert len(res.spoken_chunks) == 1
    assert len(res.remaining_chunks) == 2
