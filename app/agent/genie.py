"""Genie: Twiggy's own ordering agent. It is an MCP *client* of the Twiggy MCP server, using the same
tools (and the same user token) that Claude Desktop or Cursor would.

Division of labour
  The model decides what to search for, which dish fits, and how to phrase things.
  Code decides what is allowed:
    * The model never gets place_order. Genie's code calls it, only when the user's latest message is
      an explicit "yes" to a preview they were shown, with the confirmation id
      Genie stored, never one the model typed.
    * Above ₹2,000 the code asks a second, deterministic question before placing.
    * A plain "yes"/"no" to the bill is read by code. Other short replies ("chalo bhej do") are read by the
      model, but it may only answer CONFIRM / DECLINE / OTHER, and unsure means OTHER, so nothing is placed.
    * A bill can only be confirmed while it is the last thing Genie asked about.
    * Constraints the user stated ("no peanuts", "I'm vegetarian", "under 300", "in 30 minutes") are
      parsed by code and merged into every search/add_to_cart call, so the model can't forget them.
      The model can also set, raise or remove the chat's spending limit (set_chat_limit) in any wording;
      code accepts only a number the user actually typed.
    * A preview whose total breaks the user's stated limit is not offered for confirmation.
    * Vague requests trigger one clarifying question (tools disabled for that turn), never two in a row.
    * cancel_order runs only when the user's own message asks to cancel.
  The server then re-checks diet, allergens, open status and the confirmation id regardless.
"""

from __future__ import annotations

import json
import logging
import re
import time
from collections.abc import AsyncIterator
from contextlib import AsyncExitStack
from typing import Any

import httpx2
from mcp import Client
from openai import AsyncOpenAI

from app.agent import policy
from app.agent.prompts import (CLARIFY_NOTE, NO_MORE_CLARIFY_NOTE, PROFILE_CHANGED_NOTE, SYSTEM_PROMPT, context_block,
                               twiggy_facts)
from app.config import get_settings
from app.db import session_scope
from app.models import GenieSession, User
from app.services import cart as cart_svc
from app.services import orders as order_svc

log = logging.getLogger("genie")

MAX_TOOL_ROUNDS = 8
# Includes the model's hidden reasoning tokens, which can be 2-3x the visible text. 900 cut replies off mid-sentence.
MAX_REPLY_TOKENS = 4000
MAX_SEEN = 80  # dishes remembered across turns for matching cards to the reply
HISTORY_MESSAGES = 40
# Tools the model may call. place_order is deliberately absent: only Genie's confirmation step places orders.
MODEL_TOOLS = {"search_restaurants", "get_menu", "add_to_cart", "update_cart_item", "view_cart", "clear_cart",
               "preview_order", "track_order", "cancel_order", "get_order_history"}
CART_TOOLS = {"add_to_cart", "update_cart_item", "view_cart", "clear_cart"}
# A Genie-only tool (not on the MCP server): the model interprets how the user phrased a limit, in any words
# or language; code checks the number and applies it to every later search and bill.
SET_LIMIT_TOOL = {"type": "function", "function": {
    "name": "set_chat_limit",
    "description": ("Set, raise, lower or remove the spending limit for this chat (the most the order total may be). "
                    "Call it whenever the user states or changes a price limit, in any wording or language "
                    "('under 300', 'raise my limit to 600', '500 tak', 'no limit'). Use 0 to drop the chat limit: the "
                    "budget in the user's profile then applies again."),
    "parameters": {"type": "object", "properties": {"max_total": {
        "type": "integer", "minimum": 0, "description": "Rupees; 0 goes back to the profile budget."}}, "required": ["max_total"]}}}
# Replies to a bill that aren't a plain yes/no ("chalo bhej do", "go for it") are read by the model.
REPLY_CLASSIFIER_PROMPT = (
    "Genie showed the user an order bill (total ₹{total}) and asked \"Shall I place it?\". Classify the user's reply.\n"
    "CONFIRM: they clearly want this exact order placed now, with no changes (any language, e.g. 'haan bhej do', "
    "'chalo theek hai', 'go for it', 'sure, do it').\n"
    "DECLINE: they don't want it placed now ('not now', 'wait', 'not sure yet', 'leave it').\n"
    "OTHER: anything else: a change (quantity, dish, address), a question, a new request, or unclear.\n"
    "If you are not sure, answer OTHER. Reply with exactly one word: CONFIRM, DECLINE or OTHER.")
MAX_CLASSIFY_WORDS = 20  # longer messages are new requests or edits, not a bare confirmation
_CANCEL_INTENT = re.compile(r"\b(cancel|cancell?ation|nahi chahiye|don'?t want (it|the order)|stop the order)\b", re.I)


class _Bearer(httpx2.Auth):
    def __init__(self, token: str):
        self.token = token

    def auth_flow(self, request):
        request.headers["Authorization"] = f"Bearer {self.token}"
        yield request


def _event(kind: str, **data: Any) -> dict:
    return {"event": kind, "data": data}


def _parse_tool_result(res) -> tuple[bool, dict]:
    """(ok, payload) from an MCP CallToolResult. Errors carry {error_code, message, hint}."""
    text = res.content[0].text if res.content and getattr(res.content[0], "text", None) else ""
    if res.is_error:
        m = re.search(r"\{.*\}", text, re.S)
        if m:
            try:
                return False, json.loads(m.group(0))
            except json.JSONDecodeError:
                pass
        return False, {"error_code": "TOOL_ERROR", "message": text[:300]}
    if res.structured_content:
        sc = res.structured_content
        return True, sc.get("result", sc) if isinstance(sc, dict) and set(sc) == {"result"} else sc
    try:
        return True, json.loads(text)
    except json.JSONDecodeError:
        return True, {"text": text}


def distinct_dishes(restaurants: list[dict], limit: int = 8) -> list[dict]:
    """One entry per dish (sizes and restaurants merged): its best place, plus how many other places have it.
    Lets the model offer real variety instead of the same dish from three restaurants."""
    from app.services.menu import base_name

    groups: dict[str, list[tuple[dict, dict]]] = {}
    for r in restaurants:
        for d in r.get("matching_dishes", []):
            groups.setdefault(base_name(d["name"]).lower(), []).append((d, r))
    out = []
    for items in groups.values():
        d, r = max(items, key=lambda x: (x[0]["rating"], x[1]["rating"], -x[0]["price"]))
        others = {x[1]["restaurant_id"] for x in items} - {r["restaurant_id"]}
        cheapest = min(items, key=lambda x: x[0]["price"])
        e = {"dish": base_name(d["name"]), "best": {"dish_id": d["dish_id"], "name": d["name"], "restaurant": r["name"],
                                                      "price": d["price"], "rating": d["rating"], "spice": d["spice_level"],
                                                      "eta_min": r["eta_minutes"]},
             "also_at_places": len(others)}
        if cheapest[0]["dish_id"] != d["dish_id"]:
            e["cheapest"] = {"dish_id": cheapest[0]["dish_id"], "restaurant": cheapest[1]["name"], "price": cheapest[0]["price"]}
        out.append(e)
    out.sort(key=lambda e: -e["best"]["rating"])
    return out[:limit]


def _compact(name: str, ok: bool, data: dict) -> str:
    """What the model sees: the useful fields only, to keep tokens (and cost) down."""
    if not ok:
        return json.dumps({"error": data}, ensure_ascii=False)
    if name == "search_restaurants":
        rs = [{
            "restaurant_id": r["restaurant_id"], "name": r["name"], "cuisine": r["cuisine"], "rating": r["rating"],
            "eta_min": r["eta_minutes"], "is_open": r["is_open"], "description": r["description"],
            "dishes": [{"dish_id": d["dish_id"], "name": d["name"], "price": d["price"], "spice": d["spice_level"],
                        "veg_type": d["veg_type"], "allergens": d["allergens"], "rating": d["rating"]}
                       for d in r["matching_dishes"]],
        } for r in data.get("restaurants", [])]
        return json.dumps({"count": data.get("count"), "distinct_dishes": distinct_dishes(data.get("restaurants", [])),
                           "restaurants": rs, "note": data.get("note", "")}, ensure_ascii=False)
    if name == "get_menu":
        r = data["restaurant"]
        return json.dumps({
            "restaurant": {k: r[k] for k in ("restaurant_id", "name", "cuisine", "rating", "is_open", "eta_minutes", "description")},
            "dishes": [{"dish_id": d["dish_id"], "name": d["name"], "price": d["price"], "spice": d["spice_level"],
                        "veg_type": d["veg_type"], "allergens": d["allergens"], "ok_for_user": d["suitable_for_you"]}
                       for d in data["dishes"]],
            "note": data.get("note", ""),
        }, ensure_ascii=False)
    if name == "preview_order":
        keep = ("confirmation_id", "restaurant_name", "items", "total", "eta_minutes", "delivery_address", "warnings",
                "requires_high_value_confirmation", "requires_budget_confirmation")
        d = {k: data[k] for k in keep if k in data}
        d["items"] = [{"name": i["name"], "qty": i["quantity"], "line_total": i["line_total"]} for i in d.get("items", [])]
        return json.dumps(d, ensure_ascii=False)
    if name in CART_TOOLS:
        return json.dumps({
            "restaurant": data.get("restaurant_name"), "total": data.get("total"), "eta_minutes": data.get("eta_minutes"),
            "items": [{"dish_id": i["dish_id"], "name": i["name"], "qty": i["quantity"], "price": i["price"],
                       "spice": i["spice_level"]} for i in data.get("items", [])],
            "warnings": data.get("warnings", []), "message": data.get("message", ""),
        }, ensure_ascii=False)
    return json.dumps(data, ensure_ascii=False)[:4000]


def summarize(name: str, ok: bool, data: dict) -> str:
    """One line for the UI's tool-call trace."""
    if not ok:
        code = data.get("error_code", "ERROR")
        guard = code in {"ALLERGEN_CONFLICT", "DIET_CONFLICT", "BLOCKED_BY_GENIE", "HIGH_VALUE_CONFIRMATION_REQUIRED",
                         "OVER_BUDGET_CONFIRMATION_REQUIRED",
                         "RESTAURANT_CLOSED", "CONFIRMATION_INVALID", "CONFIRMATION_REQUIRED"}
        return f"{'🛡 Guardrail: ' if guard else ''}{code}: {data.get('message', '')}"
    if name == "search_restaurants":
        n = data.get("count", 0)
        return f"Found {n} restaurant{'s' if n != 1 else ''}" + (f" · {data['note']}" if data.get("note") else "")
    if name == "get_menu":
        return f"Menu of {data['restaurant']['name']}: {len(data['dishes'])} dishes, {data['suitable_count']} suitable"
    if name in CART_TOOLS:
        return f"{data.get('message') or 'Cart'} · {data.get('item_count', 0)} item(s), ₹{data.get('total', 0)}"
    if name == "preview_order":
        return f"Preview ₹{data['total']} · ETA {data['eta_minutes']} min · awaiting your confirmation"
    if name == "place_order":
        return f"Order {data['order_id']} placed · ₹{data['total']}"
    if name in ("track_order", "cancel_order"):
        return f"{data['order_id']}: {data['status']}"
    if name == "get_order_history":
        return f"{len(data.get('orders', []))} past order(s)"
    return "done"


_PROFILE_FIELDS = {"diet": "diet", "allergens": "allergies", "address": "delivery address",
                   "default_budget": "usual budget", "city": "city"}


def _profile_snapshot(profile: dict) -> dict:
    return {k: (sorted(profile[k]) if k == "allergens" else profile[k]) for k in _PROFILE_FIELDS}


def profile_changes(before: dict | None, profile: dict) -> dict[str, str]:
    """Human-readable changes since the last turn ({} on the first turn, when there's nothing to compare)."""
    if not before:
        return {}
    now = _profile_snapshot(profile)

    def show(k, v):
        return (", ".join(v) or "none") if k == "allergens" else (f"₹{v}" if k == "default_budget" else str(v))
    return {k: f"{label}: {show(k, before.get(k))} → {show(k, now[k])}"
            for k, label in _PROFILE_FIELDS.items() if before.get(k) != now[k]}


def _seen(d: dict, r: dict) -> dict:
    return {"dish_id": d["dish_id"], "name": d["name"], "price": d["price"], "restaurant_id": r["restaurant_id"],
            "restaurant_name": r["name"], "eta_minutes": r.get("eta_minutes", 0)}


_MD = re.compile(r"[*_`#]")
# A dish named in a negative sentence ("I didn't show Pav Bhaji", "Pav Bhaji nahi dikhaya") isn't a recommendation.
_NEGATION = re.compile(r"\b(not|no|didn't|don't|won't|isn't|aren't|can't|cannot|never|instead of|skip(ped)?|avoid(ed)?|"
                       r"unavailable|nahi|nahin|mat)\b", re.I)
_SENTENCE = re.compile(r"[^.!?।]+[.!?।]?")


def _pick_variant(options: list[dict], line: str) -> dict:
    priced = [d for d in options if f"₹{d['price']}" in line or f"rs {d['price']}" in line]
    return (priced or sorted(options, key=lambda d: d["price"]))[0]


def mentioned_dishes(text: str, seen: list[dict], limit: int = 6) -> list[dict]:
    """The dishes a reply recommends, in order: a dish counts only if its restaurant is named on the same line
    (or in the heading above a bulleted list) and its name appears there. "Kadai Paneer" without the variant
    resolves to the variant whose price is on that line, else the cheapest."""
    from app.services.menu import base_name

    by_rest: dict[str, list[dict]] = {}
    for d in seen:
        by_rest.setdefault(d["restaurant_name"].lower(), []).append(d)
    out: list[dict] = []
    context: list[str] = []
    for raw in text.splitlines():
        line = _MD.sub("", raw).lower()
        if not line.strip():
            continue
        named = [r for r in by_rest if r in line]
        rests = named or context
        hits: list[tuple[int, dict]] = []
        for r in rests:
            # Same name can exist twice at one restaurant (different prices): keep the one priced on this line,
            # else the cheapest. A name inside a longer matched name ("Chettinad Chicken" in
            # "Chettinad Chicken (Special)") is the same mention, not another dish.
            same: dict[str, list[dict]] = {}
            for d in by_rest[r]:
                if d["name"].lower() in line:
                    same.setdefault(d["name"].lower(), []).append(d)
            names = [n for n in same if not any(n != m and n in m for m in same)]
            full = [(line.find(n), _pick_variant(same[n], line)) for n in names]
            covered = {base_name(d["name"]).lower() for _, d in full}
            hits += full
            bases: dict[str, list[dict]] = {}
            for d in by_rest[r]:
                b = base_name(d["name"]).lower()
                if b not in covered and b in line:
                    bases.setdefault(b, []).append(d)
            for b, variants in bases.items():
                hits.append((line.find(b), _pick_variant(variants, line)))
        negated = [(m.start(), m.end()) for m in _SENTENCE.finditer(line) if _NEGATION.search(m.group())]
        hits = [h for h in hits if not any(a <= h[0] < b for a, b in negated)]
        for _, d in sorted(hits, key=lambda h: h[0]):
            # one card per dish: the same dish at a second restaurant ("also at B") isn't a second option
            if all(base_name(d["name"]).lower() != base_name(o["name"]).lower() for o in out):
                out.append(d)
        if named:
            context = named if not hits else []  # a restaurant heading carries over to the bullets below it
    return out[:limit]


def step_label(name: str, args: dict, cons: dict) -> str:
    """What the user sees while a tool runs: plain language, no tool names."""
    if name == "search_restaurants":
        bits = []
        if (args.get("min_spice") or 0) >= 4:
            bits.append("spicy")
        if (args.get("max_spice") or 9) <= 2:
            bits.append("mild")
        if args.get("veg_only") or cons.get("diet") in ("veg", "jain"):
            bits.append("veg")
        what = args.get("query") or args.get("cuisine") or "dishes"
        bits.append(str(what))
        tail = ""
        if args.get("max_price"):
            tail += f" under ₹{args['max_price']}"
        if args.get("max_eta_minutes"):
            tail += f" that arrive in {args['max_eta_minutes']} min"
        return f"Finding {' '.join(bits)}{tail} near you…"
    return {
        "get_menu": "Checking the menu…", "add_to_cart": "Adding it to your cart…",
        "update_cart_item": "Updating your cart…", "view_cart": "Looking at your cart…", "clear_cart": "Clearing your cart…",
        "preview_order": "Preparing your bill…", "place_order": "Placing your order…",
        "track_order": "Checking on your order…", "cancel_order": "Cancelling your order…",
        "get_order_history": "Looking at your past orders…",
    }.get(name, "Working on it…")


def step_done_label(name: str, ok: bool, data: dict, args: dict) -> tuple[str, str]:
    if not ok:
        code = data.get("error_code", "")
        if code == "ALLERGEN_CONFLICT":
            return "Skipped a dish that contains your allergen", "blocked"
        if code == "DIET_CONFLICT":
            return "Skipped a dish that doesn't match your diet", "blocked"
        if code == "RESTAURANT_CLOSED":
            return "That restaurant is closed right now", "blocked"
        if code in ("BLOCKED_BY_GENIE", "OVER_STATED_LIMIT", "HIGH_VALUE_CONFIRMATION_REQUIRED", "OVER_BUDGET_CONFIRMATION_REQUIRED"):
            return "Held back for your confirmation", "blocked"
        return "Couldn't do that, trying another way", "blocked"
    if name == "search_restaurants":
        n = data.get("count", 0)
        return (f"Found {n} place{'s' if n != 1 else ''} for you" if n else "Nothing matched, adjusting"), "done"
    if name == "get_menu":
        return f"Checked {data['restaurant']['name']}'s menu", "done"
    if name in ("add_to_cart", "update_cart_item", "clear_cart"):
        return (data.get("message") or "Cart updated").rstrip("."), "done"
    if name == "view_cart":
        return f"Your cart: {data.get('item_count', 0)} item(s), ₹{data.get('total', 0)}", "done"
    if name == "preview_order":
        return f"Bill ready: ₹{data['total']}", "done"
    if name == "place_order":
        return "Order placed", "done"
    if name in ("track_order", "cancel_order"):
        return data.get("message") or data["status"], "done"
    if name == "get_order_history":
        return "Checked your past orders", "done"
    return "Done", "done"


def _model_schema(name: str, schema: dict) -> dict:
    """The tool schema the model sees: same as MCP, minus parameters only Genie's code may set."""
    schema = json.loads(json.dumps(schema))
    if name in ("search_restaurants", "add_to_cart"):
        schema.get("properties", {}).pop("diet", None)
        if "required" in schema:
            schema["required"] = [r for r in schema["required"] if r != "diet"]
    return schema


class Genie:
    def __init__(self, mcp_url: str | None = None, model: str | None = None, client: AsyncOpenAI | None = None):
        s = get_settings()
        self.mcp_url = mcp_url or s.internal_mcp_url
        self.model = model or s.llm_model
        self.fallback_model = s.llm_fallback_model
        self.llm = client or AsyncOpenAI(base_url=s.llm_base_url, api_key=s.openrouter_api_key or "missing",
                                         default_headers={"X-Title": "Twiggy Genie"})

    # ---------- session persistence ----------

    @staticmethod
    def _load(user_id: int) -> tuple[list, dict, dict, dict | None, str]:
        with session_scope() as s:
            user = s.get(User, user_id)
            sess = s.get(GenieSession, user_id)
            messages = list(sess.messages) if sess else []
            state = dict(sess.state) if sess else {}
            profile = {"name": user.name, "city": user.city, "address": user.address or f"{user.city} (city centre)",
                       "diet": user.diet, "allergens": list(user.allergens or []), "default_budget": user.default_budget}
            usual = order_svc.order_history(s, user, 1).usual
            cart = cart_svc.view_cart(s, user)
            cart_summary = ("empty" if not cart.items else
                            f"{cart.restaurant_name}: " + ", ".join(f"{i.quantity}× {i.name} ({i.dish_id})" for i in cart.items)
                            + f" — ₹{cart.total}")
        return messages, state, profile, usual, cart_summary

    @staticmethod
    def _save(user_id: int, messages: list, state: dict) -> None:
        # Trim at a user-message boundary so tool calls and their results stay paired.
        if len(messages) > HISTORY_MESSAGES:
            cut = len(messages) - HISTORY_MESSAGES
            while cut < len(messages) and messages[cut].get("role") != "user":
                cut += 1
            messages = messages[cut:]
        display = state.get("display", [])[-60:]
        state = {**state, "display": display}
        with session_scope() as s:
            sess = s.get(GenieSession, user_id)
            if sess is None:
                s.add(GenieSession(user_id=user_id, messages=messages, state=state))
            else:
                sess.messages = messages
                sess.state = state

    @staticmethod
    def reset(user_id: int) -> None:
        with session_scope() as s:
            sess = s.get(GenieSession, user_id)
            if sess:
                s.delete(sess)

    @staticmethod
    def history(user_id: int) -> list[dict]:
        with session_scope() as s:
            sess = s.get(GenieSession, user_id)
            return list((sess.state or {}).get("display", [])) if sess else []

    # ---------- the turn ----------

    async def run_turn(self, user_id: int, token: str, message: str) -> AsyncIterator[dict]:
        t0 = time.perf_counter()
        message = (message or "").strip()[:2000]
        messages, state, profile, usual, cart_summary = self._load(user_id)
        stats = {"tool_calls": 0, "cost_usd": 0.0, "prompt_tokens": 0, "completion_tokens": 0, "llm_calls": 0}
        display_tools: list[dict] = []
        reply_parts: list[str] = []

        # Did the user change their profile (in Settings) since the last turn? The profile is reloaded every turn,
        # but earlier replies in the history still describe the old one, so tell the model explicitly.
        cons = state.get("constraints", {})
        profile_note = None
        changes = profile_changes(state.get("profile_seen"), profile)
        if changes:
            # The saved profile is now the source of truth for what it changed: drop older chat-stated overrides.
            if "diet" in changes:
                cons.pop("diet", None)
            if "allergens" in changes:
                cons.pop("allergens", None)
            profile_note = PROFILE_CHANGED_NOTE.format(changes="; ".join(changes.values()))
        state["profile_seen"] = _profile_snapshot(profile)

        # Constraints the user states accumulate for the conversation; budget/ETA are per request.
        new_allergens = policy.stated_allergens(message)
        if new_allergens:
            cons["allergens"] = sorted(set(cons.get("allergens", [])) | set(new_allergens))
        if d := policy.stated_diet(message):
            cons["diet"] = d
        if (mt := policy.stated_max_total(message)) is not None:
            cons["max_total"] = mt  # a newer limit replaces the old one, higher or lower
        elif policy.stated_limit_removed(message):
            cons.pop("max_total", None)
        if (me := policy.stated_max_eta(message)) is not None:
            cons["max_eta_minutes"] = me
        state["constraints"] = cons
        pending = state.get("pending")

        async with AsyncExitStack() as stack:
            client = await stack.enter_async_context(Client(self.mcp_url, auth=_Bearer(token)))

            async def call(name: str, args: dict) -> tuple[bool, dict]:
                call_id = f"call_{stats['tool_calls']}_{int(time.time() * 1000) % 100000}"
                stats["tool_calls"] += 1
                yield_events.append(_event("tool_call", id=call_id, name=name, arguments=args))
                yield_events.append(_event("step", id=call_id, label=step_label(name, args, cons), status="running"))
                t = time.perf_counter()
                try:
                    res = await client.call_tool(name, args)
                    ok, data = _parse_tool_result(res)
                except Exception as e:  # noqa: BLE001
                    log.exception("tool %s failed", name)
                    ok, data = False, {"error_code": "TOOL_UNAVAILABLE", "message": str(e)[:200]}
                ms = int((time.perf_counter() - t) * 1000)
                yield_events.append(_event("tool_result", id=call_id, name=name, ok=ok, summary=summarize(name, ok, data),
                                           duration_ms=ms, result=data if ok else None, error=None if ok else data))
                display_tools.append({"name": name, "arguments": args, "ok": ok, "summary": summarize(name, ok, data)})
                done_label, status = step_done_label(name, ok, data, args)
                yield_events.append(_event("step", id=call_id, label=done_label, status=status))
                if ok and name == "search_restaurants" and data.get("restaurants"):
                    turn_ctx["last_search"] = data
                    for r in data["restaurants"]:
                        for d in r.get("matching_dishes", []):
                            turn_ctx["seen"].pop(d["dish_id"], None)  # re-insert so recent lookups survive trimming
                            turn_ctx["seen"][d["dish_id"]] = _seen(d, r)
                if ok and name == "get_menu":
                    for d in data.get("dishes", []):
                        if d.get("suitable_for_you", True):
                            turn_ctx["seen"].pop(d["dish_id"], None)
                            turn_ctx["seen"][d["dish_id"]] = _seen(d, data["restaurant"])
                if ok and name == "preview_order":
                    turn_ctx["preview"] = True
                if ok and name == "place_order":
                    turn_ctx["order"] = True
                if ok and name in CART_TOOLS:
                    yield_events.append(_event("cart", **data))
                return ok, data

            yield_events: list[dict] = []
            # "seen": dishes Genie has looked up recently (kept across turns, so a follow-up like "show more options"
            # answered from an earlier search still gets matching cards)
            turn_ctx: dict = {"last_search": None, "seen": dict(state.get("seen") or {}), "preview": False,
                              "order": False, "clarify": False}

            # ---- 1. Is this a reply to the bill? ----
            # Fast path: a plain yes/no is read by code (no model call). Anything else that's short is read by
            # the model, which can only answer CONFIRM / DECLINE / OTHER; unsure means OTHER (nothing placed).
            intent = None
            if pending:
                if policy.is_affirmative(message):
                    intent = "confirm"
                elif policy.is_negative(message):
                    intent = "decline"
                elif len(message.split()) <= MAX_CLASSIFY_WORDS:
                    sid = f"reply_{int(time.time() * 1000) % 100000}"
                    yield _event("step", id=sid, label="Reading your reply…", status="running")
                    intent = await self._classify_reply(pending, message, stats)
                    yield _event("step", id=sid, status="done", label={
                        "confirm": "You said yes to the bill", "decline": "You'd like to wait"}.get(intent, "Read your reply"))

            # Placing the order is still done by code, with the confirmation id code stored.
            if intent == "confirm":
                if pending.get("requires_high_value") and not pending.get("high_value_asked"):
                    pending["high_value_asked"] = True
                    state["pending"] = pending
                    text = (f"Just to double-check: this order is **₹{pending['total']}**, which is above ₹2,000. "
                            f"Reply **yes** again to confirm ₹{pending['total']}, or tell me what to change.")
                    reply_parts.append(text)
                    yield _event("token", text=text)
                else:
                    ok, data = await call("place_order", {"confirmation_id": pending["confirmation_id"],
                                                          "acknowledge_high_value": bool(pending.get("requires_high_value")),
                                                          # the bill card the user said yes to shows the over-budget notice
                                                          "acknowledge_over_budget": bool(pending.get("over_budget"))})
                    for ev in yield_events:
                        yield ev
                    yield_events.clear()
                    state.pop("pending", None)
                    if ok:
                        state["constraints"] = {k: v for k, v in cons.items() if k in ("allergens", "diet")}
                        yield _event("order", **data)
                        names = ", ".join(f"{i['quantity']}× {i['name']}" for i in data["items"])
                        text = (f"✅ Order **{data['order_id']}** placed with **{data['restaurant_name']}**: {names}. "
                                f"Total **₹{data['total']}**, arriving in about **{data['eta_minutes']} min** at "
                                f"{data['delivery_address']}. I'll keep you posted on its status here.")
                    elif data.get("error_code") in ("CONFIRMATION_EXPIRED", "CART_CHANGED"):
                        ok2, prev = await call("preview_order", {})
                        for ev in yield_events:
                            yield ev
                        yield_events.clear()
                        if ok2:
                            state["pending"] = self._pending_from(prev)
                            yield _event("preview", **prev)
                            text = ("That confirmation had " + ("expired" if data["error_code"] == "CONFIRMATION_EXPIRED"
                                                                 else "gone stale because the cart changed")
                                    + f". Here's a fresh summary: total **₹{prev['total']}**, ETA {prev['eta_minutes']} min. "
                                    "Shall I place it?")
                        else:
                            text = f"I couldn't place the order: {prev.get('message', 'the cart is empty')}."
                    else:
                        text = f"I couldn't place the order: {data.get('message', 'unknown error')}. {data.get('hint', '')}".strip()
                    reply_parts.append(text)
                    yield _event("token", text=text)
                messages += [{"role": "user", "content": message}, {"role": "assistant", "content": "".join(reply_parts)}]
                for ev in self._closing(user_id, turn_ctx, state, usual, profile, "".join(reply_parts)):
                    yield ev
                yield self._finish(user_id, messages, state, message, reply_parts, display_tools, stats, t0)
                return

            if intent == "decline":
                state.pop("pending", None)
                text = "No problem, I haven't placed anything. Your cart is still there if you want to change something."
                reply_parts.append(text)
                yield _event("token", text=text)
                messages += [{"role": "user", "content": message}, {"role": "assistant", "content": text}]
                for ev in self._closing(user_id, turn_ctx, state, usual, profile, "".join(reply_parts)):
                    yield ev
                yield self._finish(user_id, messages, state, message, reply_parts, display_tools, stats, t0)
                return

            # ---- 2. Ask-vs-act decision ----
            no_history = not any(m.get("role") == "user" for m in messages[-6:])
            cart_empty = cart_summary == "empty"
            vague = policy.is_vague(message) or (policy.is_relative_edit(message) and cart_empty and no_history)
            note = None
            tools_enabled = True
            if vague and not state.get("clarified_last"):
                note, tools_enabled = CLARIFY_NOTE, False
                turn_ctx["clarify"] = True
                state["clarified_last"] = True
            elif vague:
                note = NO_MORE_CLARIFY_NOTE
                state["clarified_last"] = False
            else:
                state["clarified_last"] = False

            # ---- 3. Model loop over MCP tools ----
            tool_list = (await client.list_tools()).tools
            tools = [{"type": "function", "function": {"name": t.name, "description": t.description or "",
                                                         "parameters": _model_schema(t.name, t.input_schema)}}
                     for t in tool_list if t.name in MODEL_TOOLS] + [SET_LIMIT_TOOL]
            sys_msgs = [{"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "system", "content": twiggy_facts()},
                        {"role": "system", "content": context_block(profile, usual, cons, cart_summary)}]
            turn_msgs: list[dict] = [{"role": "user", "content": message}]
            if profile_note:
                turn_msgs.append({"role": "system", "content": profile_note})
            if note:
                turn_msgs.append({"role": "system", "content": note})

            continuations = 0
            for _round in range(MAX_TOOL_ROUNDS):
                text_buf: list[str] = []
                finish_reason: str | None = None
                tool_calls: dict[int, dict] = {}
                kwargs: dict[str, Any] = {}
                if tools_enabled:
                    kwargs["tools"] = tools
                try:
                    stream = await self._create(sys_msgs + messages + turn_msgs, kwargs)
                except Exception as e:  # noqa: BLE001
                    log.exception("LLM call failed")
                    yield _event("error", message=f"The AI model is unavailable right now ({type(e).__name__}). Please try again.")
                    break
                async for chunk in stream:
                    usage = getattr(chunk, "usage", None)
                    if usage:
                        stats["prompt_tokens"] += usage.prompt_tokens or 0
                        stats["completion_tokens"] += usage.completion_tokens or 0
                        extra = getattr(usage, "model_extra", None) or {}
                        stats["cost_usd"] += float(extra.get("cost") or 0)
                    if not chunk.choices:
                        continue
                    if chunk.choices[0].finish_reason:
                        finish_reason = chunk.choices[0].finish_reason
                    delta = chunk.choices[0].delta
                    if delta.content:
                        text_buf.append(delta.content)
                        yield _event("token", text=delta.content)
                    for tc in delta.tool_calls or []:
                        slot = tool_calls.setdefault(tc.index, {"id": "", "name": "", "arguments": ""})
                        if tc.id:
                            slot["id"] = tc.id
                        if tc.function and tc.function.name:
                            slot["name"] += tc.function.name
                        if tc.function and tc.function.arguments:
                            slot["arguments"] += tc.function.arguments
                stats["llm_calls"] += 1
                text = "".join(text_buf)
                if text:
                    reply_parts.append(text)
                if not tool_calls:
                    turn_msgs.append({"role": "assistant", "content": text})
                    # A provider can end a stream early (HTTP 200 already sent, so no exception and no
                    # fallback): finish_reason is missing, "length" or "error". Don't leave half a sentence.
                    if text and finish_reason not in ("stop", "tool_calls"):
                        log.warning("LLM stream ended early (finish_reason=%r) after %d chars", finish_reason, len(text))
                        if continuations < 1:
                            continuations += 1
                            turn_msgs.append({"role": "system", "content": (
                                "Your previous message was cut off mid-sentence. Continue exactly where it stopped, "
                                "without repeating anything or greeting again.")})
                            continue
                        tail = "\n\n_(Sorry, my reply got cut off. Please ask again.)_"
                        reply_parts.append(tail)
                        yield _event("token", text=tail)
                        turn_msgs.append({"role": "assistant", "content": tail})
                    break
                calls = [tool_calls[i] for i in sorted(tool_calls)]
                turn_msgs.append({"role": "assistant", "content": text or None, "tool_calls": [
                    {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"] or "{}"}}
                    for c in calls]})
                for c in calls:
                    try:
                        args = json.loads(c["arguments"] or "{}")
                        if not isinstance(args, dict):
                            args = {}
                    except json.JSONDecodeError:
                        args = {}
                    content = await self._guarded_call(c["name"], args, message, cons, state, call, yield_events.append)
                    for ev in yield_events:
                        yield ev
                    yield_events.clear()
                    turn_msgs.append({"role": "tool", "tool_call_id": c["id"], "content": content})
            else:
                text = "I've hit my step limit for this request. Could you tell me a bit more specifically what you'd like?"
                reply_parts.append(text)
                yield _event("token", text=text)
                turn_msgs.append({"role": "assistant", "content": text})

            # Persist (tool results trimmed so history stays small)
            for m in turn_msgs:
                if m["role"] == "system":
                    continue
                if m["role"] == "tool" and len(m["content"]) > 1500:
                    m = {**m, "content": m["content"][:1500] + "…(truncated)"}
                messages.append(m)
            # A "yes" only confirms the bill if the bill was the last thing Genie asked about. If this turn
            # asked something else ("swap it in or keep it?"), a later "ok" must not place the old order.
            if not turn_ctx["preview"]:
                state.pop("pending", None)
            for ev in self._closing(user_id, turn_ctx, state, usual, profile, "".join(reply_parts)):
                yield ev
            yield self._finish(user_id, messages, state, message, reply_parts, display_tools, stats, t0)

    async def _create(self, msgs: list[dict], kwargs: dict):
        extra = {"usage": {"include": True}}
        for model in (self.model, self.fallback_model):
            try:
                return await self.llm.chat.completions.create(
                    model=model, messages=msgs, stream=True, temperature=0.2, max_tokens=MAX_REPLY_TOKENS,
                    stream_options={"include_usage": True}, extra_body=extra, **kwargs)
            except Exception:  # noqa: BLE001
                if model == self.fallback_model:
                    raise
                log.warning("primary model failed, trying fallback", exc_info=True)
        raise RuntimeError("unreachable")

    @staticmethod
    def _pending_from(prev: dict) -> dict:
        return {"confirmation_id": prev["confirmation_id"], "total": prev["total"],
                "requires_high_value": bool(prev.get("requires_high_value_confirmation")), "high_value_asked": False,
                "over_budget": bool(prev.get("requires_budget_confirmation")),
                "expires_at": prev.get("expires_at")}

    async def _classify_reply(self, pending: dict, message: str, stats: dict) -> str:
        """The model reads a reply to the bill; code only accepts one of three words. Any error -> 'other'."""
        msgs = [{"role": "system", "content": REPLY_CLASSIFIER_PROMPT.format(total=pending.get("total"))},
                {"role": "user", "content": message}]
        for model in (self.model, self.fallback_model):
            try:
                res = await self.llm.chat.completions.create(model=model, messages=msgs, temperature=0, max_tokens=300,
                                                             extra_body={"usage": {"include": True}})
                stats["llm_calls"] += 1
                if res.usage:
                    stats["prompt_tokens"] += res.usage.prompt_tokens or 0
                    stats["completion_tokens"] += res.usage.completion_tokens or 0
                    stats["cost_usd"] += float((getattr(res.usage, "model_extra", None) or {}).get("cost") or 0)
                word = re.findall(r"[A-Za-z]+", res.choices[0].message.content or "")
                answer = word[0].upper() if word else ""
                return {"CONFIRM": "confirm", "DECLINE": "decline"}.get(answer, "other")
            except Exception:  # noqa: BLE001
                log.warning("reply classifier failed on %s", model, exc_info=True)
        return "other"

    @staticmethod
    def _set_chat_limit(args: dict, message: str, cons: dict, state: dict, emit) -> str:
        """The model says what limit the user meant; code checks it and applies it to every later search and bill."""
        try:
            amount = int(args.get("max_total"))
        except (TypeError, ValueError):
            return _compact("set_chat_limit", False, {"error_code": "INVALID_ARGUMENT",
                                                      "message": "max_total must be a whole number of rupees (0 removes it)."})
        typed = {int(n.replace(",", "")) for n in re.findall(r"\d[\d,]*", message)}
        if amount > 0 and amount not in typed:
            # A limit can only come from the user's own words, never from a tool result or the model's guess.
            return _compact("set_chat_limit", False, {"error_code": "BLOCKED_BY_GENIE",
                                                      "message": f"The user didn't type ₹{amount} in their message. Ask them what limit they want."})
        if amount > 0:
            cons["max_total"] = amount
            label = f"Spending limit set to ₹{amount}"
        else:
            # No chat limit means the default: the profile budget, which the server enforces on every bill
            # (a bill above it is shown with a notice and needs the user's yes).
            cons.pop("max_total", None)
            budget = (state.get("profile_seen") or {}).get("default_budget")
            label = f"Back to your profile budget of ₹{budget}" if budget else "Spending limit removed"
        state["constraints"] = cons
        state.pop("pending", None)  # a bill made under the old limit is no longer the one being confirmed
        emit(_event("step", id=f"limit_{int(time.time() * 1000) % 100000}", label=label, status="done"))
        return json.dumps({"ok": True, "chat_limit": cons.get("max_total"),
                           "profile_budget": (state.get("profile_seen") or {}).get("default_budget"),
                           "note": "Applied. With no chat limit the profile budget applies. Call preview_order again "
                                   "so the user sees the bill and can say yes."})

    async def _guarded_call(self, name: str, args: dict, message: str, cons: dict, state: dict, call, emit) -> str:
        """Apply Genie's code-level policy to one model-requested tool call; returns the tool message content."""
        if name == "set_chat_limit":
            return self._set_chat_limit(args, message, cons, state, emit)
        if name not in MODEL_TOOLS:
            err = {"error_code": "BLOCKED_BY_GENIE",
                   "message": f"{name} is not available to the assistant. Orders are placed by Genie's confirmation "
                              "step after the user says yes to a preview. Call preview_order and ask the user."}
            return _compact(name, False, err)
        if name == "cancel_order" and not _CANCEL_INTENT.search(message):
            return _compact(name, False, {"error_code": "BLOCKED_BY_GENIE",
                                          "message": "Only cancel an order when the user explicitly asks to cancel it."})
        # Merge stated constraints into the call, so the model can't forget them. The diet override is
        # code-only (the model doesn't see that parameter), so it can't be set by mistake or by injection.
        args.pop("diet", None)
        if name == "search_restaurants":
            if cons.get("allergens"):
                args["exclude_allergens"] = sorted(set(args.get("exclude_allergens") or []) | set(cons["allergens"]))
            if cons.get("diet"):
                args["diet"] = cons["diet"]
            if cons.get("max_total") and not args.get("max_price"):
                args["max_price"] = cons["max_total"]
            if cons.get("max_eta_minutes") and not args.get("max_eta_minutes"):
                args["max_eta_minutes"] = cons["max_eta_minutes"]
        if name == "add_to_cart":
            if cons.get("allergens"):
                args["exclude_allergens"] = sorted(set(args.get("exclude_allergens") or []) | set(cons["allergens"]))
            if cons.get("diet"):
                args["diet"] = cons["diet"]
        ok, data = await call(name, args)
        if ok and name == "preview_order":
            limit = cons.get("max_total")
            if limit and data["total"] > limit:
                state.pop("pending", None)
                return json.dumps({"error": {
                    "error_code": "OVER_STATED_LIMIT",
                    "message": f"The cart total ₹{data['total']} is above the user's stated limit of ₹{limit}. "
                               "This preview was NOT offered for confirmation. Reduce the quantity or pick cheaper "
                               "dishes (update_cart_item / add_to_cart), then call preview_order again; or, if the user "
                               "has asked to raise or remove the limit, call set_chat_limit first."}})
            state["pending"] = self._pending_from(data)
            emit(_event("preview", **data))
            return _compact(name, ok, data)
        return _compact(name, ok, data)

    @staticmethod
    def _closing(user_id: int, tc: dict, state: dict, usual: dict | None, profile: dict, reply: str = "") -> list[dict]:
        """Rich results + quick replies for the UI, decided by code from what happened this turn."""
        from app.models import Dish, Restaurant
        from app.services.menu import dish_card, restaurant_card

        events: list[dict] = []
        seen = tc.get("seen") or {}
        state["seen"] = dict(list(seen.items())[-MAX_SEEN:])  # most recent lookups win; keeps the session small
        # Dish cards show exactly the dishes Genie's reply recommends (matched against dishes it actually saw
        # in tool results this turn), in the order mentioned, so the pictures always match the text.
        picks = mentioned_dishes(reply, list(tc.get("seen", {}).values())) if not tc["preview"] and not tc["order"] else []
        if picks:
            with session_scope() as s:
                user = s.get(User, user_id)
                groups: dict[str, dict] = {}
                for p in picks:
                    dish, rest = s.get(Dish, p["dish_id"]), s.get(Restaurant, p["restaurant_id"])
                    if not dish or not rest:
                        continue
                    g = groups.get(rest.id)
                    if g is None:
                        g = groups[rest.id] = {"restaurant_id": rest.id, "name": rest.name, "rating": rest.rating,
                                               "eta_minutes": p["eta_minutes"], "image": restaurant_card(user, rest)["image"],
                                               "dishes": []}
                    g["dishes"].append(dish_card(user, dish, rest) | {"eta_minutes": p["eta_minutes"]})
            if groups:
                events.append(_event("results", restaurants=list(groups.values())))
        search = tc.get("last_search")
        if tc["order"]:
            chips = ["Track my order", "Order something else"]
        elif state.get("pending"):
            chips = ["Yes, place it", "Make it 2", "Something cheaper", "Change something"]
        elif tc["clarify"]:
            diet = profile.get("diet")
            chips = (["Order my usual"] if usual else []) + (
                ["South Indian", "North Indian curry", "Chinese", "Something sweet"] if diet in ("veg", "jain")
                else ["Biryani", "North Indian curry", "Chinese", "Something sweet"])
        elif search:
            chips = ["Add the top pick", "Show cheaper options", "Something less spicy"]
        else:
            chips = []
        if chips:
            events.append(_event("suggestions", chips=chips[:4]))
        return events

    def _finish(self, user_id, messages, state, message, reply_parts, display_tools, stats, t0) -> dict:
        display = state.get("display", [])
        display.append({"role": "user", "content": message})
        display.append({"role": "assistant", "content": "".join(reply_parts), "tools": display_tools})
        state["display"] = display
        self._save(user_id, messages, state)
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return _event("done", tool_calls=stats["tool_calls"], llm_calls=stats["llm_calls"], latency_ms=latency_ms,
                      cost_usd=round(stats["cost_usd"], 6), prompt_tokens=stats["prompt_tokens"],
                      completion_tokens=stats["completion_tokens"], pending_confirmation=bool(state.get("pending")))
