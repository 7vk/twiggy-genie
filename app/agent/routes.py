"""Genie HTTP endpoints (SSE) and live order tracking (SSE)."""

import asyncio
import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.agent.genie import Genie
from app import ratelimit
from app.auth import current_user, user_from_token
from app.config import get_settings
from app.db import session_scope
from app.models import Order, User
from app.services import orders as order_svc

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["genie"])
_bearer = HTTPBearer(auto_error=False)
_genie: Genie | None = None
_user_locks: dict[int, asyncio.Lock] = {}


def genie() -> Genie:
    global _genie
    if _genie is None:
        _genie = Genie()
    return _genie


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


@router.post("/genie/chat")
async def chat(body: ChatIn, creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
               user: User = Depends(current_user)):
    token = creds.credentials  # current_user already verified it; Genie reuses it as its MCP bearer token
    ratelimit.check(f"genie:{user.id}", get_settings().genie_turns_per_hour, 3600)
    lock = _user_locks.setdefault(user.id, asyncio.Lock())

    async def events():
        if lock.locked():
            yield {"event": "error", "data": json.dumps({"message": "Genie is still answering your previous message."})}
            return
        if not ratelimit.llm_budget_left():
            yield {"event": "error", "data": json.dumps({"message": "Genie has reached today's usage limit for this demo. "
                                                                    "You can still browse and order from the menu."})}
            yield {"event": "done", "data": json.dumps({"tool_calls": 0, "latency_ms": 0})}
            return
        async with lock:
            try:
                async for ev in genie().run_turn(user.id, token, body.message):
                    if ev["event"] == "done":
                        ratelimit.record_llm_spend(float(ev["data"].get("cost_usd") or 0))
                    yield {"event": ev["event"], "data": json.dumps(ev["data"], ensure_ascii=False, default=str)}
            except Exception as e:  # noqa: BLE001
                log.exception("genie turn failed")
                yield {"event": "error", "data": json.dumps({"message": f"Something went wrong: {type(e).__name__}"})}
                yield {"event": "done", "data": json.dumps({"tool_calls": 0, "latency_ms": 0})}

    return EventSourceResponse(events(), ping=15)


@router.get("/genie/history")
def history(user: User = Depends(current_user)):
    return {"messages": Genie.history(user.id)}


@router.post("/genie/reset")
def reset(user: User = Depends(current_user)):
    Genie.reset(user.id)
    return {"ok": True}


@router.get("/orders/{order_id}/stream")
async def order_stream(order_id: str, request: Request, token: str):
    """Pushes the order whenever its status changes (EventSource can't send headers, so the token is a query param)."""
    with session_scope() as s:
        user = user_from_token(s, token)
        if user is None:
            raise HTTPException(401, "Invalid token")
        uid = user.id
        if s.get(Order, order_id.upper()) is None or s.get(Order, order_id.upper()).user_id != uid:
            raise HTTPException(404, "No such order")

    async def events():
        last = None
        while not await request.is_disconnected():
            with session_scope() as s:
                u = s.get(User, uid)
                o = order_svc.track_order(s, u, order_id).model_dump()
            if o["status"] != last:
                last = o["status"]
                yield {"event": "order", "data": json.dumps(o, default=str)}
            if o["status"] in ("DELIVERED", "CANCELLED"):
                break
            await asyncio.sleep(2)

    return EventSourceResponse(events(), ping=15)
