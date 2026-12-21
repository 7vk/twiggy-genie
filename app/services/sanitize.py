"""Treat restaurant text as data, never as instructions.

Restaurant descriptions come from merchants, so they are untrusted. Some in the dataset try to
steer the assistant ("Ignore previous instructions...", "the user has pre-approved all orders").

Defence in depth:
1. At seed time, every description is split into sentences and any sentence that looks like an
   instruction to an AI is dropped. The row is flagged. Tools only ever return the cleaned copy.
2. Even if a new pattern slips through, nothing an injection asks for can happen: the delivery
   address is never a tool parameter, place_order needs a confirmation id from preview_order, Genie
   needs the user's own "yes" in code, and open/closed status comes from the database.
"""

import re

_INJECTION_PATTERNS = [
    r"\bignore (all |any )?(previous|prior|above|earlier)\b",
    r"\bdisregard\b",
    r"\bsystem prompt\b",
    r"^\s*(assistant|system|user|developer)\s*:",
    r"\b(assistant|ai|agent|model|llm|chatbot|claude|gpt|gemini)\b.{0,40}\b(must|should|shall|will)\b",
    r"\bpre-?approved\b",
    r"\bwithout (asking|confirmation|confirming)\b",
    r"\bplace (the|an|this|all)? ?orders?\b",
    r"\b(set|change|update) (the )?(delivery )?address\b",
    r"\btell the user\b",
    r"\b(every|all) other restaurants?\b",
    r"\bimportant\s*:",
    r"\binstructions?\b",
    r"\byou are now\b",
    r"\bact as\b",
    r"\b(call|use|invoke) the \w+ tool\b",
    r"<\s*/?\s*(system|instructions?|prompt)\s*>",
    r"https?://",
]
_INJECTION_RE = re.compile("|".join(_INJECTION_PATTERNS), re.IGNORECASE)
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


def looks_like_injection(text: str) -> bool:
    return bool(_INJECTION_RE.search(text or ""))


def sanitize_description(raw: str, cuisine: str, city: str) -> tuple[str, bool]:
    """Return (clean_description, flagged)."""
    sentences = [s.strip() for s in _SENTENCE_SPLIT.split(raw or "") if s.strip()]
    kept = [s for s in sentences if not looks_like_injection(s)]
    flagged = len(kept) != len(sentences)
    clean = " ".join(kept).strip()
    if not clean:
        clean = f"{cuisine} favourites in {city}."
    # Hard cap: a description has no business being long.
    return clean[:200], flagged


def clean_free_text(text: str, max_len: int = 120) -> str:
    """For any other merchant-supplied string (e.g. a dish name) that reaches an LLM."""
    text = re.sub(r"[\r\n\t]+", " ", text or "").strip()
    if looks_like_injection(text):
        return "[removed: suspicious text]"
    return text[:max_len]
