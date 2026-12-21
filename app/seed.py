"""Create tables and load the dataset (idempotent). Run: uv run python -m app.seed"""

import json
from pathlib import Path

from sqlalchemy import select

from app.db import Base, engine, session_scope
from app.models import Dish, Restaurant
from app.services.sanitize import sanitize_description

DATA_DIR = Path(__file__).parent / "data"


def init_db() -> None:
    Base.metadata.create_all(engine)
    seed_catalog()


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
