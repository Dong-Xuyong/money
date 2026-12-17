# Money

A read-only view of Dong's money: monthly in/out per account, subscriptions, the emergency fund, and budget buckets.

Live: https://dong-xuyong.github.io/money/

The data is not in this repo. The page reads `finance.json` from the private repo Dong-Xuyong/progress-sync through the GitHub Contents API. It tries the repo root first, then `progress-sync/finance.json`. It reloads on window focus and every 60 seconds, and it never writes.

Connect: paste a fine-grained GitHub token scoped to Dong-Xuyong/progress-sync only, with Contents read access, on the Connect sync screen. It is stored in localStorage key `dong-gh-sync`, shared with Dong's other apps (crew-log and others).

Demo: `?demo=1` loads `fixtures/finance.sample.json`, and `?demo=nulls` loads `fixtures/finance.nulls.json` (edge cases). Fixtures hold fake numbers only.

Layout:

- `index.html`, `app.js`: shell (title link home, tabs, Hide amounts, full screen, connect screen, routing). Default tab is `#overview`.
- `format.js`: null-safe formatters (null always renders as `—`), and `dom.js`: safe element builder
- `practice.js`: readers for the finance.json sections. Missing sections stay empty.
- `views/*.js`: one file per tab (`overview`, `advice`, `weekly`, `check`, `categories`, `months`, `subs`, `savings`, `budget`), each exporting `render(root, data, ctx)`. Advice reads `monthlyReviews[]`.
- `dong-ui/`: vendored shared theme and `gh-sync.js`

Hide amounts (localStorage `money-hide-amounts`, off by default) draws a section from the top-level `public` object when that object covers it, and hides euro amounts everywhere else. The purchase waiting list (localStorage `money-waiting-list`) stores a label and a ready date on this device only.

Weekly verdicts are shown as written. Bucket actuals are signed percentages: the bar clamps to 0–100 and the label keeps the real number, with a warning when it is over target or negative. The joy jar is labeled with `joyJar.month`, the latest complete month.

Remaining work is split in PLAN.md. To run locally: `python3 -m http.server 8000`, then open `http://localhost:8000/?demo=1`. Tests: `node --test tests/*.test.mjs`.
