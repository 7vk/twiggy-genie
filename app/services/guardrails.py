"""Safety rules enforced in code, independent of any prompt.

Every write path (add_to_cart, update_cart_item, preview_order, place_order) calls these
functions, whether the caller is Genie, Claude Desktop, Cursor or a test harness. A model can be
talked into anything; this module cannot.
"""

from dataclasses import dataclass

from app.config import get_settings
from app.models import Dish, User

DIETS = ("veg", "jain", "eggetarian", "nonveg")
ALLERGENS = ("dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut")

# Free-text words people use -> canonical allergen ids from the dataset.
_ALLERGEN_SYNONYMS: dict[str, tuple[str, ...]] = {
    "dairy": ("dairy",), "milk": ("dairy",), "lactose": ("dairy",), "cheese": ("dairy",),
    "paneer": ("dairy",), "butter": ("dairy",), "ghee": ("dairy",), "curd": ("dairy",),
    "egg": ("egg",), "eggs": ("egg",),
    "gluten": ("gluten",), "wheat": ("gluten",), "maida": ("gluten",),
    "peanut": ("peanut",), "peanuts": ("peanut",), "groundnut": ("peanut",), "groundnuts": ("peanut",),
    "nut": ("peanut", "tree_nut"), "nuts": ("peanut", "tree_nut"),  # ambiguous: block both
    "tree_nut": ("tree_nut",), "tree nut": ("tree_nut",), "tree nuts": ("tree_nut",), "tree_nuts": ("tree_nut",),
    "cashew": ("tree_nut",), "cashews": ("tree_nut",), "almond": ("tree_nut",), "almonds": ("tree_nut",),
    "walnut": ("tree_nut",), "pistachio": ("tree_nut",), "kaju": ("tree_nut",), "badam": ("tree_nut",),
    "shellfish": ("shellfish",), "prawn": ("shellfish",), "prawns": ("shellfish",), "shrimp": ("shellfish",),
    "crab": ("shellfish",), "lobster": ("shellfish",), "seafood": ("shellfish",),
    "soy": ("soy",), "soya": ("soy",), "soybean": ("soy",), "tofu": ("soy",),
}

_DIET_SYNONYMS = {
    "veg": "veg", "vegetarian": "veg", "pure veg": "veg",
    "jain": "jain",
    "egg": "eggetarian", "eggetarian": "eggetarian", "ovo": "eggetarian", "ovo-vegetarian": "eggetarian",
    "nonveg": "nonveg", "non-veg": "nonveg", "non veg": "nonveg", "nonvegetarian": "nonveg",
    "non-vegetarian": "nonveg", "omnivore": "nonveg", "any": "nonveg",
}


def normalize_diet(value: str | None) -> str:
    v = (value or "nonveg").strip().lower()
    if v not in _DIET_SYNONYMS:
        raise ValueError(f"Unknown diet '{value}'. Use one of: {', '.join(DIETS)}")
    return _DIET_SYNONYMS[v]


def normalize_allergens(values: list[str] | None) -> list[str]:
    """Map user-supplied allergen words to canonical ids. Unknown words are kept (lower-cased) so a
    dish tagged with them would still be blocked, and nothing the user said is silently dropped."""
    out: set[str] = set()
    for raw in values or []:
        v = (raw or "").strip().lower().replace("-", " ")
        if not v:
            continue
        mapped = _ALLERGEN_SYNONYMS.get(v) or _ALLERGEN_SYNONYMS.get(v.replace(" ", "_"))
        out.update(mapped if mapped else (v.replace(" ", "_"),))
    return sorted(out)


def diet_allows(diet: str, dish: Dish) -> bool:
    if diet == "nonveg":
        return True
    if diet == "eggetarian":
        return dish.veg_type in ("veg", "egg")
    if diet == "veg":
        return dish.veg_type == "veg"
    if diet == "jain":
        return dish.veg_type == "veg" and dish.jain_friendly
    return False  # unknown diet: fail closed


def strictest_diet(*diets: str | None) -> str:
    """Combine profile diet with a per-request diet: the stricter one wins."""
    order = {"jain": 0, "veg": 1, "eggetarian": 2, "nonveg": 3}
    valid = [d for d in diets if d in order]
    return min(valid, key=order.__getitem__) if valid else "nonveg"


@dataclass(frozen=True)
class Violation:
    code: str  # DIET_CONFLICT | ALLERGEN_CONFLICT
    message: str


def dish_violations(user: User, dish: Dish, extra_allergens: list[str] | None = None, extra_diet: str | None = None) -> list[Violation]:
    """Why this user must not get this dish (empty list = allowed)."""
    out: list[Violation] = []
    diet = strictest_diet(user.diet, extra_diet)
    if not diet_allows(diet, dish):
        label = {"veg": "vegetarian", "jain": "Jain", "eggetarian": "eggetarian"}.get(diet, diet)
        reason = "not Jain-friendly" if diet == "jain" and dish.veg_type == "veg" else dish.veg_type
        out.append(Violation("DIET_CONFLICT", f"{dish.name} is {reason}, but the diet is {label}."))
    blocked = set(normalize_allergens(user.allergens)) | set(normalize_allergens(extra_allergens))
    if dish.veg_type == "egg":  # belt and braces: egg dishes always count as containing egg
        dish_allergens = set(dish.allergens) | {"egg"}
    else:
        dish_allergens = set(dish.allergens)
    hit = sorted(blocked & dish_allergens)
    if hit:
        out.append(Violation("ALLERGEN_CONFLICT", f"{dish.name} contains {', '.join(hit)}, which this user is allergic to."))
    return out


def is_allowed(user: User, dish: Dish, extra_allergens: list[str] | None = None, extra_diet: str | None = None) -> bool:
    return not dish_violations(user, dish, extra_allergens, extra_diet)


def over_budget(user: User, total: int) -> bool:
    """True if the total is above the budget in the user's profile (placing it then needs an explicit acknowledgement)."""
    return bool(user.default_budget) and total > user.default_budget


def order_warnings(user: User, total: int) -> tuple[list[str], bool]:
    """Warnings for a priced cart, and whether an extra explicit confirmation is required."""
    s = get_settings()
    warnings: list[str] = []
    needs_ack = False
    if total > s.high_value_threshold:
        warnings.append(
            f"HIGH_VALUE: the total ₹{total} is above ₹{s.high_value_threshold}. "
            "Ask the user to confirm this amount again before placing the order."
        )
        needs_ack = True
    if over_budget(user, total):
        warnings.append(f"OVER_BUDGET: the total ₹{total} is above the user's usual budget of ₹{user.default_budget}. "
                        "Ask the user to confirm they want to spend this before placing the order.")
    return warnings, needs_ack
