"""Semantic non-sensitive workflow recorder (Ghost Macro)."""

from .ghost_macro import (
    DEFAULT_MACROS_PATH,
    KEYSTROKE_ACTIONS,
    SENSITIVE_PARAM_KEYS,
    SENSITIVE_WINDOW_PATTERNS,
    DryRunPreview,
    GhostMacroError,
    GhostMacroRecorder,
    MacroStep,
    MacroWorkflow,
    classify_sensitivity_reason,
    is_sensitive_window,
)

__all__ = [
    "DEFAULT_MACROS_PATH",
    "KEYSTROKE_ACTIONS",
    "SENSITIVE_PARAM_KEYS",
    "SENSITIVE_WINDOW_PATTERNS",
    "DryRunPreview",
    "GhostMacroError",
    "GhostMacroRecorder",
    "MacroStep",
    "MacroWorkflow",
    "classify_sensitivity_reason",
    "is_sensitive_window",
]
