"""Core utilities for MJ: bounded rolling memory and hardware/Ollama probes."""

from .hardware import (
    OLLAMA_BASE_URL,
    OLLAMA_HOST,
    OLLAMA_PORT,
    HardwareProfile,
    ModelRecommendation,
    OllamaHealthStatus,
    check_ollama_health,
    classify_tier,
    detect_hardware,
    recommend_models,
    validate_ollama_loopback_url,
)
from .memory import RollingMemory, Turn

__all__ = [
    "OLLAMA_BASE_URL",
    "OLLAMA_HOST",
    "OLLAMA_PORT",
    "HardwareProfile",
    "ModelRecommendation",
    "OllamaHealthStatus",
    "RollingMemory",
    "Turn",
    "check_ollama_health",
    "classify_tier",
    "detect_hardware",
    "recommend_models",
    "validate_ollama_loopback_url",
]
