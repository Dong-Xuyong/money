import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { installDOM } from "./dom-harness.mjs";

installDOM();

const { render: overview } = await import("../views/overview.js");
const { render: weekly } = await import("../views/weekly.js");
const { render: check } = await import("../views/check.js");
const { render: categories } = await import("../views/categories.js");
const { render: months } = await import("../views/months.js");
const { render: subs } = await import("../views/subs.js");
const { el } = await import("../dom.js");
const fmt = await import("../format.js");
const { readyDate } = await import("../practice.js");

const sample = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.sample.json", import.meta.url), "utf8"));
const nulls = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.nulls.json", import.meta.url), "utf8"));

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

function mount(render, data, options = {}) {
  const root = document.createElement("section");
  const view = ctx({ hideAmounts: !!options.hide, render: (self) => render(root, data, self) });
  if (options.state) Object.assign(view.state, options.state);
  render(root, data, view);
  return { root, view };
}

function clickText(root, text) {
  const button = root.querySelectorAll("button").find((node) => node.textContent.trim() === text);
  assert.ok(button, "button " + text);
  button.click();
}

test("overview shows the latest actual month, signed percents, and the joy jar month", () => {
  const { root } = mount(overview, sample);
  const text = root.textContent;
  assert.match(text, /Aug 2026/);
  assert.match(text, /Partial/);
  assert.match(text, /−12\.5%/);
  assert.match(text, /118\.4%/);
  assert.match(text, /⚠️/);
  assert.match(text, /Joy jar · Jul 2026/);
  assert.doesNotMatch(text, /Joy jar · Aug 2026/);
  assert.match(text, /40\.4%/);
  assert.match(text, /Data through 5 Aug 2026/);
  assert.match(text, /Example payday note/);
  assert.match(text, /Salary 4 Aug 2026/);
  assert.match(text, /Example clothes is near its cap/);
  assert.equal(text.includes("zz-secret-matcher"), false);
  assert.equal(text.includes("€"), true);
});

test("hide amounts uses public percentages and drops euros", () => {
  const { root } = mount(overview, sample, { hide: true });
  const text = root.textContent;
  assert.equal(text.includes("€"), false);
  assert.equal(text.includes("24.23"), false);
  assert.equal(text.includes("48.5"), false);
  assert.equal(text.includes("−12.5%"), false);
  assert.match(text, /42%/);
  assert.match(text, /55%/);
  assert.match(text, /Jul 2026/);
  assert.match(text, /30%/);
  assert.match(text, /Example public alert only/);
  assert.equal(text.includes("Example clothes is near its cap"), false);
});

test("weekly verdict is the sentence, and partial weeks name the through date", () => {
  const { root, view } = mount(weekly, sample);
  assert.match(root.textContent, /Example sentence for a partial week\./);
  assert.match(root.textContent, /⏳ partial, data through 5 Aug 2026/);
  assert.match(root.textContent, /This week's spending is 128\.6% of the 4-week average\./);
  assert.equal(root.textContent.includes("zz-secret-matcher"), false);
  view.state.week = "2026-07-27";
  view.rerender();
  assert.match(root.textContent, /Example week stayed near the usual pace\./);
  assert.equal(root.textContent.includes("⏳ partial"), false);
});

test("hidden weekly view uses the public week, not euro totals", () => {
  const { root } = mount(weekly, sample, { hide: true });
  const text = root.textContent;
  assert.equal(text.includes("€"), false);
  assert.match(text, /64%/);
  assert.match(text, /88%/);
  assert.match(text, /This week's spending is 88% of the 4-week average\./);
  assert.equal(text.includes("128.6"), false);
  assert.match(text, /40%/);
  assert.match(text, /Example sentence for a partial week\./);
  assert.equal(text.includes("90"), false);
});

test("categories list caps and alert rules, and never show matchers", () => {
  const { root } = mount(categories, sample);
  const text = root.textContent;
  assert.match(text, /Example groceries/);
  assert.match(text, /essentials/);
  assert.match(text, /🫙 Joy jar/);
  assert.match(text, /When you get an alert/);
  assert.match(text, /No savings transfer seen within 3 days/);
  assert.match(text, /No cap/);
  assert.equal(text.includes("zz-secret-matcher"), false);
  const hidden = mount(categories, sample, { hide: true });
  assert.equal(hidden.root.textContent.includes("€"), false);
  assert.match(hidden.root.textContent, /Capped/);
});

test("missing sections render the waiting state and do not throw", () => {
  for (const render of [overview, weekly, categories]) {
    const { root } = mount(render, nulls);
    assert.match(root.textContent, /Waiting for Bellemere's data/);
  }
  const empty = mount(overview, { app: "finance", version: 1 });
  assert.match(empty.root.textContent, /Waiting for Bellemere's data/);
  assert.equal(mount(weekly, { weekly: [] }).root.textContent.includes("Waiting for Bellemere"), true);
});

test("purchase check walks the rules questions and keeps price off the waiting list", () => {
  const writes = [];
  const original = localStorage.setItem;
  localStorage.setItem = (key, value) => {
    writes.push([key, value]);
    original.call(localStorage, key, value);
  };
  const { root, view } = mount(check, sample);
  assert.match(root.textContent, /Do I need it\?/);
  assert.equal(writes.length, 0);
  clickText(root, "Yes");
  view.state.price = "80";
  view.state.uses = "4";
  view.rerender();
  assert.match(root.textContent, /€20\.00 per use/);
  clickText(root, "Yes");
  clickText(root, "Yes");
  assert.match(root.textContent, /⏳ Wait 48 hours/);
  const label = root.querySelectorAll("input").find((node) => node.getAttribute("aria-label") === "What are you waiting on?");
  assert.ok(label);
  label.value = "Example coat";
  label.dispatchEvent("input");
  clickText(root, "Add to waiting list");
  assert.equal(writes.length, 1);
  const saved = JSON.parse(writes[0][1]);
  assert.equal(saved[0].label, "Example coat");
  assert.equal(saved[0].readyOn, readyDate(new Date(), 2));
  assert.deepEqual(Object.keys(saved[0]).sort(), ["id", "label", "readyOn"]);
  assert.equal(saved[0].label.includes("80"), false);
  assert.equal(JSON.stringify(saved).includes("price"), false);
  assert.match(root.textContent, /Example coat/);
  localStorage.setItem = original;
});

test("brief questions wait seven days on an impulse", () => {
  const data = { rules: null };
  const { root } = mount(check, data);
  assert.match(root.textContent, /Is this an impulse\?/);
  clickText(root, "Yes");
  clickText(root, "No");
  clickText(root, "Yes");
  assert.match(root.textContent, /⏳ Wait 7 days/);
});

test("hidden check does not show the cost per use amount", () => {
  const { root, view } = mount(check, sample, { hide: true });
  clickText(root, "Yes");
  view.state.price = "80";
  view.state.uses = "4";
  view.rerender();
  assert.match(root.textContent, /Cost per use hidden/);
  assert.equal(root.textContent.includes("€"), false);
  assert.equal(root.textContent.includes("20.00"), false);
});

test("hidden months and subs do not print euro amounts", () => {
  const month = mount(months, sample, { hide: true });
  assert.equal(month.root.textContent.includes("€"), false);
  assert.equal(month.root.textContent.includes("382.79"), false);
  const shown = mount(months, sample);
  assert.match(shown.root.textContent, /€382\.79/);
  const hiddenSubs = mount(subs, sample, { hide: true });
  assert.equal(hiddenSubs.root.textContent.includes("€"), false);
});

test("overview render is idempotent", () => {
  const { root, view } = mount(overview, sample);
  const first = root.textContent;
  view.rerender();
  assert.equal(root.textContent, first);
});
