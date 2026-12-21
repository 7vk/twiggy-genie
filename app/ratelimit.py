"""Tiny in-process rate limiter and daily LLM spend guard (single-instance deployment).

Protects the public demo from abuse and from burning the LLM budget: per-user Genie turns,
per-IP account/token creation, and a daily USD cap on model spend.
"""

import time
from collections import defaultdict, deque
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import HTTPException, Request

from app.config import get_settings

_hits: dict[str, deque] = defaultdict(deque)
_spend = {"day": "", "usd": 0.0}


def check(key: str, limit: int, window_s: int) -> None:
    now = time.monotonic()
    q = _hits[key]
    while q and now - q[0] > window_s:
        q.popleft()
    if len(q) >= limit:
        retry = int(window_s - (now - q[0])) + 1
        raise HTTPException(429, f"Too many requests, please try again in {retry}s.", headers={"Retry-After": str(retry)})
    q.append(now)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


def _today() -> str:
    return datetime.now(ZoneInfo("Asia/Kolkata")).strftime("%Y-%m-%d")


def llm_budget_left() -> bool:
    if _spend["day"] != _today():
        _spend.update(day=_today(), usd=0.0)
    return _spend["usd"] < get_settings().daily_llm_budget_usd


def record_llm_spend(usd: float) -> None:
    if _spend["day"] != _today():
        _spend.update(day=_today(), usd=0.0)
    _spend["usd"] += max(0.0, usd)


def reset() -> None:  # tests
    _hits.clear()
    _spend.update(day="", usd=0.0)
