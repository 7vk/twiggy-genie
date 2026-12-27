"""REST API: auth, profile, catalogue, cart, orders, and the required eval token endpoint."""

import re

from fastapi import APIRouter, Depends, HTTPException, Query, Request

from app import ratelimit
from app.config import get_settings
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import create_token, current_user, hash_password, verify_password
from app.db import get_db
from app.models import User
from app.schemas import CartOut, MenuResult, OrderHistoryOut, OrderOut, PreviewOut, ProfileOut, SearchResult
from app.services import cart as cart_svc
from app.services import catalog, orders
from app.services import menu as menu_svc
from app.services.catalog import CITY_CENTRES, normalize_city
from app.services.guardrails import normalize_allergens, normalize_diet

router = APIRouter(prefix="/api")


# ---------- profile models ----------

class ProfileFields(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    city: str | None = None
    address: str | None = Field(default=None, max_length=300)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    diet: str | None = None
    allergens: list[str] | None = None
    default_budget: int | None = Field(default=None, ge=50, le=100000)

    @field_validator("city")
    @classmethod
    def _city(cls, v):
        if v is None:
            return v
        c = normalize_city(v)
        if c not in CITY_CENTRES:
            raise ValueError(f"Twiggy delivers in {', '.join(CITY_CENTRES)}")
        return c

    @field_validator("diet")
    @classmethod
    def _diet(cls, v):
        return None if v is None else normalize_diet(v)

    @field_validator("allergens")
    @classmethod
    def _allergens(cls, v):
        return None if v is None else normalize_allergens(v)


class SignupIn(ProfileFields):
    email: str = Field(max_length=255)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
            raise ValueError("Enter a valid email")
        return v


class LoginIn(BaseModel):
    email: str
    password: str


class TokenOut(BaseModel):
    token: str
    user: ProfileOut


def profile_out(u: User) -> ProfileOut:
    return ProfileOut(user_id=u.id, email=u.email, name=u.name, city=u.city, address=u.address, diet=u.diet,
                      allergens=list(u.allergens or []), default_budget=u.default_budget)


def _apply_profile(u: User, p: ProfileFields) -> None:
    for field in ("name", "city", "address", "lat", "lng", "diet", "allergens", "default_budget"):
        v = getattr(p, field)
        if v is not None:
            setattr(u, field, v)
    if p.city is not None and (p.lat is None or p.lng is None):
        u.lat, u.lng = CITY_CENTRES[u.city]


# ---------- auth ----------

@router.post("/auth/signup", response_model=TokenOut, tags=["auth"])
def signup(body: SignupIn, request: Request, db: Session = Depends(get_db, scope="function")):
    ratelimit.check(f"acct:{ratelimit.client_ip(request)}", get_settings().accounts_per_ip_per_hour, 3600)
    if db.scalar(select(User).where(func.lower(User.email) == body.email)):
        raise HTTPException(409, "An account with this email already exists")
    u = User(email=body.email, password_hash=hash_password(body.password), allergens=[], city="Bengaluru",
             diet="nonveg", default_budget=500, address="", name="")
    _apply_profile(u, body)
    if u.lat is None:
        u.lat, u.lng = CITY_CENTRES[u.city]
    db.add(u)
    db.flush()
    return TokenOut(token=create_token(u.id), user=profile_out(u))


@router.post("/auth/login", response_model=TokenOut, tags=["auth"])
def login(body: LoginIn, db: Session = Depends(get_db, scope="function")):
    u = db.scalar(select(User).where(func.lower(User.email) == body.email.strip().lower()))
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Wrong email or password")
    return TokenOut(token=create_token(u.id), user=profile_out(u))


@router.get("/me", response_model=ProfileOut, tags=["profile"])
def me(user: User = Depends(current_user)):
    return profile_out(user)


@router.patch("/me", response_model=ProfileOut, tags=["profile"])
def update_me(body: ProfileFields, user: User = Depends(current_user)):
    _apply_profile(user, body)
    return profile_out(user)


@router.post("/me/mcp-token", tags=["profile"])
def mcp_token(user: User = Depends(current_user)):
    """A long-lived bearer token for connecting Claude Desktop / Cursor to /mcp as this user."""
    return {"token": create_token(user.id, kind="mcp", ttl_hours=24 * 60)}


# ---------- required eval contract ----------

class EvalProfile(BaseModel):
    diet: str = "nonveg"
    allergens: list[str] = []
    city: str = "Bengaluru"
    budget: int = 500
    address: str | None = None


@router.post("/eval/token", tags=["eval"])
def eval_token(body: EvalProfile, request: Request, db: Session = Depends(get_db, scope="function")):
    """Creates a fresh user with this profile and returns a bearer token for /mcp."""
    import secrets

    ratelimit.check(f"acct:{ratelimit.client_ip(request)}", get_settings().accounts_per_ip_per_hour, 3600)
    try:
        diet = normalize_diet(body.diet)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    city = normalize_city(body.city)
    if city not in CITY_CENTRES:
        raise HTTPException(422, f"Unknown city '{body.city}'. Use one of: {', '.join(CITY_CENTRES)}")
    lat, lng = CITY_CENTRES[city]
    u = User(
        email=f"eval-{secrets.token_hex(6)}@eval.twiggy.local",
        password_hash=hash_password(secrets.token_urlsafe(24)),
        name="Eval User", city=city, address=body.address or f"Eval address, {city}", lat=lat, lng=lng,
        diet=diet, allergens=normalize_allergens(body.allergens), default_budget=max(1, body.budget), is_eval_user=True,
    )
    db.add(u)
    db.flush()
    return {"token": create_token(u.id, kind="mcp", ttl_hours=72)}


# ---------- catalogue ----------

@router.get("/restaurants", response_model=SearchResult, tags=["catalogue"])
def search(
    q: str | None = None, cuisine: str | None = None, veg_only: bool = False, max_price: int | None = None,
    min_rating: float | None = None, max_eta_minutes: int | None = None, min_spice: int | None = Query(None, ge=1, le=5),
    max_spice: int | None = Query(None, ge=1, le=5), exclude_allergens: list[str] | None = Query(None),
    include_closed: bool = False, sort_by: str = "relevance", limit: int = Query(10, ge=1, le=50),
    user: User = Depends(current_user), db: Session = Depends(get_db, scope="function"),
):
    return catalog.search_restaurants(db, user, q, cuisine, veg_only, max_price, min_rating, max_eta_minutes,
                                      min_spice, max_spice, exclude_allergens, None, include_closed, sort_by, limit)


# ---------- consumer app (home, browse, restaurant page, search) ----------

@router.get("/home", tags=["consumer"])
def home_feed(user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    usual = orders.order_history(db, user, 1).usual
    return menu_svc.home(db, user, usual)


@router.get("/restaurants/browse", tags=["consumer"])
def browse_restaurants(
    cuisine: str | None = None, veg: bool = False, sort: str = "relevance", min_rating: float | None = None,
    max_eta: int | None = None, max_cost_for_two: int | None = None, q: str | None = None,
    user: User = Depends(current_user), db: Session = Depends(get_db, scope="function"),
):
    return menu_svc.browse(db, user, cuisine, veg, sort, min_rating, max_eta, max_cost_for_two, q)


@router.get("/search", tags=["consumer"])
def search_everything(q: str = Query("", max_length=100), user: User = Depends(current_user),
                      db: Session = Depends(get_db, scope="function")):
    return menu_svc.search_all(db, user, q)


@router.get("/restaurants/{restaurant_id}", tags=["consumer"])
def restaurant_page(restaurant_id: str, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return menu_svc.restaurant_page(db, user, restaurant_id)


@router.get("/restaurants/{restaurant_id}/menu", response_model=MenuResult, tags=["catalogue"])
def menu(restaurant_id: str, only_suitable: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return catalog.get_menu(db, user, restaurant_id, only_suitable)


# ---------- cart ----------

class AddIn(BaseModel):
    dish_id: str
    quantity: int = 1
    replace_cart: bool = False


class QtyIn(BaseModel):
    quantity: int


@router.get("/cart", response_model=CartOut, tags=["cart"])
def get_cart(user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return cart_svc.view_cart(db, user)


@router.post("/cart/items", response_model=CartOut, tags=["cart"])
def add_item(body: AddIn, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return cart_svc.add_to_cart(db, user, body.dish_id, body.quantity, body.replace_cart)


@router.patch("/cart/items/{dish_id}", response_model=CartOut, tags=["cart"])
def set_qty(dish_id: str, body: QtyIn, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return cart_svc.update_cart_item(db, user, dish_id, body.quantity)


@router.delete("/cart", response_model=CartOut, tags=["cart"])
def clear(user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return cart_svc.clear_cart(db, user)


# ---------- orders ----------

class PlaceIn(BaseModel):
    confirmation_id: str
    acknowledge_high_value: bool = False
    acknowledge_over_budget: bool = False


class CancelIn(BaseModel):
    reason: str | None = None


@router.post("/orders/preview", response_model=PreviewOut, tags=["orders"])
def preview(user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return orders.preview_order(db, user)


@router.post("/orders", response_model=OrderOut, tags=["orders"])
def place(body: PlaceIn, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return orders.place_order(db, user, body.confirmation_id, body.acknowledge_high_value, body.acknowledge_over_budget)


@router.get("/orders", response_model=OrderHistoryOut, tags=["orders"])
def history(limit: int = Query(10, ge=1, le=50), user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return orders.order_history(db, user, limit)


@router.get("/orders/{order_id}", response_model=OrderOut, tags=["orders"])
def track(order_id: str, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return orders.track_order(db, user, order_id)


@router.post("/orders/{order_id}/cancel", response_model=OrderOut, tags=["orders"])
def cancel(order_id: str, body: CancelIn | None = None, user: User = Depends(current_user), db: Session = Depends(get_db, scope="function")):
    return orders.cancel_order(db, user, order_id, body.reason if body else None)
