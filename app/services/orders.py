"""Preview → confirm → place, plus the order lifecycle simulator.

Why the confirmation id lives in code (not just the prompt):
  place_order cannot succeed unless it is given an id that preview_order issued to *this* user,
  that has not expired, has not been used, and whose cart snapshot still matches the cart byte
  for byte. A prompt can be ignored or injected; a database check cannot. So even a confused or
  hijacked assistant can at worst show the user a preview, never spend their money silently.
"""

import hashlib
import json
import secrets
from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Cart, Dish, Order, OrderPreview, Restaurant, User, utcnow
from app.schemas import CartLine, OrderHistoryOut, OrderOut, PreviewOut
from app.services import errors as E
from app.services.cart import assert_dish_allowed, price_cart
from app.services.catalog import haversine_km, travel_minutes, user_location
from app.services.guardrails import order_warnings, over_budget
from app.services.media import dish_image

RIDERS = ["Ravi", "Imran", "Suresh", "Arjun", "Faizal", "Manoj", "Kiran", "Deepak", "Salim", "Vikram"]
STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
CANCELLABLE = {"PLACED", "ACCEPTED"}


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def cart_fingerprint(cart: Cart) -> str:
    payload = {
        "restaurant": cart.restaurant_id,
        "items": sorted((it.dish_id, it.quantity, it.dish.price) for it in cart.items),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def _delivery_address(user: User) -> str:
    return user.address.strip() or f"{user.city} (city centre)"


def preview_order(s: Session, user: User) -> PreviewOut:
    cart = s.get(Cart, user.id)
    if cart is None or not cart.items:
        raise E.TwiggyError(E.CART_EMPTY, "The cart is empty.", "Add dishes with add_to_cart first.")
    # Re-check every item: the profile may have changed since it was added.
    for it in cart.items:
        assert_dish_allowed(s, user, it.dish)
    priced = price_cart(s, user, cart)
    warnings, needs_ack = order_warnings(user, priced.total)
    s_ = get_settings()
    now = utcnow()
    preview = OrderPreview(
        id="cnf_" + secrets.token_urlsafe(16),
        user_id=user.id,
        restaurant_id=cart.restaurant_id,
        cart_version=cart.version,
        cart_fingerprint=cart_fingerprint(cart),
        items=[l.model_dump() for l in priced.items],
        subtotal=priced.subtotal, delivery_fee=priced.delivery_fee, taxes=priced.taxes, total=priced.total,
        eta_minutes=priced.eta_minutes or 0,
        delivery_address=_delivery_address(user),
        warnings=warnings,
        requires_explicit_ack=needs_ack,
        created_at=now,
        expires_at=now + timedelta(seconds=s_.confirmation_ttl_seconds),
    )
    s.add(preview)
    s.flush()
    instr = ("Show the user this exact summary (items, total, ETA, address) and ask them to confirm. "
             "Call place_order with this confirmation_id ONLY after the user explicitly says yes.")
    budget_ack = over_budget(user, priced.total)
    if budget_ack:
        instr += (f" The total ₹{priced.total} is above the user's budget of ₹{user.default_budget}: tell them so, and "
                  "call place_order with acknowledge_over_budget=true only if they confirm they want to spend this.")
    if needs_ack:
        instr += (f" The total is above ₹{s_.high_value_threshold}: ask the user to confirm the amount ₹{priced.total} "
                  "again and only then call place_order with acknowledge_high_value=true.")
    return PreviewOut(
        confirmation_id=preview.id,
        expires_at=preview.expires_at.isoformat(),
        expires_in_seconds=s_.confirmation_ttl_seconds,
        restaurant_id=cart.restaurant_id,
        restaurant_name=priced.restaurant_name or "",
        items=priced.items,
        subtotal=priced.subtotal, delivery_fee=priced.delivery_fee, taxes=priced.taxes, total=priced.total,
        eta_minutes=preview.eta_minutes,
        delivery_address=_delivery_address(user),
        warnings=warnings,
        requires_high_value_confirmation=needs_ack,
        requires_budget_confirmation=budget_ack,
        instructions_for_assistant=instr,
    )


def place_order(s: Session, user: User, confirmation_id: str | None, acknowledge_high_value: bool = False,
                acknowledge_over_budget: bool = False) -> OrderOut:
    if not confirmation_id or not str(confirmation_id).strip():
        raise E.TwiggyError(E.CONFIRMATION_REQUIRED, "place_order needs a confirmation_id from preview_order.",
                            "Call preview_order, show the summary to the user, and wait for their explicit yes.", 400)
    cid = str(confirmation_id).strip()
    # Scoped to this user: another user's id is indistinguishable from a made-up one.
    preview = s.scalar(select(OrderPreview).where(OrderPreview.id == cid, OrderPreview.user_id == user.id))
    if preview is None:
        raise E.TwiggyError(E.CONFIRMATION_INVALID, "That confirmation id is not valid for this user.",
                            "Call preview_order to get a fresh confirmation id.", 400)
    if preview.used_at is not None:
        raise E.TwiggyError(E.CONFIRMATION_USED, "That confirmation id was already used to place an order.",
                            "Each confirmation id places at most one order. Call preview_order again for a new order.", 409)
    if _as_utc(preview.expires_at) < utcnow():
        raise E.TwiggyError(E.CONFIRMATION_EXPIRED, "That confirmation id has expired.",
                            "Call preview_order again, show the user the updated summary and ask them to confirm.", 410)
    cart = s.get(Cart, user.id)
    if cart is None or not cart.items or cart_fingerprint(cart) != preview.cart_fingerprint:
        raise E.TwiggyError(E.CART_CHANGED, "The cart changed after the preview, so the user hasn't confirmed this version.",
                            "Call preview_order again and get the user's confirmation for the new cart.", 409)
    for it in cart.items:
        assert_dish_allowed(s, user, it.dish)
    if preview.delivery_address and preview.delivery_address != _delivery_address(user):
        raise E.TwiggyError(E.CART_CHANGED, "The delivery address changed after the preview.",
                            "Call preview_order again so the user confirms the new address.", 409)
    if preview.requires_explicit_ack and not acknowledge_high_value:
        raise E.TwiggyError(
            E.HIGH_VALUE_CONFIRMATION_REQUIRED,
            f"This order is ₹{preview.total}, above ₹{get_settings().high_value_threshold}.",
            f"Ask the user to confirm the amount ₹{preview.total} explicitly, then call place_order again with acknowledge_high_value=true.",
            409, {"total": preview.total},
        )
    # The budget in the profile is a guardrail too: an agent can't spend past it without the user's explicit OK.
    if over_budget(user, preview.total) and not acknowledge_over_budget:
        raise E.TwiggyError(
            E.OVER_BUDGET_CONFIRMATION_REQUIRED,
            f"This order is ₹{preview.total}, above the user's budget of ₹{user.default_budget}.",
            f"Tell the user the total ₹{preview.total} is above their ₹{user.default_budget} budget. Only if they confirm, "
            "call place_order again with acknowledge_over_budget=true; otherwise suggest something cheaper.",
            409, {"total": preview.total, "budget": user.default_budget},
        )
    # Atomically claim the confirmation id, so two concurrent calls can't both place an order.
    claimed = s.execute(
        update(OrderPreview).where(OrderPreview.id == cid, OrderPreview.used_at.is_(None)).values(used_at=utcnow())
    ).rowcount
    if claimed != 1:
        raise E.TwiggyError(E.CONFIRMATION_USED, "That confirmation id was already used.", None, 409)
    # ...and claim this exact cart version, so two different previews of the same cart can't both order it.
    cart_claimed = s.execute(
        update(Cart).where(Cart.user_id == user.id, Cart.version == cart.version).values(version=Cart.version + 1)
    ).rowcount
    if cart_claimed != 1:
        raise E.TwiggyError(E.CART_CHANGED, "The cart changed while placing the order.",
                            "Call preview_order again.", 409)
    s.refresh(cart)

    restaurant = s.get(Restaurant, preview.restaurant_id)
    dist = haversine_km(user_location(user), (restaurant.lat, restaurant.lng))
    prep = max(it.dish.prep_minutes for it in cart.items)
    travel = travel_minutes(dist)
    order = Order(
        id="ORD-" + secrets.token_hex(5).upper(),
        user_id=user.id,
        restaurant_id=restaurant.id,
        confirmation_id=cid,
        items=preview.items,
        subtotal=preview.subtotal, delivery_fee=preview.delivery_fee, taxes=preview.taxes, total=preview.total,
        delivery_address=preview.delivery_address or _delivery_address(user),  # from the profile, never a tool argument
        prep_minutes=prep, travel_minutes=travel, eta_minutes=prep + travel,
        status="PLACED", placed_at=utcnow(),
    )
    s.add(order)
    cart.items.clear()
    cart.restaurant_id = None
    s.flush()
    out = order_out(s, order)
    out.message = f"Order {order.id} placed with {restaurant.name}. ETA about {order.eta_minutes} minutes."
    return out


# ---------- lifecycle simulator ----------

def _stage_offsets(order: Order) -> list[tuple[str, float]]:
    """Minutes after placement (in simulated time) at which each stage begins."""
    scale = get_settings().sim_time_scale
    prep, travel = order.prep_minutes, order.travel_minutes
    accepted = 1.0
    preparing = 2.0
    out_for_delivery = max(preparing + 0.5, float(prep))
    delivered = out_for_delivery + travel
    return [(name, m * scale) for name, m in
            [("PLACED", 0.0), ("ACCEPTED", accepted), ("PREPARING", preparing),
             ("OUT_FOR_DELIVERY", out_for_delivery), ("DELIVERED", delivered)]]


def compute_status(order: Order, now: datetime | None = None) -> tuple[str, list[dict], int | None]:
    """Status is a pure function of placed_at and the clock, so there is no background worker to
    run or crash, and it works the same on one server or ten."""
    now = now or utcnow()
    placed = _as_utc(order.placed_at)
    if order.cancelled_at is not None:
        cancelled = _as_utc(order.cancelled_at)
        reached = (cancelled - placed).total_seconds() / 60
        timeline = [{"status": n, "at": (placed + timedelta(minutes=off)).isoformat(), "done": True}
                    for n, off in _stage_offsets(order) if off <= reached]
        timeline.append({"status": "CANCELLED", "at": cancelled.isoformat(), "done": True})
        return "CANCELLED", timeline, None
    elapsed = (now - placed).total_seconds() / 60
    status = "PLACED"
    timeline = []
    offsets = _stage_offsets(order)
    for name, off in offsets:
        done = elapsed >= off
        if done:
            status = name
        timeline.append({"status": name, "at": (placed + timedelta(minutes=off)).isoformat(), "done": done})
    remaining = None if status == "DELIVERED" else max(0, round((offsets[-1][1] - elapsed) / get_settings().sim_time_scale))
    return status, timeline, remaining


def order_out(s: Session, order: Order) -> OrderOut:
    status, timeline, remaining = compute_status(order)
    if order.status != status:
        order.status = status  # persist for reporting; the clock stays the source of truth
    restaurant = order.restaurant or s.get(Restaurant, order.restaurant_id)
    offsets = dict(_stage_offsets(order))
    elapsed = (utcnow() - _as_utc(order.placed_at)).total_seconds() / 60
    if status == "DELIVERED":
        progress = 1.0
    elif status == "OUT_FOR_DELIVERY":
        span = max(0.01, offsets["DELIVERED"] - offsets["OUT_FOR_DELIVERY"])
        progress = min(0.99, max(0.0, (elapsed - offsets["OUT_FOR_DELIVERY"]) / span))
    else:
        progress = 0.0
    items = [CartLine(**{**i, "image": i.get("image") or dish_image(i["name"])}) for i in order.items]
    return OrderOut(
        order_id=order.id, status=status, restaurant_id=order.restaurant_id,
        restaurant_name=restaurant.name if restaurant else order.restaurant_id,
        items=items, total=order.total, delivery_address=order.delivery_address,
        placed_at=_as_utc(order.placed_at).isoformat(), eta_minutes=order.eta_minutes, minutes_remaining=remaining,
        progress=round(progress, 3), rider_name=RIDERS[int(hashlib.md5(order.id.encode()).hexdigest(), 16) % len(RIDERS)],
        restaurant_image=items[0].image if items else "",
        timeline=timeline, can_cancel=status in CANCELLABLE,
    )


def _get_order(s: Session, user: User, order_id: str | None) -> Order:
    if order_id:
        order = s.scalar(select(Order).where(Order.id == order_id.strip().upper(), Order.user_id == user.id))
    else:
        order = s.scalar(select(Order).where(Order.user_id == user.id).order_by(Order.placed_at.desc()).limit(1))
    if order is None:
        raise E.TwiggyError(E.NOT_FOUND, "No such order for this user." if order_id else "This user has no orders yet.",
                            None, 404)
    return order


def track_order(s: Session, user: User, order_id: str | None = None) -> OrderOut:
    order = _get_order(s, user, order_id)
    out = order_out(s, order)
    out.message = {
        "PLACED": "Order placed, waiting for the restaurant to accept.",
        "ACCEPTED": "The restaurant accepted the order.",
        "PREPARING": "The food is being prepared.",
        "OUT_FOR_DELIVERY": "A rider is on the way.",
        "DELIVERED": "Delivered. Enjoy your meal!",
        "CANCELLED": "This order was cancelled.",
    }[out.status]
    return out


def cancel_order(s: Session, user: User, order_id: str, reason: str | None = None) -> OrderOut:
    order = _get_order(s, user, order_id)
    status, _, _ = compute_status(order)
    if status not in CANCELLABLE:
        raise E.TwiggyError(E.CANCEL_NOT_ALLOWED,
                            f"Order {order.id} is {status} and can no longer be cancelled.",
                            "Orders can be cancelled only before the restaurant starts preparing them.", 409,
                            {"status": status})
    now = utcnow()
    done = s.execute(update(Order).where(Order.id == order.id, Order.cancelled_at.is_(None))
                     .values(cancelled_at=now, cancel_reason=(reason or "")[:200] or None, status="CANCELLED")).rowcount
    if done != 1:
        raise E.TwiggyError(E.CANCEL_NOT_ALLOWED, f"Order {order.id} is already cancelled.", None, 409, {"status": "CANCELLED"})
    s.refresh(order)
    out = order_out(s, order)
    out.message = f"Order {order.id} cancelled. A full refund of ₹{order.total} is on its way."
    return out


def order_history(s: Session, user: User, limit: int = 5) -> OrderHistoryOut:
    orders = s.scalars(select(Order).where(Order.user_id == user.id).order_by(Order.placed_at.desc()).limit(50)).all()
    usual = None
    delivered = [o for o in orders if o.cancelled_at is None]
    if delivered:
        rest_counts = Counter(o.restaurant_id for o in delivered)
        rid, n = rest_counts.most_common(1)[0]
        dish_counts: Counter = Counter()
        for o in delivered:
            if o.restaurant_id == rid:
                for i in o.items:
                    dish_counts[(i["dish_id"], i["name"])] += i["quantity"]
        r = s.get(Restaurant, rid)
        usual = {
            "restaurant_id": rid, "restaurant_name": r.name if r else rid, "times_ordered": n,
            "favourite_dishes": [{"dish_id": d, "name": nm, "quantity_total": q} for (d, nm), q in dish_counts.most_common(3)],
        }
    return OrderHistoryOut(orders=[order_out(s, o) for o in orders[: max(1, min(limit, 20))]], usual=usual)


def get_dish_or_none(s: Session, dish_id: str) -> Dish | None:
    return s.get(Dish, dish_id)
