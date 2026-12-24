import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDOM } from "./dom-harness.mjs";

installDOM();

const { render } = await import("../views/advice.js");
const { el } = await import("../dom.js");
const fmt = await import("../format.js");

const sample = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.sample.json", import.meta.url), "utf8"));
const nulls = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.nulls.json", import.meta.url), "utf8"));

const EMPTY = /Bellemere's monthly review will appear here once written to finance\.json/;

function ctx(extra = {}) {
  return {
    fmt,
    el,
    currency: "EUR",
    money: (value, opts) => fmt.money(value, { currency: "EUR", ...opts }),
    signedMoney: (value, opts) => fmt.signedMoney(value, { currency: "EUR", ...opts }),
    demo: true,
    hideAmounts: false,
    state: {},
    rerender() {
      extra.render?.(this);
    },
    ...extra,
  };
}

function mount(data, options = {}) {
  const root = document.createElement("section");
  const view = ctx({ hideAmounts: !!options.hide, render: (self) => render(root, data, self) });
  if (options.state) Object.assign(view.state, options.state);
  render(root, data, view);
  return { root, view };
}

function chips(root) {
  return [...root.querySelectorAll(".switcher-card button.chip")].map((node) => node.textContent.trim());
}

function clickText(root, text) {
  const button = [...root.querySelectorAll("button")].find((node) => node.textContent.trim() === text);
  assert.ok(button, "button " + text);
  button.click();
}

test("sample reviews open on the newest month and keep the three lines scannable", () => {
  const before = sample.monthlyReviews.map((review) => review.month).join(",");
  const { root } = mount(sample);
  assert.equal(before, "2026-07,2026-06,2026-08");
  assert.deepEqual(chips(root), ["Aug 2026", "Jul 2026", "Jun 2026"]);
  const text = root.textContent;
  assert.match(text, /Where the money went/);
  assert.match(text, /August so far went to groceries and a larger clothes shop\./);
  assert.match(text, /One change/);
  assert.match(text, /Pause clothes until the joy jar has room again\./);
  assert.match(text, /One win/);
  assert.match(text, /The salary landed, and the transfer is the next step\./);
  assert.match(text, /Partial/);
  assert.match(text, /Updated 6 Aug 2026/);
  assert.match(text, /Savings rate/);
  assert.match(text, /—/);
  assert.match(text, /Spent/);
  assert.match(text, /€90\.00/);
  assert.match(text, /Partial month, still early\./);
  assert.equal(text.includes("June went to subscriptions"), false);
  assert.equal(text.includes("€0.00"), false);
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Aug 2026");
});

test("choosing an older month shows fallback field names and survives a rerender", () => {
  const { root, view } = mount(sample);
  clickText(root, "Jun 2026");
  assert.match(root.textContent, /June went to subscriptions and a larger grocery run\./);
  assert.match(root.textContent, /Name a cap for subscriptions before they renew together\./);
  assert.match(root.textContent, /Savings rate held near the target\./);
  assert.match(root.textContent, /9%/);
  assert.match(root.textContent, /€27\.77/);
  assert.match(root.textContent, /Example note only\./);
  assert.equal(root.textContent.includes("August so far"), false);
  view.rerender();
  assert.match(root.textContent, /June went to subscriptions/);
  assert.equal(root.querySelector(".switcher-card button.chip[aria-pressed='true']").textContent.trim(), "Jun 2026");
});

test("reviews sort newest first, including updatedAt-only and undated entries", () => {
  const data = {
    monthlyReviews: [
      { whereMoneyWent: "No date on this one.", oneChange: "Wait.", oneWin: "Noted." },
      { month: "2026-01", whereMoneyWent: "January went to rent.", oneChange: "Cook.", oneWin: "Rent paid." },
      { month: "2026-03", summary: "March was quieter.", change: "Skip one shop.", win: "Under the jar." },
      { updatedAt: "2026-02-15T00:00:00Z", whereItWent: "February note.", nextChange: "Cook more.", highlight: "Saved the transfer." },
      { month: "2026-13", whereMoneyWent: "Not a month." },
      null,
      "nope",
    ],
  };
  const { root } = mount(data);
  assert.deepEqual(chips(root), ["Mar 2026", "15 Feb 2026", "Jan 2026", "Review · 1", "Review · 5"]);
  assert.match(root.textContent, /March was quieter\./);
  assert.equal(root.textContent.includes("January went to rent"), false);
  clickText(root, "15 Feb 2026");
  assert.match(root.textContent, /February note\./);
  assert.match(root.textContent, /Cook more\./);
  assert.match(root.textContent, /Saved the transfer\./);
});

test("the same month keeps the newer updatedAt first and disambiguates the chips", () => {
  const data = {
    monthlyReviews: [
      { month: "2026-04", updatedAt: "2026-04-02T00:00:00Z", whereMoneyWent: "Early April." },
      { month: "2026-04", updatedAt: "2026-04-20T00:00:00Z", whereMoneyWent: "Late April." },
    ],
  };
  const { root } = mount(data);
  assert.deepEqual(chips(root), ["Apr 2026 · 20 Apr 2026", "Apr 2026 · 2 Apr 2026"]);
  assert.match(root.textContent, /Late April\./);
  assert.equal(root.textContent.includes("Early April"), false);
});

test("canonical fields win over fallbacks, and a numeric spend is money only when no sentence exists", () => {
  const priority = mount({
    monthlyReviews: [
      {
        month: "2026-10",
        whereMoneyWent: "Canonical went.",
        summary: "Fallback summary.",
        spending: 10,
        oneChange: "   ",
        change: "Fallback change.",
        action: "Should not win the change.",
        oneWin: null,
        win: "Win field.",
        highlight: "Should not win the win.",
      },
    ],
  });
  assert.match(priority.root.textContent, /Canonical went\./);
  assert.match(priority.root.textContent, /Fallback change\./);
  assert.match(priority.root.textContent, /Win field\./);
  assert.equal(priority.root.textContent.includes("Fallback summary"), false);
  assert.equal(priority.root.textContent.includes("Should not win"), false);
  assert.equal(priority.root.textContent.includes("€10.00"), false);

  const highlight = mount({
    monthlyReviews: [{ month: "2026-10", whereItWent: "It went here.", nextChange: "Next change.", oneWin: "  ", win: null, highlight: "Fallback win." }],
  });
  assert.match(highlight.root.textContent, /It went here\./);
  assert.match(highlight.root.textContent, /Next change\./);
  assert.match(highlight.root.textContent, /Fallback win\./);

  const numeric = mount({
    monthlyReviews: [{ month: "2026-11", spending: 42.5, summary: "", action: "Wait a week.", highlight: "Kept the jar under." }],
  });
  assert.match(numeric.root.textContent, /€42\.50/);
  assert.match(numeric.root.textContent, /Wait a week\./);
  assert.match(numeric.root.textContent, /Kept the jar under\./);

  const zero = mount({ monthlyReviews: [{ spending: 0, oneChange: "None.", oneWin: "Held." }] });
  assert.match(zero.root.textContent, /€0\.00/);
});

test("nested review.lines supply Bellemere's three advice lines", () => {
  const data = {
    monthlyReviews: [
      {
        month: "2026-10",
        lines: {
          whereMoneyWent: "October went to the canonical nested field.",
          oneChange: "October change.",
          oneWin: "October win.",
        },
      },
      {
        month: "2026-11",
        whereMoneyWent: "  ",
        oneChange: null,
        oneWin: "",
        lines: {
          whereItWent: "November went to rent and groceries.",
          oneChange: "Move the transfer to payday morning.",
          oneWin: "The jar stayed under its cap.",
        },
        summaryLines: ["Summary should not replace the nested lines.", "Summary change.", "Summary win."],
      },
    ],
  };
  const snapshot = JSON.stringify(data);
  const { root } = mount(data);
  assert.equal(JSON.stringify(data), snapshot);
  assert.deepEqual(chips(root), ["Nov 2026", "Oct 2026"]);
  const text = root.textContent;
  assert.match(text, /November went to rent and groceries\./);
  assert.match(text, /Move the transfer to payday morning\./);
  assert.match(text, /The jar stayed under its cap\./);
  assert.equal(text.includes("Summary should not replace"), false);
  assert.equal(text.includes("Summary change"), false);
  clickText(root, "Oct 2026");
  assert.match(root.textContent, /October went to the canonical nested field\./);
  assert.match(root.textContent, /October change\./);
  assert.match(root.textContent, /October win\./);
  assert.equal(root.textContent.includes("November went"), false);
});

test("summaryLines fills advice lines that are still missing", () => {
  const onlySummary = mount({
    monthlyReviews: [
      {
        month: "2026-11",
        summaryLines: ["November summary went to food.", "One change from the summary.", "One win from the summary."],
      },
    ],
  });
  assert.match(onlySummary.root.textContent, /November summary went to food\./);
  assert.match(onlySummary.root.textContent, /One change from the summary\./);
  assert.match(onlySummary.root.textContent, /One win from the summary\./);
  assert.equal(onlySummary.root.textContent.includes("€0.00"), false);

  const partial = mount({
    monthlyReviews: [
      {
        month: "2026-11",
        lines: { whereItWent: "Nested went stays.", oneWin: "Nested win stays." },
        summaryLines: ["Should not replace went.", "Change from the summary.", "Should not replace win."],
      },
    ],
  });
  assert.match(partial.root.textContent, /Nested went stays\./);
  assert.match(partial.root.textContent, /Change from the summary\./);
  assert.match(partial.root.textContent, /Nested win stays\./);
  assert.equal(partial.root.textContent.includes("Should not replace"), false);

  const spent = mount({
    monthlyReviews: [
      {
        month: "2026-11",
        spending: 42.5,
        summaryLines: [null, "Change beside a number.", "Win beside a number."],
      },
    ],
  });
  assert.match(spent.root.textContent, /€42\.50/);
  assert.match(spent.root.textContent, /Change beside a number\./);
  assert.match(spent.root.textContent, /Win beside a number\./);

  const sentenceBeatsNumber = mount({
    monthlyReviews: [
      {
        month: "2026-11",
        spending: 42.5,
        summaryLines: ["Sentence beats the number.", "Change.", "Win."],
      },
    ],
  });
  assert.match(sentenceBeatsNumber.root.textContent, /Sentence beats the number\./);
  assert.equal(sentenceBeatsNumber.root.textContent.includes("€42.50"), false);

  for (const summaryLines of [null, [], "nope", {}, ["  ", null, 3]]) {
    const { root } = mount({ monthlyReviews: [{ month: "2026-05", summaryLines, lines: [] }] });
    assert.equal(root.querySelector(".empty"), null);
    assert.match(root.textContent, /Where the money went/);
    assert.equal(root.textContent.includes("€"), false);
    assert.equal((root.textContent.match(/—/g) || []).length >= 3, true);
  }

  const one = mount({ monthlyReviews: [{ month: "2026-05", summaryLines: ["  only the went line  "] }] });
  assert.match(one.root.textContent, /only the went line/);
  assert.equal(one.root.textContent.includes("only the went line  "), false);
});

test("top-level advice keys still win over nested lines and summaryLines", () => {
  const { root } = mount({
    monthlyReviews: [
      {
        month: "2026-11",
        whereMoneyWent: "Canonical went.",
        whereItWent: "Top-level where it went should not win.",
        oneChange: "Canonical change.",
        change: "Top-level change fallback.",
        oneWin: "Canonical win.",
        win: "Top-level win fallback.",
        lines: {
          whereMoneyWent: "Nested went.",
          whereItWent: "Nested where it went.",
          oneChange: "Nested change.",
          oneWin: "Nested win.",
        },
        summaryLines: ["Summary went.", "Summary change.", "Summary win."],
      },
    ],
  });
  const text = root.textContent;
  assert.match(text, /Canonical went\./);
  assert.match(text, /Canonical change\./);
  assert.match(text, /Canonical win\./);
  assert.equal(text.includes("Nested went"), false);
  assert.equal(text.includes("Nested where it went"), false);
  assert.equal(text.includes("Nested change"), false);
  assert.equal(text.includes("Top-level where it went should not win"), false);
  assert.equal(text.includes("Summary went"), false);
  assert.equal(text.includes("Summary change"), false);
});

test("null fields render as unknown and never as a fabricated zero", () => {
  const { root } = mount({
    monthlyReviews: [
      {
        month: "2026-01",
        whereMoneyWent: null,
        oneChange: "",
        oneWin: "   ",
        savingsRate: null,
        totalSpent: null,
        verdict: "  ",
        notes: [null, "", "  ", "Kept the note."],
      },
    ],
  });
  const text = root.textContent;
  assert.match(text, /Where the money went/);
  assert.match(text, /One change/);
  assert.match(text, /One win/);
  assert.match(text, /Savings rate/);
  assert.match(text, /Spent/);
  assert.match(text, /Kept the note\./);
  assert.equal(text.includes("€0.00"), false);
  assert.equal(text.includes("0%"), false);
  assert.equal((text.match(/—/g) || []).length >= 4, true);
});

test("optional metadata renders when Bellemere included it", () => {
  const { root } = mount({
    monthlyReviews: [
      {
        month: "2026-09",
        updatedAt: "2026-10-02T09:00:00+01:00",
        whereMoneyWent: "September went to rent.",
        oneChange: "Transfer the same day.",
        oneWin: "Second month under the jar.",
        savingsRate: { pct: 12.5 },
        totalSpent: 842.15,
        verdict: "A steadier month.",
        notes: "Rent was paid on the 1st.",
      },
    ],
  });
  const text = root.textContent;
  assert.match(text, /Sep 2026/);
  assert.match(text, /Updated 2 Oct 2026/);
  assert.match(text, /12\.5%/);
  assert.match(text, /€842\.15/);
  assert.match(text, /A steadier month\./);
  assert.match(text, /Rent was paid on the 1st\./);
  const bare = mount({
    monthlyReviews: [{ month: "2026-09", whereMoneyWent: "Just the sentence.", oneChange: "One.", oneWin: "Win." }],
  });
  const briefing = bare.root.querySelector(".briefing-hero");
  assert.ok(briefing);
  assert.equal(briefing.textContent.includes("Spent"), false);
  assert.equal(briefing.textContent.includes("Savings rate"), false);
  assert.equal(briefing.textContent.includes("Verdict"), false);
});

test("missing, empty, and null monthlyReviews show the empty state and do not throw", () => {
  assert.equal(nulls.monthlyReviews, null);
  for (const data of [null, {}, { monthlyReviews: null }, { monthlyReviews: [] }, { monthlyReviews: "nope" }, { monthlyReviews: {} }]) {
    const { root } = mount(data);
    assert.match(root.textContent, EMPTY);
    assert.equal(root.textContent.includes("€"), false);
    assert.equal(root.querySelector(".empty") != null, true);
  }
  const withMonths = mount(nulls);
  assert.match(withMonths.root.textContent, EMPTY);
  assert.match(withMonths.root.textContent, /Monthly Advice & Action Plan/);
  assert.equal(withMonths.root.querySelector(".empty") != null, true);
  const onlyJunk = mount({ monthlyReviews: [null, 1, "x", []] });
  assert.match(onlyJunk.root.textContent, EMPTY);
});

test("hide amounts keeps spent figures off the advice card", () => {
  const { root, view } = mount(sample, { hide: true });
  assert.match(root.textContent, /August so far went to groceries/);
  assert.match(root.textContent, /Hidden/);
  assert.equal(root.textContent.includes("€"), false);
  assert.equal(root.textContent.includes("90"), false);
  clickText(root, "Jul 2026");
  assert.match(root.textContent, /July went mostly to groceries/);
  assert.match(root.textContent, /11%/);
  assert.equal(root.textContent.includes("€"), false);
  assert.equal(root.textContent.includes("203.41"), false);
  view.rerender();
  assert.equal(root.textContent.includes("203.41"), false);
});

test("advice render does not mutate the reviews and is idempotent", () => {
  const reviews = [
    { month: "2026-02", whereMoneyWent: "Feb." },
    { month: "2026-03", whereMoneyWent: "Mar." },
  ];
  const data = { monthlyReviews: reviews };
  const { root, view } = mount(data);
  assert.equal(reviews[0].month, "2026-02");
  assert.match(root.textContent, /Mar\./);
  const first = root.textContent;
  view.rerender();
  assert.equal(root.textContent, first);
  view.state.reviewKey = "missing";
  view.rerender();
  assert.match(root.textContent, /Mar\./);
});
