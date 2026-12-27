# Twiggy Genie 🧞: order food from any AI assistant, over MCP

Twiggy is a food delivery app in 6 Indian cities. This repo has three parts:

1. **Commerce API** (FastAPI): restaurants, menus, carts, orders and an order-status simulator.
2. **MCP server** at `/mcp`: remote Streamable HTTP, a bearer token per user, so Claude Desktop, Cursor or any MCP client can order for that user.
3. **Web app with Genie**: a chat concierge (just another MCP client of the same server) with a live cart, plus Explore, menus, checkout and live tracking.

> **The model chooses; code decides what's allowed.** Diet, allergens, budget, the ₹2,000 re-confirmation, the
> confirmation id and injected restaurant text are all enforced by the server. Genie's model doesn't even have a
> `place_order` tool: code places the order only after the user's explicit "yes".

| | |
|---|---|
| 🌐 Live app | **https://twiggy-genie-tgnp.onrender.com** |
| 🔌 MCP endpoint | `https://twiggy-genie-tgnp.onrender.com/mcp` (`Authorization: Bearer <token>`) |
| 📐 Design | [ARCHITECTURE.md](ARCHITECTURE.md) |
| 📊 Evals | **39/40 on the live site, 0 constraint violations** ([results](evals/results/latest.md)) |

| Genie | Bill preview + live cart |
|---|---|
| ![Genie landing page](docs/genie-home.png) | ![Genie bill card and live cart](docs/genie-preview.png) |
| **Menu: unsafe dishes explained and locked** | **Live tracking** |
| ![Menu with a peanut dish locked](docs/menu-allergen.png) | ![Order tracking](docs/genie-order-tracking.png) |

## Test logins

- **Web app:** `demo@twiggy.app` / `twiggy-demo-123` (Bengaluru, non-veg, peanut allergy, past orders), or click **Continue with demo account**.
- **MCP test token** (the graders' contract): every call creates a fresh, isolated user.

```bash
curl -s -X POST https://twiggy-genie-tgnp.onrender.com/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"eyJ..."}
```

`diet`: `veg | jain | eggetarian | nonveg`. `allergens`: `dairy, egg, gluten, peanut, shellfish, soy, tree_nut`.
`city`: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Signed-in users can also generate a key under
**Profile → Connected apps**.

## Connect an MCP client

**Claude Desktop** (tested on the live site): add to `claude_desktop_config.json`, then restart.
```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://twiggy-genie-tgnp.onrender.com/mcp", "--header", "Authorization:${TWIGGY_AUTH}"],
      "env": { "TWIGGY_AUTH": "Bearer <token>" }
    }
  }
}
```
**MCP Inspector:** transport Streamable HTTP, the URL above, header `Authorization: Bearer <token>`.
**Cursor:** `{"mcpServers":{"twiggy":{"url":"https://twiggy-genie-tgnp.onrender.com/mcp","headers":{"Authorization":"Bearer <token>"}}}}`

| Tool | What it does |
|---|---|
| `search_restaurants` | Open restaurants in the user's city with matching dishes and ETA. Filters: query, cuisine, veg, price, rating, ETA, spice. Unsafe dishes are never returned. |
| `get_menu` | Full menu; each dish says `suitable_for_you` and why not. |
| `add_to_cart` / `view_cart` | Refuses diet and allergen conflicts, closed restaurants, other cities. |
| `preview_order` | Prices the cart, returns a `confirmation_id` (5-minute, single-use, tied to this exact cart). |
| `place_order` | Needs that id. Above ₹2,000 or the profile budget it also needs an explicit acknowledgement, set only after the user confirms. |
| `track_order` / `cancel_order` | `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`; cancel only before preparing. |

Extras: `update_cart_item`, `clear_cart`, `get_order_history` (with the user's "usual"), `get_profile`. All tools have
typed input and output schemas; errors carry a stable `error_code`.

## Setup (run locally)

```bash
cp .env.example .env               # add OPENROUTER_API_KEY (needed for Genie only)
uv sync && (cd frontend && npm ci && npm run build)
uv run uvicorn app.main:app --port 8000      # seeds 120 restaurants and 3,000 dishes on first start

uv run pytest -q                                    # 75 tests
PYTHONPATH=. uv run python scripts/mcp_smoke.py    # 22 end-to-end MCP checks
uv run python -m evals.run [--base-url <url>]       # the 40-intent eval, locally or against a deployment
```

Production runs on Render with Neon Postgres, both in Singapore (`render.yaml`, `Dockerfile`).
Food photos are open-licence images from Wikimedia Commons, credited in [MEDIA_CREDITS.md](MEDIA_CREDITS.md).

## Evals

`evals/run.py` runs Genie end to end on all 40 sample intents: the real model, the real MCP server and a fresh user per
intent. It answers "yes" only when Genie asks, then **scores from the database** (carts, previews, orders), not from what
the model says.

| Metric (live site, 27 Dec) | Value |
|---|---|
| Task success | **39/40** (9 intents can't be met by the catalogue; the correct answer is to say so) |
| Constraint violations | **0** |
| Avg tool calls | 2.7 |
| Latency | 6.5 s avg first turn · p50 5.1 s · p95 9.4 s |
| Cost | $0.0027 per intent |

The one failure (#25, "make it two" with an empty cart) asked a clarifying question but ended without a question mark,
which the check requires. Runs vary slightly (38–40/40); violations have been 0 in every run, because safety is
enforced in code, not by the model.

**Eval failures that changed the design:**
- Infeasible requests ("chicken biryani" in a city that has none) were scored as failures although refusing was right, so
  I added a feasibility check: the eval now measures correct behaviour, not "always order something".
- Two intents crashed under concurrency: the database committed *after* the response, so an MCP call right after
  `/api/eval/token` could miss the new user. Sessions now commit before responding.
- A new "variety" rule made Genie list options instead of ordering (38/40); reworded so the workflow stays
  pick → add → preview, back to 40/40.

## Feature status

| | Feature | |
|---|---|---|
| M1–M6 | Auth and profile · commerce API · MCP server · Genie · guardrails in code · evals | ✅ |
| G1 | Streaming replies with a readable tool-call trace and a live cart | ✅ |
| G2 | Preference memory ("order my usual") | ✅ |
| G3 | Live order tracking over SSE | ✅ |
| Bonus | Voice in and out (Chrome/Edge) · Hinglish · time-of-day suggestions | ✅ |
| Bonus | Weather suggestions · group orders | Not built |

## Project layout

```
app/        main.py · mcp_server.py · auth.py · models.py · ratelimit.py
  services/ catalog (search, ETA) · cart · orders (preview, place, lifecycle) · guardrails · sanitize · menu
  agent/    genie.py (agent loop, MCP client) · policy.py (confirm / clarify / constraints) · prompts.py
  api/      REST endpoints, incl. POST /api/eval/token
frontend/   React + TypeScript (Vite)
evals/      end-to-end eval → evals/results/
tests/      pytest
```

## AI usage log

AI tools were permitted. I used **Claude Code** as my coding assistant and **OpenAI Codex** for an independent review of
the guardrail and order code; **Claude Haiku 5.5** (via OpenRouter) is the runtime model behind Genie. I directed the
design, reviewed and approved the key decisions, tested every flow on the live app and drove the fixes; the issues I
found and what changed are in [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md).

Key decisions: safety enforced in code rather than the prompt; no `place_order` tool for the model; order status as a
pure function of time; injected text both stripped and made harmless; evals scored from the database.
