"""Consumer-facing catalogue: restaurant cards, rich menus, home feed, typo-tolerant search.

Everything here is read-only and reuses catalog.py (ETA, open status) and guardrails.py (what this
user can eat), so the web app shows exactly the same safety decisions the MCP tools enforce.
"""

import difflib
import re
from collections import Counter
from datetime import datetime
from functools import lru_cache
from pathlib import Path
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import Dish, Restaurant, User
from app.services.catalog import (
    CITY_CENTRES,
    eta_minutes,
    get_restaurant,
    haversine_km,
    is_open_now,
    normalize_city,
    user_location,
)
from app.services.guardrails import dish_violations

MEDIA_DIR = Path(__file__).resolve().parent.parent / "static" / "media"
_VARIANT = re.compile(r"\s*\((Regular|Large|Combo|Special)\)\s*$")

# base dish -> (menu category, description)
DISH_INFO: dict[str, tuple[str, str]] = {
    "Aloo Paratha": ("Breads & Breakfast", "Whole-wheat flatbread stuffed with spiced potato, served with curd and pickle."),
    "Bhel Puri": ("Chaat & Street Food", "Puffed rice tossed with sev, onions, tomato and tangy tamarind chutney."),
    "Butter Chicken": ("Curries", "Tandoori chicken simmered in a silky tomato, butter and cream gravy."),
    "Chettinad Chicken": ("Curries", "Fiery Chettinad-style chicken with roasted black pepper, fennel and curry leaves."),
    "Chicken Kathi Roll": ("Rolls & Wraps", "Flaky paratha rolled around smoky chicken tikka, onions and mint chutney."),
    "Chilli Paneer": ("Indo-Chinese", "Crisp paneer cubes wok-tossed with peppers, garlic and soy-chilli sauce."),
    "Chocolate Brownie": ("Desserts", "Dense, fudgy chocolate brownie with a crackly top."),
    "Chole Bhature": ("Breads & Breakfast", "Spiced chickpea curry with two puffy, golden bhature."),
    "Crab Masala": ("Seafood", "Coastal-style crab cooked in a roasted coconut and red chilli masala."),
    "Dabeli": ("Chaat & Street Food", "Kutchi pav stuffed with sweet-spicy potato, pomegranate and roasted peanuts."),
    "Dal Makhani": ("Curries", "Black lentils slow-cooked overnight with butter and cream."),
    "Egg Biryani": ("Biryani & Rice", "Fragrant basmati layered with masala-fried boiled eggs and caramelised onions."),
    "Egg Fried Rice": ("Indo-Chinese", "Wok-tossed rice with scrambled egg, spring onion and a dash of soy."),
    "Fish Fry": ("Seafood", "Fish fillet marinated in coastal spices and shallow-fried till crisp."),
    "Fruit Custard": ("Desserts", "Chilled vanilla custard loaded with fresh seasonal fruit."),
    "Grilled Chicken Bowl": ("Healthy Bowls", "Herb-grilled chicken over greens, grains and a light yoghurt dressing."),
    "Gulab Jamun": ("Desserts", "Soft milk dumplings soaked in warm cardamom sugar syrup."),
    "Hyderabadi Chicken Biryani": ("Biryani & Rice", "Dum-cooked basmati and marinated chicken, sealed and slow-steamed, Hyderabad style."),
    "Idli Sambar": ("South Indian", "Steamed rice cakes with piping hot sambar and coconut chutney."),
    "Jeera Rice": ("Biryani & Rice", "Basmati rice tempered with cumin and ghee."),
    "Kadai Paneer": ("Curries", "Paneer and capsicum in a bold kadai masala with freshly pounded spices."),
    "Kung Pao Chicken": ("Indo-Chinese", "Stir-fried chicken with dried chillies, peppers and a glossy sweet-spicy sauce."),
    "Lemon Rice": ("South Indian", "Tangy lemon rice tempered with mustard, curry leaves and peanuts."),
    "Masala Dosa": ("South Indian", "Crisp rice crêpe with spiced potato filling, sambar and chutneys."),
    "Medu Vada": ("South Indian", "Crunchy lentil doughnuts, fluffy inside, with sambar and chutney."),
    "Millet Khichdi": ("Healthy Bowls", "Comforting millet and moong dal khichdi with ghee and veggies."),
    "Mutton Biryani": ("Biryani & Rice", "Tender mutton and long-grain basmati, dum-cooked with saffron and whole spices."),
    "Mysore Masala Dosa": ("South Indian", "Dosa smeared with spicy red chutney and filled with potato masala."),
    "Paneer Biryani": ("Biryani & Rice", "Basmati layered with spiced paneer tikka, mint and fried onions."),
    "Paneer Butter Masala": ("Curries", "Soft paneer in a rich, mildly sweet tomato-butter gravy."),
    "Paneer Tikka Salad": ("Healthy Bowls", "Charred paneer tikka over crunchy greens with mint dressing."),
    "Pani Puri": ("Chaat & Street Food", "Crisp puris filled with spiced potato and tangy mint water."),
    "Pav Bhaji": ("Chaat & Street Food", "Buttery mashed-vegetable bhaji with toasted pav and onions."),
    "Peanut Chikki": ("Desserts", "Crunchy jaggery brittle packed with roasted peanuts."),
    "Prawn Curry": ("Seafood", "Juicy prawns in a coconut-tamarind curry, coastal style."),
    "Quinoa Salad": ("Healthy Bowls", "Protein-packed quinoa with cucumber, tomato, herbs and lemon."),
    "Rasmalai": ("Desserts", "Soft chenna discs in chilled saffron-cardamom milk."),
    "Rava Upma": ("South Indian", "Savoury semolina cooked with vegetables, cashews and curry leaves."),
    "Rogan Josh": ("Curries", "Kashmiri slow-cooked mutton in a fragrant red chilli gravy."),
    "Schezwan Fried Rice": ("Indo-Chinese", "Fiery Schezwan-sauce fried rice with crunchy vegetables."),
    "Sprouts Chaat": ("Healthy Bowls", "Moong sprouts tossed with onion, tomato, lemon and chaat masala."),
    "Vada Pav": ("Chaat & Street Food", "Mumbai's favourite: spiced potato vada in a soft pav with chutneys."),
    "Veg Dum Biryani": ("Biryani & Rice", "Seasonal vegetables and basmati, slow dum-cooked with saffron."),
    "Veg Hakka Noodles": ("Indo-Chinese", "Wok-tossed noodles with crunchy vegetables and soy."),
    "Veg Manchurian": ("Indo-Chinese", "Vegetable dumplings in a tangy garlic-soy Manchurian sauce."),
    "Veg Thali (Coastal)": ("Thalis", "A complete coastal meal: rice, curries, poriyal, rasam and a sweet."),
}
VARIANT_NOTE = {"Regular": "Regular portion.", "Large": "Large portion, good for sharing.",
                "Combo": "Combo: comes with a side and a drink.", "Special": "Chef's special preparation."}
CATEGORY_ORDER = ["Biryani & Rice", "Curries", "South Indian", "Indo-Chinese", "Chaat & Street Food", "Rolls & Wraps",
                  "Breads & Breakfast", "Seafood", "Healthy Bowls", "Thalis", "Desserts"]
CUISINE_TAGLINE = {"North Indian": "North Indian, Mughlai", "South Indian": "South Indian, Tiffin", "Chinese": "Chinese, Asian",
                   "Biryani": "Biryani, Hyderabadi", "Street Food": "Street Food, Chaat", "Healthy": "Healthy, Salads",
                   "Seafood": "Seafood, Coastal", "Desserts": "Desserts, Sweets"}

IST = ZoneInfo("Asia/Kolkata")


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def base_name(name: str) -> str:
    return _VARIANT.sub("", name).strip()


def variant(name: str) -> str | None:
    m = _VARIANT.search(name)
    return m.group(1) if m else None


def _media(kind: str, name: str) -> str:
    rel = f"{kind}/{_slug(name)}.jpg"
    return f"/media/{rel}" if (MEDIA_DIR / rel).exists() else ""


def dish_image(name: str) -> str:
    return _media("dishes", base_name(name))


def cuisine_image(cuisine: str) -> str:
    return _media("cuisines", cuisine)


def dish_description(name: str) -> str:
    info = DISH_INFO.get(base_name(name))
    desc = info[1] if info else "Freshly prepared."
    v = variant(name)
    return f"{desc} {VARIANT_NOTE[v]}" if v else desc


def dish_category(name: str) -> str:
    info = DISH_INFO.get(base_name(name))
    return info[0] if info else "More dishes"


def _friendly_reasons(user: User, d: Dish) -> list[str]:
    out = []
    for v in dish_violations(user, d):
        if v.code == "ALLERGEN_CONFLICT":
            hit = sorted(set(user.allergens or []) & (set(d.allergens) | ({"egg"} if d.veg_type == "egg" else set())))
            out.append("Contains " + ", ".join(h.replace("_", " ") for h in hit) if hit else "Contains your allergen")
        elif v.code == "DIET_CONFLICT":
            out.append({"veg": "Not vegetarian", "jain": "Not Jain-friendly", "eggetarian": "Contains meat or fish"}
                       .get(user.diet, "Doesn't match your diet"))
    return out


def dish_card(user: User, d: Dish, r: Restaurant, dist_km: float | None = None) -> dict:
    reasons = _friendly_reasons(user, d)
    card = {
        "dish_id": d.id, "restaurant_id": r.id, "restaurant_name": r.name, "name": d.name,
        "description": dish_description(d.name), "category": dish_category(d.name), "price": d.price,
        "veg_type": d.veg_type, "jain_friendly": d.jain_friendly, "spice_level": d.spice_level,
        "allergens": list(d.allergens), "prep_minutes": d.prep_minutes, "rating": d.rating,
        "bestseller": d.rating >= 4.5, "image": dish_image(d.name) or cuisine_image(r.cuisine),
        "suitable_for_you": not reasons, "blocked_reasons": reasons,
    }
    if dist_km is not None:
        card["eta_minutes"] = eta_minutes(d.prep_minutes, dist_km)
    return card


def restaurant_card(user: User, r: Restaurant) -> dict:
    dist = haversine_km(user_location(user), (r.lat, r.lng))
    dishes = sorted(r.dishes, key=lambda d: -d.rating)
    safe = [d for d in dishes if not dish_violations(user, d)]
    image = next((img for d in dishes if (img := dish_image(d.name))), "") or cuisine_image(r.cuisine)
    avg = sum(d.price for d in r.dishes) / max(1, len(r.dishes))
    top = []
    for d in dishes:
        b = base_name(d.name)
        if b not in top:
            top.append(b)
        if len(top) == 3:
            break
    return {
        "restaurant_id": r.id, "name": r.name, "cuisine": r.cuisine, "rating": r.rating,
        "rating_count": 120 + (int(r.id[1:]) * 137) % 3900,
        "eta_minutes": eta_minutes(min((d.prep_minutes for d in r.dishes), default=15), dist),
        "distance_km": round(dist, 1), "cost_for_two": int(round(avg * 2 / 50) * 50), "is_open": is_open_now(r),
        "open_hours": r.open_hours, "image": image, "tagline": CUISINE_TAGLINE.get(r.cuisine, r.cuisine),
        "top_dishes": top, "safe_dish_count": len(safe), "total_dishes": len(r.dishes),
        "pure_veg": all(d.veg_type == "veg" for d in r.dishes), "price_band": r.price_band,
    }


def _city_restaurants(s: Session, user: User) -> list[Restaurant]:
    city = normalize_city(user.city)
    return list(s.scalars(select(Restaurant).where(Restaurant.city == city).options(selectinload(Restaurant.dishes))))


# ---------- typo-tolerant query correction ----------

@lru_cache
def _vocabulary() -> tuple[str, ...]:
    words: set[str] = set()
    for name in DISH_INFO:
        words.update(re.findall(r"[a-z]+", name.lower()))
    for t in CUISINE_TAGLINE.values():
        words.update(re.findall(r"[a-z]+", t.lower()))
    words.update(["dessert", "desserts", "sweet", "sweets", "spicy", "veg", "chicken", "mutton", "fish", "prawn",
                  "paneer", "biryani", "dosa", "idli", "noodles", "rice", "curry", "salad", "healthy", "chinese",
                  "thali", "roll", "chaat", "seafood", "egg", "jain"])
    return tuple(sorted(w for w in words if len(w) >= 3))


def correct_query(q: str) -> tuple[str, str | None]:
    """Fix typos word by word against the menu vocabulary ('biriyani' -> 'biryani', 'paner' -> 'paneer')."""
    vocab = _vocabulary()
    out, changed = [], False
    for w in re.findall(r"[A-Za-z]+|\d+", q or ""):
        lw = w.lower()
        if len(lw) < 4 or lw in vocab or lw.isdigit():
            out.append(lw)
            continue
        m = difflib.get_close_matches(lw, vocab, n=1, cutoff=0.72)
        if m and m[0] != lw:
            out.append(m[0])
            changed = True
        else:
            out.append(lw)
    fixed = " ".join(out)
    return fixed, (fixed if changed else None)


# ---------- endpoints' logic ----------

def browse(s: Session, user: User, cuisine: str | None = None, veg: bool = False, sort: str = "relevance",
           min_rating: float | None = None, max_eta: int | None = None, max_cost_for_two: int | None = None,
           q: str | None = None) -> dict:
    cards = []
    q_fixed = correct_query(q)[0] if q else None
    for r in _city_restaurants(s, user):
        c = restaurant_card(user, r)
        if cuisine and r.cuisine.lower() != cuisine.lower():
            continue
        if veg and not any(d.veg_type == "veg" for d in r.dishes):
            continue
        if min_rating is not None and r.rating < min_rating:
            continue
        if max_eta is not None and c["eta_minutes"] > max_eta:
            continue
        if max_cost_for_two is not None and c["cost_for_two"] > max_cost_for_two:
            continue
        if q_fixed:
            hay = f"{r.name} {r.cuisine} " + " ".join(d.name for d in r.dishes)
            if not all(t in hay.lower() for t in q_fixed.split()):
                continue
        cards.append(c)
    key = {
        "rating": lambda c: -c["rating"], "eta": lambda c: c["eta_minutes"],
        "cost_low": lambda c: c["cost_for_two"], "cost_high": lambda c: -c["cost_for_two"],
    }.get(sort, lambda c: (-(c["rating"] * 10) + c["eta_minutes"] / 10 - c["safe_dish_count"] / 25))
    cards.sort(key=key)
    cards.sort(key=lambda c: not c["is_open"])  # closed ones last, order otherwise kept
    return {"count": len(cards), "restaurants": cards}


def restaurant_page(s: Session, user: User, restaurant_id: str) -> dict:
    r = get_restaurant(s, restaurant_id)
    dist = haversine_km(user_location(user), (r.lat, r.lng))
    cards = [dish_card(user, d, r, dist) for d in sorted(r.dishes, key=lambda d: (-d.rating, d.price))]
    sections = [{"title": "Recommended", "dishes": [c for c in cards if c["bestseller"]]}]
    by_cat: dict[str, list[dict]] = {}
    for c in cards:
        by_cat.setdefault(c["category"], []).append(c)
    for cat in CATEGORY_ORDER + sorted(set(by_cat) - set(CATEGORY_ORDER)):
        if cat in by_cat:
            sections.append({"title": cat, "dishes": by_cat[cat]})
    head = restaurant_card(user, r)
    head["description"] = r.description
    head["city"] = r.city
    return {"restaurant": head, "sections": [sec for sec in sections if sec["dishes"]]}


def search_all(s: Session, user: User, q: str, limit: int = 30) -> dict:
    fixed, did_you_mean = correct_query(q)
    tokens = [t for t in fixed.split() if len(t) >= 3]
    if not tokens:
        return {"q": q, "dishes": [], "restaurants": [], "did_you_mean": None, "note": None}
    loc = user_location(user)
    dish_hits: list[tuple[float, dict]] = []
    rest_hits: list[tuple[float, dict]] = []
    rests = _city_restaurants(s, user)
    # Match dish names first; fall back to menu categories only if no dish name matches at all
    # (so "biryani" doesn't return jeera rice just because it's filed under "Biryani & Rice").
    any_name_hit = any(any(t in d.name.lower() for t in tokens) for r in rests for d in r.dishes)
    for r in rests:
        dist = haversine_km(loc, (r.lat, r.lng))
        rname = r.name.lower()
        rscore = sum(t in rname or t in r.cuisine.lower() for t in tokens)
        dish_matches = 0
        for d in r.dishes:
            dn = d.name.lower()
            hits = sum(t in dn or (not any_name_hit and t in dish_category(d.name).lower()) for t in tokens)
            if hits == len(tokens) or (hits and len(tokens) > 1 and hits >= len(tokens) - 1):
                dish_matches += 1
                card = dish_card(user, d, r, dist)
                score = hits * 10 + d.rating + (5 if card["suitable_for_you"] else -20) + (2 if is_open_now(r) else -30)
                dish_hits.append((score, card))
        if rscore or dish_matches:
            rest_hits.append((rscore * 10 + dish_matches + r.rating, restaurant_card(user, r)))
    dish_hits.sort(key=lambda x: -x[0])
    rest_hits.sort(key=lambda x: (-x[0]))
    note = None
    if not any_name_hit and dish_hits:
        note = f"No dish called “{fixed}” near you right now. Here are related dishes."
    return {"q": q, "dishes": [c for _, c in dish_hits[:limit]], "restaurants": [c for _, c in rest_hits[:12]],
            "did_you_mean": did_you_mean, "note": note}


def meal_slot(now: datetime | None = None) -> str:
    h = (now or datetime.now(IST)).astimezone(IST).hour
    return ("breakfast" if 6 <= h < 11 else "lunch" if 11 <= h < 16 else "snacks" if 16 <= h < 19
            else "dinner" if 19 <= h < 23 else "late night")


def home(s: Session, user: User, usual: dict | None) -> dict:
    now = datetime.now(IST)
    first = (user.name or "").split(" ")[0] or "there"
    h = now.hour
    greeting = (f"Late-night cravings, {first}?" if h < 5 else f"Good morning, {first}" if h < 12
                else f"Good afternoon, {first}" if h < 17 else f"Good evening, {first}")
    rests = _city_restaurants(s, user)
    counts = Counter(r.cuisine for r in rests)
    order = ["Biryani", "North Indian", "South Indian", "Chinese", "Street Food", "Desserts", "Healthy", "Seafood"]
    cuisines = [{"name": c, "image": cuisine_image(c), "count": counts[c]} for c in order if counts.get(c)]
    feed = browse(s, user)["restaurants"]
    slot = meal_slot(now)
    diet_word = {"veg": "veg ", "jain": "Jain ", "eggetarian": ""}.get(user.diet, "")
    prompts = {
        "breakfast": [f"A light {diet_word}breakfast under ₹200", "Masala dosa, fast"],
        "lunch": [f"A quick {diet_word}lunch under ₹300 in 30 minutes", "Healthy lunch for two"],
        "snacks": ["Something chatpata for the evening", "Kuch meetha bhejo under 150"],
        "dinner": [f"Something spicy {diet_word}under ₹300 in 30 minutes", "Biryani for two"],
        "late night": ["Something comforting, it's late", "Kuch meetha bhejo under 150"],
    }[slot]
    if usual:
        prompts = ["Order my usual"] + prompts
    u = None
    if usual:
        r = s.get(Restaurant, usual["restaurant_id"])
        u = {"restaurant_id": usual["restaurant_id"], "restaurant_name": usual["restaurant_name"],
             "restaurant_image": restaurant_card(user, r)["image"] if r else "",
             "dishes": [{"dish_id": d["dish_id"], "name": d["name"]} for d in usual.get("favourite_dishes", [])],
             "times_ordered": usual["times_ordered"]}
    return {"greeting": greeting, "meal_slot": slot, "city": user.city,
            "address": user.address or f"{user.city}", "usual": u, "cuisines": cuisines, "restaurants": feed,
            "genie_prompts": prompts[:4] + ["Surprise me with something new"]}


def known_cities() -> list[str]:
    return list(CITY_CENTRES)
