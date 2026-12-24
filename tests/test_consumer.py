"""Consumer endpoints: home feed, browse, restaurant page safety labels, typo-tolerant search."""

from app.services.menu import base_name, correct_query, dish_category


def test_home_feed(client, make_user):
    h, _ = make_user(diet="veg", city="Mumbai")
    d = client.get("/api/home", headers=h).json()
    assert d["city"] == "Mumbai" and d["restaurants"] and d["cuisines"] and d["genie_prompts"]
    assert all(r["restaurant_id"] for r in d["restaurants"])
    # closed restaurants sink to the bottom
    flags = [r["is_open"] for r in d["restaurants"]]
    assert flags == sorted(flags, reverse=True)


def test_browse_filters(client, make_user):
    h, _ = make_user(city="Bengaluru")
    d = client.get("/api/restaurants/browse", params={"sort": "eta", "max_eta": 40, "min_rating": 4.0}, headers=h).json()
    for r in d["restaurants"]:
        assert r["eta_minutes"] <= 40 and r["rating"] >= 4.0
    etas = [r["eta_minutes"] for r in d["restaurants"] if r["is_open"]]
    assert etas == sorted(etas)


def test_restaurant_page_explains_unsafe_dishes(client, make_user):
    h, _ = make_user(diet="veg", allergens=["tree_nut"])
    d = client.get("/api/restaurants/R001", headers=h).json()
    assert d["sections"][0]["title"] == "Recommended"
    dishes = {x["dish_id"]: x for sec in d["sections"] for x in sec["dishes"]}
    assert dishes["D0002"]["blocked_reasons"] == ["Not vegetarian"] and not dishes["D0002"]["suitable_for_you"]
    assert dishes["D0003"]["blocked_reasons"] == ["Contains tree nut"]
    assert dishes["D0001"]["suitable_for_you"] and dishes["D0001"]["description"]


def test_typo_tolerant_search(client, make_user):
    assert correct_query("biriyani")[0] == "biryani"
    assert correct_query("paner tika")[0] == "paneer tikka"
    assert correct_query("dosa")[1] is None
    h, _ = make_user(city="Hyderabad")
    d = client.get("/api/search", params={"q": "biriyani"}, headers=h).json()
    assert d["did_you_mean"] == "biryani" and d["dishes"]
    assert all("biryani" in x["name"].lower() for x in d["dishes"])


def test_menu_metadata():
    assert base_name("Masala Dosa (Combo)") == "Masala Dosa"
    assert dish_category("Gulab Jamun (Large)") == "Desserts"


def test_order_has_progress_and_rider(client, make_user):
    h, _ = make_user()
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    p = client.post("/api/orders/preview", headers=h).json()
    o = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()
    assert o["rider_name"] and 0.0 <= o["progress"] <= 1.0


def test_rate_limiter_blocks_after_limit():
    import pytest
    from fastapi import HTTPException

    from app import ratelimit

    ratelimit.reset()
    for _ in range(3):
        ratelimit.check("t:1", 3, 60)
    with pytest.raises(HTTPException) as e:
        ratelimit.check("t:1", 3, 60)
    assert e.value.status_code == 429
    ratelimit.reset()


def test_genie_knows_the_app_facts(client):
    from app.agent.prompts import twiggy_facts

    twiggy_facts.cache_clear()
    facts = twiggy_facts()
    for city in ("Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"):
        assert city in facts
    assert "6 Indian cities" in facts and "delivery is free" in facts and "no promo codes" in facts
