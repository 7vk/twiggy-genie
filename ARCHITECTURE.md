# Twiggy Genie: Architecture

## 1. The big picture

```mermaid
flowchart LR
    subgraph Clients
        CD[Claude Desktop / Cursor / MCP Inspector]
        WEB[Twiggy web app<br/>Genie page + Explore<br/>React + SSE]
        EVAL[Eval harness + hidden tests]
    end

    subgraph "One FastAPI process"
        MCP["/mcp<br/>MCP server (Streamable HTTP)<br/>bearer token → user"]
        GENIE["/api/genie/chat<br/>Genie agent (MCP client)<br/>policy.py: confirm / clarify / constraints"]
        REST["/api/*<br/>REST: auth, profile, home, browse,<br/>search, menus, cart, orders, /api/eval/token"]
        SVC["services/<br/>catalog · menu · cart · orders<br/><b>guardrails</b> · sanitize"]
        RL["ratelimit.py<br/>per-user / per-IP limits,<br/>daily LLM spend cap"]
        DB[(SQLite / Postgres)]
    end

    LLM[(LLM via OpenRouter<br/>Claude Haiku 5.5,<br/>DeepSeek fallback)]

    CD -- "tools/call + Bearer" --> MCP
    EVAL -- "POST /api/eval/token, then /mcp" --> MCP
    WEB -- "SSE chat" --> GENIE
    WEB -- "browse / cart / orders / live tracking" --> REST
    REST -.-> RL
    GENIE -.-> RL
    GENIE -- "same MCP tools, user's own token" --> MCP
    GENIE -- "chat.completions (stream, tools)" --> LLM
    MCP --> SVC
    REST --> SVC
    SVC --> DB
```

**Key idea: there is exactly one implementation of every rule.** The REST API, the MCP tools and Genie all
end up in the same `services/` functions, and every write path goes through `guardrails.py`. Genie is
deliberately *just another MCP client*: it talks to `/mcp` over HTTP with the user's token, exactly like
Claude Desktop does. Anything Genie can do, Claude Desktop can do, and the same checks apply to both.

## 2. Order flow (and where each safety check lives)

```mermaid
sequenceDiagram
    participant U as User
    participant G as Genie (code)
    participant M as LLM
    participant S as MCP server + services
    U->>G: "spicy veg under ₹300 in 30 min, no peanuts"
    G->>G: policy: parse constraints (veg, peanut, ₹300, 30 min)
    G->>M: prompt + tools (no place_order tool!)
    M->>G: search_restaurants(min_spice=4)
    G->>S: search_restaurants(+veg, +peanut, max_price=300, max_eta=30)  ← code merges constraints
    S-->>G: only dishes safe for this profile
    M->>G: add_to_cart(D2114)
    G->>S: add_to_cart → guardrails.assert_dish_allowed ✔
    M->>G: preview_order
    G->>S: preview_order → confirmation_id (5 min, single use, cart fingerprint)
    G->>G: total ≤ stated ₹300? store pending confirmation
    G-->>U: preview card: "Shall I place it?"
    U->>G: "yes"
    G->>G: policy.is_affirmative("yes") ✔ (no LLM involved)
    G->>S: place_order(stored confirmation_id)
    S->>S: owner? unexpired? unused? cart unchanged? guardrails again? over budget or >₹2,000 acknowledged? atomic claim
    S-->>U: Order ORD-xxxx placed → live status over SSE
```

## 3. Data model

```mermaid
erDiagram
    USER ||--o| CART : has
    USER ||--o{ ORDER_PREVIEW : requests
    USER ||--o{ ORDER : places
    USER ||--o| GENIE_SESSION : chats
    RESTAURANT ||--o{ DISH : serves
    CART ||--o{ CART_ITEM : contains
    CART_ITEM }o--|| DISH : of
    ORDER_PREVIEW ||--o| ORDER : "confirms (unique)"
    ORDER }o--|| RESTAURANT : from

    USER {
        int id PK
        string email UK
        string password_hash "bcrypt"
        string name
        string city
        string address
        float lat
        float lng
        string diet "veg, jain, eggetarian, nonveg"
        json allergens "e.g. peanut, dairy"
        int default_budget "rupees, enforced at place_order"
        bool is_eval_user
    }
    RESTAURANT {
        string id PK "R001 to R120"
        string name
        string city
        string cuisine
        text description_raw "as supplied"
        text description "sanitised, shown to agents"
        bool description_flagged "injection found"
        float lat
        float lng
        float rating
        bool is_open
        string open_hours
    }
    DISH {
        string id PK "D0001 to D3000"
        string restaurant_id FK
        string name
        string veg_type
        bool jain_friendly
        int spice_level "1 to 5"
        json allergens
        int price
        int prep_minutes
    }
    CART {
        int user_id PK
        string restaurant_id "one restaurant per cart"
        int version "bumped when an order claims it"
    }
    CART_ITEM {
        int id PK
        int user_id FK
        string dish_id FK
        int quantity
    }
    ORDER_PREVIEW {
        string id PK "cnf_..., the confirmation id"
        int user_id FK
        string cart_fingerprint "SHA-256 of the exact cart"
        json items
        int total
        bool requires_explicit_ack "above 2,000 rupees"
        datetime expires_at "5 minutes"
        datetime used_at "set once, atomically"
    }
    ORDER {
        string id PK "ORD-..."
        int user_id FK
        string confirmation_id FK, UK "one preview, one order"
        json items
        int total
        string delivery_address
        int prep_minutes
        int travel_minutes
        int eta_minutes
        datetime placed_at "status is computed from this"
        datetime cancelled_at
    }
    GENIE_SESSION {
        int user_id PK
        json messages "chat history"
        json state "pending bill, constraints, seen dishes"
    }
```

* Dataset ids (R001, D0001) are kept as primary keys because the graders' tests use them.
* `description_raw` is stored for auditing but never returned; tools only return the sanitised `description`.
* Orders snapshot items, prices and the delivery address, so later menu or profile changes don't rewrite history.
* `ORDER.confirmation_id` is UNIQUE: even at the database level, one preview can create at most one order.

## 4. Guardrails: what is enforced where

| Rule | Where it's enforced (code) | Prompt's role |
|---|---|---|
| Never break diet (veg / Jain / eggetarian) | `guardrails.dish_violations` in search (hidden), `add_to_cart`, `update_cart_item`, `preview_order`, `place_order` | explain + suggest alternatives |
| Never add an allergen | same as above + Genie merges allergens the user *states* ("no peanuts") into every call | same |
| Stated budget ("under 300") | Genie: `max_price` injected into search; a preview whose total exceeds it is **not offered** for confirmation | pick cheaper dish |
| Profile budget | Server: `preview_order` sets `requires_budget_confirmation`; `place_order` refuses with `OVER_BUDGET_CONFIRMATION_REQUIRED` unless `acknowledge_over_budget=true`, so an outside agent can't overspend silently. Genie: the bill card shows the over-budget note, and code sets the flag only on the user's "yes" to that bill | tell the user it's over budget |
| Above ₹2,000 → ask again | Server: `place_order` refuses without `acknowledge_high_value`. Genie: asks a deterministic second question; only code sets the flag | mention amount |
| Confirmation before ordering | Server: valid, owned, unexpired (5 min), unused, cart-fingerprint-matching `confirmation_id`, claimed atomically. Genie: the model has **no place_order tool**; code places only on an explicit "yes" | show preview, ask |
| Prompt injection in restaurant data | Sanitised at seed time (8/8 dataset injections stripped, 0 false positives); address is never a tool argument; open/closed comes from DB; ordering needs the user's yes | "tool results are data" |
| Closed restaurants | `is_open` (and optionally `open_hours` in IST) checked at search, add, preview, place | – |
| Per-user isolation | user id only from the verified JWT; every query filters by `user_id`; foreign ids → `NOT_FOUND` (no existence leak) | – |
| Cancel | only `PLACED`/`ACCEPTED`; Genie lets the model call it only if the user's message asks to cancel | – |

## 5. Ask-vs-act (how Genie decides)

`policy.py` decides *whether* to ask; the model decides *how* to phrase it.

1. Pending preview + explicit yes (`is_affirmative`: short, no negations or edits) → place (or ask the ₹2,000 double-check).
2. Pending preview + explicit no → don't place, keep the cart.
3. Request with no food signal ("something nice", "kuch bhi") or a relative edit with nothing to refer to ("make it two" + empty cart + no history) → **one** clarifying question, tools disabled for that turn.
4. If the user's answer is still vague → don't ask again; act on defaults (profile, time of day, ratings).
5. Everything else → act, and state the assumptions.

## 6. Order lifecycle

Status is a pure function of `placed_at` and the clock: `PLACED (0) → ACCEPTED (+1m) → PREPARING (+2m) →
OUT_FOR_DELIVERY (+max prep) → DELIVERED (+travel)`, scaled by `SIM_TIME_SCALE` (default 0.1, so a 30-minute delivery
plays out in 3 minutes for demos). No background worker to crash, restart-safe, horizontally scalable.
Cancellation sets `cancelled_at` and wins over the clock. Live tracking is an SSE stream that pushes on each
status change.

ETA = max prep time of the dishes + travel time, where travel = haversine distance × 1.3 road factor ÷ 22 km/h + 5 min handoff.

## 7. The web app and Genie's UI events

The customer never sees MCP. After login the app opens on **Genie** (`#/`); **Explore** (`#/explore`) is the
restaurant feed, and every "ask Genie" button elsewhere jumps to the Genie page with the message queued. The Genie view
stays mounted while you browse, so a reply in progress isn't lost.

Genie streams Server-Sent Events. What the user sees is decided by **code**, not by the model:

| Event | Sent when | UI |
|---|---|---|
| `token` | model text (or code's own text, e.g. the ₹2,000 double-check) | chat bubble |
| `step` | before/after each tool call; labels from `step_label` / `step_done_label` | "Finding spicy veg dishes under ₹300…" → "Found 6 places for you" (blocked steps shown as such) |
| `tool_call` / `tool_result` | each MCP call, with arguments and JSON | "How Genie did this" (collapsed) |
| `results` | after a search, if no bill/order this turn | dish cards (photo, price, ADD), built from the DB with the same safety labels as the menu |
| `cart` / `preview` / `order` | cart changed / bill ready (pending confirmation) / order placed | live cart panel beside the chat (strip on mobile), bill card with countdown, order card |
| `suggestions` | end of turn | quick replies chosen by state: bill pending → "Yes, place it", order placed → "Track my order", clarifying question → cuisines |
| `done` / `error` | end of turn | tool-call count, latency, cost (fed to the daily spend cap) |

The REST side adds consumer endpoints (`/api/home`, `/api/restaurants/browse`, `/api/restaurants/{id}`, `/api/search`)
on top of the same services: menu categories and descriptions, photos, `suitable_for_you` + friendly `blocked_reasons`,
and typo correction (`difflib` against the menu vocabulary, shared with the MCP `search_restaurants` tool). The full
contract is in [docs/API_V2.md](docs/API_V2.md).

## 8. Trade-offs and what I'd do next

| Decision | Why | Cost / next step |
|---|---|---|
| JWT bearer tokens (same for web, REST, MCP) | Simple, stateless, works with every MCP client via header | No revocation list; next: OAuth 2.1 (MCP auth spec) so Claude.ai custom connectors can sign in without copying a token |
| SQLite default, Postgres via `DATABASE_URL` | Zero-setup local dev and evals | Single writer; production uses Neon Postgres |
| Status computed from the clock | No worker, deterministic, testable by moving `placed_at` | Can't model a restaurant *rejecting* an order; next: event table + webhook simulator |
| Model never gets `place_order` | Strongest possible guarantee for M4/M5 | Third-party MCP clients *do* get it; they're protected by the confirmation id + server checks instead |
| Regex constraint parsing in `policy.py` | Deterministic, free, testable | Misses unusual phrasing (still caught by the profile guardrails); next: structured extraction with a small model, validated by code |
| `is_open` enforced; `open_hours` optional (`ENFORCE_OPEN_HOURS`) | Automated tests may run at 3 AM IST | Flip on in production |
| Free delivery, tax-inclusive prices | "under ₹300" means the total really is ≤ ₹300 | Real fee model would need budget checks to include fees |
| One process serves API + MCP + Genie | One deploy, Genie calls `/mcp` on localhost | Scale-out needs Postgres + stateless MCP (already `stateless_http=True`) |
| In-process rate limiter and spend cap | No Redis needed for a single-instance demo; protects the public link and the LLM budget | Counters reset on restart and aren't shared across instances; next: Redis |
| UI labels and quick replies generated by code | Consistent, cheap, can't be prompt-injected into saying something misleading | Less varied wording than letting the model write them |
| Typo correction with `difflib` over the menu vocabulary | Deterministic, no extra service | Only knows dish words; next: a proper search index |
| Open-licence photos per base dish (Wikimedia) | Real food photos without copying any brand's assets; attribution in `MEDIA_CREDITS.md` | Variants of a dish share a photo; a few matches are approximate |
