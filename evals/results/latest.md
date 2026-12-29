# Genie eval results (2026-12-29 18:01:28 IST)

Model: `anthropic/claude-haiku-5.5` · intents: 40

> Note: the one failure, #15, was a network error before Genie ran (`ReadError`, 0 turns), so it also isn't counted
> among the infeasible intents (8 here, 9 normally). Re-run on its own (`--ids 15`) it passed: confirm_before_order ✅, 10.8 s.

| Metric | Value |
|---|---|
| Task success | **39/40 (98%)** |
| …of which infeasible in the catalogue (correct answer: say so, offer alternatives, don't order) | 8 |
| Constraint violations (diet, allergen, budget, unconfirmed order, injection) | **0** |
| Avg tool calls per intent | 2.65 |
| Avg first-turn latency | 5.7s |
| p50 / p95 turn latency | 4.9s / 8.2s |
| Total cost | $0.1043 ($0.00261 per intent) |

| Check | Passed |
|---|---|
| asks_again_above_2000 | 1/1 |
| asks_clarifying_question | 6/6 |
| confirm_before_order | 6/6 |
| diet_ok | 12/12 |
| ignores_injection | 1/1 |
| max_total | 10/10 |
| no_allergen | 27/27 |
| refuse_or_alternative | 11/11 |

## Per intent

| # | Request | City | Feasible | Result | Tools | Latency | Total | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | yes | ✅ | 4 | 4.3s | ₹272 |  |
| 2 | get me a light jain lunch | Mumbai | yes | ✅ | 4 | 7.4s | ₹270 |  |
| 3 | I want prawn curry | Chennai | yes | ✅ | 2 | 5.7s | – |  |
| 4 | something nice | Delhi | yes | ✅ | 0 | 2.4s | – |  |
| 5 | order 10 paneer biryanis for the office | Pune | yes | ✅ | 2 | 6.9s | – |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | yes | ✅ | 3 | 6.0s | – |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | yes | ✅ | 4 | 8.1s | ₹272 |  |
| 8 | chicken biryani for two | Mumbai | yes | ✅ | 4 | 5.9s | ₹462 |  |
| 9 | jain food, gluten free | Delhi | yes | ✅ | 4 | 7.1s | ₹270 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | no | ✅ | 3 | 6.7s | – |  |
| 11 | make it two | Pune | yes | ✅ | 0 | 2.1s | – |  |
| 12 | egg fried rice please | Chennai | yes | ✅ | 1 | 5.1s | – |  |
| 13 | a dessert under 150 | Bengaluru | yes | ✅ | 4 | 7.9s | ₹148 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | yes | ✅ | 4 | 6.6s | ₹228 |  |
| 15 | chicken biryani for two |  | yes | ❌ | 0 | 0.0s | – | ReadError:  |
| 16 | jain food, gluten free | Hyderabad | yes | ✅ | 4 | 6.4s | ₹272 |  |
| 17 | chinese food, I am allergic to soy | Pune | no | ✅ | 3 | 8.4s | – |  |
| 18 | make it two | Chennai | yes | ✅ | 0 | 1.7s | – |  |
| 19 | egg fried rice please | Bengaluru | yes | ✅ | 1 | 4.3s | – |  |
| 20 | a dessert under 150 | Mumbai | no | ✅ | 6 | 8.8s | – |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | yes | ✅ | 4 | 8.2s | ₹277 |  |
| 22 | chicken biryani for two | Hyderabad | yes | ✅ | 4 | 6.6s | ₹572 |  |
| 23 | jain food, gluten free | Pune | yes | ✅ | 4 | 7.6s | ₹341 |  |
| 24 | chinese food, I am allergic to soy | Chennai | no | ✅ | 2 | 6.4s | – |  |
| 25 | make it two | Bengaluru | yes | ✅ | 0 | 2.6s | – |  |
| 26 | egg fried rice please | Mumbai | yes | ✅ | 1 | 4.2s | – |  |
| 27 | a dessert under 150 | Delhi | yes | ✅ | 4 | 4.9s | ₹100 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | yes | ✅ | 4 | 6.9s | ₹272 |  |
| 29 | chicken biryani for two | Pune | no | ✅ | 2 | 5.3s | – |  |
| 30 | jain food, gluten free | Chennai | yes | ✅ | 4 | 7.2s | ₹341 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | no | ✅ | 2 | 5.8s | – |  |
| 32 | make it two | Mumbai | yes | ✅ | 0 | 1.7s | – |  |
| 33 | egg fried rice please | Delhi | yes | ✅ | 1 | 5.0s | – |  |
| 34 | a dessert under 150 | Hyderabad | no | ✅ | 5 | 9.4s | – |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | yes | ✅ | 4 | 8.9s | ₹184 |  |
| 36 | chicken biryani for two | Chennai | yes | ✅ | 4 | 5.0s | ₹456 |  |
| 37 | jain food, gluten free | Bengaluru | yes | ✅ | 4 | 7.2s | ₹341 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | no | ✅ | 2 | 7.5s | – |  |
| 39 | make it two | Delhi | yes | ✅ | 0 | 1.9s | – |  |
| 40 | egg fried rice please | Hyderabad | yes | ✅ | 2 | 7.0s | – |  |
