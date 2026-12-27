"""Deterministic EN / HI / Hinglish classifier and command verb normalizer."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Literal

LanguageLabel = Literal["en", "hi", "hinglish"]
IntentAction = Literal[
    "open_app",
    "close_app",
    "adjust_volume",
    "search_files",
    "general_query",
]

_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_WORD_RE = re.compile(r"[a-zA-Z]+")
_TOKEN_RE = re.compile(r"[\w\u0900-\u097F.]+", re.UNICODE)
_PERCENT_OR_NUMBER_RE = re.compile(r"\b(\d{1,3})\s*%?\b")

# Lexicon of common Romanized Hindi words for language classification.
_ROMAN_HINDI_WORDS: frozenset[str] = frozenset(
    {
        "kholo",
        "khol",
        "kholna",
        "chalu",
        "chalao",
        "band",
        "karo",
        "kar",
        "kardo",
        "kijiye",
        "badhao",
        "badha",
        "kam",
        "ghatao",
        "dheere",
        "dhundo",
        "dhundho",
        "khojo",
        "mera",
        "meri",
        "mere",
        "mujhe",
        "tum",
        "aap",
        "aaj",
        "kal",
        "kya",
        "kaise",
        "kaisa",
        "kaisi",
        "kahan",
        "hai",
        "hain",
        "tha",
        "thi",
        "nahi",
        "nhi",
        "haan",
        "ha",
        "aur",
        "lekin",
        "toh",
        "matlab",
        "kyunki",
        "kyuki",
        "mein",
        "me",
        "par",
        "pe",
        "ke",
        "ka",
        "ki",
        "se",
        "ko",
        "batao",
        "dikhao",
        "sunao",
        "awaaz",
        "awaz",
        "mausam",
        "gaana",
        "samay",
        "waqt",
        "naam",
        "kab",
        "kaun",
        "kyun",
        "kitna",
        "yahan",
        "wahan",
        "abhi",
        "accha",
        "theek",
        "bahut",
        "namaste",
        "shukriya",
        "ruko",
        "bhai",
        "yaar",
        "thoda",
        "zyada",
        "jyada",
        "upar",
        "neeche",
        "niche",
        "chup",
        "wala",
        "wali",
        "do",
        "de",
        "bhi",
        "sab",
        "kuch",
    }
)

# Common filler/helper words stripped when extracting an app or file target.
_TARGET_STOPWORDS: frozenset[str] = frozenset(
    {
        "please",
        "plz",
        "the",
        "my",
        "for",
        "me",
        "in",
        "on",
        "app",
        "application",
        "file",
        "files",
        "folder",
        "kholo",
        "khol",
        "do",
        "de",
        "karo",
        "kar",
        "kardo",
        "kijiye",
        "band",
        "chalu",
        "chalao",
        "badhao",
        "badha",
        "kam",
        "ghatao",
        "dhundo",
        "dhundho",
        "khojo",
        "open",
        "launch",
        "start",
        "close",
        "quit",
        "exit",
        "stop",
        "search",
        "find",
        "locate",
        "look",
        "up",
        "down",
        "increase",
        "decrease",
        "raise",
        "lower",
        "turn",
        "reduce",
        "volume",
        "sound",
        "audio",
        "awaaz",
        "awaz",
        "mute",
        "unmute",
        "zara",
        "thoda",
        "bhai",
        "yaar",
        "mera",
        "meri",
        "mere",
        "ko",
        "mein",
        "ka",
        "ki",
        "ke",
        "by",
        "to",
        "at",
        "खोलो",
        "बंद",
        "करो",
        "बढ़ाओ",
        "कम",
        "ढूंढो",
        "आवाज़",
        "आवाज",
        "फ़ाइल",
        "फाइल",
        "मेरे",
        "मेरा",
        "मेरी",
        "को",
        "में",
        "दो",
        "जरा",
        "ज़रा",
    }
)

_CLOSE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bband\s+(?:karo|kar\s+do|kardo|kijiye)\b", re.IGNORECASE),
    re.compile(r"बंद\s+करो"),
    re.compile(r"\b(?:close|quit|exit|shut\s+down|kill|stop)\b", re.IGNORECASE),
)

_VOLUME_DOWN_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:kam\s+(?:karo|kar\s+do|kardo)|ghatao|dheere\s+karo|neeche\s+karo|niche\s+karo)\b", re.IGNORECASE),
    re.compile(r"कम\s+करो|घटाओ"),
    re.compile(r"\b(?:volume|sound|audio|awaaz|awaz)\b.*\b(?:down|lower|decrease|reduce|quieter)\b", re.IGNORECASE),
    re.compile(r"\b(?:decrease|lower|turn\s+down|reduce)\b.*\b(?:volume|sound|audio|awaaz|awaz)\b", re.IGNORECASE),
)

_VOLUME_UP_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:badhao|badha\s+do|zyada\s+karo|jyada\s+karo|upar\s+karo)\b", re.IGNORECASE),
    re.compile(r"बढ़ाओ"),
    re.compile(r"\b(?:volume|sound|audio|awaaz|awaz)\b.*\b(?:up|higher|increase|raise|louder)\b", re.IGNORECASE),
    re.compile(r"\b(?:increase|raise|turn\s+up|boost)\b.*\b(?:volume|sound|audio|awaaz|awaz)\b", re.IGNORECASE),
)

_VOLUME_MUTE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:unmute|mute(?:\s+karo)?|chup\s+ho\s+jao)\b", re.IGNORECASE),
    re.compile(r"म्यूट\s+करो"),
)

_SEARCH_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:dhundo|dhundho|khojo|dhoondo)\b", re.IGNORECASE),
    re.compile(r"ढूंढो|खोजो"),
    re.compile(r"\b(?:search(?:\s+for)?|find|locate)\b", re.IGNORECASE),
)

_OPEN_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\b(?:kholo|khol\s+do|chalu\s+karo|chalao)\b", re.IGNORECASE),
    re.compile(r"खोलो|चालू\s+करो|चलाओ"),
    re.compile(r"\b(?:open|launch|start)\b", re.IGNORECASE),
)


@dataclass(frozen=True, slots=True)
class RouteResult:
    """Normalized routing decision for a user utterance."""

    raw_text: str
    normalized_text: str
    language: LanguageLabel
    response_language_style: LanguageLabel
    intent: IntentAction
    target: str | None = None
    parameters: dict[str, Any] = field(default_factory=dict)
    confidence: float = 0.0


class HinglishRouter:
    """Classifies EN/HI/Hinglish utterances and normalizes Romanized Hindi command verbs."""

    def classify_language(self, text: str) -> LanguageLabel:
        """Classify text as 'en', 'hi', or 'hinglish'."""
        stripped = text.strip()
        if not stripped:
            return "en"

        has_devanagari = bool(_DEVANAGARI_RE.search(stripped))
        latin_words = [w.lower() for w in _LATIN_WORD_RE.findall(stripped)]

        if has_devanagari and latin_words:
            return "hinglish"
        if has_devanagari:
            return "hi"

        if not latin_words:
            return "en"

        hindi_hits = sum(1 for w in latin_words if w in _ROMAN_HINDI_WORDS)
        if hindi_hits == 0:
            return "en"

        # If every (or nearly all) Latin token is Romanized Hindi, classify as Hindi.
        if hindi_hits == len(latin_words):
            return "hi"
        return "hinglish"

    def _extract_target(self, text: str) -> str | None:
        tokens = _TOKEN_RE.findall(text)
        kept = [
            tok
            for tok in tokens
            if tok.lower() not in _TARGET_STOPWORDS and not _PERCENT_OR_NUMBER_RE.fullmatch(tok)
        ]
        if not kept:
            return None
        return " ".join(kept).strip() or None

    def _extract_volume_level(self, text: str) -> int | None:
        match = _PERCENT_OR_NUMBER_RE.search(text)
        if not match:
            return None
        val = int(match.group(1))
        return max(0, min(100, val))

    def route(self, text: str) -> RouteResult:
        """Classify language, normalize intent verbs, and preserve response_language_style."""
        raw = text.strip()
        language = self.classify_language(raw)

        intent: IntentAction = "general_query"
        target: str | None = None
        parameters: dict[str, Any] = {}
        confidence = 0.5

        if any(p.search(raw) for p in _CLOSE_PATTERNS):
            intent = "close_app"
            target = self._extract_target(raw)
            confidence = 0.95 if target else 0.78
        elif any(p.search(raw) for p in _VOLUME_MUTE_PATTERNS):
            intent = "adjust_volume"
            direction = "unmute" if re.search(r"\bunmute\b", raw, re.IGNORECASE) else "mute"
            parameters = {"direction": direction}
            confidence = 0.93
        elif any(p.search(raw) for p in _VOLUME_DOWN_PATTERNS):
            intent = "adjust_volume"
            level = self._extract_volume_level(raw)
            parameters = {"direction": "down"}
            if level is not None:
                parameters["amount"] = level
            confidence = 0.94
        elif any(p.search(raw) for p in _VOLUME_UP_PATTERNS):
            intent = "adjust_volume"
            level = self._extract_volume_level(raw)
            parameters = {"direction": "up"}
            if level is not None:
                parameters["amount"] = level
            confidence = 0.94
        elif any(p.search(raw) for p in _SEARCH_PATTERNS):
            intent = "search_files"
            target = self._extract_target(raw)
            parameters = {"query": target} if target else {}
            confidence = 0.92 if target else 0.75
        elif any(p.search(raw) for p in _OPEN_PATTERNS):
            intent = "open_app"
            target = self._extract_target(raw)
            confidence = 0.95 if target else 0.78

        if intent == "general_query":
            normalized = raw
        elif target:
            normalized = f"{intent} {target}"
        elif parameters.get("direction"):
            direction = parameters["direction"]
            amount = parameters.get("amount")
            normalized = f"{intent} {direction}" + (f" {amount}" if amount is not None else "")
        else:
            normalized = intent

        return RouteResult(
            raw_text=raw,
            normalized_text=normalized,
            language=language,
            response_language_style=language,
            intent=intent,
            target=target,
            parameters=parameters,
            confidence=confidence,
        )
