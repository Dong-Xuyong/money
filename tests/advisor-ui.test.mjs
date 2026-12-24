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

function clickLabel(root, label) {
  const button = [...root.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === label);
  assert.ok(button, "button " + label);
  button.click();
}

test("advice view puts Monthly Advice & Action Plan above the Bellemere briefing", () => {
  const { root } = mount(sample);
  const text = root.textContent;
  const adviceAt = text.indexOf("Monthly Advice & Action Plan");
  const briefingAt = text.indexOf("Where the money went");
  assert.ok(adviceAt >= 0);
  assert.ok(briefingAt > adviceAt);
  assert.match(text, /Next-month action plan/);
  assert.match(text, /Category movers & leaks/);
  assert.match(text, /Recurring & subscription audit/);
  assert.match(text, /Emergency buffer & runway/);
  assert.match(text, /What-if monthly savings/);
  assert.match(text, /August so far went to groceries/);
  assert.match(text, /Partial/);
});

test("July check-in shows savings-rate gap, surplus, and concrete euro actions", () => {
  const { root } = mount(sample);
  const july = [...root.querySelectorAll("button.chip")].find((node) => node.textContent.trim() === "Jul 2026");
  july.click();
  const text = root.textContent;
  assert.match(text, /Jul 2026 closed with a \+€396\.91 surplus/);
  assert.match(text, /Savings rate 11%/);
  assert.match(text, /Lift the savings rate/);
  assert.match(text, /Review flagged subscriptions/);
  assert.match(text, /Build the emergency buffer/);
  assert.match(text, /€754\.63\/mo/);
});

test("what-if trim chips update the 6-month and 12-month projection", () => {
  const { root, view } = mount(sample);
  assert.match(root.textContent, /Example clothes/);
  const trim = [...root.querySelectorAll("button.trim-chip")].find((node) => node.getAttribute("aria-label") === "Trim 50% of Example clothes");
  assert.ok(trim, "clothes 50% trim chip");
  trim.click();
  assert.equal(view.state.whatIfTrim.clothes, 50);
  assert.match(root.textContent, /€35\.00/);
  const raise = [...root.querySelectorAll("button")].find((node) => node.getAttribute("aria-label") === "Raise savings target");
  assert.ok(raise, "raise savings target");
  const before = view.state.whatIfTarget;
  raise.click();
  assert.equal(view.state.whatIfTarget, before + 1);
});

test("null fixture still renders advisor cards without fabricating review euros", () => {
  const { root } = mount(nulls);
  const text = root.textContent;
  assert.match(text, /Monthly Advice & Action Plan/);
  assert.match(text, /Bellemere's monthly review will appear here/);
  assert.match(text, /Emergency buffer & runway/);
  assert.equal(text.includes("€0.00") && text.includes("Emergency fund"), false);
});

test("hide amounts keeps advisor euros off the check-in", () => {
  const { root } = mount(sample, { hide: true });
  const text = root.textContent;
  assert.match(text, /Monthly Advice & Action Plan/);
  assert.equal(text.includes("€"), false);
  assert.equal(text.includes("396.91"), false);
  assert.equal(text.includes("754.63"), false);
  assert.equal(text.includes("70"), false);
  assert.match(text, /Amounts are hidden|Hidden|hidden/);
});

test("advisor render is idempotent and does not mutate sample data", () => {
  const snapshot = JSON.stringify(sample);
  const { root, view } = mount(sample);
  const first = root.textContent;
  view.rerender();
  assert.equal(root.textContent, first);
  assert.equal(JSON.stringify(sample), snapshot);
});
