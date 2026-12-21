"""Talk to Genie from the terminal (server must be running). Usage:
uv run python scripts/genie_chat.py '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru"}' "msg 1" "msg 2" ..."""
import asyncio, json, sys

import httpx

from app.agent.genie import Genie
from app.auth import decode_token


async def main():
    profile = json.loads(sys.argv[1])
    tok = httpx.post("http://127.0.0.1:8000/api/eval/token", json=profile).json()["token"]
    uid = int(decode_token(tok)["sub"])
    g = Genie()
    for msg in sys.argv[2:]:
        print(f"\n>>> USER: {msg}")
        async for ev in g.run_turn(uid, tok, msg):
            k, d = ev["event"], ev["data"]
            if k == "token":
                print(d["text"], end="", flush=True)
            elif k == "tool_call":
                print(f"\n  [tool] {d['name']} {json.dumps(d['arguments'])}")
            elif k == "tool_result":
                print(f"  [{'ok' if d['ok'] else 'ERR'}] {d['summary']}")
            elif k in ("preview", "order"):
                print(f"  <{k} event: total ₹{d.get('total')}>")
            elif k == "step":
                print(f"  · step[{d['status']}] {d['label']}")
            elif k == "results":
                print("  <results:", [(r["name"], [x["name"] for x in r["dishes"]]) for r in d["restaurants"]], ">")
            elif k == "suggestions":
                print("  <chips:", d["chips"], ">")
            elif k == "done":
                print(f"\n  -- {d}")
            elif k == "error":
                print(f"\n  !! {d}")


asyncio.run(main())
