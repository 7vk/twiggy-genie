"""Thin re-exports used by cart/orders/catalog (avoids import cycles with menu.py)."""


def dish_image(name: str) -> str:
    from app.services.menu import dish_image as _di

    return _di(name)


def correct_query(q: str) -> tuple[str, str | None]:
    from app.services.menu import correct_query as _cq

    return _cq(q)
