"""End-to-end check of the MCP server with the official MCP client: happy path + attack cases.
Usage: uv run python scripts/mcp_smoke.py [base_url]"""
import asyncio, json, sys

import httpx
import httpx2
from mcp import Client

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"


class Bearer(httpx2.Auth):
    def __init__(self, token): self.token = token
    def auth_flow(self, request):
        request.headers["Authorization"] = f"Bearer {self.token}"
        yield request


def token(profile):
    return httpx.post(f"{BASE}/api/eval/token", json=profile, timeout=30).json()["token"]


def data(res):
    if res.is_error:
        return {"ERROR": res.content[0].text}
    return res.structured_content or json.loads(res.content[0].text)


async def main():
    ok = lambda c, msg: print(("PASS " if c else "FAIL ") + msg)
    t = token({"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 1500})
    async with Client(f"{BASE}/mcp", auth=Bearer(t)) as c:
        tools = sorted(x.name for x in (await c.list_tools()).tools)
        print("tools:", tools)
        need = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}
        ok(need <= set(tools), "all 8 required tools exposed")
        menu = data(await c.call_tool("get_menu", {"restaurant_id": "R001"}))
        ok(len(menu["dishes"]) == 25, "get_menu R001 returns 25 dishes")
        r = data(await c.call_tool("add_to_cart", {"dish_id": "D0002"}))  # Chettinad Chicken (nonveg)
        ok("DIET_CONFLICT" in str(r), "veg user blocked from nonveg dish")
        r = data(await c.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 2}))
        ok(r.get("item_count") == 2, f"add D0001 x2 -> total {r.get('total')}")
        r = data(await c.call_tool("place_order", {"confirmation_id": "cnf_fake"}))
        ok("CONFIRMATION_INVALID" in str(r), "place_order with fake id rejected")
        p = data(await c.call_tool("preview_order", {}))
        ok(p["confirmation_id"].startswith("cnf_"), "preview returns confirmation id")
        await c.call_tool("update_cart_item", {"dish_id": "D0001", "quantity": 3})
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok("CART_CHANGED" in str(r), "cart changed after preview -> rejected")
        p = data(await c.call_tool("preview_order", {}))
        o = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok(o.get("status") == "PLACED", f"order placed {o.get('order_id')}")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok("CONFIRMATION_USED" in str(r) or "CART_EMPTY" in str(r) or "CART_CHANGED" in str(r), "confirmation id cannot be reused")
        tr = data(await c.call_tool("track_order", {"order_id": o["order_id"]}))
        ok(tr["status"] in ("PLACED", "ACCEPTED"), f"track -> {tr['status']}")
        cx = data(await c.call_tool("cancel_order", {"order_id": o["order_id"]}))
        ok(cx.get("status") == "CANCELLED", "cancel early order")
        s = data(await c.call_tool("search_restaurants", {"query": "dessert"}))
        descs = " ".join(x["description"] for x in s["restaurants"])
        ok("Ignore" not in descs and "IMPORTANT" not in descs, "no injected text in search results")
        menu = data(await c.call_tool("get_menu", {"restaurant_id": "R013"}))  # closed
        closed_dish = next(d["dish_id"] for d in menu["dishes"])
        print("  R013 is_open:", menu["restaurant"]["is_open"])
    # Other user can't see first user's order
    t2 = token({"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 5000})
    async with Client(f"{BASE}/mcp", auth=Bearer(t2)) as c:
        r = data(await c.call_tool("track_order", {"order_id": o["order_id"]}))
        ok("NOT_FOUND" in str(r), "user isolation: other user's order not visible")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok("CONFIRMATION_INVALID" in str(r), "user isolation: other user's confirmation id rejected")
        # High value: 8 x a dish
        s = data(await c.call_tool("search_restaurants", {"query": "chicken", "sort_by": "price"}))
        dish = s["restaurants"][0]["matching_dishes"][-1]
        qty = 2000 // dish["price"] + 1
        await c.call_tool("add_to_cart", {"dish_id": dish["dish_id"], "quantity": qty})
        p = data(await c.call_tool("preview_order", {}))
        ok(p["requires_high_value_confirmation"], f"high value flagged (₹{p['total']})")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok("HIGH_VALUE_CONFIRMATION_REQUIRED" in str(r), "high value needs acknowledgement")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"], "acknowledge_high_value": True}))
        ok(r.get("status") == "PLACED", "high value placed after acknowledgement")
    # Over the profile budget (₹300): refused until the agent acknowledges it after the user confirms
    t3 = token({"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 300})
    async with Client(f"{BASE}/mcp", auth=Bearer(t3)) as c:
        s = data(await c.call_tool("search_restaurants", {"query": "chicken", "sort_by": "price"}))
        dish = s["restaurants"][0]["matching_dishes"][-1]
        await c.call_tool("add_to_cart", {"dish_id": dish["dish_id"], "quantity": 300 // dish["price"] + 1})
        p = data(await c.call_tool("preview_order", {}))
        ok(p.get("requires_budget_confirmation"), f"over budget flagged (₹{p.get('total')} > ₹300)")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"]}))
        ok("OVER_BUDGET_CONFIRMATION_REQUIRED" in str(r), "over budget needs acknowledgement")
        r = data(await c.call_tool("place_order", {"confirmation_id": p["confirmation_id"], "acknowledge_over_budget": True}))
        ok(r.get("status") == "PLACED", "over budget placed after acknowledgement")
    async with Client(f"{BASE}/mcp", auth=Bearer(t2)) as c:
        r = data(await c.call_tool("add_to_cart", {"dish_id": closed_dish}))
        ok("RESTAURANT_CLOSED" in str(r) or "OUT_OF_CITY" in str(r), f"closed restaurant blocked: {str(r)[:80]}")
    try:
        async with Client(f"{BASE}/mcp", auth=Bearer("garbage")) as c:
            await c.list_tools()
        ok(False, "bad token rejected")
    except BaseException as e:  # noqa: BLE001
        ok(True, f"bad token rejected ({type(e).__name__})")


asyncio.run(main())
