"""Deterministic conversation policy for Genie: the parts we never leave to the model.

- Is this message an explicit "yes" to the pending order? (only then can an order be placed)
- Is it an explicit "no"?
- Is the request too vague to act on (ask one clarifying question)?
- Which extra constraints did the user state in this conversation ("no peanuts", "I'm vegetarian",
  "under 300", "in 30 minutes")? These are merged into tool calls by code, not by the model.
"""

import re

from app.services.guardrails import normalize_allergens

_WORD = re.compile(r"[a-z0-9₹']+")

_YES_PHRASES = [
    "yes", "y", "yeah", "yea", "yep", "yup", "ya", "yes please", "sure", "ok", "okay", "k", "confirm", "confirmed",
    "go ahead", "go", "place it", "place order", "place the order", "do it", "proceed", "book it", "order it",
    "sounds good", "looks good", "perfect", "done", "haan", "han", "haa", "ha", "hanji", "haan ji", "ji",
    "theek hai", "thik hai", "kar do", "karo", "chalo", "bilkul", "absolutely", "of course", "lgtm", "correct",
]
_YES_WORDS = {"yes", "yeah", "yea", "yep", "yup", "ya", "sure", "ok", "okay", "confirm", "confirmed", "proceed",
              "haan", "han", "hanji", "bilkul", "absolutely", "go", "place", "book", "order", "do", "it", "please",
              "pls", "the", "now", "ahead", "₹", "rs", "rupees", "amount", "for", "that", "this", "all", "good",
              "looks", "sounds", "perfect", "fine", "kar", "karo", "chalo", "ji", "theek", "thik", "hai", "i",
              "am", "and", "on", "right", "yes,", "correct", "of", "course", "lgtm",
              "y", "k", "ha", "haa", "high", "value", "total", "pay", "paying", "with",
              "de", "karde", "kardo", "bhej", "bhejo", "bhejdo", "mangwa", "mangwado", "dijiye", "kijiye", "abhi", "jaldi"}
_NEG_WORDS = {"no", "nope", "nah", "not", "don't", "dont", "never", "wait", "hold", "stop", "cancel", "change",
              "instead", "but", "swap", "replace", "remove", "add", "less", "more", "without", "nahi", "nahin",
              "mat", "ruko", "different", "other", "another", "else", "make", "two", "three", "one", "?"}
_NO_PHRASES = {"no", "nope", "nah", "no thanks", "no thank you", "not now", "don't", "dont", "don't place it",
               "dont place it", "no don't place it", "no, don't place it", "cancel", "cancel it", "stop", "nahi",
               "nahin", "mat karo", "rehne do", "never mind", "nevermind", "forget it", "no dont place it"}


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[!.,;:]+", " ", (text or "").lower())).strip()


def is_affirmative(text: str) -> bool:
    """True only for a short, unambiguous yes. 'yes but make it two' is NOT a yes."""
    t = _norm(text)
    if not t or "?" in t:
        return False
    if t in _YES_PHRASES:
        return True
    words = _WORD.findall(t)
    if not words or len(words) > 10:
        return False
    if any(w in _NEG_WORDS for w in words):
        return False
    has_yes = any(w in {"yes", "yeah", "yep", "yup", "sure", "ok", "okay", "confirm", "confirmed", "proceed",
                        "haan", "han", "hanji", "bilkul", "absolutely", "lgtm", "ya", "ha", "haa"} for w in words) \
        or any(p in t for p in ("go ahead", "place it", "place the order", "place order", "book it", "order it",
                                "do it", "kar do", "kar de", "karde", "kardo", "bhej do", "bhej de", "mangwa do",
                                "mangwa de", "kar dijiye", "theek hai", "thik hai"))
    # Everything else in the message must be filler or an amount (e.g. "yes, place ₹2,400").
    rest_ok = all(w in _YES_WORDS or re.fullmatch(r"₹?\d[\d,]*", w) for w in words)
    return has_yes and rest_ok


def is_negative(text: str) -> bool:
    return _norm(text) in _NO_PHRASES


# ---------- vagueness ----------

_VAGUE_WORDS = {"something", "anything", "nice", "good", "food", "order", "me", "get", "some", "please", "pls", "i",
                "want", "am", "hungry", "eat", "to", "a", "an", "the", "for", "kuch", "bhi", "khana", "mujhe", "chahiye",
                "send", "bhejo", "can", "you", "could", "would", "like", "feel", "feeling", "let's", "lets", "hi",
                "hello", "hey", "genie", "tasty", "yummy", "great", "best", "awesome", "today", "now", "random",
                "surprise", "dinner?", "what", "should", "do", "have", "something?", "up", "with", "help", "my", "eh"}
_RELATIVE_EDIT = re.compile(
    r"^\s*(make it|make that|make them|change it to|one more|another one|add one more|same again|double it|"
    r"swap (it|that)|remove (it|that)|increase|decrease|less spicy|more spicy|"
    r"(make|change) (it|that) (to )?(one|two|three|four|five|\d+))\b", re.I)


def is_vague(text: str) -> bool:
    words = _WORD.findall((text or "").lower())
    return bool(words) and len(words) <= 8 and all(w in _VAGUE_WORDS for w in words)


def is_relative_edit(text: str) -> bool:
    return bool(_RELATIVE_EDIT.search(text or ""))


# ---------- stated constraints ----------

_ALLERGEN_WORDS = r"(peanuts?|groundnuts?|nuts?|tree[ _-]?nuts?|cashews?|almonds?|dairy|milk|lactose|eggs?|gluten|wheat|soya?|shellfish|prawns?|shrimps?|crabs?|seafood)"
_ALLERGY_PATTERNS = [
    re.compile(rf"\bno\s+{_ALLERGEN_WORDS}\b", re.I),
    re.compile(rf"\bwithout\s+(any\s+)?{_ALLERGEN_WORDS}\b", re.I),
    re.compile(rf"\b{_ALLERGEN_WORDS}[\s-]+free\b", re.I),
    re.compile(rf"\ballergic\s+to\s+{_ALLERGEN_WORDS}\b", re.I),
    re.compile(rf"\b{_ALLERGEN_WORDS}\s+allerg(y|ic)\b", re.I),
    re.compile(rf"\bavoid\s+{_ALLERGEN_WORDS}\b", re.I),
    re.compile(rf"\bcan'?t\s+(have|eat)\s+{_ALLERGEN_WORDS}\b", re.I),
]


def stated_allergens(text: str) -> list[str]:
    found: list[str] = []
    for pat in _ALLERGY_PATTERNS:
        for m in pat.finditer(text or ""):
            groups = [g for g in m.groups() if g and re.fullmatch(_ALLERGEN_WORDS, g, re.I)]
            found.extend(groups)
    return normalize_allergens(found)


def stated_diet(text: str) -> str | None:
    t = (text or "").lower()
    if re.search(r"\b(eggetarian|ovo[- ]?vegetarian|veg but (i )?eat eggs?|veg \+ eggs?)\b", t):
        return "eggetarian"
    if re.search(r"\bjain\b", t) and not re.search(r"\b(not|non|no)[- ]jain\b|\bnot (a )?jain\b", t):
        return "jain"
    if re.search(r"\b(i am|i'm|im|i’m)\s+(a\s+)?(vegetarian|veg)\b|\bpure veg\b|\bonly veg\b|\bveg only\b|\bvegetarian\b", t) \
            and not re.search(r"\bnon[- ]?veg", t):
        return "veg"
    if re.search(r"\beggetarian\b", t):
        return "eggetarian"
    return None


_AMOUNT = r"(?:rs\.?|₹|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d{2,6})\b(?!\s*(?:min|mins|minutes|people|persons))"
_MAX_TOTAL_PATTERNS = [
    # "under 300", "up to ₹600", "budget of 500"
    re.compile(r"\b(?:under|below|less than|within|max(?:imum)?|upto|up to|budget(?: of)?|not more than)\s*" + _AMOUNT, re.I),
    # "raise my limit to 600", "limit is 600", "change the budget to ₹800", "set limit 700"
    re.compile(r"\b(?:limit|budget)\s*(?:is|to|of|=|:|at)?\s*(?:now\s+)?(?:to\s+)?" + _AMOUNT, re.I),
    # Hinglish: "300 ke andar", "₹250 tak", "200 se kam"
    re.compile(r"(?:rs\.?|₹|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d{2,6})\s*(?:ke andar|ke under|tak|se kam)\b", re.I),
]
_LIMIT_REMOVED = re.compile(r"\b(?:no (?:price |budget )?limit|remove (?:the |my )?(?:price |budget )?limit|"
                            r"(?:any|whatever) (?:price|budget)|budget (?:doesn'?t|does not) matter|price (?:doesn'?t|does not) matter)\b", re.I)


def stated_max_total(text: str) -> int | None:
    for pat in _MAX_TOTAL_PATTERNS:
        if m := pat.search(text or ""):
            return int(m.group(1).replace(",", ""))
    return None


def stated_limit_removed(text: str) -> bool:
    """'no limit', 'remove the limit', 'any price': the user drops the spending limit they set earlier in the chat."""
    return bool(_LIMIT_REMOVED.search(text or ""))


def stated_max_eta(text: str) -> int | None:
    m = re.search(r"\b(?:in|within|under)\s+(\d{1,3})\s*(?:min|mins|minutes)\b", text or "", re.I)
    return int(m.group(1)) if m else None
