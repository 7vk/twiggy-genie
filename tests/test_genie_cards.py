"""Genie's dish cards must show exactly the dishes its reply recommends, in the same order."""

from app.agent.genie import mentioned_dishes


def d(dish_id, name, price, rid, rname, eta=30):
    return {"dish_id": dish_id, "name": name, "price": price, "restaurant_id": rid, "restaurant_name": rname, "eta_minutes": eta}


SEEN = [
    # search order differs from the reply's order on purpose
    d("D1", "Paneer Tikka (Regular)", 250, "R9", "Grill Co 43"),
    d("D2", "Paneer Butter Masala (Regular)", 286, "R9", "Grill Co 43"),
    d("D3", "Kadai Paneer (Combo)", 184, "R49", "Chaat House 49"),
    d("D4", "Kadai Paneer (Regular)", 228, "R97", "Dosa Junction 97"),
    d("D5", "Kadai Paneer (Large)", 300, "R97", "Dosa Junction 97"),
    d("D6", "Kadai Paneer", 272, "R25", "Dosa Co 25"),
    d("D7", "Chilli Paneer", 199, "R25", "Dosa Co 25"),
]

REPLY = """Your cart now has just the Pav Bhaji (Special), ₹138.

Best paneer deal: **Kadai Paneer (Combo)** at Chaat House 49, ₹184. It's spicy (4/5).

Other options:
- Kadai Paneer at Dosa Junction 97, ₹228, about 57 min
- Kadai Paneer at Dosa Co 25, ₹272, about 27 min (restaurant 3.6★)
- **Paneer Butter Masala (Regular)** at Grill Co 43, ₹286, about 53 min (mild)
"""


def test_cards_follow_the_reply_in_order():
    ids = [x["dish_id"] for x in mentioned_dishes(REPLY, SEEN)]
    # D1/D7 were never recommended; Kadai Paneer at two more places is the same dish, so it gets one card
    assert ids == ["D3", "D2"]


def test_variant_resolved_by_price_on_the_line():
    reply = "- Kadai Paneer at Dosa Junction 97, ₹228, about 57 min"
    assert [x["dish_id"] for x in mentioned_dishes(reply, SEEN)] == ["D4"]  # not the ₹300 Large


def test_restaurant_heading_with_bullets():
    reply = "From **Dosa Co 25** (3.6★):\n- Chilli Paneer, ₹199\n- Kadai Paneer, ₹272\n\nWant one of these?"
    assert [x["dish_id"] for x in mentioned_dishes(reply, SEEN)] == ["D7", "D6"]


def test_no_cards_when_nothing_recommended():
    assert mentioned_dishes("What kind of food are you in the mood for?", SEEN) == []
    # a dish name without any restaurant is ambiguous: no card rather than a wrong one
    assert mentioned_dishes("Kadai Paneer is a great pick.", SEEN) == []


def test_duplicate_names_give_one_card():
    seen = [d("C1", "Chettinad Chicken (Special)", 343, "R1", "Chaat Hub 1"),
            d("C2", "Chettinad Chicken (Special)", 399, "R1", "Chaat Hub 1"),
            d("C3", "Chettinad Chicken", 286, "R1", "Chaat Hub 1")]
    reply = "1. **Chettinad Chicken (Special)** at Chaat Hub 1: ₹343, very spicy"
    assert [x["dish_id"] for x in mentioned_dishes(reply, seen)] == ["C1"]


def test_same_dish_elsewhere_is_one_card():
    seen = [d("S1", "Schezwan Fried Rice", 228, "R19", "Royal Co 19"),
            d("S2", "Schezwan Fried Rice (Large)", 286, "R31", "Biryani Express 31")]
    reply = "- **Schezwan Fried Rice** at Royal Co 19, ₹228\n- **Schezwan Fried Rice (Large)** at Biryani Express 31, ₹286"
    assert [x["dish_id"] for x in mentioned_dishes(reply, seen)] == ["S1"]


def test_distinct_dishes_merges_same_dish_across_restaurants():
    from app.agent.genie import distinct_dishes

    def dish(i, name, price, rating, spice=5):
        return {"dish_id": i, "name": name, "price": price, "rating": rating, "spice_level": spice}

    rests = [
        {"restaurant_id": "A", "name": "Royal Co 19", "rating": 4.0, "eta_minutes": 35,
         "matching_dishes": [dish("S1", "Schezwan Fried Rice", 228, 4.4), dish("V1", "Vada Pav", 80, 4.2)]},
        {"restaurant_id": "B", "name": "Grill Co 43", "rating": 4.3, "eta_minutes": 50,
         "matching_dishes": [dish("S2", "Schezwan Fried Rice (Large)", 286, 4.5)]},
    ]
    out = {e["dish"]: e for e in distinct_dishes(rests)}
    assert set(out) == {"Schezwan Fried Rice", "Vada Pav"}
    s = out["Schezwan Fried Rice"]
    assert s["best"]["dish_id"] == "S2" and s["also_at_places"] == 1 and s["cheapest"]["dish_id"] == "S1"


def test_dish_in_negative_sentence_gets_no_card():
    seen = [d("P1", "Pav Bhaji (Special)", 138, "R109", "Urban Junction 109"),
            d("P2", "Dabeli (Large)", 92, "R109", "Urban Junction 109")]
    reply = "Dabeli Urban Junction 109 se ₹92 mein milta hai. Pav Bhaji maine isliye nahi dikhaya kyunki wo gravy-type hai."
    assert [x["dish_id"] for x in mentioned_dishes(reply, seen)] == ["P2"]
    reply_en = "Dabeli (Large) at Urban Junction 109, ₹92. I didn't include Pav Bhaji since it's a curry."
    assert [x["dish_id"] for x in mentioned_dishes(reply_en, seen)] == ["P2"]


def test_profile_changes_between_turns():
    from app.agent.genie import _profile_snapshot, profile_changes

    before = {"diet": "nonveg", "allergens": ["peanut"], "address": "12th Main Rd", "default_budget": 600, "city": "Bengaluru"}
    after = dict(before, diet="veg", allergens=["peanut", "soy"])
    assert profile_changes(None, after) == {}  # first turn: nothing to compare
    assert profile_changes(_profile_snapshot(before), before) == {}
    ch = profile_changes(_profile_snapshot(before), after)
    assert ch == {"diet": "diet: nonveg → veg", "allergens": "allergies: peanut → peanut, soy"}
