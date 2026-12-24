import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDOM } from "./dom-harness.mjs";

installDOM();

const {
  extractAdviceLines,
  extractWentAmount,
  monthCategoryDrivers,
  monthDelta,
  monthSnapshot,
  monthSplit,
  reviewItems,
  trendSummary,
} = await import("../briefing.js");
const { render: renderAdvice, extractAdviceLines: reexportedExtract } = await import("../views/advice.js");
const { render: renderMonths } = await import("../views/months.js");
const { render: renderSubs } = await import("../views/subs.js");
const { el } = await import("../dom.js");
const fmt = await import("../format.js");

const sample = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.sample.json", import.meta.url), "utf8"));
const nulls = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.nulls.json", import.meta.url), "utf8"));

function makeCtx(extra = {}) {
  return {
    fmt,
    el,
    currency: "EUR",
    money: (v, opts) => fmt.money(v, { currency: "EUR", ...opts }),
    signedMoney: (v, opts) => fmt.signedMoney(v, { currency: "EUR", ...opts }),
    demo: true,
    hideAmounts: false,
    state: {},
    rerender() {
      extra.render?.(this);
    },
    ...extra,
  };
}

function mount(renderFn, data, options = {}) {
  const root = document.createElement("section");
  const ctx = makeCtx({ hideAmounts: !!options.hide, render: (self) => renderFn(root, data, self) });
  if (options.state) Object.assign(ctx.state, options.state);
  renderFn(root, data, ctx);
  return { root, ctx };
}

test("extractAdviceLines handles nested review.lines.{whereMoneyWent, whereItWent, oneChange, oneWin}", () => {
  assert.equal(reexportedExtract, extractAdviceLines);

  assert.deepEqual(
    extractAdviceLines({
      lines: {
        whereMoneyWent: "Groceries and rent.",
        oneChange: "Transfer on payday morning.",
        oneWin: "Joy jar stayed at 40%.",
      },
    }),
    {
      went: "Groceries and rent.",
      change: "Transfer on payday morning.",
      win: "Joy jar stayed at 40%.",
    }
  );

  assert.deepEqual(
    extractAdviceLines({
      lines: {
        whereItWent: "Transit and one clothes purchase.",
        oneChange: "Pause clothes next month.",
        oneWin: "No impulse purchases.",
      },
    }),
    {
      went: "Transit and one clothes purchase.",
      change: "Pause clothes next month.",
      win: "No impulse purchases.",
    }
  );

  // whereMoneyWent takes priority over whereItWent inside review.lines
  assert.deepEqual(
    extractAdviceLines({
      lines: {
        whereMoneyWent: "Canonical nested went.",
        whereItWent: "Fallback nested went.",
        oneChange: "Nested change.",
        oneWin: "Nested win.",
      },
    }),
    {
      went: "Canonical nested went.",
      change: "Nested change.",
      win: "Nested win.",
    }
  );
});

test("extractAdviceLines falls back to summaryLines[] and preserves priority order", () => {
  assert.deepEqual(
    extractAdviceLines({
      summaryLines: ["  First line went  ", "Second line change", "Third line win"],
    }),
    {
      went: "First line went",
      change: "Second line change",
      win: "Third line win",
    }
  );

  // Partial nested lines + summaryLines fill only missing slots
  assert.deepEqual(
    extractAdviceLines({
      lines: { whereItWent: "Nested went.", oneWin: "Nested win." },
      summaryLines: ["Ignored went", "Filled change from summary", "Ignored win"],
    }),
    {
      went: "Nested went.",
      change: "Filled change from summary",
      win: "Nested win.",
    }
  );

  // Top-level beats nested review.lines, which beats summaryLines
  assert.deepEqual(
    extractAdviceLines({
      whereMoneyWent: "Top went",
      oneChange: "  ",
      lines: { whereMoneyWent: "Nested went", oneChange: "Nested change" },
      summaryLines: ["Summary went", "Summary change", "Summary win"],
    }),
    {
      went: "Top went",
      change: "Nested change",
      win: "Summary win",
    }
  );

  // Non-object / empty inputs return empty strings without throwing
  for (const bad of [null, undefined, [], {}, { lines: null, summaryLines: [null, "  ", 42] }]) {
    assert.deepEqual(extractAdviceLines(bad), { went: "", change: "", win: "" });
  }

  assert.equal(extractWentAmount({ lines: { spending: 123.45 } }), 123.45);
  assert.equal(extractWentAmount({ spending: 0 }), 0);
  assert.equal(extractWentAmount({ spending: null }), null);
});

test("monthDelta computes null-safe diffs and percentages without inventing zeros", () => {
  const up = monthDelta(200, 100, "2026-06");
  assert.equal(up.diff, 100);
  assert.equal(up.pct, 100);
  assert.equal(up.prevMonth, "2026-06");

  const down = monthDelta(90, 200, "2026-07");
  assert.equal(down.diff, -110);
  assert.ok(Math.abs(down.pct - -55) < 1e-9);

  const fromZero = monthDelta(50, 0, "2026-05");
  assert.equal(fromZero.diff, 50);
  assert.equal(fromZero.pct, null);

  assert.equal(monthDelta(null, 100), null);
  assert.equal(monthDelta(100, null), null);
  assert.equal(monthDelta(undefined, undefined), null);
});

test("trendSummary computes averages over complete months and MoM deltas accurately", () => {
  const summary = trendSummary(sample);
  assert.deepEqual(
    summary.months.map((m) => m.month),
    ["2026-04", "2026-05", "2026-06", "2026-07"]
  );
  assert.equal(summary.basedOnComplete, true);
  assert.equal(summary.sampleCount, 3); // May, Jun, Jul (Apr is partial)
  assert.ok(Math.abs(summary.avgOut - (6.88 + 27.77 + 203.41) / 3) < 1e-6);
  assert.ok(Math.abs(summary.avgNet - (403.62 + 489.56 + 396.91) / 3) < 1e-6);
  assert.equal(summary.highestOut.month, "2026-04");
  assert.equal(summary.lowestOut.month, "2026-05");

  const julDelta = summary.deltasByMonth.get("2026-07");
  assert.equal(julDelta.prevMonth, "2026-06");
  assert.ok(Math.abs(julDelta.out.diff - (203.41 - 27.77)) < 1e-6);
  assert.ok(Math.abs(julDelta.net.diff - (396.91 - 489.56)) < 1e-6);

  const aprDelta = summary.deltasByMonth.get("2026-04");
  assert.equal(aprDelta.out, null);

  // Null fixture never fabricates zeros
  const nullSummary = trendSummary(nulls);
  assert.equal(nullSummary.avgIn, null);
  assert.equal(nullSummary.avgNet, null);
  assert.equal(nullSummary.avgOut, 12.5);
});

test("monthSplit flags negative and over-target outlier buckets and respects hideAmounts", () => {
  const aug = monthSplit(sample, "2026-08", false);
  assert.equal(aug.partial, true);
  assert.equal(aug.outliers.length, 2);
  assert.equal(aug.outliers[0].id, "stability"); // negative first
  assert.equal(aug.outliers[0].actual, -12.5);
  assert.equal(aug.outliers[1].id, "essentials"); // over target
  assert.equal(aug.outliers[1].actual, 118.4);

  const jul = monthSplit(sample, "2026-07", false);
  assert.equal(jul.outliers.length, 0);

  const hiddenJul = monthSplit(sample, "2026-07", true);
  assert.equal(hiddenJul.fromPublic, true);
  assert.equal(hiddenJul.rows.find((r) => r.id === "growth").actual, 30);
});

test("monthCategoryDrivers aggregates overlapping weekly categories and detects over-cap spending", () => {
  const aug = monthCategoryDrivers(sample, "2026-08", false);
  assert.equal(aug.weekCount, 2); // 2026-07-27..2026-08-02 overlaps Aug + 2026-08-03..2026-08-09
  const clothes = aug.items.find((i) => i.id === "clothes");
  assert.equal(clothes.amount, 70);
  assert.equal(clothes.overCap, true); // cap is 30
  const groceries = aug.items.find((i) => i.id === "groceries");
  assert.equal(groceries.amount, 50); // 30 + 20
  assert.equal(groceries.overCap, false); // cap is 80

  const hiddenAug = monthCategoryDrivers(sample, "2026-08", true);
  assert.equal(hiddenAug.fromPublic, true);
  assert.equal(hiddenAug.totalTracked, null);
  assert.equal(hiddenAug.items[0].id, "clothes");
  assert.equal(hiddenAug.items[0].amount, null);
  assert.equal(hiddenAug.items[0].sharePct, 40);
});

test("monthSnapshot unites review lines, MoM deltas, savings rate change, joy jar, and payday status", () => {
  const items = reviewItems(sample);
  const julItem = items.find((i) => i.month === "2026-07");
  const snap = monthSnapshot(sample, julItem, items, false);
  assert.equal(snap.spent, 203.41);
  assert.ok(Math.abs(snap.spentDelta.diff - (203.41 - 27.77)) < 1e-6);
  assert.equal(snap.savingsRate, 11);
  assert.equal(snap.savingsRateDelta.diff, 2); // 11 vs Jun's 9
  assert.equal(snap.joy.status, "under");
  assert.equal(snap.joy.pct, 40.4);
  assert.equal(snap.payday.mark.label, "Transferred");
});

test("advice view month switching works via chips and prev/next stepper buttons", () => {
  const { root, ctx } = mount(renderAdvice, sample);
  const steppers = () => root.querySelectorAll("button.stepper-btn");

  // Starts on newest (Aug 2026): newer button disabled, older button enabled
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Aug 2026");
  assert.equal(steppers()[0].getAttribute("disabled"), "");
  assert.equal(steppers()[1].getAttribute("disabled"), null);
  assert.match(root.textContent, /Outlier:/);
  assert.match(root.textContent, /Over cap/);

  // Step to older month (Jul 2026)
  steppers()[1].click();
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jul 2026");
  assert.match(root.textContent, /July went mostly to groceries/);
  assert.match(root.textContent, /\+2 pts vs Jun/);
  assert.equal(steppers()[0].getAttribute("disabled"), null);
  assert.equal(steppers()[1].getAttribute("disabled"), null);

  // Step to oldest month (Jun 2026): older button becomes disabled
  steppers()[1].click();
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jun 2026");
  assert.equal(steppers()[1].getAttribute("disabled"), "");

  // Step back to newer month (Jul 2026) and verify persistence across rerender
  steppers()[0].click();
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jul 2026");
  ctx.rerender();
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jul 2026");
});

test("months view switches months via chips and bar columns and renders MoM deltas", () => {
  const { root, ctx } = mount(renderMonths, sample);
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jul 2026");
  assert.match(root.textContent, /Avg monthly out/);
  assert.match(root.textContent, /\+€175\.64 vs Jun/);

  const aprBar = root.querySelectorAll("button.bar-col")[0];
  aprBar.click();
  assert.equal(ctx.state.month, "2026-04");
  assert.equal(root.querySelector("button.chip[aria-pressed='true']").textContent.trim(), "Apr 2026");
  assert.match(root.textContent, /Partial/);
});

test("subs view shows annualised cost, review savings opportunity, and fixed recurring bills", () => {
  const { root } = mount(renderSubs, sample);
  const text = root.textContent;
  assert.match(text, /€863\.17/);
  assert.match(text, /Review opportunity:/);
  assert.match(text, /Fixed recurring bills/);
  assert.match(text, /€416\.35/);

  const hidden = mount(renderSubs, sample, { hide: true });
  assert.equal(hidden.root.textContent.includes("€"), false);
  assert.equal(hidden.root.textContent.includes("416.35"), false);
});
