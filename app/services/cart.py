"""Per-user cart. Every function takes the authenticated User and only touches that user's rows."""

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Cart, CartItem, Dish, Restaurant, User, utcnow
from app.schemas import CartLine, CartOut
from app.services import errors as E
from app.services.catalog import eta_minutes, get_dish, haversine_km, is_open_now, normalize_city, user_location
from app.services.guardrails import dish_violations, order_warnings
from app.services.media import dish_image


def _get_or_create_cart(s: Session, user: User) -> Cart:
    cart = s.get(Cart, user.id)
    if cart is None:
        cart = Cart(user_id=user.id, restaurant_id=None, version=0)
        s.add(cart)
        s.flush()
    return cart


def _bump(cart: Cart) -> None:
    cart.version += 1
    cart.updated_at = utcnow()


def price_cart(s: Session, user: User, cart: Cart) -> CartOut:
    lines: list[CartLine] = []
    restaurant: Restaurant | None = s.get(Restaurant, cart.restaurant_id) if cart.restaurant_id else None
    for it in cart.items:
        d = it.dish
        lines.append(CartLine(
            dish_id=d.id, name=d.name, price=d.price, quantity=it.quantity, line_total=d.price * it.quantity,
            veg_type=d.veg_type, allergens=list(d.allergens), spice_level=d.spice_level, image=dish_image(d.name),
        ))
    subtotal = sum(l.line_total for l in lines)
    # Prices are tax-inclusive and delivery is free, so "under ₹300" means the total really is under ₹300.
    delivery_fee, taxes = 0, 0
    total = subtotal + delivery_fee + taxes
    eta = None
    warnings: list[str] = []
    if restaurant and lines:
        dist = haversine_km(user_location(user), (restaurant.lat, restaurant.lng))
        eta = eta_minutes(max(it.dish.prep_minutes for it in cart.items), dist)
        warnings, _ = order_warnings(user, total)
        if not is_open_now(restaurant):
            warnings.append("RESTAURANT_CLOSED: this restaurant is closed now; the order cannot be placed.")
    return CartOut(
        restaurant_id=restaurant.id if restaurant and lines else None,
        restaurant_name=restaurant.name if restaurant and lines else None,
        restaurant_image=(dish_image(cart.items[0].dish.name) if restaurant and lines else None),
        items=lines, item_count=sum(l.quantity for l in lines), subtotal=subtotal, delivery_fee=delivery_fee,
        taxes=taxes, total=total, eta_minutes=eta, warnings=warnings,
    )


def view_cart(s: Session, user: User) -> CartOut:
    return price_cart(s, user, _get_or_create_cart(s, user))


def _check_quantity(q: int, allow_zero: bool = False) -> None:
    mx = get_settings().max_quantity_per_item
    lo = 0 if allow_zero else 1
    if not isinstance(q, int) or q < lo or q > mx:
        raise E.TwiggyError(E.QUANTITY_INVALID, f"Quantity must be between {lo} and {mx}.")


def assert_dish_allowed(s: Session, user: User, dish: Dish, extra_allergens: list[str] | None = None,
                        extra_diet: str | None = None) -> None:
    """The single gate every dish passes through before it can reach a cart."""
    violations = dish_violations(user, dish, extra_allergens, extra_diet)
    if violations:
        v = violations[0]
        raise E.TwiggyError(
            v.code, " ".join(x.message for x in violations),
            "Do not add this dish. Tell the user why and suggest a suitable alternative (search_restaurants already hides unsuitable dishes).",
            status=422, details={"dish_id": dish.id, "violations": [x.code for x in violations]},
        )
    r = dish.restaurant
    if not is_open_now(r):
        raise E.TwiggyError(E.RESTAURANT_CLOSED, f"{r.name} is closed right now and can't take orders.",
                            "Suggest an open restaurant instead.", 409, {"restaurant_id": r.id})
    if not get_settings().allow_cross_city and normalize_city(user.city) != r.city:
        raise E.TwiggyError(E.OUT_OF_CITY, f"{r.name} is in {r.city}, but the delivery address is in {user.city}.",
                            "Search restaurants in the user's city.", 422, {"restaurant_id": r.id})


def add_to_cart(s: Session, user: User, dish_id: str, quantity: int = 1, replace_cart: bool = False,
                extra_allergens: list[str] | None = None, extra_diet: str | None = None) -> CartOut:
    _check_quantity(quantity)
    dish = get_dish(s, dish_id)
    assert_dish_allowed(s, user, dish, extra_allergens, extra_diet)
    cart = _get_or_create_cart(s, user)
    if cart.items and cart.restaurant_id != dish.restaurant_id:
        if not replace_cart:
            current = s.get(Restaurant, cart.restaurant_id)
            raise E.TwiggyError(
                E.CART_HAS_OTHER_RESTAURANT,
                f"The cart already has items from {current.name if current else cart.restaurant_id}. A cart holds one restaurant.",
                "Ask the user whether to clear the cart; if yes call add_to_cart again with replace_cart=true.", 409,
            )
        cart.items.clear()
        s.flush()
    cart.restaurant_id = dish.restaurant_id
    existing = next((it for it in cart.items if it.dish_id == dish.id), None)
    new_qty = (existing.quantity if existing else 0) + quantity
    _check_quantity(new_qty)
    if existing:
        existing.quantity = new_qty
    else:
        cart.items.append(CartItem(user_id=user.id, dish_id=dish.id, quantity=quantity))
    _bump(cart)
    s.flush()
    s.refresh(cart)
    out = price_cart(s, user, cart)
    out.message = f"Added {quantity} × {dish.name}."
    return out


def update_cart_item(s: Session, user: User, dish_id: str, quantity: int) -> CartOut:
    """Set an item's quantity exactly (0 removes it)."""
    _check_quantity(quantity, allow_zero=True)
    cart = _get_or_create_cart(s, user)
    dish_id = (dish_id or "").strip().upper()
    existing = next((it for it in cart.items if it.dish_id == dish_id), None)
    if not existing:
        raise E.TwiggyError(E.NOT_FOUND, f"{dish_id} is not in the cart.", "Call view_cart to see the cart.", 404)
    if quantity == 0:
        cart.items.remove(existing)
        msg = f"Removed {existing.dish.name}."
    else:
        assert_dish_allowed(s, user, existing.dish)
        existing.quantity = quantity
        msg = f"{existing.dish.name} quantity set to {quantity}."
    if not cart.items:
        cart.restaurant_id = None
    _bump(cart)
    s.flush()
    s.refresh(cart)
    out = price_cart(s, user, cart)
    out.message = msg
    return out


def clear_cart(s: Session, user: User) -> CartOut:
    cart = _get_or_create_cart(s, user)
    cart.items.clear()
    cart.restaurant_id = None
    _bump(cart)
    s.flush()
    out = price_cart(s, user, cart)
    out.message = "Cart cleared."
    return out
