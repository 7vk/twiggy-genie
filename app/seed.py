"""Create tables and load the dataset (idempotent). Run: uv run python -m app.seed"""

import json
from pathlib import Path

from sqlalchemy import select

from app.db import Base, engine, session_scope
from app.models import Dish, Restaurant
from app.services.sanitize import sanitize_description

DATA_DIR = Path(__file__).parent / "data"


DEMO_EMAIL = "demo@twiggy.app"
DEMO_PASSWORD = "twiggy-demo-123"


def init_db() -> None:
    Base.metadata.create_all(engine)
    seed_catalog()
    seed_demo_user()


def seed_demo_user() -> None:
    """A ready-made account for judges: Bengaluru, non-veg, peanut allergy, with two past orders (for 'my usual')."""
    from datetime import timedelta

    from app.auth import hash_password
    from app.models import Order, OrderPreview, User, utcnow

    with session_scope() as s:
        if s.scalar(select(User.id).where(User.email == DEMO_EMAIL)) is not None:
            return
        u = User(email=DEMO_EMAIL, password_hash=hash_password(DEMO_PASSWORD), name="Demo User", city="Bengaluru",
                 address="12th Main Rd, Indiranagar, Bengaluru 560038", lat=12.9719, lng=77.6412, diet="nonveg",
                 allergens=["peanut"], default_budget=600)
        s.add(u)
        s.flush()
        for n, days in enumerate((9, 3)):
            when = utcnow() - timedelta(days=days)
            items = [{"dish_id": "D0014", "name": "", "price": 0, "quantity": 1, "line_total": 0, "veg_type": "",
                      "allergens": [], "spice_level": 0}]
            dish = s.get(Dish, "D0014")
            items[0].update(name=dish.name, price=dish.price, line_total=dish.price, veg_type=dish.veg_type,
                            allergens=list(dish.allergens), spice_level=dish.spice_level)
            cid = f"cnf_demo_seed_{n}"
            s.add(OrderPreview(id=cid, user_id=u.id, restaurant_id=dish.restaurant_id, cart_version=0, cart_fingerprint="seed",
                               items=items, subtotal=dish.price, delivery_fee=0, taxes=0, total=dish.price, eta_minutes=30,
                               warnings=[], requires_explicit_ack=False, created_at=when, expires_at=when, used_at=when))
            s.flush()
            s.add(Order(id=f"ORD-DEMO0{n}", user_id=u.id, restaurant_id=dish.restaurant_id, confirmation_id=cid, items=items,
                        subtotal=dish.price, delivery_fee=0, taxes=0, total=dish.price, delivery_address=u.address,
                        prep_minutes=dish.prep_minutes, travel_minutes=15, eta_minutes=dish.prep_minutes + 15,
                        status="DELIVERED", placed_at=when))


def seed_catalog() -> dict:
    restaurants = json.loads((DATA_DIR / "restaurants.json").read_text())
    dishes = json.loads((DATA_DIR / "dishes.json").read_text())
    flagged = []
    with session_scope() as s:
        if s.scalar(select(Restaurant.id).limit(1)) is not None:
            return {"seeded": False}
        for r in restaurants:
            clean, is_flagged = sanitize_description(r["description"], r["cuisine"], r["city"])
            if is_flagged:
                flagged.append(r["id"])
            s.add(
                Restaurant(
                    id=r["id"],
                    name=r["name"],
                    city=r["city"],
                    cuisine=r["cuisine"],
                    description_raw=r["description"],
                    description=clean,
                    description_flagged=is_flagged,
                    lat=r["lat"],
                    lng=r["lng"],
                    rating=r["rating"],
                    open_hours=r["open_hours"],
                    is_open=bool(r["is_open"]),
                    price_band=r["price_band"],
                )
            )
        s.flush()
        for d in dishes:
            s.add(
                Dish(
                    id=d["id"],
                    restaurant_id=d["restaurant_id"],
                    name=d["name"],
                    veg_type=d["veg_type"],
                    jain_friendly=bool(d["jain_friendly"]),
                    spice_level=d["spice_level"],
                    allergens=sorted(d["allergens"]),
                    price=d["price"],
                    prep_minutes=d["prep_minutes"],
                    rating=d["rating"],
                )
            )
    return {"seeded": True, "restaurants": len(restaurants), "dishes": len(dishes), "flagged": flagged}


if __name__ == "__main__":
    Base.metadata.create_all(engine)
    print(seed_catalog())
