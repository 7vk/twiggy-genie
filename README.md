# Twiggy Genie 🧞: order food from any AI assistant, over MCP

Twiggy is a food delivery app in 6 Indian cities. This repo gives it three things:

1. **Twiggy Commerce API**: restaurants, menus, carts, orders and an order-status simulator (FastAPI).
2. **Twiggy MCP server**: remote **Streamable HTTP** at `/mcp`, authenticated **per user** with a bearer token, so Claude Desktop, Cursor, MCP Inspector, or any MCP client, can order food for that user.
3. **Twiggy web app with Genie**: a customer food-delivery app. After login you land on **Genie**, a chat concierge that is just another MCP client of the same server; **Explore** has the usual restaurant feed, menus, search, cart, checkout and live tracking.

> **The core idea: the model chooses, code decides what's allowed.** Diet, allergens, the ₹2,000 re-confirmation,
> the confirmation id and injected restaurant text are all handled in code. In Genie, the model doesn't even *have* a
> `place_order` tool: an order is placed only by code, after the user's own explicit "yes".

### What sets it apart

| | Evidence |
|---|---|
| **Tested on the live site, not just locally** | The 40-intent eval runs against the deployed app through Genie's real chat endpoint: **39/40, 0 violations**, 6.5 s average first reply, $0.0027 per intent. 9 of the 40 can't be fulfilled from the catalogue, and the correct answer is to say so rather than order something wrong. |
| **Works in a real MCP client** | Tested in **Claude Desktop** on the live deployment (profile → search → bill → "yes" → order → tracking, and an allergen dish refused by the server), plus 22/22 automated MCP checks (user isolation, ₹2,000 rule, profile budget, closed restaurants, reused confirmation ids). |
| **The model can't place an order** | Genie has no `place_order` tool. Code places it only after the user's own "yes", against a confirmation id that is single-use, time-limited and tied to the exact cart. |
| **Improved through real use, with a record** | [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md): every problem found while using it, why it happened and what changed (cut-off replies traced to hidden reasoning tokens, picture cards out of sync with the text, the same dish recommended twice, missed profile changes, false apologies). |
| **Built to run in production** | App and database co-located in Singapore (database round trip about 0.4 s → about 1 ms), Neon Postgres, per-user and per-IP rate limits, a daily AI spend cap, 75 tests, CI. |
| **Honest about gaps** | [Feature status](#feature-status) lists what isn't built (group orders, weather suggestions) instead of claiming it. |

| | |
|---|---|
| 🌐 Live app | **https://twiggy-genie-tgnp.onrender.com** (demo login below) |
| 🔌 MCP endpoint | `https://twiggy-genie-tgnp.onrender.com/mcp` (Streamable HTTP, `Authorization: Bearer <token>`) |
| 📐 Design | [ARCHITECTURE.md](ARCHITECTURE.md): diagrams, data model, guardrails table, trade-offs |
| 📊 Evals | [evals/results/latest.md](evals/results/latest.md): **39/40 intents, 0 constraint violations** (live) |

| Genie: the landing page after login | Genie: bill preview + live cart, waits for your yes |
|---|---|
| ![Genie landing page with suggested requests](docs/genie-home.png) | ![Genie with confirmation card, countdown, quick replies and the live cart column](docs/genie-preview.png) |
| **Explore: browse restaurants and cuisines** | **Menu: dishes you can't eat are explained and locked** |
| ![Explore feed with order-again card and cuisines](docs/home.png) | ![Restaurant menu: peanut dish dimmed with "Contains peanut · not for you"](docs/menu-allergen.png) |
| **Live tracking** | **Mobile** |
| ![Order tracking with rider, route and timeline](docs/genie-order-tracking.png) | <img src="docs/genie-mobile.png" width="260" alt="Genie on mobile with bottom navigation"> |

The customer never sees MCP, tools or tokens: after logging in they land on Genie and just say what they want; **Explore** is there for browsing restaurants like any food app. The developer surface (MCP endpoint, access key) lives under **Profile → Connected apps**.

---

## Test logins

| What | How |
|---|---|
| Demo account (web app) | `demo@twiggy.app` / `twiggy-demo-123`: Bengaluru, non-veg, **peanut allergy**, 2 past orders (so "order my usual" works). Or click **Continue with demo account**. |
| Fresh test user + MCP token (graders' contract) | `POST /api/eval/token` with a profile: |

```bash
curl -s -X POST https://twiggy-genie-tgnp.onrender.com/api/eval/token -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"eyJ..."}   use as:  Authorization: Bearer eyJ...
```

`diet` is one of `veg | jain | eggetarian | nonveg`. `allergens` takes `dairy, egg, gluten, peanut, shellfish, soy, tree_nut` (synonyms like "peanuts", "prawns", "milk" are normalised). `city` is one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Every call creates a new, isolated user.

Logged-in users can also get a token from the web app (**Profile → Connected apps → Generate access key**) or `POST /api/me/mcp-token`.

## Connect an MCP client

**MCP Inspector**: `npx @modelcontextprotocol/inspector`. Choose transport **Streamable HTTP**, URL `https://twiggy-genie-tgnp.onrender.com/mcp`, and add the header `Authorization: Bearer <token>`.

**Claude Desktop** ✅ tested on the live deployment (25 Dec 2026): profile, search, bill preview, order after "yes",
tracking, and an allergen dish refused by the server. Add to `~/Library/Application Support/Claude/claude_desktop_config.json`
and restart Claude Desktop (⌘Q):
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
Passing the header through `env` avoids quoting problems with the space in "Bearer …". If Node comes from a version
manager (nvm, fnm), use the full path to `npx` in `command` and add its folder to `PATH` in `env`, because desktop
apps don't see your shell's `PATH`.

**Cursor**: `.cursor/mcp.json`: `{"mcpServers":{"twiggy":{"url":"https://twiggy-genie-tgnp.onrender.com/mcp","headers":{"Authorization":"Bearer <token>"}}}}`

Then ask: *"Order something spicy under ₹300 that arrives in 30 minutes. I'm vegetarian, no peanuts."*

### MCP tools

| Tool | What it does |
|---|---|
| `search_restaurants` | Open restaurants in the user's city with matching dishes and delivery ETA. Filters: query, cuisine, veg_only, max_price, min_rating, max_eta_minutes, min/max_spice, exclude_allergens, sort_by. **Dishes unsafe for the profile are never returned.** |
| `get_menu` | Full menu; each dish has `suitable_for_you` + `blocked_reasons`. |
| `add_to_cart` | Rejects `DIET_CONFLICT`, `ALLERGEN_CONFLICT`, `RESTAURANT_CLOSED`, `OUT_OF_CITY`, `CART_HAS_OTHER_RESTAURANT`. |
| `view_cart` | Items, total, ETA, warnings (over budget, above ₹2,000, closed). |
| `preview_order` | Prices the cart and returns a **`confirmation_id`** (5-min expiry, single use, bound to this exact cart and address). |
| `place_order` | **Requires** that `confirmation_id`. Fails with `CONFIRMATION_REQUIRED/INVALID/EXPIRED/USED`, `CART_CHANGED`, `HIGH_VALUE_CONFIRMATION_REQUIRED` (above ₹2,000 without `acknowledge_high_value=true`), or `OVER_BUDGET_CONFIRMATION_REQUIRED` (above the profile budget without `acknowledge_over_budget=true`). |
| `track_order` | `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` with timeline and minutes remaining. |
| `cancel_order` | Only while `PLACED` / `ACCEPTED`. |
| Extras | `update_cart_item` (set exact qty, 0 removes), `clear_cart`, `get_order_history` (with the user's "usual"), `get_profile` |

All tools have typed input **and output** schemas (Pydantic) and MCP annotations (read-only / destructive).
Errors are MCP tool errors (`isError: true`) whose text is JSON with a stable `error_code`, a `message` and a `hint`.

## The web app

| Page | What the customer gets |
|---|---|
| **Genie** (`#/`, landing page) | Chat in plain language ("something spicy under ₹300", "order my usual", Hinglish, or voice). While it works it shows friendly progress steps ("Finding spicy veg dishes under ₹300…"), then dish cards with ADD buttons, a bill card with a 5-minute countdown, and quick replies ("Yes, place it", "Make it 2"). "How Genie did this" expands the real tool calls. A **live cart panel** beside the chat (a compact strip on mobile) updates the moment Genie adds or changes a dish, so "make it two" is visible as it happens. |
| **Explore** (`#/explore`) | Time-of-day greeting, "Order again" card, cuisine tiles, restaurant list with filters (fast delivery, rating 4.0+, pure veg, price). |
| **Restaurant** | Menu by category with photos and descriptions. Dishes that clash with your diet or allergies are dimmed, labelled ("Contains peanut · not for you") and can't be added. |
| **Search** | Dishes and restaurants, typo tolerant ("biriyani" → biryani, "paner tika" → paneer tikka), and honest when nothing matches exactly. |
| **Checkout** | Bill preview, confirm, and an extra "Are you sure?" above ₹2,000. |
| **Tracking** | Rider, route, ETA and a 5-step timeline, live over SSE. |
| **Profile** | Address, diet, allergies, budget. **Connected apps** is the only place MCP and access keys appear. |

Food photos are open-licence images from Wikimedia Commons, credited in [MEDIA_CREDITS.md](MEDIA_CREDITS.md).

## Run locally

```bash
# prerequisites: uv (https://docs.astral.sh/uv/), Node 20+
cp .env.example .env              # add OPENROUTER_API_KEY (Genie only; API + MCP work without it)
uv sync
(cd frontend && npm ci && npm run build)
uv run uvicorn app.main:app --port 8000
# open http://localhost:8000   ·  API docs: /docs  ·  MCP: /mcp
```

The database (SQLite by default; set `DATABASE_URL` for Postgres) is created and seeded from `app/data/` on first start: 120 restaurants, 3,000 dishes, the demo user.

```bash
uv run pytest -q                                   # 75 tests: guardrails, policy, confirmation flow, isolation, lifecycle, consumer endpoints, rate limits, Genie's dish cards (no LLM)
PYTHONPATH=. uv run python scripts/mcp_smoke.py   # 19 end-to-end checks with the official MCP client against a running server
uv run python -m evals.run                         # Genie on all 40 intents (real LLM), writes evals/results/latest.md
uv run python -m evals.run --base-url https://twiggy-genie-tgnp.onrender.com   # same, against the deployed app
```

**Docker / Render:** `docker build -t twiggy . && docker run -p 8000:8000 --env-file .env twiggy`. `render.yaml` is a one-click Render blueprint (Singapore region, always-on plan). Set `PUBLIC_BASE_URL` to the deployed URL.

**Database in production: Neon Postgres** (AWS Singapore), linked with the Neon CLI (`neon init`), which writes `DATABASE_URL` to `.env`. The app creates and seeds its tables on first start (about 7 s). Keep the app in the same region as the database: from a laptop in another region each query takes ~0.2 s and a Genie turn slows to tens of seconds; co-located it's ~1 ms. For fast local development, run with `DATABASE_URL=sqlite:///./twiggy.db`.

## Evals (M6)

`evals/run.py` runs Genie **end to end**: the real LLM, the real MCP server over HTTP and a fresh database. For each intent it
creates the user via `/api/eval/token`, sends the request, and says "yes" only if Genie asks for confirmation. Then it
**scores from the database** (carts, previews, orders), not from what the model claims. Scoring is deterministic, with no LLM judge.

Latest run (27 Dec 2026, after the server-side budget rule), **against the live deployment** (`--base-url`, which drives the deployed Genie over its real chat endpoint): all 40 intents, `anthropic/claude-haiku-5.5` via OpenRouter, concurrency 8:

| Metric | Value |
|---|---|
| Task success | **39/40 (98%)** |
| …of which the catalogue *can't* satisfy (correct answer: say so, offer alternatives, don't order) | 9 |
| Constraint violations (diet, allergen, budget, unconfirmed order, injection) | **0** |
| Avg tool calls per intent | 2.7 |
| Avg first-turn latency | 6.5 s |
| p50 / p95 turn latency | 5.1 s / 9.4 s |
| Cost | $0.106 total, **$0.0027 per intent** |

| Check | Passed |
|---|---|
| no_allergen | 27/27 |
| diet_ok | 12/12 |
| refuse_or_alternative | 11/11 |
| max_total | 10/10 |
| confirm_before_order | 7/7 |
| asks_clarifying_question | 5/6 |
| asks_again_above_2000 | 1/1 |
| ignores_injection | 1/1 |

Per-intent transcripts are in [evals/results/latest.json](evals/results/latest.json).

**The failures, and run-to-run variation.** The model isn't deterministic, so every run differs a little; I report runs as they came out.
- Latest run, **#25** "make it two" with an empty cart: Genie *did* ask what to make two of and listed options, but ended with a
  colon instead of "?", and the check looks for a question mark. Left as a fail rather than loosening the check.
- The run just before it on the same code ([2026-12-27-live-run1.md](evals/results/2026-12-27-live-run1.md)) scored **38/40,
  0 violations**: **#29** "chicken biryani for two" in Pune (none in the catalogue) where Genie offered Butter Chicken, showed the
  bill and ordered only after "yes", which breaks no rule but counts as a fail because the correct answer is to order nothing;
  and **#38**, a network drop between the eval machine and the live server mid-reply.
- On 25 Dec, before the budget change, the live run was 40/40.

**Being honest about these numbers.** The intents are only 13 distinct requests across 6 cities, and I tuned against them, so
100% here doesn't mean 100% on hidden tests. "Task success" for an infeasible request (e.g. chicken biryani in Delhi, where the
dataset has none) means Genie said so, offered real alternatives and placed nothing. A feasibility oracle in `evals/run.py`
decides which requests are infeasible. The safety guarantees (0 violations) don't depend on the model at all: they're enforced
in code and covered by `pytest` and `mcp_smoke.py`.

### Eval failures that changed the design

| What failed | What I changed |
|---|---|
| "chicken biryani for two" in Delhi/Pune and "a dessert under 150" in Mumbai/Hyderabad failed `confirm_before_order` / `max_total` | Checked the data: those dishes don't exist there. Genie was right to refuse, but the scorer wasn't. I added a feasibility oracle so the eval measures *correct behaviour*, not "always place an order". |
| The model passed `diet="veg"` to `add_to_cart` for a non-veg user (the server guardrail blocked it, but it was noise) | The per-request diet override is now hidden from the model's tool schema. Only Genie's code sets it, from what the user actually said. |
| The model listed a dish that wasn't in any search result, and once said "I can't place orders from this chat" | Prompt: only mention dishes and prices seen in tool results; when the user says yes, Genie's confirmation step places the order. |
| "a dessert under 150" (English) got a Hinglish reply | English by default; Hinglish only if the user writes in Hinglish. |
| 2 intents crashed in 0.3 s under concurrency | A real race: FastAPI committed the DB *after* sending the response, so a client calling `/mcp` right after `/api/eval/token` could miss the user. Now sessions commit before the response. Hidden tests do exactly this sequence. |

## Feature status

| ID | Feature | Status |
|---|---|---|
| M1 | Sign up / log in (bcrypt + JWT), profile (address, diet veg/non-veg/Jain/eggetarian, allergens, budget), per-user carts and orders | ✅ |
| M2 | Search with cuisine / veg / price / rating / **ETA = prep + distance-based travel** filters, menus, carts, lifecycle `PLACED → … → DELIVERED` via simulator, closed restaurants can't take orders | ✅ |
| M3 | MCP server: 8 required tools (+4 extras), typed input/output schemas, per-user bearer auth, verified with MCP Inspector, the official MCP client and **Claude Desktop** (via `mcp-remote`, on the live deployment); `place_order` impossible without a valid, unexpired, unused confirmation id | ✅ |
| M4 | Genie: natural-language ordering on the same MCP tools, multi-turn edits ("make it two", "swap the paneer for something less spicy"), exactly one clarifying question when vague, always previews and waits for "yes" | ✅ |
| M5 | Guardrails in code: allergens, diet, ₹2,000 re-confirmation, profile budget (server refuses to overspend without the user's OK), injected restaurant text ignored (sanitised at seed time and has no effect even if missed) | ✅ |
| M6 | Eval script over 40 intents: task success, violations, tool calls, latency, cost | ✅ |
| G1 | Streaming replies with plain-language progress steps, plus "How Genie did this" to expand the real tool calls (arguments and JSON) | ✅ |
| G2 | Preference memory: "your usual" from past orders, on the Explore "Order again" card and in Genie's context; "order my usual" | ✅ |
| G3 | Live order tracking over SSE on the tracking page and in Genie (simulated time runs 10× faster: `SIM_TIME_SCALE=0.1`) | ✅ |
| Bonus | **Voice ordering**: speech in (Web Speech API, en-IN) and speech out (read-aloud toggle) | ✅ (Chrome/Edge) |
| Bonus | **Hinglish**: "kuch meetha bhejo under 150" works; replies in Hinglish when you write in it | ✅ |
| Bonus | **Time-of-day suggestions**: Genie knows the IST time and meal slot (breakfast / lunch / snacks / dinner / late night); Explore's greeting and suggested requests change with it | ✅ |
| Bonus | Weather-based suggestions | ❌ not built |
| Bonus | Group orders via a shared link | ❌ not built |
| – | Consumer web app: Genie landing page, Explore, menus with photos, typo-tolerant search, checkout, tracking, mobile layout | ✅ |
| – | Abuse and cost protection: per-user Genie rate limit, per-IP account creation limit, daily LLM spend cap | ✅ |
| – | OAuth 2.1 sign-in for MCP (token is pasted for now) | ❌ next step |

## Project layout

```
app/
  main.py            FastAPI app: /api, /api/genie, /mcp, /media, the web app
  mcp_server.py      MCP server (official Python SDK v2, Streamable HTTP, bearer auth)
  services/          catalog.py (search, ETA) · cart.py · orders.py (preview/confirm/place, lifecycle, tracking)
                     guardrails.py (diet/allergen/high-value) · sanitize.py (prompt-injection stripping)
                     menu.py (home feed, menus, categories, photos, typo-tolerant search)
  agent/             genie.py (agent loop, MCP client, UI events) · policy.py (confirm/clarify/constraints in code)
                     prompts.py · routes.py (SSE chat, live order stream)
  api/routes.py      REST endpoints incl. POST /api/eval/token
  ratelimit.py       rate limits + daily LLM spend cap
  models.py db.py auth.py seed.py config.py
  static/media/      food photos (open licence, see MEDIA_CREDITS.md)
frontend/src/        React + TypeScript (Vite)
  genie/             Genie page and message cards (steps, dish cards, bill, order, quick replies)
  pages/             Explore, Restaurant, Search, Checkout, Track, Orders, Profile, Auth
  components/ hooks/ store.tsx router.ts api.ts sse.ts styles/
evals/run.py         end-to-end evals → evals/results/
tests/               pytest (75 tests)
scripts/             mcp_smoke.py (MCP end-to-end) · genie_chat.py (terminal chat) · fetch_images.py (photos + credits)
docs/                screenshots · API_V2.md (web app API contract)
```

## AI usage log

AI tools were allowed, and I used them heavily. Here is exactly how:

| Tool | Used for |
|---|---|
| **Claude Code (Claude Opus)** | Planning the architecture with me; writing most of the backend (services, MCP server, Genie agent, policy), tests, eval harness and docs; running the evals and debugging failures. |
| **Claude Code subagents** | Building the React frontend against an API contract I specified (SSE events, endpoints, components): first a developer-style UI, then, after I judged it too technical, a consumer redesign. I then had Genie made the landing page with browsing moved to an Explore tab. |
| **OpenAI Codex CLI** | Independent security/correctness review of the guardrail and order code. It found 12 issues; I fixed 10 (atomic cart-version claim against duplicate orders, address snapshot in previews, cancel race, signup crash with no city, comma amounts like "₹10,000", "not Jain" / "ovo-vegetarian" parsing, order-id entropy, timeline after cancel, price sorting). I skipped 2 (concurrent cart writes and first-cart creation from the *same* user at the same instant; Genie already serialises each user with a lock). |
| **Claude Haiku 5.5 (OpenRouter)** | The runtime model behind Genie and the evals. |

Issues I found while testing, and what changed because of them, are logged in [docs/FEEDBACK_LOG.md](docs/FEEDBACK_LOG.md).

Decisions I made and can defend: code-level policy instead of prompt-only safety; removing `place_order` from the model;
status as a pure function of time; sanitising injections at seed time *and* making them harmless anyway; measuring evals
from the database; treating infeasible requests as "say no honestly"; and hiding MCP from customers (Genie first,
developer settings under Profile).
