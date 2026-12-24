# Money

Dong's read-only **Monthly Financial Briefing**: a deterministic monthly advice and action plan, where the money went, one concrete win, one concrete change for next month, month-over-month trends, recurring costs, and savings goals.

Live: https://dong-xuyong.github.io/money/

The data is not in this repo. The page reads `finance.json` from the private repo `Dong-Xuyong/progress-sync` through the GitHub Contents API. It tries the repo root first (`finance.json`), then `progress-sync/finance.json`. It reloads on window focus and every 60 seconds, and never writes to `finance.json`. Saving or clearing the shared browser sync token (`dong-gh-sync`) is protected by an ask-first confirmation gate.

Connect: paste a fine-grained GitHub token scoped to `Dong-Xuyong/progress-sync` only, with Contents read access, on the Connect sync screen. It is stored in localStorage key `dong-gh-sync`, shared with Dong's other apps.

Demo: `?demo=1` loads `fixtures/finance.sample.json`, and `?demo=nulls` loads `fixtures/finance.nulls.json` (edge cases). Fixtures hold fake numbers only.

Layout:

- `index.html`, `app.js`, `styles.css`: canonical `dong-ui` shell (clickable **Money** title back to the apps hub, 4 primary tabs — **Briefing** (`#advice`, default), **Trends** (`#months`), **Recurring** (`#subs`), **Plan** (`#savings` with sub-tabs for Categories, Budget, Weekly, Check, Overview), Hide amounts, full screen, connect screen). Theme follows the Hub; this app has no theme toggle. All legacy hash routes remain supported.
- `advisor.js`: deterministic monthly advisor — health and savings-rate diagnosis, category movers and leaks, recurring audit, emergency runway, a 3–5 step action plan, and a local what-if savings simulator.
- `briefing.js`: pure null-safe advice extraction (`extractAdviceLines` supporting top-level keys, nested `review.lines`, and `summaryLines[]` fallback), monthly aggregation, month-over-month deltas, bucket outlier detection, and category drivers.
- `sync-gate.js`: ask-first confirmation gate for write, sync, and shared token mutations.
- `format.js`, `dom.js`, `practice.js`, `figures.js`, `waiting.js`: null-safe formatters (`null` always renders as `—`), DOM builder, and finance.json readers.
- `views/*.js`: modular view renderers (`advice`, `months`, `subs`, `savings`, `categories`, `budget`, `weekly`, `check`, `overview`), each exporting `render(root, data, ctx)`.
- `dong-ui/`: vendored shared `dong-ui` theme (`theme.css`, `theme.js`, follows the Hub's shared `dong-ui-theme` localStorage preference) and `gh-sync.js`.

Hide amounts (localStorage `money-hide-amounts`, off by default) draws a section from the top-level `public` object when that object covers it, and hides euro amounts everywhere else. The purchase waiting list (localStorage `money-waiting-list`) stores a label and a ready date on this device only.

To run locally: `python3 -m http.server 8000`, then open `http://localhost:8000/?demo=1`. Tests: `node --test tests/*.test.mjs`.
