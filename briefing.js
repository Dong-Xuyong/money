// Pure monthly briefing analytics and Bellemere advice line extraction.
// Null always means unknown; never fabricate zeros from missing fields.
import * as fmt from "./format.js";
import {
  BUCKETS,
  BUCKET_META,
  actualFlag,
  asList,
  asObj,
  categoryMap,
  overviewAlerts,
  pub,
  rulesOf,
  statusMark,
  weeksOf,
} from "./practice.js";

export const WENT_KEYS = ["whereMoneyWent", "whereItWent", "spending", "summary"];
export const CHANGE_KEYS = ["oneChange", "change", "nextChange", "action"];
export const WIN_KEYS = ["oneWin", "win", "highlight"];

export function sentence(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function linesObject(review) {
  const lines = review && review.lines;
  if (!lines || typeof lines !== "object" || Array.isArray(lines)) return null;
  return lines;
}

function summaryLine(review, index) {
  const list = review && review.summaryLines;
  if (!Array.isArray(list) || list.length === 0) return "";
  return sentence(list[index]);
}

function adviceLine(review, keys, index) {
  if (!review || typeof review !== "object" || Array.isArray(review)) return "";
  const nested = linesObject(review);
  for (const key of keys) {
    const top = sentence(review[key]);
    if (top) return top;
    const inner = nested ? sentence(nested[key]) : "";
    if (inner) return inner;
  }
  return summaryLine(review, index);
}

/**
 * Extract Bellemere's three advice sentences from a monthly review.
 * Priority per line: for each canonical/fallback key in order, check top-level
 * review[key], then nested review.lines[key], then summaryLines[0..2].
 */
export function extractAdviceLines(review) {
  return {
    went: adviceLine(review, WENT_KEYS, 0),
    change: adviceLine(review, CHANGE_KEYS, 1),
    win: adviceLine(review, WIN_KEYS, 2),
  };
}

/** Extract a numeric spend fallback from went keys when no sentence exists. */
export function extractWentAmount(review) {
  if (!review || typeof review !== "object" || Array.isArray(review)) return null;
  const nested = linesObject(review);
  for (const key of WENT_KEYS) {
    if (fmt.isNum(review[key])) return review[key];
    if (nested && fmt.isNum(nested[key])) return nested[key];
  }
  return null;
}

export function validMonth(value) {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (!match) return "";
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? match[1] + "-" + match[2] : "";
}

export function reviewStamp(review) {
  return review && typeof review.updatedAt === "string" ? review.updatedAt : "";
}

export function reviewMonthKey(review) {
  const named = validMonth(review && review.month);
  if (named) return named;
  const updated = reviewStamp(review);
  return updated ? validMonth(updated.slice(0, 7)) : "";
}

export function reviewBaseLabel(review) {
  const named = validMonth(review && review.month);
  if (named) return fmt.monthLabel(named);
  const stamp = reviewStamp(review);
  if (stamp && fmt.date(stamp) !== fmt.DASH) return fmt.date(stamp);
  return "Review";
}

function reviewKey(review, index) {
  return [reviewMonthKey(review), reviewStamp(review), String(index)].join("|");
}

/** Sort monthlyReviews[] newest first without mutating input; disambiguate duplicate labels. */
export function reviewItems(data) {
  const list = data && Array.isArray(data.monthlyReviews) ? data.monthlyReviews : [];
  const items = [];
  list.forEach((review, index) => {
    if (!review || typeof review !== "object" || Array.isArray(review)) return;
    items.push({ review, index, key: reviewKey(review, index), month: reviewMonthKey(review), label: "" });
  });
  items.sort((a, b) => {
    const ma = a.month;
    const mb = b.month;
    if (ma !== mb) {
      if (!ma) return 1;
      if (!mb) return -1;
      return mb.localeCompare(ma);
    }
    const sa = reviewStamp(a.review);
    const sb = reviewStamp(b.review);
    if (sa !== sb) {
      if (!sa) return 1;
      if (!sb) return -1;
      return sb.localeCompare(sa);
    }
    return a.index - b.index;
  });
  const bases = items.map((item) => reviewBaseLabel(item.review));
  return items.map((item, index) => {
    const base = bases[index];
    const shared = bases.filter((label) => label === base).length > 1;
    if (!shared) return { ...item, label: base };
    const day = reviewStamp(item.review) ? fmt.date(item.review.updatedAt) : "";
    const extra = day && day !== fmt.DASH && day !== base ? day : String(item.index + 1);
    return { ...item, label: base + " · " + extra };
  });
}

/** Chronologically sorted data.months[] (oldest first). */
export function monthEntries(data) {
  const list = data && Array.isArray(data.months) ? data.months : [];
  return list
    .filter((month) => month && typeof month === "object")
    .slice()
    .sort((a, b) => String(a.month || "").localeCompare(String(b.month || "")));
}

/** Null-safe delta between current and previous numeric values. */
export function monthDelta(current, previous, prevMonth = "") {
  if (!fmt.isNum(current) || !fmt.isNum(previous)) return null;
  const diff = current - previous;
  const pct = previous !== 0 ? (diff / Math.abs(previous)) * 100 : null;
  return { diff, pct, previous, prevMonth };
}

export function extractSavingsRate(value) {
  const n = value && typeof value === "object" && !Array.isArray(value) && fmt.isNum(value.pct) ? value.pct : value;
  return fmt.isNum(n) ? n : null;
}

/** Multi-month trend summary across data.months[] (chronological). */
export function trendSummary(data) {
  const months = monthEntries(data);
  const complete = months.filter((m) => !m.partial);
  const sample = complete.length ? complete : months;

  const ins = fmt.sumKnown(sample.map((m) => asObj(m.combined).in));
  const outs = fmt.sumKnown(sample.map((m) => asObj(m.combined).out));
  const nets = fmt.sumKnown(sample.map((m) => asObj(m.combined).net));

  const knownCount = (sum, len) => len - sum.unknown;
  const inCount = knownCount(ins, sample.length);
  const outCount = knownCount(outs, sample.length);
  const netCount = knownCount(nets, sample.length);

  const avgIn = ins.total != null && inCount > 0 ? ins.total / inCount : null;
  const avgOut = outs.total != null && outCount > 0 ? outs.total / outCount : null;
  const avgNet = nets.total != null && netCount > 0 ? nets.total / netCount : null;

  let highestOut = null;
  let lowestOut = null;
  for (const m of months) {
    const out = asObj(m.combined).out;
    if (!fmt.isNum(out)) continue;
    if (!highestOut || out > highestOut.out) highestOut = { month: m.month, out };
    if (!lowestOut || out < lowestOut.out) lowestOut = { month: m.month, out };
  }

  const deltasByMonth = new Map();
  for (let i = 0; i < months.length; i += 1) {
    const curr = months[i];
    const prev = i > 0 ? months[i - 1] : null;
    const c = asObj(curr.combined);
    const p = prev ? asObj(prev.combined) : {};
    deltasByMonth.set(curr.month, {
      prevMonth: prev ? prev.month : "",
      in: prev ? monthDelta(c.in, p.in, prev.month) : null,
      out: prev ? monthDelta(c.out, p.out, prev.month) : null,
      net: prev ? monthDelta(c.net, p.net, prev.month) : null,
    });
  }

  return {
    months,
    basedOnComplete: complete.length > 0,
    sampleCount: sample.length,
    avgIn,
    avgOut,
    avgNet,
    highestOut,
    lowestOut,
    deltasByMonth,
  };
}

/** 25-15-50-10 bucket split and outlier analysis for a specific month. */
export function monthSplit(data, monthYm, hide = false) {
  if (!monthYm) return null;
  const rules = rulesOf(data);
  const snapshot = pub(data);

  if (hide && snapshot) {
    const pubMonth = asList(snapshot.months).find((m) => m && m.month === monthYm);
    const latest = asObj(snapshot.latestMonth);
    const source =
      pubMonth && pubMonth.buckets && typeof pubMonth.buckets === "object"
        ? { month: pubMonth.month, partial: !!pubMonth.partial, buckets: pubMonth.buckets, targets: rules.targets }
        : latest.month === monthYm && latest.buckets && typeof latest.buckets === "object"
          ? { month: latest.month, partial: !!latest.partial, buckets: latest.buckets, targets: { ...rules.targets, ...asObj(latest.bucketTargets) } }
          : null;
    if (source) return buildSplitSummary(source.month, source.partial, source.targets, source.buckets, true);
    return null;
  }

  const row = asList(data && data.budget && data.budget.actual).find((r) => r && r.month === monthYm);
  if (!row || !row.buckets || typeof row.buckets !== "object") return null;
  return buildSplitSummary(row.month, !!row.partial, rules.targets, row.buckets, false);
}

function buildSplitSummary(month, partial, targets, actual, fromPublic) {
  const rows = BUCKETS.map((id) => {
    const target = targets[id];
    const value = actual[id];
    const known = fmt.isNum(value);
    const delta = known && fmt.isNum(target) ? value - target : null;
    const flagged = actualFlag(value, target);
    return {
      id,
      name: BUCKET_META[id].name,
      emoji: BUCKET_META[id].emoji,
      target,
      actual: known ? value : null,
      delta,
      flagged,
      negative: known && value < 0,
      overTarget: known && fmt.isNum(target) && value > target,
    };
  });
  const outliers = rows
    .filter((r) => r.flagged)
    .slice()
    .sort((a, b) => {
      if (a.negative !== b.negative) return a.negative ? -1 : 1;
      return (b.delta || 0) - (a.delta || 0);
    });
  return { month, partial, fromPublic, rows, outliers };
}

/**
 * Aggregate category drivers for a specific YYYY-MM month from weekly[] entries
 * whose weekStart or weekEnd falls in that month. When hide=true, uses public
 * percentage-only topCategories and never exposes euro amounts.
 */
export function monthCategoryDrivers(data, monthYm, hide = false) {
  if (!monthYm) return { items: [], totalTracked: null, weekCount: 0, fromPublic: false };
  const categories = categoryMap(data);

  if (hide) {
    const snapshot = pub(data);
    const pubWeeks = asList(snapshot && snapshot.weekly).filter(
      (w) => w && typeof w === "object" && (String(w.weekStart || "").startsWith(monthYm) || String(w.weekEnd || "").startsWith(monthYm))
    );
    if (!pubWeeks.length) return { items: [], totalTracked: null, weekCount: 0, fromPublic: true };
    const agg = new Map();
    for (const w of pubWeeks) {
      for (const item of asList(w.topCategories)) {
        if (!item || typeof item.categoryId !== "string" || !fmt.isNum(item.pctOfSpend)) continue;
        const prev = agg.get(item.categoryId) || { sum: 0, count: 0 };
        agg.set(item.categoryId, { sum: prev.sum + item.pctOfSpend, count: prev.count + 1 });
      }
    }
    const items = [...agg.entries()]
      .map(([id, stat]) => {
        const cat = categories.get(id);
        return {
          id,
          name: cat && sentence(cat.name) ? cat.name : id,
          emoji: cat && sentence(cat.emoji) ? cat.emoji : "",
          bucket: cat && sentence(cat.bucket) ? cat.bucket : "",
          joyJar: !!(cat && cat.joyJar),
          amount: null,
          sharePct: stat.sum / stat.count,
          cap: null,
          capPct: null,
          overCap: false,
        };
      })
      .sort((a, b) => (b.sharePct || 0) - (a.sharePct || 0) || a.name.localeCompare(b.name));
    return { items, totalTracked: null, weekCount: pubWeeks.length, fromPublic: true };
  }

  const weeks = weeksOf(data).filter(
    (w) => String(w.weekStart || "").startsWith(monthYm) || String(w.weekEnd || "").startsWith(monthYm)
  );
  if (!weeks.length) return { items: [], totalTracked: null, weekCount: 0, fromPublic: false };

  const totals = new Map();
  for (const week of weeks) {
    const byCategory = asObj(week.byCategory);
    for (const [id, val] of Object.entries(byCategory)) {
      if (!fmt.isNum(val)) continue;
      totals.set(id, (totals.get(id) || 0) + val);
    }
  }
  const grandTotal = [...totals.values()].reduce((acc, v) => acc + v, 0);
  const items = [...totals.entries()]
    .map(([id, amt]) => {
      const cat = categories.get(id);
      const cap = cat && fmt.isNum(cat.monthlyCap) && cat.monthlyCap > 0 ? cat.monthlyCap : null;
      const capPct = cap ? (amt / cap) * 100 : null;
      return {
        id,
        name: cat && sentence(cat.name) ? cat.name : id,
        emoji: cat && sentence(cat.emoji) ? cat.emoji : "",
        bucket: cat && sentence(cat.bucket) ? cat.bucket : "",
        joyJar: !!(cat && cat.joyJar),
        amount: amt,
        sharePct: grandTotal > 0 ? (amt / grandTotal) * 100 : null,
        cap,
        capPct,
        overCap: cap != null && amt > cap,
      };
    })
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  return { items, totalTracked: items.length ? grandTotal : null, weekCount: weeks.length, fromPublic: false };
}

/** One-off expenses occurring in monthYm. */
export function monthOneOffs(data, monthYm) {
  if (!monthYm) return [];
  return asList(data && data.budget && data.budget.oneOffs).filter(
    (item) => item && typeof item === "object" && typeof item.date === "string" && item.date.startsWith(monthYm)
  );
}

/** Joy jar state for a specific monthYm. */
export function monthJoyJar(data, monthYm, hide = false) {
  if (!monthYm) return null;
  const snapshot = pub(data);
  if (hide && snapshot) {
    const pubMonth = asList(snapshot.months).find((m) => m && m.month === monthYm);
    if (pubMonth && (fmt.isNum(pubMonth.joyJarPctUsed) || sentence(pubMonth.joyJarStatus))) {
      return {
        month: monthYm,
        pct: fmt.isNum(pubMonth.joyJarPctUsed) ? pubMonth.joyJarPctUsed : null,
        status: sentence(pubMonth.joyJarStatus),
        spent: null,
        cap: null,
        fromPublic: true,
      };
    }
    const curr = asObj(snapshot.currentMonth);
    if (curr.month === monthYm && curr.joyJar && typeof curr.joyJar === "object") {
      return {
        month: monthYm,
        pct: fmt.isNum(curr.joyJar.pctUsed) ? curr.joyJar.pctUsed : null,
        status: sentence(curr.joyJar.status),
        spent: null,
        cap: null,
        fromPublic: true,
      };
    }
    return null;
  }

  const jar = asObj(data && data.joyJar);
  const cap = fmt.isNum(jar.cap) ? jar.cap : null;
  if (jar.month === monthYm && (fmt.isNum(jar.pctUsed) || fmt.isNum(jar.spent) || sentence(jar.status))) {
    return {
      month: monthYm,
      pct: fmt.isNum(jar.pctUsed) ? jar.pctUsed : null,
      status: sentence(jar.status),
      spent: fmt.isNum(jar.spent) ? jar.spent : null,
      cap,
      fromPublic: false,
    };
  }
  const hist = asList(jar.history).find((item) => item && item.month === monthYm);
  if (hist) {
    return {
      month: monthYm,
      pct: fmt.isNum(hist.pctUsed) ? hist.pctUsed : null,
      status: sentence(hist.status),
      spent: fmt.isNum(hist.spent) ? hist.spent : null,
      cap,
      fromPublic: false,
    };
  }
  if (snapshot) {
    const pubMonth = asList(snapshot.months).find((m) => m && m.month === monthYm);
    if (pubMonth && (fmt.isNum(pubMonth.joyJarPctUsed) || sentence(pubMonth.joyJarStatus))) {
      return {
        month: monthYm,
        pct: fmt.isNum(pubMonth.joyJarPctUsed) ? pubMonth.joyJarPctUsed : null,
        status: sentence(pubMonth.joyJarStatus),
        spent: null,
        cap: null,
        fromPublic: true,
      };
    }
  }
  return null;
}

/** Payday transfer status for a specific monthYm. */
export function monthPayday(data, monthYm, hide = false) {
  if (!monthYm) return null;
  const block = asObj(data && data.paydayTransfer);
  const streak = fmt.isNum(block.streak) ? block.streak : null;
  const snapshot = pub(data);

  if (hide && snapshot) {
    const pubMonth = asList(snapshot.months).find((m) => m && m.month === monthYm);
    if (pubMonth && sentence(pubMonth.paydayTransferStatus)) {
      return {
        month: monthYm,
        mark: statusMark(pubMonth.paydayTransferStatus),
        salaryDate: "",
        date: "",
        amount: null,
        note: "",
        streak,
        fromPublic: true,
      };
    }
    return null;
  }

  const row = asList(block.history).find((item) => item && item.month === monthYm);
  if (!row) return null;
  return {
    month: monthYm,
    mark: statusMark(row.transferred),
    salaryDate: typeof row.salaryDate === "string" ? row.salaryDate : "",
    date: typeof row.date === "string" ? row.date : "",
    amount: fmt.isNum(row.amount) ? row.amount : null,
    note: sentence(row.note),
    streak,
    fromPublic: false,
  };
}

/**
 * Build a cohesive monthly briefing snapshot uniting a selected review with
 * prior-month deltas, cash flow, bucket split & outliers, category drivers,
 * one-offs, joy jar, payday transfer, and alerts.
 */
export function monthSnapshot(data, selectedItem, allReviewItems, hide = false) {
  const review = selectedItem.review;
  const monthYm = selectedItem.month;
  const rules = rulesOf(data);
  const trends = trendSummary(data);

  const monthEntry = monthYm ? trends.months.find((m) => m.month === monthYm) || null : null;
  const monthDeltaSet = monthYm ? trends.deltasByMonth.get(monthYm) || null : null;

  // Find the immediately preceding review (allReviewItems is newest-first)
  const idx = allReviewItems.findIndex((item) => item.key === selectedItem.key);
  const prevReviewItem = idx >= 0 ? allReviewItems.slice(idx + 1).find((item) => item.month && item.month !== monthYm) || null : null;

  const hasReviewSpent = Object.prototype.hasOwnProperty.call(review, "totalSpent");
  const hasReviewRate = Object.prototype.hasOwnProperty.call(review, "savingsRate");

  const reviewSpent = fmt.isNum(review.totalSpent) ? review.totalSpent : null;
  const combined = monthEntry ? asObj(monthEntry.combined) : {};
  const spent = hasReviewSpent ? reviewSpent : fmt.isNum(combined.out) ? combined.out : null;

  // Compute prior-month spent for MoM delta (only when not hidden)
  let prevSpent = null;
  let prevSpentMonth = "";
  if (monthDeltaSet && monthDeltaSet.out) {
    prevSpent = monthDeltaSet.out.previous;
    prevSpentMonth = monthDeltaSet.out.prevMonth;
  } else if (prevReviewItem) {
    const pr = prevReviewItem.review;
    const prevMonthObj = trends.months.find((m) => m.month === prevReviewItem.month);
    const candidate = fmt.isNum(pr.totalSpent) ? pr.totalSpent : prevMonthObj && fmt.isNum(asObj(prevMonthObj.combined).out) ? prevMonthObj.combined.out : null;
    if (fmt.isNum(candidate)) {
      prevSpent = candidate;
      prevSpentMonth = prevReviewItem.month;
    }
  }
  const spentDelta = !hide && fmt.isNum(spent) && fmt.isNum(prevSpent) ? monthDelta(spent, prevSpent, prevSpentMonth) : null;

  const savingsRate = hasReviewRate ? extractSavingsRate(review.savingsRate) : null;
  const prevRate = prevReviewItem ? extractSavingsRate(prevReviewItem.review.savingsRate) : null;
  const savingsRateDelta =
    fmt.isNum(savingsRate) && fmt.isNum(prevRate)
      ? { diff: savingsRate - prevRate, prevMonth: prevReviewItem.month }
      : null;

  const isNewest = idx === 0;
  const rawAlerts = isNewest ? overviewAlerts(data, hide) : [];

  return {
    month: monthYm,
    review,
    hasReviewSpent,
    hasReviewRate,
    spent,
    spentDelta,
    net: !hide && fmt.isNum(combined.net) ? combined.net : null,
    netDelta: !hide && monthDeltaSet ? monthDeltaSet.net : null,
    inFlow: !hide && fmt.isNum(combined.in) ? combined.in : null,
    outFlow: !hide && fmt.isNum(combined.out) ? combined.out : null,
    savingsRate,
    savingsRateDelta,
    savingsRateTarget: rules.savingsRateTargetPct,
    split: monthSplit(data, monthYm, hide),
    drivers: monthCategoryDrivers(data, monthYm, hide),
    oneOffs: hide ? [] : monthOneOffs(data, monthYm),
    joy: monthJoyJar(data, monthYm, hide),
    payday: monthPayday(data, monthYm, hide),
    alerts: rawAlerts,
    hasFlowData: !!monthEntry,
  };
}
