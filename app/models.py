"""SQLAlchemy data model.

Ownership rule: every cart, preview, order and Genie session row carries a user_id, and every
query in the services layer filters on it. There is no endpoint that takes a user_id from
the client; it always comes from the verified token.
"""

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(120), default="")
    # Profile
    city: Mapped[str] = mapped_column(String(40), default="Bengaluru")
    address: Mapped[str] = mapped_column(String(300), default="")
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lng: Mapped[float | None] = mapped_column(Float, nullable=True)
    diet: Mapped[str] = mapped_column(String(20), default="nonveg")  # veg | jain | eggetarian | nonveg
    allergens: Mapped[list] = mapped_column(JSON, default=list)
    default_budget: Mapped[int] = mapped_column(Integer, default=500)
    is_eval_user: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Restaurant(Base):
    __tablename__ = "restaurants"

    id: Mapped[str] = mapped_column(String(8), primary_key=True)  # R001..R120, kept from the dataset
    name: Mapped[str] = mapped_column(String(120), index=True)
    city: Mapped[str] = mapped_column(String(40), index=True)
    cuisine: Mapped[str] = mapped_column(String(40), index=True)
    description_raw: Mapped[str] = mapped_column(Text)  # exactly as supplied, never shown to an LLM
    description: Mapped[str] = mapped_column(Text)  # sanitised copy that tools return
    description_flagged: Mapped[bool] = mapped_column(Boolean, default=False)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    rating: Mapped[float] = mapped_column(Float)
    open_hours: Mapped[str] = mapped_column(String(20))
    is_open: Mapped[bool] = mapped_column(Boolean, default=True)
    price_band: Mapped[int] = mapped_column(Integer)

    dishes: Mapped[list["Dish"]] = relationship(back_populates="restaurant")


class Dish(Base):
    __tablename__ = "dishes"

    id: Mapped[str] = mapped_column(String(8), primary_key=True)  # D0001..D3000
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"), index=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    veg_type: Mapped[str] = mapped_column(String(10))  # veg | egg | nonveg
    jain_friendly: Mapped[bool] = mapped_column(Boolean)
    spice_level: Mapped[int] = mapped_column(Integer)
    allergens: Mapped[list] = mapped_column(JSON, default=list)
    price: Mapped[int] = mapped_column(Integer)
    prep_minutes: Mapped[int] = mapped_column(Integer)
    rating: Mapped[float] = mapped_column(Float)

    restaurant: Mapped[Restaurant] = relationship(back_populates="dishes")


class Cart(Base):
    """One active cart per user, from a single restaurant (like Swiggy/Zomato)."""

    __tablename__ = "carts"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    restaurant_id: Mapped[str | None] = mapped_column(ForeignKey("restaurants.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=0)  # bumps on every change
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    items: Mapped[list["CartItem"]] = relationship(
        back_populates="cart", cascade="all, delete-orphan", order_by="CartItem.id"
    )


class CartItem(Base):
    __tablename__ = "cart_items"
    __table_args__ = (UniqueConstraint("user_id", "dish_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("carts.user_id"), index=True)
    dish_id: Mapped[str] = mapped_column(ForeignKey("dishes.id"))
    quantity: Mapped[int] = mapped_column(Integer)

    cart: Mapped[Cart] = relationship(back_populates="items")
    dish: Mapped[Dish] = relationship()


class OrderPreview(Base):
    """A priced snapshot of the cart. Its id is the confirmation id that place_order requires."""

    __tablename__ = "order_previews"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)  # cnf_<random>
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    cart_version: Mapped[int] = mapped_column(Integer)
    cart_fingerprint: Mapped[str] = mapped_column(String(64))
    items: Mapped[list] = mapped_column(JSON)
    subtotal: Mapped[int] = mapped_column(Integer)
    delivery_fee: Mapped[int] = mapped_column(Integer)
    taxes: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    eta_minutes: Mapped[int] = mapped_column(Integer)
    delivery_address: Mapped[str] = mapped_column(String(300), default="")  # what the user saw and confirmed
    warnings: Mapped[list] = mapped_column(JSON, default=list)
    requires_explicit_ack: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # ORD-XXXXXX
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    restaurant_id: Mapped[str] = mapped_column(ForeignKey("restaurants.id"))
    confirmation_id: Mapped[str] = mapped_column(ForeignKey("order_previews.id"), unique=True)
    items: Mapped[list] = mapped_column(JSON)  # snapshot: dish_id, name, price, quantity
    subtotal: Mapped[int] = mapped_column(Integer)
    delivery_fee: Mapped[int] = mapped_column(Integer)
    taxes: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    delivery_address: Mapped[str] = mapped_column(String(300))  # snapshot from the profile, never from the LLM
    prep_minutes: Mapped[int] = mapped_column(Integer)
    travel_minutes: Mapped[int] = mapped_column(Integer)
    eta_minutes: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="PLACED")
    placed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancel_reason: Mapped[str | None] = mapped_column(String(200), nullable=True)

    restaurant: Mapped[Restaurant] = relationship()


class GenieSession(Base):
    """Genie's conversation state for one user (chat history + pending confirmation)."""

    __tablename__ = "genie_sessions"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    messages: Mapped[list] = mapped_column(JSON, default=list)
    state: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
