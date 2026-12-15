import test from "node:test";
import assert from "node:assert/strict";
import {
  actualFlag,
  clampWidth,
  costPerUse,
  fillTemplate,
  purchaseVerdict,
  questionsOf,
  readyDate,
  signedPct,
  BRIEF_QUESTIONS,
} from "../practice.js";

test("signed percentages keep the real number and clamp only the bar", () => {
  assert.equal(signedPct(-81), "−81%");
  assert.equal(signedPct(132.4), "132.4%");
  assert.equal(signedPct(18), "18%");
  assert.equal(signedPct(null), "—");
  assert.equal(clampWidth(-81), 0);
  assert.equal(clampWidth(132.4), 100);
  assert.equal(clampWidth(18), 18);
  assert.equal(actualFlag(-12.5, 15), true);
  assert.equal(actualFlag(118.4, 50), true);
  assert.equal(actualFlag(14, 15), false);
  assert.equal(actualFlag(null, 15), false);
});

test("purchase verdict follows the rules questions, then the brief", () => {
  const rules = ["Do I need it?", "Can I wait 48 h?", "Does it fit this month's bucket?"];
  assert.equal(purchaseVerdict(rules, [false, true, true]).id, "skip");
  assert.equal(purchaseVerdict(rules, [true, true, true]).title, "Wait 48 hours");
  assert.equal(purchaseVerdict(rules, [true, true, true]).waitDays, 2);
  assert.equal(purchaseVerdict(rules, [true, false, true]).id, "buy");
  assert.equal(purchaseVerdict(rules, [true, false, false]).id, "skip");

  assert.equal(purchaseVerdict(BRIEF_QUESTIONS, [true, false, true]).title, "Wait 7 days");
  assert.equal(purchaseVerdict(BRIEF_QUESTIONS, [false, true, true]).id, "buy");
  assert.equal(purchaseVerdict(BRIEF_QUESTIONS, [false, true, false]).id, "skip");
  assert.deepEqual(questionsOf({}), BRIEF_QUESTIONS);
  assert.deepEqual(questionsOf({ rules: { purchaseFilter: { questions: rules } } }), rules);
});

test("alert templates fill known tokens and keep the rest", () => {
  assert.equal(
    fillTemplate("This week's spending is {pct}% of the 4-week average.", { pct: "128.6" }),
    "This week's spending is 128.6% of the 4-week average."
  );
  assert.equal(fillTemplate("New recurring charge: {merchant}.", {}), "New recurring charge: {merchant}.");
});

test("cost per use stays local and blank inputs do not invent a number", () => {
  assert.equal(costPerUse("80", "4"), 20);
  assert.equal(costPerUse("10,5", "2"), 5.25);
  assert.equal(costPerUse("", "4"), null);
  assert.equal(costPerUse("10", "0"), null);
  assert.equal(costPerUse("-1", "2"), null);
  assert.equal(readyDate("2026-08-04", 2), "2026-08-06");
  assert.equal(readyDate("2026-08-04", 7), "2026-08-11");
});
