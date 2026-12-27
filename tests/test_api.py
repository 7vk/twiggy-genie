"""Integration tests over HTTP: auth, isolation, search/ETA, cart rules, confirmation flow, lifecycle."""

from datetime import timedelta

from app.db import session_scope
from app.models import Order, OrderPreview


def test_eval_token_contract(client):
    r = client.post("/api/eval/token", json={"diet": "jain", "allergens": ["gluten"], "city": "Delhi", "budget": 500})
    assert r.status_code == 200 and set(r.json()) == {"token"}
    me = client.get("/api/me", headers={"Authorization": f"Bearer {r.json()['token']}"}).json()
    assert me["diet"] == "jain" and me["allergens"] == ["gluten"] and me["city"] == "Delhi" and me["default_budget"] == 500


def test_signup_login_and_profile(client):
    body = {"email": "a@b.co", "password": "longenough1", "name": "A", "city": "Mumbai", "diet": "veg",
            "allergens": ["Peanuts"], "default_budget": 400, "address": "Bandra"}
    r = client.post("/api/auth/signup", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["allergens"] == ["peanut"]
    assert client.post("/api/auth/signup", json=body).status_code == 409
    assert client.post("/api/auth/login", json={"email": "a@b.co", "password": "wrong-pass"}).status_code == 401
    tok = client.post("/api/auth/login", json={"email": "A@B.co", "password": "longenough1"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    assert client.patch("/api/me", json={"diet": "jain"}, headers=h).json()["diet"] == "jain"


def test_requires_auth(client):
    assert client.get("/api/cart").status_code == 401
    assert client.get("/api/cart", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_search_respects_profile_and_filters(client, make_user):
    h, _ = make_user(diet="veg", allergens=["dairy"], city="Bengaluru")
    res = client.get("/api/restaurants", params={"max_price": 300, "max_eta_minutes": 45}, headers=h).json()
    assert res["count"] > 0
    for r in res["restaurants"]:
        assert r["city"] == "Bengaluru" and r["is_open"]
        for d in r["matching_dishes"]:
            assert d["veg_type"] == "veg" and "dairy" not in d["allergens"] and d["price"] <= 300
    # closed restaurants (R013 is closed in the dataset) never appear
    assert all(r["restaurant_id"] != "R013" for r in res["restaurants"])


def test_eta_is_prep_plus_travel(client, make_user):
    h, _ = make_user(city="Bengaluru")
    m = client.get("/api/restaurants/R001/menu", headers=h).json()
    r = m["restaurant"]
    min_prep = min(d["prep_minutes"] for d in m["dishes"])
    assert r["eta_minutes"] > min_prep and r["distance_km"] > 0


def test_menu_flags_unsuitable(client, make_user):
    h, _ = make_user(diet="veg")
    dishes = {d["dish_id"]: d for d in client.get("/api/restaurants/R001/menu", headers=h).json()["dishes"]}
    assert dishes["D0001"]["suitable_for_you"] is True
    assert dishes["D0002"]["suitable_for_you"] is False  # Chettinad Chicken


def test_cart_guardrails(client, make_user):
    h, _ = make_user(diet="veg", allergens=["tree_nut"])
    r = client.post("/api/cart/items", json={"dish_id": "D0002"}, headers=h)
    assert r.status_code == 422 and r.json()["error_code"] == "DIET_CONFLICT"
    r = client.post("/api/cart/items", json={"dish_id": "D0003"}, headers=h)  # Rava Upma: gluten, tree_nut
    assert r.status_code == 422 and r.json()["error_code"] == "ALLERGEN_CONFLICT"
    closed = client.get("/api/restaurants/R013/menu", headers=h).json()["dishes"]
    ok_dish = next(d["dish_id"] for d in closed if d["suitable_for_you"])
    r = client.post("/api/cart/items", json={"dish_id": ok_dish}, headers=h)
    assert r.status_code == 409 and r.json()["error_code"] == "RESTAURANT_CLOSED"
    assert client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 21}, headers=h).status_code in (400, 422)


def test_single_restaurant_cart(client, make_user):
    h, _ = make_user()
    assert client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h).status_code == 200
    other = client.get("/api/restaurants/R019/menu", headers=h).json()["dishes"][0]["dish_id"]
    r = client.post("/api/cart/items", json={"dish_id": other}, headers=h)
    assert r.status_code == 409 and r.json()["error_code"] == "CART_HAS_OTHER_RESTAURANT"
    r = client.post("/api/cart/items", json={"dish_id": other, "replace_cart": True}, headers=h)
    assert r.status_code == 200 and r.json()["restaurant_id"] == "R019"


def test_place_order_needs_valid_confirmation(client, make_user):
    h, _ = make_user(budget=1000)
    client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=h)
    assert client.post("/api/orders", json={"confirmation_id": "cnf_madeup"}, headers=h).json()["error_code"] == "CONFIRMATION_INVALID"
    assert client.post("/api/orders", json={"confirmation_id": ""}, headers=h).json()["error_code"] == "CONFIRMATION_REQUIRED"
    p = client.post("/api/orders/preview", headers=h).json()
    # expired
    with session_scope() as s:
        prev = s.get(OrderPreview, p["confirmation_id"])
        prev.expires_at = prev.expires_at - timedelta(minutes=10)
    assert client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()["error_code"] == "CONFIRMATION_EXPIRED"
    # changed cart
    p = client.post("/api/orders/preview", headers=h).json()
    client.patch("/api/cart/items/D0001", json={"quantity": 2}, headers=h)
    assert client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()["error_code"] == "CART_CHANGED"
    # valid, then single-use
    p = client.post("/api/orders/preview", headers=h).json()
    o = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h)
    assert o.status_code == 200 and o.json()["status"] == "PLACED" and o.json()["total"] == p["total"]
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    again = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()
    assert again["error_code"] == "CONFIRMATION_USED"


def test_user_isolation(client, make_user):
    h1, _ = make_user()
    h2, _ = make_user()
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h1)
    p = client.post("/api/orders/preview", headers=h1).json()
    # user 2 can't use user 1's confirmation id, see their cart, or their order
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h2)
    assert client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h2).json()["error_code"] == "CONFIRMATION_INVALID"
    o = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h1).json()
    assert client.get(f"/api/orders/{o['order_id']}", headers=h2).status_code == 404
    assert client.post(f"/api/orders/{o['order_id']}/cancel", headers=h2).status_code == 404


def test_high_value_requires_ack(client, make_user):
    h, _ = make_user(budget=5000)
    client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 7}, headers=h)  # 7 x 343 = 2401
    p = client.post("/api/orders/preview", headers=h).json()
    assert p["total"] > 2000 and p["requires_high_value_confirmation"]
    r = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h)
    assert r.json()["error_code"] == "HIGH_VALUE_CONFIRMATION_REQUIRED"
    r = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"], "acknowledge_high_value": True}, headers=h)
    assert r.status_code == 200


def test_over_budget_requires_ack(client, make_user):
    """The profile budget is enforced by the server: an agent can't spend past it without acknowledge_over_budget."""
    h, _ = make_user(budget=500)
    client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 2}, headers=h)  # 2 x 343 = 686
    p = client.post("/api/orders/preview", headers=h).json()
    assert p["total"] > 500 and p["requires_budget_confirmation"] and not p["requires_high_value_confirmation"]
    assert any(w.startswith("OVER_BUDGET") for w in p["warnings"]) and "acknowledge_over_budget" in p["instructions_for_assistant"]
    r = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h)
    assert r.status_code == 409 and r.json()["error_code"] == "OVER_BUDGET_CONFIRMATION_REQUIRED"
    # the refusal doesn't use up the confirmation id: the same bill can be placed once the user says yes
    r = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"], "acknowledge_over_budget": True}, headers=h)
    assert r.status_code == 200 and r.json()["total"] == p["total"]
    # within budget: no flag needed
    client.post("/api/cart/items", json={"dish_id": "D0001", "quantity": 1}, headers=h)
    p = client.post("/api/orders/preview", headers=h).json()
    assert not p["requires_budget_confirmation"]
    assert client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).status_code == 200


def test_lifecycle_and_cancel_rules(client, make_user):
    h, _ = make_user()
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    p = client.post("/api/orders/preview", headers=h).json()
    o = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()
    assert o["status"] == "PLACED" and o["can_cancel"]
    # move the clock: placed long ago -> delivered; can't cancel
    with session_scope() as s:
        order = s.get(Order, o["order_id"])
        order.placed_at = order.placed_at - timedelta(hours=3)
    t = client.get(f"/api/orders/{o['order_id']}", headers=h).json()
    assert t["status"] == "DELIVERED" and [x["status"] for x in t["timeline"]] == ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    r = client.post(f"/api/orders/{o['order_id']}/cancel", headers=h)
    assert r.status_code == 409 and r.json()["error_code"] == "CANCEL_NOT_ALLOWED"


def test_preparing_order_cannot_be_cancelled(client, make_user):
    h, _ = make_user()
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    p = client.post("/api/orders/preview", headers=h).json()
    o = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h).json()
    with session_scope() as s:
        order = s.get(Order, o["order_id"])
        order.placed_at = order.placed_at - timedelta(minutes=0.25)  # 15s real = 2.5 sim-min at 0.1 scale -> PREPARING
    t = client.get(f"/api/orders/{o['order_id']}", headers=h).json()
    assert t["status"] == "PREPARING" and not t["can_cancel"]


def test_demo_user_seeded(client):
    r = client.post("/api/auth/login", json={"email": "demo@twiggy.app", "password": "twiggy-demo-123"})
    assert r.status_code == 200
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    hist = client.get("/api/orders", headers=h).json()
    assert hist["usual"]["restaurant_id"] == "R001"


def test_signup_minimal_does_not_crash(client):
    r = client.post("/api/auth/signup", json={"email": "min@x.co", "password": "longenough1"})
    assert r.status_code == 200 and r.json()["user"]["city"] == "Bengaluru"


def test_two_previews_cannot_both_order(client, make_user):
    h, _ = make_user()
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    p1 = client.post("/api/orders/preview", headers=h).json()
    p2 = client.post("/api/orders/preview", headers=h).json()
    assert client.post("/api/orders", json={"confirmation_id": p1["confirmation_id"]}, headers=h).status_code == 200
    r = client.post("/api/orders", json={"confirmation_id": p2["confirmation_id"]}, headers=h)
    assert r.status_code in (400, 409) and r.json()["error_code"] in ("CART_CHANGED", "CART_EMPTY")


def test_address_change_after_preview_requires_new_preview(client):
    tok = client.post("/api/auth/signup", json={"email": "addr@x.co", "password": "longenough1", "address": "Old St"}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    client.post("/api/cart/items", json={"dish_id": "D0001"}, headers=h)
    p = client.post("/api/orders/preview", headers=h).json()
    client.patch("/api/me", json={"address": "New St"}, headers=h)
    r = client.post("/api/orders", json={"confirmation_id": p["confirmation_id"]}, headers=h)
    assert r.json()["error_code"] == "CART_CHANGED"
