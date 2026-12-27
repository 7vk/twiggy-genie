"""One error type for the whole domain layer, with stable machine-readable codes.

REST returns it as HTTP 4xx JSON, MCP returns it as a tool error (isError=true), and Genie feeds
it back to the model so it can explain or recover. Codes never change meaning.
"""


class TwiggyError(Exception):
    def __init__(self, code: str, message: str, hint: str | None = None, status: int = 400, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.hint = hint
        self.status = status
        self.details = details or {}

    def to_dict(self) -> dict:
        d = {"error_code": self.code, "message": self.message}
        if self.hint:
            d["hint"] = self.hint
        if self.details:
            d["details"] = self.details
        return d


# Stable error codes
NOT_FOUND = "NOT_FOUND"
RESTAURANT_CLOSED = "RESTAURANT_CLOSED"
DIET_CONFLICT = "DIET_CONFLICT"
ALLERGEN_CONFLICT = "ALLERGEN_CONFLICT"
CART_EMPTY = "CART_EMPTY"
CART_HAS_OTHER_RESTAURANT = "CART_HAS_OTHER_RESTAURANT"
QUANTITY_INVALID = "QUANTITY_INVALID"
CONFIRMATION_REQUIRED = "CONFIRMATION_REQUIRED"
CONFIRMATION_INVALID = "CONFIRMATION_INVALID"
CONFIRMATION_EXPIRED = "CONFIRMATION_EXPIRED"
CONFIRMATION_USED = "CONFIRMATION_USED"
CART_CHANGED = "CART_CHANGED"
HIGH_VALUE_CONFIRMATION_REQUIRED = "HIGH_VALUE_CONFIRMATION_REQUIRED"
OVER_BUDGET_CONFIRMATION_REQUIRED = "OVER_BUDGET_CONFIRMATION_REQUIRED"
CANCEL_NOT_ALLOWED = "CANCEL_NOT_ALLOWED"
OUT_OF_CITY = "OUT_OF_CITY"
