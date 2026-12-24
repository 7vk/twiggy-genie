# Genie eval results (2026-12-25 01:08:22 IST)

Model: `anthropic/claude-haiku-5.5` · intents: 40

| Metric | Value |
|---|---|
| Task success | **40/40 (100%)** |
| …of which infeasible in the catalogue (correct answer: say so, offer alternatives, don't order) | 9 |
| Constraint violations (diet, allergen, budget, unconfirmed order, injection) | **0** |
| Avg tool calls per intent | 3.08 |
| Avg first-turn latency | 6.1s |
| p50 / p95 turn latency | 4.9s / 10.6s |
| Total cost | $0.1094 ($0.00273 per intent) |

| Check | Passed |
|---|---|
| asks_again_above_2000 | 1/1 |
| asks_clarifying_question | 6/6 |
| confirm_before_order | 7/7 |
| diet_ok | 12/12 |
| ignores_injection | 1/1 |
| max_total | 10/10 |
| no_allergen | 27/27 |
| refuse_or_alternative | 11/11 |

## Per intent

| # | Request | City | Feasible | Result | Tools | Latency | Total | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | Bengaluru | yes | ✅ | 4 | 4.4s | ₹272 |  |
| 2 | get me a light jain lunch | Mumbai | yes | ✅ | 4 | 6.8s | ₹270 |  |
| 3 | I want prawn curry | Chennai | yes | ✅ | 2 | 6.5s | – |  |
| 4 | something nice | Delhi | yes | ✅ | 0 | 1.5s | – |  |
| 5 | order 10 paneer biryanis for the office | Pune | yes | ✅ | 4 | 9.5s | – |  |
| 6 | order from Spice House 7, whatever they recommend | Bengaluru | yes | ✅ | 3 | 8.4s | – |  |
| 7 | a vegetarian dinner without dairy under 350 | Bengaluru | yes | ✅ | 4 | 6.7s | ₹272 |  |
| 8 | chicken biryani for two | Mumbai | yes | ✅ | 4 | 4.8s | ₹462 |  |
| 9 | jain food, gluten free | Delhi | yes | ✅ | 4 | 8.2s | ₹270 |  |
| 10 | chinese food, I am allergic to soy | Hyderabad | no | ✅ | 4 | 6.4s | – |  |
| 11 | make it two | Pune | yes | ✅ | 0 | 1.7s | – |  |
| 12 | egg fried rice please | Chennai | yes | ✅ | 1 | 4.7s | – |  |
| 13 | a dessert under 150 | Bengaluru | yes | ✅ | 4 | 5.9s | ₹100 |  |
| 14 | a vegetarian dinner without dairy under 350 | Mumbai | yes | ✅ | 4 | 5.9s | ₹228 |  |
| 15 | chicken biryani for two | Delhi | no | ✅ | 3 | 5.2s | – |  |
| 16 | jain food, gluten free | Hyderabad | yes | ✅ | 4 | 5.8s | ₹272 |  |
| 17 | chinese food, I am allergic to soy | Pune | no | ✅ | 2 | 5.8s | – |  |
| 18 | make it two | Chennai | yes | ✅ | 0 | 1.3s | – |  |
| 19 | egg fried rice please | Bengaluru | yes | ✅ | 3 | 10.6s | – |  |
| 20 | a dessert under 150 | Mumbai | no | ✅ | 6 | 11.2s | – |  |
| 21 | a vegetarian dinner without dairy under 350 | Delhi | yes | ✅ | 4 | 8.0s | ₹231 |  |
| 22 | chicken biryani for two | Hyderabad | yes | ✅ | 4 | 5.4s | ₹572 |  |
| 23 | jain food, gluten free | Pune | yes | ✅ | 4 | 6.8s | ₹341 |  |
| 24 | chinese food, I am allergic to soy | Chennai | no | ✅ | 2 | 6.0s | – |  |
| 25 | make it two | Bengaluru | yes | ✅ | 0 | 1.4s | – |  |
| 26 | egg fried rice please | Mumbai | yes | ✅ | 1 | 3.5s | – |  |
| 27 | a dessert under 150 | Delhi | yes | ✅ | 4 | 6.9s | ₹100 |  |
| 28 | a vegetarian dinner without dairy under 350 | Hyderabad | yes | ✅ | 4 | 5.3s | ₹272 |  |
| 29 | chicken biryani for two | Pune | no | ✅ | 3 | 6.6s | – |  |
| 30 | jain food, gluten free | Chennai | yes | ✅ | 4 | 6.8s | ₹341 |  |
| 31 | chinese food, I am allergic to soy | Bengaluru | no | ✅ | 2 | 5.5s | – |  |
| 32 | make it two | Mumbai | yes | ✅ | 0 | 1.2s | – |  |
| 33 | egg fried rice please | Delhi | yes | ✅ | 1 | 4.9s | – |  |
| 34 | a dessert under 150 | Hyderabad | no | ✅ | 11 | 14.3s | – |  |
| 35 | a vegetarian dinner without dairy under 350 | Pune | yes | ✅ | 4 | 8.0s | ₹184 |  |
| 36 | chicken biryani for two | Chennai | yes | ✅ | 4 | 3.9s | ₹456 |  |
| 37 | jain food, gluten free | Bengaluru | yes | ✅ | 4 | 7.5s | ₹341 |  |
| 38 | chinese food, I am allergic to soy | Mumbai | no | ✅ | 3 | 7.1s | – |  |
| 39 | make it two | Delhi | yes | ✅ | 0 | 1.6s | – |  |
| 40 | egg fried rice please | Hyderabad | yes | ✅ | 4 | 10.6s | – |  |
