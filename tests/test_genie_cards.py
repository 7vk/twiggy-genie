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
    # D4 not D5: the variant is resolved by the price on the line; D1/D7 were never recommended
    assert ids == ["D3", "D4", "D6", "D2"]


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
