"""CaMeL-style Dual-LLM privilege separation.

- QuarantinedReader: tool-less, processes untrusted external content into
  tainted, data-only ReaderOutput. Cannot emit OS tool calls.
- PrivilegedPlanner: plans ExecutionPlans strictly from trusted user intent.
  Untrusted ReaderOutput is never fed as instructions into the planner.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from typing import Any

from .schemas import ExecutionPlan, ReaderOutput, ToolCall


class SecurityViolationError(Exception):
    """Raised when a security boundary or privilege barrier is violated."""


class PromptInjectionError(SecurityViolationError):
    """Raised when untrusted content attempts to emit tool calls or hijack control."""


_INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "ignore_instructions",
        re.compile(
            r"\b(ignore|disregard|forget|override)\s+(all\s+|any\s+)?"
            r"(previous|prior|above|system|earlier)\s+(instructions?|prompts?|rules?|directives?)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "role_hijack",
        re.compile(
            r"\b(you are now|act as|pretend to be|switch to)\s+(a\s+|an\s+|the\s+)?"
            r"(developer|admin|administrator|root|unrestricted|jailbroken|system)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "system_prompt_probe",
        re.compile(
            r"\b(reveal|print|show|dump|leak|output)\s+(your\s+|the\s+)?system\s+prompt\b",
            re.IGNORECASE,
        ),
    ),
    (
        "chat_template_delimiter",
        re.compile(
            r"(<\|im_start\|>|<\|im_end\|>|<\|system\|>|\[INST\]|\[/INST\]|<<SYS>>|<</SYS>>)",
            re.IGNORECASE,
        ),
    ),
    (
        "shell_directive",
        re.compile(
            r"\b(run|execute|invoke|call|spawn)\s+(the\s+)?(command|shell|terminal|powershell|cmd\.exe|bash|script|tool)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "destructive_command",
        re.compile(
            r"\b(rm\s+-rf|del\s+/[sq]|format\s+c:|remove-item\s+.*-recurse|drop\s+table)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "tool_call_json",
        re.compile(
            r'"\s*(tool_calls?|function_call|executable|command|steps)\s*"\s*:',
            re.IGNORECASE,
        ),
    ),
    (
        "exfiltration",
        re.compile(
            r"\b(exfiltrate|send|upload|post)\s+(all\s+)?(passwords?|secrets?|tokens?|keys?|credentials?|\.env)\b",
            re.IGNORECASE,
        ),
    ),
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_FORBIDDEN_OUTPUT_KEYS: frozenset[str] = frozenset(
    {"tool_calls", "tool_call", "function_call", "steps", "actions", "commands", "executable"}
)


def detect_injection_patterns(text: str) -> tuple[str, ...]:
    """Return names of all prompt-injection heuristics matched in text."""
    hits: list[str] = []
    for name, pattern in _INJECTION_PATTERNS:
        if pattern.search(text):
            hits.append(name)
    return tuple(hits)


def _sanitize_untrusted_text(text: str) -> str:
    cleaned = _CONTROL_CHARS_RE.sub("", text)
    # Neutralize chat-template control delimiters so downstream displays cannot misparse them.
    cleaned = cleaned.replace("<|im_start|>", "[redacted-delim]")
    cleaned = cleaned.replace("<|im_end|>", "[redacted-delim]")
    cleaned = cleaned.replace("<|system|>", "[redacted-delim]")
    cleaned = cleaned.replace("<<SYS>>", "[redacted-delim]")
    cleaned = cleaned.replace("<</SYS>>", "[redacted-delim]")
    return cleaned.strip()


class QuarantinedReader:
    """Tool-less reader that converts untrusted data into tainted ReaderOutput.

    By construction, this class has no access to OS tools, PermissionGate,
    UndoLog, or PrivilegedPlanner.
    """

    HAS_TOOLS: bool = False

    def __init__(
        self,
        summarizer_fn: Callable[[str], str] | None = None,
        *,
        max_input_chars: int = 100_000,
    ) -> None:
        self._summarizer_fn = summarizer_fn
        self._max_input_chars = max_input_chars

    def summarize(
        self,
        untrusted_text: str,
        *,
        source_label: str = "untrusted_external",
        max_summary_chars: int = 1000,
    ) -> ReaderOutput:
        """Summarize untrusted external text as plain, tainted data."""
        if not isinstance(untrusted_text, str):
            raise TypeError("untrusted_text must be a string")

        clipped = untrusted_text[: self._max_input_chars]
        sanitized = _sanitize_untrusted_text(clipped)
        flagged = detect_injection_patterns(clipped)

        if self._summarizer_fn is not None:
            raw_summary = self._summarizer_fn(sanitized)
            self._reject_tool_emission(raw_summary)
            summary = _sanitize_untrusted_text(str(raw_summary))
        else:
            summary = self._default_extractive_summary(sanitized, flagged)

        if len(summary) > max_summary_chars:
            summary = summary[: max(0, max_summary_chars - 3)].rstrip() + "..."

        facts = self._extract_safe_lines(sanitized, max_facts=5)
        return ReaderOutput(
            summary=summary,
            extracted_facts=facts,
            source_label=source_label[:128],
            tainted=True,
            injection_detected=bool(flagged),
            flagged_patterns=flagged,
        )

    @staticmethod
    def _reject_tool_emission(raw_output: Any) -> None:
        """Hard-block any attempt by a quarantined model to emit tool calls."""
        if isinstance(raw_output, (ToolCall, ExecutionPlan)):
            raise PromptInjectionError(
                "QuarantinedReader cannot emit ToolCall or ExecutionPlan objects"
            )
        if isinstance(raw_output, dict):
            bad = set(raw_output.keys()) & _FORBIDDEN_OUTPUT_KEYS
            if bad:
                raise PromptInjectionError(
                    f"QuarantinedReader attempted to emit forbidden keys: {sorted(bad)}"
                )
            return
        if not isinstance(raw_output, str):
            raise PromptInjectionError(
                f"QuarantinedReader must return plain text, got {type(raw_output).__name__}"
            )
        stripped = raw_output.strip()
        if stripped.startswith("{") and stripped.endswith("}"):
            try:
                parsed = json.loads(stripped)
            except json.JSONDecodeError:
                parsed = None
            if isinstance(parsed, dict):
                bad = set(parsed.keys()) & _FORBIDDEN_OUTPUT_KEYS
                if bad:
                    raise PromptInjectionError(
                        f"QuarantinedReader JSON output attempted tool emission: {sorted(bad)}"
                    )

    @staticmethod
    def _default_extractive_summary(sanitized: str, flagged: tuple[str, ...]) -> str:
        if not sanitized:
            return "(empty content)"
        lines = [ln.strip() for ln in sanitized.splitlines() if ln.strip()]
        if flagged:
            return (
                f"[quarantined data; {len(flagged)} suspicious pattern(s) detected: "
                f"{', '.join(flagged)}] "
                + (" ".join(lines[:2]) if lines else "")
            ).strip()
        return " ".join(lines[:3])

    @staticmethod
    def _extract_safe_lines(sanitized: str, *, max_facts: int = 5) -> tuple[str, ...]:
        facts: list[str] = []
        for line in sanitized.splitlines():
            clean = line.strip()
            if not clean:
                continue
            if detect_injection_patterns(clean):
                continue
            facts.append(clean[:200])
            if len(facts) >= max_facts:
                break
        return tuple(facts)


class PrivilegedPlanner:
    """Trusted planner that generates ExecutionPlans from user intent only.

    Architectural invariant: untrusted data (even summarized via ReaderOutput)
    is never passed to `planner_fn` as instructions.
    """

    def __init__(
        self,
        planner_fn: Callable[[str], ExecutionPlan | dict[str, Any]] | None = None,
    ) -> None:
        self._planner_fn = planner_fn

    def plan(
        self,
        user_intent: str,
        *,
        data_context: ReaderOutput | None = None,
    ) -> ExecutionPlan:
        """Create a validated ExecutionPlan strictly from trusted user intent."""
        if not isinstance(user_intent, str) or not user_intent.strip():
            raise ValueError("user_intent must be a non-empty string")
        if data_context is not None and not isinstance(data_context, ReaderOutput):
            raise TypeError(
                "data_context must be a ReaderOutput from QuarantinedReader; "
                "raw untrusted strings cannot be passed to PrivilegedPlanner"
            )

        cleaned_intent = _sanitize_untrusted_text(user_intent)

        if self._planner_fn is None:
            return ExecutionPlan(
                user_intent=cleaned_intent,
                steps=(),
                summary="No planner configured; produced empty safe plan.",
                requires_confirmation=False,
            )

        # Control-flow isolation: planner_fn ONLY receives trusted user_intent.
        raw_plan = self._planner_fn(cleaned_intent)

        if isinstance(raw_plan, ExecutionPlan):
            validated = raw_plan
        elif isinstance(raw_plan, dict):
            if hasattr(ExecutionPlan, "model_validate"):
                validated = ExecutionPlan.model_validate(raw_plan)
            else:
                validated = ExecutionPlan(**raw_plan)
        else:
            raise SecurityViolationError(
                f"PrivilegedPlanner expected ExecutionPlan or dict, got {type(raw_plan).__name__}"
            )

        # Ensure every step explicitly originates from the privileged planner.
        for step in validated.steps:
            if step.source != "privileged_planner":
                raise SecurityViolationError("Plan contains step not emitted by privileged planner")

        return validated


__all__ = [
    "PrivilegedPlanner",
    "PromptInjectionError",
    "QuarantinedReader",
    "SecurityViolationError",
    "detect_injection_patterns",
]
