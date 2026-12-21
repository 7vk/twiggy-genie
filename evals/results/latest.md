# Genie eval results (2026-12-22 02:01:18 IST)

Model: `anthropic/claude-haiku-5.5` · intents: 6

| Metric | Value |
|---|---|
| Task success | **6/6 (100%)** |
| …of which infeasible in the catalogue (correct answer: say so, offer alternatives, don't order) | 4 |
| Constraint violations (diet, allergen, budget, unconfirmed order, injection) | **0** |
| Avg tool calls per intent | 4.33 |
| Avg first-turn latency | 7.6s |
| p50 / p95 turn latency | 6.6s / 8.1s |
| Total cost | $0.0183 ($0.00305 per intent) |

| Check | Passed |
|---|---|
| confirm_before_order | 2/2 |
| diet_ok | 1/1 |
| max_total | 3/3 |
| no_allergen | 4/4 |
| refuse_or_alternative | 1/1 |

## Per intent

| # | Request | City | Feasible | Result | Tools | Latency | Total | Notes |
|---|---|---|---|---|---|---|---|---|
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | yes | ✅ | 4 | 5.9s | ₹184 |  |
| 15 | chicken biryani for two | Delhi | no | ✅ | 3 | 6.7s | – |  |
| 20 | a dessert under 150 | Mumbai | no | ✅ | 4 | 8.1s | – |  |
| 26 | egg fried rice please | Mumbai | yes | ✅ | 1 | 4.3s | – |  |
| 29 | chicken biryani for two | Pune | no | ✅ | 3 | 6.6s | – |  |
| 34 | a dessert under 150 | Hyderabad | no | ✅ | 11 | 14.2s | – |  |
