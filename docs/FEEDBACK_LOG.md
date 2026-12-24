# Feedback log

A brief record of the issues I found while testing Twiggy, and what changed because of them.
Newest first. "Status" is ✅ done, ⏳ open.

| # | Date | What I found or asked for | What changed | Commit | Status |
|---|---|---|---|---|---|
| 6 | 24 Dec | A starter prompt, "Comfort food, it's raining", hints at weather awareness the app doesn't have. | Noted. Either build weather suggestions or reword the prompt. | – | ⏳ |
| 5 | 24 Dec | Genie's reply stopped mid-sentence ("…clear the Pav Bh"). | Root cause: the model provider ended the stream early after a successful start, so no error was raised, and Genie never checked how a reply ended. Genie now checks `finish_reason`, logs it, asks the model once to continue, and otherwise says the reply was cut off. | `ea8c4bd` | ✅ |
| 4 | 24 Dec | Docs were out of date after the redesign. | README: web app page table, honest feature status (Claude Desktop not yet tested, weather not built), layout, 62 tests, fresh 40-intent eval. ARCHITECTURE: web app + Genie event table, rate limiter, new trade-offs. | `fc16f2a` | ✅ |
| 3 | 24 Dec | Genie is the main feature, so it should be the first thing you see after login, with browsing as a separate option. | Genie is now the landing page (`#/`); the restaurant feed moved to an **Explore** tab. "Ask Genie" buttons anywhere jump to the Genie page with the message sent. | `10f5ecf` | ✅ |
| 2 | 22 Dec | "Has every single thing been done?" | Audit against the brief. Gaps found: not deployed, all commits on one day, Claude Desktop untested, docs stale, group orders and weather not built. The README now states these honestly. | `fc16f2a` | ⏳ deploy, Claude Desktop test, daily commits |
| 1 | 22 Dec | The frontend looked basic and "AI-made", and showed MCP details that customers don't care about. Make it feel like Swiggy/Zomato, from a user's point of view. | Rebuilt as a consumer app: home feed, menus with photos, typo-tolerant search, checkout, live tracking, Genie with friendly progress steps, dish cards and quick replies. MCP and access keys only under Profile → Connected apps. New consumer endpoints, plus rate limits and a daily AI spend cap. | `1dea28c` `179793e` `ccdf4bc` | ✅ |
