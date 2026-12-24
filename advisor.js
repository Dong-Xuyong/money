// Deterministic monthly financial advisor.
// Pure analysis over finance.json. Null means unknown; never invent zeros.
import * as fmt from "./format.js";
import {
  extractSavingsRate,
  monthCategoryDrivers,
  monthDelta,
  monthEntries,
  reviewItems,
  validMonth,
} from "./briefing.js";
import { asList, asObj, categoryMap, rulesOf } from "./practice.js";

export const RUNWAY_TARGET_MONTHS = 3;
export const HIGH_FIXED_EURO = 50;
export const ACTION_MIN = 3;
export const ACTION_MAX = 5;

const DISCRETIONARY_BUCKETS = new Set(["rewards"]);

function roundCents(value) {
  return fmt.isNum(value) ? Math.round(value * 100) / 100 : null;
}

function roundMonths(value) {
  return fmt.isNum(value) ? Math.round(value * 10) / 10 : null;
}

function text(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function monthLabel(ym) {
  return fmt.monthLabel(ym);
}

function previousMonth(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(ym || "");
  if (!match) return "";
  let year = Number(match[1]);
  let month = Number(match[2]) - 1;
  if (month < 1) {
    month = 12;
    year -= 1;
  }
  return year + "-" + String(month).padStart(2, "0");
}

function reviewForMonth(data, monthYm) {
  if (!monthYm) return null;
  return reviewItems(data).find((item) => item.month === monthYm) || null;
}

function monthRow(data, monthYm) {
  return monthEntries(data).find((row) => row.month === monthYm) || null;
}

function latestCompleteMonth(data) {
  const months = monthEntries(data);
  for (let i = months.length - 1; i >= 0; i -= 1) {
    if (!months[i].partial && validMonth(months[i].month)) return months[i].month;
  }
  return "";
}

function latestKnownMonth(data) {
  const months = monthEntries(data);
  if (months.length) {
    const last = months[months.length - 1];
    if (validMonth(last.month)) return last.month;
  }
  const reviews = reviewItems(data);
  if (reviews.length && reviews[0].month) return reviews[0].month;
  const weeks = asList(data && data.weekly)
    .map((week) => validMonth(String((week && week.weekStart) || "").slice(0, 7)))
    .filter(Boolean)
    .sort();
  return weeks.length ? weeks[weeks.length - 1] : "";
}

/** Prefer a requested month, otherwise the latest complete month, otherwise the latest known month. */
export function resolveAdviceMonth(data, preferred) {
  const wanted = validMonth(preferred);
  if (wanted) return wanted;
  return latestCompleteMonth(data) || latestKnownMonth(data) || "";
}

export function hasAdviceSource(data) {
  if (!data || typeof data !== "object") return false;
  if (monthEntries(data).length) return true;
  if (reviewItems(data).length) return true;
  if (asList(data.subscriptions).length) return true;
  if (asList(data.recurring).length) return true;
  if (asList(data.weekly).length) return true;
  const savings = asObj(data.savings);
  if (Object.keys(savings).length) return true;
  return false;
}

function savingsTargetPct(data) {
  const rules = rulesOf(data);
  const saved = asObj(asObj(data && data.savings).savingsRate);
  if (fmt.isNum(saved.targetPct)) return saved.targetPct;
  if (fmt.isNum(rules.savingsRateTargetPct)) return rules.savingsRateTargetPct;
  const latest = asObj(asObj(data && data.public).latestMonth);
  return fmt.isNum(latest.savingsRateTargetPct) ? latest.savingsRateTargetPct : null;
}

function actualSavingsRate(data, monthYm, review, income, net) {
  if (review) {
    const fromReview = extractSavingsRate(review.review && review.review.savingsRate);
    if (fmt.isNum(fromReview)) return { pct: fromReview, source: "review" };
    if (review.review && Object.prototype.hasOwnProperty.call(review.review, "savingsRate")) {
      return { pct: null, source: "review" };
    }
  }
  const pubMonths = asList(asObj(data && data.public).months);
  const pub = pubMonths.find((row) => row && row.month === monthYm);
  if (pub && fmt.isNum(pub.savingsRatePct)) return { pct: pub.savingsRatePct, source: "public" };
  const saved = asObj(asObj(data && data.savings).savingsRate);
  const latest = latestCompleteMonth(data) || latestKnownMonth(data);
  if (monthYm && monthYm === latest && fmt.isNum(saved.pct)) return { pct: saved.pct, source: "savings" };
  if (fmt.isNum(income) && income > 0 && fmt.isNum(net)) {
    return { pct: roundCents((net / income) * 100), source: "cashflow" };
  }
  return { pct: null, source: "" };
}

function spendForMonth(data, monthYm, review, combined) {
  if (review && fmt.isNum(review.review && review.review.totalSpent)) return review.review.totalSpent;
  if (fmt.isNum(combined.out)) return combined.out;
  return null;
}

function healthDiagnosis(data, monthYm) {
  const row = monthRow(data, monthYm);
  const review = reviewForMonth(data, monthYm);
  const combined = asObj(row && row.combined);
  const income = fmt.isNum(combined.in) ? combined.in : null;
  const spend = spendForMonth(data, monthYm, review, combined);
  const net = fmt.isNum(combined.net) ? combined.net : fmt.isNum(income) && fmt.isNum(spend) ? roundCents(income - spend) : null;
  const rate = actualSavingsRate(data, monthYm, review, income, net);
  const target = savingsTargetPct(data);
  const monthlyTarget = fmt.isNum(asObj(data && data.savings).monthlyTarget) ? data.savings.monthlyTarget : null;
  const gapPts = fmt.isNum(rate.pct) && fmt.isNum(target) ? roundCents(rate.pct - target) : null;
  const partial = !!(row && row.partial) || !!(review && review.review && review.review.partial);
  const prev = previousMonth(monthYm);
  const prevRow = monthRow(data, prev);
  const netDelta = prevRow ? monthDelta(net, asObj(prevRow.combined).net, prev) : null;

  let status = "unknown";
  if (fmt.isNum(net) && net < 0) status = "deficit";
  else if (fmt.isNum(gapPts) && gapPts < -0.05) status = "short";
  else if (fmt.isNum(net) && net > 0 && (!fmt.isNum(gapPts) || gapPts >= -0.05)) status = "on-track";
  else if (fmt.isNum(net) && net === 0) status = "flat";
  else if (fmt.isNum(rate.pct) && fmt.isNum(target) && rate.pct + 0.05 >= target) status = "on-track";
  else if (fmt.isNum(rate.pct) && fmt.isNum(target) && rate.pct < target) status = "short";

  const bits = [];
  const label = monthYm ? monthLabel(monthYm) : "This month";
  if (partial) bits.push(label + " is still partial, so treat the figures as early.");
  if (fmt.isNum(net) && net > 0) bits.push(label + " closed with a " + fmt.signedMoney(net) + " surplus.");
  else if (fmt.isNum(net) && net < 0) bits.push(label + " ran a " + fmt.signedMoney(net) + " deficit.");
  else if (fmt.isNum(net) && net === 0) bits.push(label + " broke even.");
  else bits.push(label + " cash-flow net is unknown.");

  if (fmt.isNum(rate.pct) && fmt.isNum(target)) {
    if (gapPts < 0) {
      bits.push("Savings rate " + fmt.pct(rate.pct, Number.isInteger(rate.pct) ? 0 : 1) + " is " + fmt.pct(Math.abs(gapPts), Number.isInteger(Math.abs(gapPts)) ? 0 : 1) + " below the " + fmt.pct(target, Number.isInteger(target) ? 0 : 1) + " target.");
    } else if (gapPts > 0) {
      bits.push("Savings rate " + fmt.pct(rate.pct, Number.isInteger(rate.pct) ? 0 : 1) + " is ahead of the " + fmt.pct(target, Number.isInteger(target) ? 0 : 1) + " target.");
    } else {
      bits.push("Savings rate matches the " + fmt.pct(target, Number.isInteger(target) ? 0 : 1) + " target.");
    }
  } else if (fmt.isNum(rate.pct)) {
    bits.push("Savings rate is " + fmt.pct(rate.pct, Number.isInteger(rate.pct) ? 0 : 1) + ", with no target on file.");
  } else {
    bits.push("Savings rate is unknown this month.");
  }

  if (fmt.isNum(monthlyTarget) && fmt.isNum(net) && net >= 0 && net < monthlyTarget) {
    bits.push("The surplus is below the " + fmt.money(monthlyTarget) + "/mo savings target.");
  }

  return {
    month: monthYm,
    partial,
    income,
    spend,
    net,
    netDelta,
    savingsRate: rate.pct,
    savingsRateSource: rate.source,
    savingsRateTarget: target,
    savingsRateGapPts: gapPts,
    monthlyTarget,
    status,
    verdict: bits.join(" "),
  };
}

function weeksForMonth(data, monthYm) {
  return asList(data && data.weekly).filter((week) => week && typeof week === "object" && validMonth(String(week.weekStart || "").slice(0, 7)) === monthYm);
}

function categoryTotals(data, monthYm) {
  const totals = new Map();
  for (const week of weeksForMonth(data, monthYm)) {
    const byCategory = asObj(week.byCategory);
    for (const [id, value] of Object.entries(byCategory)) {
      if (!fmt.isNum(value)) continue;
      totals.set(id, (totals.get(id) || 0) + value);
    }
  }
  return totals;
}

function decorateCategory(data, id, amount) {
  const cat = categoryMap(data).get(id);
  const cap = cat && fmt.isNum(cat.monthlyCap) && cat.monthlyCap > 0 ? cat.monthlyCap : null;
  const bucket = cat && text(cat.bucket) ? cat.bucket : "";
  const joyJar = !!(cat && cat.joyJar);
  return {
    id,
    name: cat && text(cat.name) ? cat.name : id,
    emoji: cat && text(cat.emoji) ? cat.emoji : "",
    bucket,
    joyJar,
    discretionary: joyJar || DISCRETIONARY_BUCKETS.has(bucket),
    amount: roundCents(amount),
    cap,
    overCap: cap != null && amount > cap,
    overBy: cap != null && amount > cap ? roundCents(amount - cap) : null,
  };
}

function categoryMovers(data, monthYm) {
  const current = categoryTotals(data, monthYm);
  const prevYm = previousMonth(monthYm);
  const previous = categoryTotals(data, prevYm);
  const ids = new Set([...current.keys(), ...previous.keys()]);
  const rows = [...ids].map((id) => {
    const amount = current.has(id) ? current.get(id) : 0;
    const prevAmount = previous.has(id) ? previous.get(id) : previous.size ? 0 : null;
    const item = decorateCategory(data, id, current.has(id) ? amount : 0);
    const delta = fmt.isNum(prevAmount) ? roundCents((current.get(id) || 0) - prevAmount) : null;
    return {
      ...item,
      amount: current.has(id) ? item.amount : previous.size ? 0 : null,
      previousAmount: fmt.isNum(prevAmount) ? roundCents(prevAmount) : null,
      delta,
      prevMonth: previous.size ? prevYm : "",
    };
  });

  const increases = rows
    .filter((row) => fmt.isNum(row.delta) && row.delta > 0)
    .sort((a, b) => b.delta - a.delta || a.name.localeCompare(b.name));

  const discretionary = rows
    .filter((row) => row.discretionary && fmt.isNum(row.amount) && row.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  const overCap = rows
    .filter((row) => row.overCap)
    .sort((a, b) => (b.overBy || 0) - (a.overBy || 0) || a.name.localeCompare(b.name));

  const drivers = monthCategoryDrivers(data, monthYm, false);

  return {
    month: monthYm,
    prevMonth: previous.size ? prevYm : "",
    weekCount: weeksForMonth(data, monthYm).length,
    trackedTotal: current.size ? roundCents([...current.values()].reduce((sum, value) => sum + value, 0)) : null,
    increases,
    discretionary,
    overCap,
    topDrivers: drivers.items.slice(0, 5),
  };
}

function accountName(data, accountId) {
  const match = asList(data && data.accounts).find((item) => item && item.id === accountId);
  if (match && text(match.name)) return match.name;
  return text(accountId) || "";
}

function recurringItems(data) {
  const items = [];
  for (const sub of asList(data && data.subscriptions)) {
    if (!sub || typeof sub !== "object") continue;
    if (sub.status === "ended") continue;
    const monthly = fmt.monthlyEquivalent(sub.amount, sub.cadence);
    items.push({
      id: text(sub.id) || text(sub.name) || "subscription",
      name: text(sub.name) || text(sub.id) || "Subscription",
      kind: "subscription",
      status: text(sub.status) || "review",
      account: accountName(data, sub.account),
      cadence: text(sub.cadence),
      amount: fmt.isNum(sub.amount) ? sub.amount : null,
      monthly: fmt.isNum(monthly) ? roundCents(monthly) : null,
    });
  }
  for (const rec of asList(data && data.recurring)) {
    if (!rec || typeof rec !== "object") continue;
    if (rec.status === "ended") continue;
    const monthly = fmt.monthlyEquivalent(rec.amount, rec.cadence);
    items.push({
      id: text(rec.id) || text(rec.name) || "recurring",
      name: text(rec.name) || text(rec.id) || "Recurring",
      kind: "recurring",
      status: text(rec.status) || "active",
      account: accountName(data, rec.account),
      cadence: text(rec.cadence),
      amount: fmt.isNum(rec.amount) ? rec.amount : null,
      monthly: fmt.isNum(monthly) ? roundCents(monthly) : null,
    });
  }
  items.sort((a, b) => {
    const left = fmt.isNum(a.monthly);
    const right = fmt.isNum(b.monthly);
    if (left && right && a.monthly !== b.monthly) return b.monthly - a.monthly;
    if (left !== right) return left ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return items;
}

function recurringAudit(data, health) {
  const items = recurringItems(data);
  const active = items.filter((item) => item.status === "active" || item.kind === "recurring");
  const review = items.filter((item) => item.status === "review" || (item.status !== "active" && item.kind === "subscription"));
  const activeSum = fmt.sumKnown(active.map((item) => item.monthly));
  const reviewSum = fmt.sumKnown(review.map((item) => item.monthly));
  const allSum = fmt.sumKnown(items.map((item) => item.monthly));
  const income = health.income;
  const spend = health.spend;
  const flagged = items
    .map((item) => {
      const reasons = [];
      if (item.status === "review" || (item.kind === "subscription" && item.status !== "active")) reasons.push("review");
      if (!fmt.isNum(item.monthly)) reasons.push("unknown-amount");
      if (fmt.isNum(item.monthly) && item.monthly >= HIGH_FIXED_EURO) reasons.push("high");
      if (fmt.isNum(item.monthly) && fmt.isNum(income) && income > 0 && item.monthly / income >= 0.1) reasons.push("high-vs-income");
      return reasons.length ? { ...item, reasons } : null;
    })
    .filter(Boolean);

  const flags = [];
  if (review.length) {
    flags.push({
      id: "review-items",
      level: "warn",
      message:
        review.length +
        (review.length === 1 ? " recurring item is" : " recurring items are") +
        " marked for review" +
        (fmt.isNum(reviewSum.total) ? ", about " + fmt.money(reviewSum.total) + "/mo" : "") +
        ".",
    });
  }
  if (fmt.isNum(allSum.total) && fmt.isNum(income) && income > 0 && allSum.total > income) {
    flags.push({
      id: "fixed-over-income",
      level: "over",
      message: "Known fixed costs of " + fmt.money(allSum.total) + "/mo exceed this month's income of " + fmt.money(income) + ".",
    });
  } else if (fmt.isNum(allSum.total) && fmt.isNum(spend) && spend > 0 && allSum.total > spend) {
    flags.push({
      id: "fixed-over-spend",
      level: "warn",
      message: "Known fixed costs of " + fmt.money(allSum.total) + "/mo are higher than this month's spend of " + fmt.money(spend) + ".",
    });
  }
  if (allSum.unknown > 0) {
    flags.push({
      id: "unknown-fixed",
      level: "info",
      message: allSum.unknown + (allSum.unknown === 1 ? " recurring amount is" : " recurring amounts are") + " unknown and left out of the total.",
    });
  }

  return {
    items,
    flagged,
    flags,
    activeMonthly: activeSum.total,
    reviewMonthly: reviewSum.total,
    totalMonthly: allSum.total,
    unknownCount: allSum.unknown,
    annualTotal: fmt.isNum(allSum.total) ? roundCents(allSum.total * 12) : null,
  };
}

function averageMonthlySpend(data) {
  const months = monthEntries(data);
  const complete = months.filter((row) => !row.partial && fmt.isNum(asObj(row.combined).out));
  const sample = complete.length ? complete : months.filter((row) => fmt.isNum(asObj(row.combined).out));
  if (!sample.length) return { avg: null, sampleCount: 0, basedOnComplete: complete.length > 0 };
  const total = sample.reduce((sum, row) => sum + row.combined.out, 0);
  return { avg: roundCents(total / sample.length), sampleCount: sample.length, basedOnComplete: complete.length > 0 };
}

function liquidCash(data) {
  const balances = asList(data && data.accounts).map((account) => (account && fmt.isNum(account.balance) ? account.balance : null));
  return fmt.sumKnown(balances);
}

function runwayGuidance(data) {
  const spend = averageMonthlySpend(data);
  const fund = asObj(asObj(data && data.savings).emergencyFund);
  const current = fmt.isNum(fund.current) ? fund.current : null;
  const goal = fmt.isNum(fund.goal) ? fund.goal : fmt.isNum(rulesOf(data).emergencyFundGoal) ? rulesOf(data).emergencyFundGoal : null;
  const cash = liquidCash(data);
  const monthlyTarget = fmt.isNum(asObj(data && data.savings).monthlyTarget) ? data.savings.monthlyTarget : null;
  const buffer = fmt.isNum(current) ? current : cash.total;
  const bufferSource = fmt.isNum(current) ? "emergency-fund" : fmt.isNum(cash.total) ? "balances" : "";
  const runwayMonths = fmt.isNum(buffer) && fmt.isNum(spend.avg) && spend.avg > 0 ? roundMonths(buffer / spend.avg) : null;
  const cashRunwayMonths = fmt.isNum(cash.total) && fmt.isNum(spend.avg) && spend.avg > 0 ? roundMonths(cash.total / spend.avg) : null;
  const threeMonthTarget = fmt.isNum(spend.avg) ? roundCents(spend.avg * RUNWAY_TARGET_MONTHS) : null;
  const targetBuffer = fmt.isNum(threeMonthTarget) && fmt.isNum(goal) ? Math.max(threeMonthTarget, goal) : fmt.isNum(goal) ? goal : threeMonthTarget;
  const gap = fmt.isNum(targetBuffer) && fmt.isNum(buffer) ? roundCents(Math.max(0, targetBuffer - buffer)) : null;
  const pace = fmt.isNum(monthlyTarget) && monthlyTarget > 0 ? monthlyTarget : fmt.isNum(gap) && gap > 0 ? roundCents(gap / 6) : null;
  const monthsToTarget = fmt.isNum(gap) && gap > 0 && fmt.isNum(pace) && pace > 0 ? Math.ceil(gap / pace) : fmt.isNum(gap) && gap === 0 ? 0 : null;

  let nextStep = "Emergency runway cannot be calculated until spend and a buffer balance are both known.";
  if (fmt.isNum(runwayMonths) && runwayMonths >= RUNWAY_TARGET_MONTHS && fmt.isNum(goal) && fmt.isNum(current) && current >= goal) {
    nextStep = "Runway is at least " + RUNWAY_TARGET_MONTHS + " months and the emergency-fund goal is reached. Keep the monthly transfer going and invest extra surplus.";
  } else if (fmt.isNum(gap) && gap > 0 && fmt.isNum(pace)) {
    nextStep =
      "Add " +
      fmt.money(pace) +
      "/mo to the emergency buffer to close the " +
      fmt.money(gap) +
      " gap in about " +
      monthsToTarget +
      (monthsToTarget === 1 ? " month." : " months.");
  } else if (fmt.isNum(runwayMonths)) {
    nextStep = "Current runway is " + runwayMonths + " months of average spend. Aim for " + RUNWAY_TARGET_MONTHS + " months before raising lifestyle spend.";
  }

  return {
    avgMonthlySpend: spend.avg,
    spendSampleCount: spend.sampleCount,
    basedOnComplete: spend.basedOnComplete,
    emergencyCurrent: current,
    emergencyGoal: goal,
    liquidCash: cash.total,
    liquidUnknown: cash.unknown,
    buffer,
    bufferSource,
    runwayMonths,
    cashRunwayMonths,
    targetMonths: RUNWAY_TARGET_MONTHS,
    threeMonthTarget,
    targetBuffer,
    gap,
    monthlyContribution: pace,
    monthsToTarget,
    nextStep,
  };
}

function pushAction(list, action) {
  if (!action || !action.title) return;
  if (list.some((item) => item.id === action.id)) return;
  list.push(action);
}

function actionPlan(health, movers, recurring, runway) {
  const actions = [];
  const monthName = health.month ? monthLabel(health.month) : "this month";

  if (health.status === "deficit" && fmt.isNum(health.net)) {
    pushAction(actions, {
      id: "close-deficit",
      title: "Close the " + fmt.money(Math.abs(health.net)) + " deficit",
      detail: monthName + " spent more than it brought in. Freeze non-essential purchases until next month's inflows cover the gap.",
      impactMonthly: roundCents(Math.abs(health.net)),
      priority: 1,
    });
  }

  if (fmt.isNum(health.savingsRateGapPts) && health.savingsRateGapPts < 0 && fmt.isNum(health.income) && health.income > 0) {
    const impact = roundCents((Math.abs(health.savingsRateGapPts) / 100) * health.income);
    pushAction(actions, {
      id: "close-savings-gap",
      title: "Lift the savings rate by " + fmt.pct(Math.abs(health.savingsRateGapPts), Number.isInteger(Math.abs(health.savingsRateGapPts)) ? 0 : 1),
      detail:
        "Move " +
        fmt.money(impact) +
        " more to savings next month so the rate reaches the " +
        fmt.pct(health.savingsRateTarget, Number.isInteger(health.savingsRateTarget) ? 0 : 1) +
        " target.",
      impactMonthly: impact,
      priority: 2,
    });
  } else if (fmt.isNum(health.monthlyTarget) && fmt.isNum(health.net) && health.net < health.monthlyTarget) {
    const impact = roundCents(health.monthlyTarget - Math.max(health.net, 0));
    pushAction(actions, {
      id: "hit-monthly-target",
      title: "Fund the " + fmt.money(health.monthlyTarget) + " monthly savings target",
      detail: "The latest surplus does not yet cover the planned monthly transfer. Sweep what you can on payday and trim spend for the rest.",
      impactMonthly: impact,
      priority: 2,
    });
  }

  const leak = movers.overCap[0] || movers.discretionary[0] || movers.increases[0];
  if (leak && fmt.isNum(leak.amount) && leak.amount > 0) {
    const impact = fmt.isNum(leak.overBy) ? leak.overBy : fmt.isNum(leak.delta) && leak.delta > 0 ? leak.delta : roundCents(leak.amount * 0.25);
    const why = leak.overCap
      ? leak.name + " is " + fmt.money(leak.overBy) + " over its " + fmt.money(leak.cap) + " cap."
      : fmt.isNum(leak.delta) && leak.delta > 0
        ? leak.name + " rose " + fmt.money(leak.delta) + " versus " + monthLabel(leak.prevMonth || movers.prevMonth) + "."
        : leak.name + " is the largest discretionary category at " + fmt.money(leak.amount) + ".";
    pushAction(actions, {
      id: "trim-discretionary",
      title: "Trim " + leak.name,
      detail: why + " Cap it next month and put the difference into savings.",
      impactMonthly: impact,
      priority: 3,
    });
  }

  if (recurring.reviewMonthly > 0 || recurring.flagged.some((item) => item.reasons.includes("review"))) {
    const impact = fmt.isNum(recurring.reviewMonthly) ? recurring.reviewMonthly : null;
    pushAction(actions, {
      id: "review-recurring",
      title: "Review flagged subscriptions",
      detail: fmt.isNum(impact)
        ? "Cancel or renegotiate review items to free about " + fmt.money(impact) + "/mo (" + fmt.money(impact * 12, { cents: false }) + "/yr)."
        : "Open the Recurring tab and confirm every review item is still worth paying.",
      impactMonthly: impact,
      priority: 4,
    });
  } else if (recurring.flagged.some((item) => item.reasons.includes("high") || item.reasons.includes("high-vs-income"))) {
    const top = recurring.flagged.find((item) => fmt.isNum(item.monthly));
    pushAction(actions, {
      id: "audit-fixed",
      title: "Audit high fixed costs",
      detail: top
        ? top.name + " is " + fmt.money(top.monthly) + "/mo. Confirm it is still needed before the next charge."
        : "Fixed costs look high versus income. Recheck every standing charge this month.",
      impactMonthly: top && fmt.isNum(top.monthly) ? top.monthly : null,
      priority: 4,
    });
  }

  if (fmt.isNum(runway.gap) && runway.gap > 0) {
    pushAction(actions, {
      id: "build-buffer",
      title: "Build the emergency buffer",
      detail: runway.nextStep,
      impactMonthly: fmt.isNum(runway.monthlyContribution) ? runway.monthlyContribution : null,
      priority: 5,
    });
  }

  if (health.status === "on-track" && fmt.isNum(health.net) && health.net > 0) {
    pushAction(actions, {
      id: "sweep-surplus",
      title: "Sweep the " + fmt.money(health.net) + " surplus",
      detail: "Move the surplus to savings or investments on the next payday instead of leaving it in the spending account.",
      impactMonthly: roundCents(health.net),
      priority: 6,
    });
  }

  if (health.partial) {
    pushAction(actions, {
      id: "wait-partial",
      title: "Wait for the month to close",
      detail: monthName + " is partial. Recheck the savings transfer after the last week posts, then lock next month's caps.",
      impactMonthly: null,
      priority: 7,
    });
  }

  const fillers = [
    {
      id: "track-categories",
      title: "Keep weekly category tracking complete",
      detail: "Log every week so next month's movers and leaks can be compared without gaps.",
      impactMonthly: null,
      priority: 8,
    },
    {
      id: "confirm-charges",
      title: "Match recurring charges to the statement",
      detail: "Tick off each subscription and bill after it posts so a silent price rise cannot hide.",
      impactMonthly: null,
      priority: 9,
    },
    {
      id: "payday-transfer",
      title: "Make the savings transfer on payday",
      detail: "Move the planned amount the morning income lands, before discretionary spending starts.",
      impactMonthly: fmt.isNum(health.monthlyTarget) ? health.monthlyTarget : null,
      priority: 10,
    },
  ];
  for (const filler of fillers) {
    if (actions.length >= ACTION_MIN) break;
    pushAction(actions, filler);
  }

  return actions
    .slice()
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
    .slice(0, ACTION_MAX)
    .map((action, index) => ({ ...action, rank: index + 1 }));
}

function whatIfBaseline(health, movers) {
  const discretionary = movers.discretionary.slice(0, 4);
  const income = health.income;
  let currentMonthlySavings = null;
  if (fmt.isNum(health.net) && health.net > 0) currentMonthlySavings = health.net;
  else if (fmt.isNum(health.savingsRate) && fmt.isNum(income) && income > 0) currentMonthlySavings = roundCents((health.savingsRate / 100) * income);
  else if (fmt.isNum(health.monthlyTarget)) currentMonthlySavings = health.monthlyTarget;
  else if (fmt.isNum(health.net) && health.net <= 0) currentMonthlySavings = 0;

  return {
    month: health.month,
    income,
    currentSavingsRate: health.savingsRate,
    currentTargetPct: health.savingsRateTarget,
    currentMonthlySavings,
    categories: discretionary.map((item) => ({
      id: item.id,
      name: item.name,
      emoji: item.emoji,
      amount: item.amount,
      cap: item.cap,
    })),
  };
}

/**
 * Project 6- and 12-month savings after trimming discretionary categories
 * and/or changing the savings-rate target. Adjustments stay local to the UI.
 */
export function simulateWhatIf(advice, adjustments = {}) {
  const baseline = advice && advice.whatIf ? advice.whatIf : whatIfBaseline(advice.health, advice.movers);
  const trims = asObj(adjustments.categoryTrimPct);
  const targetPct = fmt.isNum(adjustments.savingsTargetPct) ? adjustments.savingsTargetPct : baseline.currentTargetPct;
  const cuts = [];
  let trimTotal = 0;
  for (const category of baseline.categories) {
    const pct = fmt.isNum(trims[category.id]) ? Math.max(0, Math.min(100, trims[category.id])) : 0;
    const saved = fmt.isNum(category.amount) ? roundCents(category.amount * (pct / 100)) : 0;
    cuts.push({ ...category, trimPct: pct, savedMonthly: saved });
    trimTotal += saved;
  }
  trimTotal = roundCents(trimTotal) || 0;

  const baseSave = fmt.isNum(baseline.currentMonthlySavings) ? baseline.currentMonthlySavings : null;
  let targetSave = null;
  if (fmt.isNum(targetPct) && fmt.isNum(baseline.income) && baseline.income > 0) {
    targetSave = roundCents((targetPct / 100) * baseline.income);
  }
  const projectedMonthly =
    fmt.isNum(baseSave) || trimTotal > 0 || fmt.isNum(targetSave)
      ? roundCents(Math.max((fmt.isNum(baseSave) ? baseSave : 0) + trimTotal, fmt.isNum(targetSave) ? targetSave : 0))
      : null;
  const extraMonthly = fmt.isNum(projectedMonthly) && fmt.isNum(baseSave) ? roundCents(projectedMonthly - baseSave) : fmt.isNum(projectedMonthly) && trimTotal > 0 ? trimTotal : null;

  return {
    categories: cuts,
    trimTotal,
    savingsTargetPct: fmt.isNum(targetPct) ? targetPct : null,
    targetMonthly: targetSave,
    baselineMonthly: fmt.isNum(baseline.currentMonthlySavings) ? baseline.currentMonthlySavings : null,
    projectedMonthly,
    extraMonthly,
    sixMonth: fmt.isNum(projectedMonthly) ? roundCents(projectedMonthly * 6) : null,
    twelveMonth: fmt.isNum(projectedMonthly) ? roundCents(projectedMonthly * 12) : null,
    extraSixMonth: fmt.isNum(extraMonthly) ? roundCents(extraMonthly * 6) : null,
    extraTwelveMonth: fmt.isNum(extraMonthly) ? roundCents(extraMonthly * 12) : null,
  };
}

/**
 * Full monthly advice snapshot. `options.month` selects YYYY-MM; otherwise the
 * latest complete month is used. Never mutates `data`.
 */
export function monthlyAdvice(data, options = {}) {
  const month = resolveAdviceMonth(data, options.month);
  const health = healthDiagnosis(data, month);
  const movers = categoryMovers(data, month);
  const recurring = recurringAudit(data, health);
  const runway = runwayGuidance(data);
  const actions = actionPlan(health, movers, recurring, runway);
  const whatIf = whatIfBaseline(health, movers);
  return {
    month,
    health,
    movers,
    recurring,
    runway,
    actions,
    whatIf,
    empty: !hasAdviceSource(data),
  };
}
