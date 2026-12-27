"""Hardware profiling, tier recommendations, and loopback-only Ollama health checks."""

from __future__ import annotations

import json
import os
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

Tier = Literal["low", "mid", "high"]

OLLAMA_HOST = "127.0.0.1"
OLLAMA_PORT = 11434
OLLAMA_BASE_URL = f"http://{OLLAMA_HOST}:{OLLAMA_PORT}"
ALLOWED_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost"})
MAX_OLLAMA_RETRIES = 2


@dataclass(frozen=True, slots=True)
class HardwareProfile:
    """Detected local compute capabilities."""

    cpu_count: int
    ram_total_gb: float
    ram_available_gb: float
    cuda_available: bool
    gpu_name: str | None = None
    vram_gb: float = 0.0

    @property
    def tier(self) -> Tier:
        return classify_tier(self)


@dataclass(frozen=True, slots=True)
class ModelRecommendation:
    """Recommended local model configuration for a hardware tier."""

    tier: Tier
    llm_model: str
    stt_model: str
    tts_voice: str
    max_context: int
    notes: str


@dataclass(frozen=True, slots=True)
class OllamaHealthStatus:
    """Result of a loopback-only Ollama /api/tags health check."""

    healthy: bool
    endpoint: str
    models: tuple[str, ...]
    attempts: int
    error: str | None = None


def _detect_memory_gb() -> tuple[float, float]:
    try:
        import psutil  # type: ignore[import-untyped]

        vm = psutil.virtual_memory()
        total = round(vm.total / (1024**3), 2)
        avail = round(vm.available / (1024**3), 2)
        return total, avail
    except (ImportError, OSError, AttributeError, RuntimeError):
        return 0.0, 0.0


def _detect_cuda() -> tuple[bool, str | None, float]:
    try:
        import torch  # type: ignore[import-not-found]

        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            vram_gb = round(props.total_memory / (1024**3), 2)
            return True, str(props.name), vram_gb
    except (ImportError, OSError, AttributeError, RuntimeError):
        return False, None, 0.0
    return False, None, 0.0


def detect_hardware() -> HardwareProfile:
    """Detect local CPU cores, RAM, and optional CUDA GPU/VRAM."""
    cpu_count = os.cpu_count() or 1
    ram_total_gb, ram_available_gb = _detect_memory_gb()
    cuda_available, gpu_name, vram_gb = _detect_cuda()
    return HardwareProfile(
        cpu_count=cpu_count,
        ram_total_gb=ram_total_gb,
        ram_available_gb=ram_available_gb,
        cuda_available=cuda_available,
        gpu_name=gpu_name,
        vram_gb=vram_gb,
    )


def classify_tier(profile: HardwareProfile) -> Tier:
    """Classify hardware into Low, Mid, or High tier."""
    if profile.cuda_available and profile.vram_gb >= 12.0:
        return "high"
    if (profile.cuda_available and profile.vram_gb >= 4.0) or (
        profile.ram_total_gb >= 16.0 and profile.cpu_count >= 4
    ):
        return "mid"
    return "low"


def recommend_models(tier_or_profile: Tier | HardwareProfile) -> ModelRecommendation:
    """Return conservative offline model recommendations for the given tier."""
    tier: Tier = (
        tier_or_profile.tier
        if isinstance(tier_or_profile, HardwareProfile)
        else tier_or_profile
    )
    if tier == "high":
        return ModelRecommendation(
            tier="high",
            llm_model="qwen2.5:14b-instruct",
            stt_model="medium",
            tts_voice="piper-en_hi-high",
            max_context=8192,
            notes="CUDA >=12GB VRAM: suitable for larger local reasoning and medium Whisper.",
        )
    if tier == "mid":
        return ModelRecommendation(
            tier="mid",
            llm_model="qwen2.5:7b-instruct",
            stt_model="small",
            tts_voice="piper-en_hi-medium",
            max_context=4096,
            notes="Balanced CPU/RAM or entry CUDA: fast local inference with small Whisper.",
        )
    return ModelRecommendation(
        tier="low",
        llm_model="qwen2.5:3b-instruct",
        stt_model="base",
        tts_voice="piper-en_hi-low",
        max_context=2048,
        notes="Low-resource mode: compact quantized model and base int8 Whisper.",
    )


def validate_ollama_loopback_url(base_url: str) -> str:
    """Validate that an Ollama endpoint is strictly HTTP on local loopback."""
    parsed = urlparse(base_url.strip())
    if parsed.scheme != "http":
        raise ValueError(f"Ollama URL must use http:// scheme, got {parsed.scheme!r}")
    if parsed.username or parsed.password:
        raise ValueError("Ollama URL must not include embedded credentials")
    if parsed.hostname not in ALLOWED_LOOPBACK_HOSTS:
        raise ValueError(
            f"Ollama URL must target loopback (127.0.0.1/localhost), got {parsed.hostname!r}"
        )
    port = parsed.port or OLLAMA_PORT
    return f"http://{parsed.hostname}:{port}"


def _default_get_json(url: str, timeout_s: float) -> dict[str, Any]:
    req = Request(url, method="GET", headers={"Accept": "application/json"})
    with urlopen(req, timeout=timeout_s) as resp:
        payload = resp.read().decode("utf-8")
    data = json.loads(payload)
    if not isinstance(data, dict):
        raise TypeError("Unexpected non-object JSON payload from Ollama /api/tags")
    return data


def check_ollama_health(
    base_url: str = OLLAMA_BASE_URL,
    timeout_s: float = 2.0,
    max_retries: int = MAX_OLLAMA_RETRIES,
    fetcher: Callable[[str, float], dict[str, Any]] | None = None,
) -> OllamaHealthStatus:
    """Check loopback-only Ollama /api/tags with bounded retries (max 2)."""
    validated_base = validate_ollama_loopback_url(base_url)
    endpoint = f"{validated_base}/api/tags"
    bounded_retries = min(max(0, max_retries), MAX_OLLAMA_RETRIES)
    max_attempts = bounded_retries + 1
    get_json = fetcher or _default_get_json

    last_error: str | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            data = get_json(endpoint, timeout_s)
            raw_models = data.get("models", [])
            names: list[str] = []
            if isinstance(raw_models, list):
                for item in raw_models:
                    if isinstance(item, dict) and isinstance(item.get("name"), str):
                        names.append(item["name"])
            return OllamaHealthStatus(
                healthy=True,
                endpoint=endpoint,
                models=tuple(names),
                attempts=attempt,
                error=None,
            )
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, TypeError) as exc:
            last_error = f"{type(exc).__name__}: {exc}"

    return OllamaHealthStatus(
        healthy=False,
        endpoint=endpoint,
        models=(),
        attempts=max_attempts,
        error=last_error,
    )
