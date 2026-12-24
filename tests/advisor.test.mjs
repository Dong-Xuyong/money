import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  ACTION_MAX,
  ACTION_MIN,
  hasAdviceSource,
  monthlyAdvice,
  resolveAdviceMonth,
  simulateWhatIf,
} from "../advisor.js";

const sample = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.sample.json", import.meta.url), "utf8"));
const nulls = JSON.parse(fs.readFileSync(new URL("../fixtures/finance.nulls.json", import.meta.url), "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test("resolveAdviceMonth prefers a requested month, then the latest complete month", () => {
  assert.equal(resolveAdviceMonth(sample, "2026-06"), "2026-06");
  assert.equal(resolveAdviceMonth(sample), "2026-07");
  assert.equal(resolveAdviceMonth(nulls), "2026-08");
  assert.equal(resolveAdviceMonth({}, "nope"), "");
  assert.equal(resolveAdviceMonth(null), "");
});

test("monthlyAdvice does not mutate finance data and stays deterministic", () => {
  const data = clone(sample);
  const before = JSON.stringify(data);
  const first = monthlyAdvice(data, { month: "2026-07" });
  const second = monthlyAdvice(data, { month: "2026-07" });
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(first, second);
});

test("July health diagnosis reports surplus, savings-rate gap, and a plain verdict", () => {
  const advice = monthlyAdvice(sample, { month: "2026-07" });
  assert.equal(advice.month, "2026-07");
  assert.equal(advice.health.partial, false);
  assert.equal(advice.health.income, 30.99);
  assert.equal(advice.health.spend, 203.41);
  assert.equal(advice.health.net, 396.91);
  assert.equal(advice.health.savingsRate, 11);
  assert.equal(advice.health.savingsRateTarget, 12.6);
  assert.equal(advice.health.savingsRateGapPts, -1.6);
  assert.equal(advice.health.status, "short");
  assert.match(advice.health.verdict, /Jul 2026 closed with a \+€396\.91 surplus/);
  assert.match(advice.health.verdict, /Savings rate 11% is 1\.6% below the 12\.6% target/);
  assert.equal(advice.health.netDelta.prevMonth, "2026-06");
  assert.ok(Math.abs(advice.health.netDelta.diff - (396.91 - 489.56)) < 1e-9);
});

test("August health stays partial and does not invent a savings rate from a null review", () => {
  const advice = monthlyAdvice(sample, { month: "2026-08" });
  assert.equal(advice.health.partial, true);
  assert.equal(advice.health.spend, 90);
  assert.equal(advice.health.savingsRate, null);
  assert.equal(advice.health.net, null);
  assert.match(advice.health.verdict, /still partial/);
  assert.match(advice.health.verdict, /Savings rate is unknown/);
  assert.equal(advice.health.verdict.includes("€0.00"), false);
});

test("null fixture never fabricates zeros for unknown cash flow or savings", () => {
  const advice = monthlyAdvice(nulls, { month: "2026-09" });
  assert.equal(advice.health.income, null);
  assert.equal(advice.health.spend, null);
  assert.equal(advice.health.net, null);
  assert.equal(advice.health.savingsRate, null);
  assert.equal(advice.health.monthlyTarget, null);
  assert.match(advice.health.verdict, /unknown/);
  assert.equal(JSON.stringify(advice).includes("€0.00"), false);
});

test("category movers assign weeks by weekStart and surface MoM increases plus discretionary leaks", () => {
  const august = monthlyAdvice(sample, { month: "2026-08" });
  assert.equal(august.movers.weekCount, 1);
  assert.equal(august.movers.prevMonth, "2026-07");
  assert.equal(august.movers.increases[0].id, "clothes");
  assert.equal(august.movers.increases[0].delta, 70);
  assert.equal(august.movers.discretionary[0].id, "clothes");
  assert.equal(august.movers.overCap[0].id, "clothes");
  assert.equal(august.movers.overCap[0].overBy, 40);

  const july = monthlyAdvice(sample, { month: "2026-07" });
  assert.equal(july.movers.weekCount, 1);
  assert.equal(july.movers.discretionary[0].id, "eating-out");
  assert.equal(july.movers.discretionary[0].amount, 20);
  assert.equal(july.movers.increases.length, 0);
});

test("recurring audit totals active, review, and fixed bills and flags high or review items", () => {
  const advice = monthlyAdvice(sample, { month: "2026-07" });
  assert.equal(advice.recurring.activeMonthly, 863.17 + 416.35);
  assert.ok(Math.abs(advice.recurring.reviewMonthly - 211.63 * (52 / 12)) < 0.02);
  assert.ok(advice.recurring.totalMonthly > 1000);
  assert.equal(advice.recurring.flagged.some((item) => item.reasons.includes("review")), true);
  assert.equal(advice.recurring.flagged.some((item) => item.reasons.includes("high")), true);
  assert.equal(advice.recurring.flags.some((flag) => flag.id === "review-items"), true);
  assert.equal(advice.recurring.flags.some((flag) => flag.id === "fixed-over-income"), true);

  const edge = monthlyAdvice(nulls);
  assert.equal(edge.recurring.activeMonthly, 10);
  assert.equal(edge.recurring.unknownCount >= 1, true);
  assert.equal(edge.recurring.items.some((item) => item.status === "ended"), false);
});

test("runway uses average complete-month spend and names a concrete next step", () => {
  const advice = monthlyAdvice(sample);
  const avg = (6.88 + 27.77 + 203.41) / 3;
  assert.ok(Math.abs(advice.runway.avgMonthlySpend - Math.round(avg * 100) / 100) < 1e-9);
  assert.equal(advice.runway.emergencyCurrent, 24.23);
  assert.equal(advice.runway.emergencyGoal, 3000);
  assert.equal(advice.runway.liquidCash, 125.26);
  assert.ok(advice.runway.runwayMonths < 1);
  assert.equal(advice.runway.targetBuffer, 3000);
  assert.equal(advice.runway.gap, Math.round((3000 - 24.23) * 100) / 100);
  assert.match(advice.runway.nextStep, /Add €754\.63\/mo/);
  assert.match(advice.runway.nextStep, /€2,975\.77 gap/);

  const unknown = monthlyAdvice(nulls);
  assert.equal(unknown.runway.emergencyCurrent, null);
  assert.equal(unknown.runway.liquidCash, 0);
  assert.equal(unknown.runway.runwayMonths, 0);
  assert.match(unknown.runway.nextStep, /Add €|cannot be calculated|Aim for/);
});

test("action plan returns 3 to 5 ranked concrete steps with euro impact when calculable", () => {
  const july = monthlyAdvice(sample, { month: "2026-07" });
  assert.ok(july.actions.length >= ACTION_MIN);
  assert.ok(july.actions.length <= ACTION_MAX);
  assert.deepEqual(
    july.actions.map((item) => item.rank),
    july.actions.map((_, index) => index + 1)
  );
  assert.equal(july.actions.some((item) => item.id === "close-savings-gap"), true);
  assert.equal(july.actions.some((item) => item.id === "review-recurring"), true);
  assert.equal(july.actions.some((item) => item.id === "build-buffer"), true);
  const gap = july.actions.find((item) => item.id === "close-savings-gap");
  assert.ok(Math.abs(gap.impactMonthly - (1.6 / 100) * 30.99) < 0.02);
  const review = july.actions.find((item) => item.id === "review-recurring");
  assert.ok(review.impactMonthly > 900);

  const august = monthlyAdvice(sample, { month: "2026-08" });
  assert.equal(august.actions.some((item) => item.id === "trim-discretionary"), true);
  assert.match(august.actions.find((item) => item.id === "trim-discretionary").title, /clothes/i);
  assert.equal(august.actions.find((item) => item.id === "trim-discretionary").impactMonthly, 40);
  assert.equal(august.actions.some((item) => item.id === "wait-partial"), true);
});

test("what-if simulator projects trim and target changes over 6 and 12 months", () => {
  const advice = monthlyAdvice(sample, { month: "2026-08" });
  assert.equal(advice.whatIf.categories[0].id, "clothes");
  const baseline = simulateWhatIf(advice, {});
  assert.equal(baseline.trimTotal, 0);
  assert.equal(baseline.baselineMonthly, advice.whatIf.currentMonthlySavings);
  assert.equal(baseline.projectedMonthly, advice.whatIf.currentMonthlySavings);

  const trimmed = simulateWhatIf(advice, { categoryTrimPct: { clothes: 50 } });
  assert.equal(trimmed.categories[0].savedMonthly, 35);
  assert.equal(trimmed.trimTotal, 35);
  assert.equal(trimmed.extraMonthly, 35);
  assert.equal(trimmed.extraSixMonth, 210);
  assert.equal(trimmed.extraTwelveMonth, 420);

  const capped = simulateWhatIf(advice, { categoryTrimPct: { clothes: 150 } });
  assert.equal(capped.categories[0].trimPct, 100);
  assert.equal(capped.categories[0].savedMonthly, 70);

  const raised = simulateWhatIf(monthlyAdvice(sample, { month: "2026-07" }), { savingsTargetPct: 20 });
  assert.equal(raised.savingsTargetPct, 20);
  assert.ok(raised.targetMonthly > 0);
  assert.equal(raised.sixMonth, Math.round(raised.projectedMonthly * 6 * 100) / 100);
  assert.equal(raised.twelveMonth, Math.round(raised.projectedMonthly * 12 * 100) / 100);
});

test("empty or missing data returns an empty snapshot without throwing", () => {
  for (const data of [null, undefined, {}, { months: null }, { weekly: "nope" }]) {
    const advice = monthlyAdvice(data);
    assert.equal(advice.empty, true);
    assert.equal(hasAdviceSource(data), false);
    assert.ok(Array.isArray(advice.actions));
    const emptySim = simulateWhatIf(advice, { categoryTrimPct: { x: 10 } });
    assert.equal(emptySim.trimTotal, 0);
    assert.equal(emptySim.projectedMonthly, null);
  }
  assert.equal(hasAdviceSource(sample), true);
  assert.equal(monthlyAdvice(sample).empty, false);
});

test("computed cash-flow savings rate is used only when no recorded rate exists", () => {
  const data = {
    months: [{ month: "2026-03", partial: false, combined: { in: 200, out: 150, net: 50 } }],
    rules: { savingsRateTargetPct: 20 },
  };
  const advice = monthlyAdvice(data);
  assert.equal(advice.health.savingsRate, 25);
  assert.equal(advice.health.savingsRateSource, "cashflow");
  assert.equal(advice.health.status, "on-track");
  assert.match(advice.health.verdict, /ahead of the 20% target/);
});
