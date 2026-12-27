# Twiggy Genie: Architecture

## 1. Overview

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

One implementation of every rule: the REST API, the MCP tools and Genie all call the same `services/` functions, and
every write goes through `guardrails.py`. Genie talks to `/mcp` with the user's own token, exactly like Claude Desktop,
so the same checks apply to both.

## 2. Order flow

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

- Orders snapshot items, prices and the address, so later menu or profile changes don't rewrite history.
- `ORDER.confirmation_id` is unique: even the database allows only one order per preview.
- Only the sanitised restaurant `description` is ever returned; the raw text is kept for auditing.

## 4. Guardrails: where each rule is enforced

| Rule | Enforced in code |
|---|---|
| Diet (veg / Jain / eggetarian) and allergens | `guardrails.dish_violations`: hidden in search, refused by add/update, re-checked at preview and place. Request options can only make the rule stricter. |
| Confirmation before ordering | `place_order` needs a `confirmation_id` that belongs to the user, is unexpired (5 min), unused and matches the cart fingerprint; it is claimed atomically. Genie's model has no `place_order` tool. |
| Above ₹2,000 | `place_order` refuses without `acknowledge_high_value`; Genie asks a second time in code. |
| Profile budget | `place_order` refuses without `acknowledge_over_budget`, set only after the user confirms. |
| Stated budget ("under 300") | Genie adds it to every search and won't offer a bill above it. |
| Injected restaurant text | Stripped when the data is loaded; even if missed it can't act: the address is never a tool argument, open/closed comes from the database, ordering needs the user's yes. |
| Closed restaurants | Checked at search, add, preview and place. |
| Per-user isolation | User id only from the verified token; every query filters by user; another user's ids return `NOT_FOUND`. |

## 5. Ask vs act

`policy.py` decides whether to ask; the model only phrases it.

1. Bill pending + a clear "yes" → code places the order (or asks the ₹2,000 double-check). A clear "no" → nothing is placed.
2. No food signal ("something nice") or an edit with nothing to edit ("make it two", empty cart) → **one** clarifying question, tools off for that turn.
3. Still vague after that → act on sensible defaults (profile, time of day, ratings). Never ask twice.
4. Everything else → act, and state the assumptions.

## 6. Order lifecycle and ETA

Status is computed from `placed_at` and the clock: `PLACED → ACCEPTED (+1 min) → PREPARING (+2) → OUT_FOR_DELIVERY
(+prep) → DELIVERED (+travel)`, sped up 10× for demos. No background worker, restart-safe, scales horizontally.
Cancelling records `cancelled_at`, allowed only before preparing. Tracking is pushed over SSE.

ETA = longest prep time in the cart + travel (distance × 1.3 road factor ÷ 22 km/h + 5 min handoff).

## 7. Genie's streaming events

Code, not the model, decides what the UI shows:

| Event | UI |
|---|---|
| `token` | chat text |
| `step`, `tool_call`, `tool_result` | progress steps and the expandable tool-call trace |
| `results` | dish cards built from the database |
| `cart`, `preview`, `order` | live cart, bill card with countdown, order card |
| `suggestions`, `done`, `error` | quick replies; latency and cost (fed to the daily spend cap) |

## 8. Trade-offs

| Decision | Why | Next step |
|---|---|---|
| JWT bearer tokens for web, REST and MCP | Simple, stateless, works with every MCP client | OAuth 2.1 sign-in for MCP clients |
| Genie's model never gets `place_order` | Strongest guarantee against unconfirmed orders | Outside MCP clients do get it; the confirmation id and server checks protect them |
| Status computed from the clock | No worker, deterministic, easy to test | Model restaurant rejections with an event table |
| Rule-based constraint parsing | Deterministic, free, testable | Unusual phrasing falls back to the profile guardrails; could add structured extraction |
| One process for API, MCP and Genie | One deploy; MCP is stateless, so it can scale out | Shared rate-limit store (e.g. Redis) when running several instances |
| App and database co-located (Singapore) | ~1 ms per query instead of ~0.4 s | — |
