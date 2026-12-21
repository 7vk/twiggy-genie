"""Restaurant search, menus and delivery ETA."""

import math
import re
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.models import Dish, Restaurant, User
from app.schemas import DishOut, MenuResult, RestaurantSummary, SearchResult
from app.services import errors as E
from app.services.guardrails import dish_violations, normalize_allergens, strictest_diet

IST = ZoneInfo("Asia/Kolkata")

# City centres (centroid of the dataset's restaurants). Used when a profile has no coordinates.
CITY_CENTRES: dict[str, tuple[float, float]] = {
    "Bengaluru": (12.968, 77.5871),
    "Mumbai": (19.059, 72.8782),
    "Delhi": (28.6225, 77.2146),
    "Hyderabad": (17.3892, 78.4804),
    "Chennai": (13.0689, 80.2747),
    "Pune": (18.5116, 73.8745),
}
CITY_ALIASES = {"bangalore": "Bengaluru", "bengaluru": "Bengaluru", "bombay": "Mumbai", "mumbai": "Mumbai",
                "delhi": "Delhi", "new delhi": "Delhi", "hyderabad": "Hyderabad", "chennai": "Chennai",
                "madras": "Chennai", "pune": "Pune"}

ROAD_FACTOR = 1.3  # roads are longer than straight lines
RIDER_KMPH = 22.0  # average city rider speed
HANDOFF_MINUTES = 5  # pickup + drop-off overhead

_STOPWORDS = {"food", "something", "some", "the", "and", "with", "for", "order", "want", "get", "from", "please",
              "me", "a", "an", "any", "anything", "dish", "dishes", "restaurant", "restaurants", "near", "nearby",
              "good", "nice", "best", "under", "that", "this", "veg", "vegetarian", "non", "item", "items"}
_CUISINE_ALIASES = {"dessert": "Desserts", "desserts": "Desserts", "sweet": "Desserts", "sweets": "Desserts",
                    "chinese": "Chinese", "indo-chinese": "Chinese", "biryani": "Biryani", "seafood": "Seafood",
                    "healthy": "Healthy", "salad": "Healthy", "north": "North Indian", "punjabi": "North Indian",
                    "south": "South Indian", "dosa": "South Indian", "idli": "South Indian", "chaat": "Street Food",
                    "street": "Street Food"}


def normalize_city(city: str | None) -> str:
    c = (city or "").strip()
    return CITY_ALIASES.get(c.lower(), c.title() if c else "Bengaluru")


def user_location(user: User) -> tuple[float, float]:
    if user.lat is not None and user.lng is not None:
        return user.lat, user.lng
    return CITY_CENTRES.get(normalize_city(user.city), CITY_CENTRES["Bengaluru"])


def haversine_km(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def travel_minutes(distance_km: float) -> int:
    return math.ceil(distance_km * ROAD_FACTOR / RIDER_KMPH * 60) + HANDOFF_MINUTES


def eta_minutes(prep_minutes: int, distance_km: float) -> int:
    """Delivery ETA = prep time + distance-based travel time."""
    return prep_minutes + travel_minutes(distance_km)


def is_open_now(r: Restaurant, now: datetime | None = None) -> bool:
    if not r.is_open:
        return False
    if not get_settings().enforce_open_hours:
        return True
    now = (now or datetime.now(IST)).astimezone(IST)
    start_s, end_s = r.open_hours.split("-")
    start = int(start_s[:2]) * 60 + int(start_s[3:])
    end = int(end_s[:2]) * 60 + int(end_s[3:])
    m = now.hour * 60 + now.minute
    return start <= m < end if start < end else (m >= start or m < end)  # handles 18:00-02:00


def dish_out(user: User, d: Dish, extra_allergens=None, extra_diet=None) -> DishOut:
    v = dish_violations(user, d, extra_allergens, extra_diet)
    return DishOut(
        dish_id=d.id, name=d.name, price=d.price, veg_type=d.veg_type, jain_friendly=d.jain_friendly,
        spice_level=d.spice_level, allergens=list(d.allergens), prep_minutes=d.prep_minutes, rating=d.rating,
        suitable_for_you=not v, blocked_reasons=[x.message for x in v],
    )


def restaurant_summary(user: User, r: Restaurant, matching: list[DishOut] | None = None) -> RestaurantSummary:
    dist = haversine_km(user_location(user), (r.lat, r.lng))
    preps = [d.prep_minutes for d in (matching or [])] or [min((d.prep_minutes for d in r.dishes), default=15)]
    return RestaurantSummary(
        restaurant_id=r.id, name=r.name, city=r.city, cuisine=r.cuisine, description=r.description,
        rating=r.rating, price_band=r.price_band, open_hours=r.open_hours, is_open=is_open_now(r),
        distance_km=round(dist, 1), eta_minutes=eta_minutes(min(preps), dist), matching_dishes=matching or [],
    )


def _tokens(q: str | None) -> list[str]:
    return [t for t in re.findall(r"[a-z]+", (q or "").lower()) if len(t) >= 3 and t not in _STOPWORDS]


def search_restaurants(
    s: Session,
    user: User,
    query: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    exclude_allergens: list[str] | None = None,
    diet: str | None = None,
    include_closed: bool = False,
    sort_by: str = "relevance",
    limit: int = 6,
    dishes_per_restaurant: int = 3,
) -> SearchResult:
    city = normalize_city(user.city)
    extra_allergens = normalize_allergens(exclude_allergens)
    extra_diet = "veg" if veg_only else None
    if diet:
        extra_diet = strictest_diet(extra_diet, diet)
    loc = user_location(user)
    rows = s.scalars(select(Restaurant).where(Restaurant.city == city).options(selectinload(Restaurant.dishes))).all()

    if query:
        from app.services.media import correct_query

        query = correct_query(query)[0] or query
    q_tokens = _tokens(query)
    q_phrase = (query or "").strip().lower()
    want_cuisine = None
    if cuisine:
        c = cuisine.strip().lower()
        want_cuisine = _CUISINE_ALIASES.get(c, cuisine.strip().title())

    results: list[tuple[float, RestaurantSummary, int]] = []
    closed_skipped = 0
    blocked_by_profile = 0
    for r in rows:
        if want_cuisine and r.cuisine.lower() != want_cuisine.lower():
            continue
        if min_rating is not None and r.rating < min_rating:
            continue
        # A restaurant-name match needs a specific phrase ("spice house 64"), so "dosa" finds dosas,
        # not every dish at a restaurant that happens to be called "Dosa Junction".
        rname = r.name.lower()
        name_hit = bool(q_phrase) and (rname in q_phrase or (q_phrase in rname and (" " in q_phrase or any(ch.isdigit() for ch in q_phrase))))
        cuisine_hit = any(_CUISINE_ALIASES.get(t, "").lower() == r.cuisine.lower() or t in r.cuisine.lower() for t in q_tokens)
        dist = haversine_km(loc, (r.lat, r.lng))
        matches: list[tuple[float, Dish]] = []
        for d in r.dishes:
            dname = d.name.lower()
            text_hits = sum(1 for t in q_tokens if t in dname)
            if q_tokens and not (text_hits or name_hit or cuisine_hit):
                continue
            if max_price is not None and d.price > max_price:
                continue
            if min_spice is not None and d.spice_level < min_spice:
                continue
            if max_spice is not None and d.spice_level > max_spice:
                continue
            if max_eta_minutes is not None and eta_minutes(d.prep_minutes, dist) > max_eta_minutes:
                continue
            if dish_violations(user, d, extra_allergens, extra_diet):
                blocked_by_profile += 1
                continue
            matches.append((text_hits * 2 + d.rating / 5, d))
        if not matches:
            continue
        if not is_open_now(r) and not include_closed:
            closed_skipped += 1
            continue
        matches.sort(key=lambda x: (-x[0], x[1].price))
        top = [dish_out(user, d, extra_allergens, extra_diet) for _, d in matches[:dishes_per_restaurant]]
        summary = restaurant_summary(user, r, top)
        min_price = min(d.price for _, d in matches)
        score = (5 if name_hit else 0) + (2 if cuisine_hit else 0) + max(m[0] for m in matches) + r.rating / 5
        results.append((score, summary, min_price))

    key = {
        "rating": lambda x: -x[1].rating,
        "eta": lambda x: x[1].eta_minutes,
        "price": lambda x: x[2],
    }.get(sort_by, lambda x: -x[0])
    results.sort(key=key)
    out = [r for _, r, _ in results[: max(1, min(limit, 20))]]

    notes = []
    if closed_skipped:
        notes.append(f"{closed_skipped} matching restaurant(s) are closed right now and were left out.")
    if blocked_by_profile:
        notes.append(f"{blocked_by_profile} dish(es) were hidden because they break the user's diet or allergies.")
    if not out:
        notes.append("Nothing matched. Try relaxing a filter (price, ETA, spice) or a different dish or cuisine.")
    return SearchResult(
        city=city,
        filters_applied={k: v for k, v in {
            "query": query, "cuisine": want_cuisine, "veg_only": veg_only or None, "max_price": max_price,
            "min_rating": min_rating, "max_eta_minutes": max_eta_minutes, "min_spice": min_spice,
            "max_spice": max_spice, "exclude_allergens": extra_allergens or None, "diet": diet,
            "profile_diet": user.diet, "profile_allergens": user.allergens or None, "sort_by": sort_by,
        }.items() if v not in (None, False, [])},
        count=len(out),
        restaurants=out,
        note=" ".join(notes),
    )


def get_restaurant(s: Session, restaurant_id: str) -> Restaurant:
    r = s.get(Restaurant, (restaurant_id or "").strip().upper())
    if not r:
        raise E.TwiggyError(E.NOT_FOUND, f"No restaurant with id '{restaurant_id}'.", "Use search_restaurants to find valid ids.", 404)
    return r


def get_menu(s: Session, user: User, restaurant_id: str, only_suitable: bool = False, max_price: int | None = None) -> MenuResult:
    r = get_restaurant(s, restaurant_id)
    dishes = [dish_out(user, d) for d in sorted(r.dishes, key=lambda d: d.id)]
    if max_price is not None:
        dishes = [d for d in dishes if d.price <= max_price]
    suitable = sum(d.suitable_for_you for d in dishes)
    if only_suitable:
        dishes = [d for d in dishes if d.suitable_for_you]
    notes = []
    if not is_open_now(r):
        notes.append("This restaurant is closed right now and cannot take orders.")
    if normalize_city(user.city) != r.city:
        notes.append(f"This restaurant is in {r.city}; the user's delivery city is {user.city}, so it cannot deliver.")
    return MenuResult(restaurant=restaurant_summary(user, r), dishes=dishes, suitable_count=suitable, note=" ".join(notes))


def get_dish(s: Session, dish_id: str) -> Dish:
    d = s.get(Dish, (dish_id or "").strip().upper())
    if not d:
        raise E.TwiggyError(E.NOT_FOUND, f"No dish with id '{dish_id}'.", "Use get_menu to see valid dish ids.", 404)
    return d
