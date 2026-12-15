// Pure readers for finance.json. Missing new sections stay empty. Nothing here guesses euros.
import { isNum } from "./format.js";

export const BUCKETS = ["growth", "stability", "essentials", "rewards"];

export const BUCKET_META = {
  growth: { name: "Growth", emoji: "📈" },
  stability: { name: "Stability", emoji: "🛡️" },
  essentials: { name: "Essentials", emoji: "🏠" },
  rewards: { name: "Rewards", emoji: "🎁" },
};

export const BRIEF_QUESTIONS = [
  "Is this an impulse?",
  "Brand or value: what's the cost per wear/use?",
  "Does it truly improve my life?",
];

export const WAITING = "⏳ Waiting for Bellemere's data";

const FALLBACK_TARGETS = { growth: 25, stability: 15, essentials: 50, rewards: 10 };

export function asObj(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function asList(value) {
  return Array.isArray(value) ? value : [];
}

function text(value) {
  return typeof value === "string" && value.trim() !== "" ? value : "";
}

function num(value, fallback) {
  return isNum(value) ? value : fallback;
}

export function pub(data) {
  const value = data && data.public;
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

export function questionsOf(data) {
  const list = data && data.rules && data.rules.purchaseFilter && data.rules.purchaseFilter.questions;
  const clean = asList(list).filter((q) => typeof q === "string" && q.trim() !== "");
  return clean.length ? clean : BRIEF_QUESTIONS.slice();
}

export function rulesOf(data) {
  const rules = asObj(data && data.rules);
  const buckets = asObj(rules.buckets);
  const payday = asObj(rules.paydayTransfer);
  const targets = {};
  for (const id of BUCKETS) targets[id] = num(buckets[id], FALLBACK_TARGETS[id]);
  return {
    basis: text(buckets.basis) || "25-15-50-10 (Mark Tilbury)",
    targets,
    meaning: asObj(buckets.meaning),
    emergencyFundGoal: num(rules.emergencyFundGoal, 3000),
    joyJarCap: num(rules.joyJarCap, 120),
    paydayAmount: num(payday.amount, 150),
    paydayWithinDays: num(payday.dueWithinDays, 3),
    paydayTrigger: text(payday.trigger) || "salary credit",
    savingsRateTargetPct: num(rules.savingsRateTargetPct, 12.6),
    weeklyBudget: isNum(rules.weeklyBudget) ? rules.weeklyBudget : null,
    week: text(rules.week),
    questions: questionsOf(data),
  };
}

/** Signed percentage label. Bar widths use clampWidth; this keeps the real number. */
export function signedPct(value) {
  if (!isNum(value)) return "—";
  const abs = Math.round(Math.abs(value) * 10) / 10;
  if (abs === 0) return "0%";
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return (value < 0 ? "−" : "") + body + "%";
}

export function clampWidth(value) {
  if (!isNum(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function actualFlag(value, target) {
  if (!isNum(value)) return false;
  if (value < 0) return true;
  return isNum(target) && value > target;
}

export function dataThrough(data) {
  const date = pub(data) && pub(data).dataThrough;
  return typeof date === "string" && date ? date : "";
}

function mergeTargets(fallback, override) {
  const targets = { ...fallback };
  const extra = asObj(override);
  for (const id of BUCKETS) if (isNum(extra[id])) targets[id] = extra[id];
  return targets;
}

/** Latest actual month, or the public latest month when amounts are hidden and public covers it. */
export function splitSource(data, rules, hide) {
  const snapshot = pub(data);
  if (hide && snapshot) {
    const latest = asObj(snapshot.latestMonth);
    if (latest.buckets && typeof latest.buckets === "object" && !Array.isArray(latest.buckets)) {
      return {
        month: text(latest.month),
        partial: !!latest.partial,
        targets: mergeTargets(rules.targets, latest.bucketTargets),
        actual: latest.buckets,
        waiting: false,
        fromPublic: true,
      };
    }
  }
  const rows = asList(data && data.budget && data.budget.actual)
    .filter((row) => row && typeof row.month === "string")
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month));
  const row = rows.length ? rows[rows.length - 1] : null;
  if (!row) {
    return { month: "", partial: false, targets: rules.targets, actual: null, waiting: true, fromPublic: false };
  }
  return {
    month: row.month,
    partial: !!row.partial,
    targets: rules.targets,
    actual: asObj(row.buckets),
    waiting: false,
    fromPublic: false,
  };
}

export function categoryMap(data) {
  const map = new Map();
  for (const category of asList(data && data.categories)) {
    if (category && typeof category.id === "string" && category.id) map.set(category.id, category);
  }
  return map;
}

export function weeksOf(data) {
  return asList(data && data.weekly)
    .filter((week) => week && typeof week.weekStart === "string")
    .slice()
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

export function publicWeek(data, weekStart) {
  const weeks = pub(data) && pub(data).weekly;
  return asList(weeks).find((week) => week && week.weekStart === weekStart) || null;
}

export function alertRulesOf(data) {
  return asList(data && data.alertRules).filter((rule) => rule && typeof rule === "object");
}

export function numberText(value) {
  if (!isNum(value)) return "";
  const abs = Math.round(Math.abs(value) * 10) / 10;
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return (value < 0 ? "−" : "") + body;
}

/** Fill `{name}` tokens. Unknown tokens stay so a rule template is still readable. */
export function fillTemplate(message, values) {
  if (typeof message !== "string") return "";
  return message.replace(/\{([A-Za-z0-9_]+)\}/g, (token, key) => {
    const value = values && values[key];
    return value == null || value === "" ? token : String(value);
  });
}

export function weekAlertView(alert, rules, values) {
  if (typeof alert === "string" && alert) {
    const rule = asList(rules).find((item) => item && item.id === alert);
    const message = fillTemplate((rule && text(rule.message)) || alert, values);
    return { level: (rule && rule.level) || "info", message };
  }
  if (alert && typeof alert === "object" && !Array.isArray(alert)) {
    return { level: text(alert.level) || "info", message: fillTemplate(text(alert.message) || "—", values) };
  }
  return null;
}

export function topCategoryShares(week, categories) {
  const spent = asObj(week && week.byCategory);
  const entries = Object.entries(spent)
    .filter(([, value]) => isNum(value))
    .sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  return entries.map(([id, value]) => {
    const category = categories.get(id);
    return {
      id,
      name: category && text(category.name) ? category.name : id,
      emoji: category && text(category.emoji) ? category.emoji : "",
      amount: value,
      pct: total > 0 ? (value / total) * 100 : null,
    };
  });
}

export function emergencyPct(data, hide) {
  const snapshot = pub(data);
  if (hide && snapshot) {
    const current = asObj(snapshot.currentMonth).emergencyFundPctOfGoal;
    const latest = asObj(snapshot.latestMonth).emergencyFundPctOfGoal;
    if (isNum(current)) return { pct: current, fromPublic: true };
    if (isNum(latest)) return { pct: latest, fromPublic: true };
  }
  const fund = asObj(data && data.savings && data.savings.emergencyFund);
  if (isNum(fund.current) && isNum(fund.goal) && fund.goal > 0) {
    return { pct: (fund.current / fund.goal) * 100, fromPublic: false };
  }
  return { pct: null, fromPublic: false };
}

export function joyView(data, hide) {
  const jar = data && data.joyJar;
  const obj = asObj(jar);
  const present = !!(jar && typeof jar === "object" && !Array.isArray(jar) && (text(obj.month) || isNum(obj.pctUsed) || isNum(obj.cap) || isNum(obj.spent)));
  const snapshot = pub(data);
  if (hide && snapshot) {
    const latest = asObj(snapshot.latestMonth);
    const latestJoy = asObj(latest.joyJar);
    if (isNum(latestJoy.pctUsed) || text(latestJoy.status)) {
      const month = text(obj.month) || text(latest.month);
      const current = asObj(snapshot.currentMonth);
      const currentJoy = asObj(current.joyJar);
      const currentMonth = text(current.month);
      return {
        waiting: false,
        fromPublic: true,
        month,
        pct: isNum(latestJoy.pctUsed) ? latestJoy.pctUsed : null,
        status: text(latestJoy.status),
        cap: null,
        spent: null,
        history: publicJoyHistory(snapshot),
        current:
          currentMonth && currentMonth !== month && (isNum(currentJoy.pctUsed) || text(currentJoy.status))
            ? { month: currentMonth, partial: !!current.partial, pct: isNum(currentJoy.pctUsed) ? currentJoy.pctUsed : null, status: text(currentJoy.status) }
            : null,
      };
    }
  }
  if (!present) return { waiting: true };
  return {
    waiting: false,
    fromPublic: false,
    month: text(obj.month),
    pct: isNum(obj.pctUsed) ? obj.pctUsed : null,
    status: text(obj.status),
    cap: isNum(obj.cap) ? obj.cap : null,
    spent: isNum(obj.spent) ? obj.spent : null,
    history: asList(obj.history).filter((item) => item && typeof item === "object"),
    current: null,
  };
}

function publicJoyHistory(snapshot) {
  return asList(snapshot.months)
    .filter((item) => item && typeof item.month === "string")
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((item) => ({
      month: item.month,
      pctUsed: isNum(item.joyJarPctUsed) ? item.joyJarPctUsed : null,
      status: text(item.joyJarStatus),
      partial: !!item.partial,
    }));
}

export function lastMonths(history, count) {
  return asList(history)
    .filter((item) => item && typeof item.month === "string")
    .slice()
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-count);
}

export function paydayRows(data, hide) {
  const block = data && data.paydayTransfer;
  const obj = asObj(block);
  const privateRows = asList(obj.history).filter((item) => item && typeof item.month === "string");
  const snapshot = pub(data);
  const covered = hide && snapshot && asList(snapshot.months).some((item) => item && text(item.paydayTransferStatus));
  if (covered) {
    const notes = new Map(privateRows.map((item) => [item.month, item]));
    const rows = asList(snapshot.months)
      .filter((item) => item && typeof item.month === "string")
      .slice()
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((item) => {
        const extra = notes.get(item.month) || {};
        return {
          month: item.month,
          mark: statusMark(item.paydayTransferStatus),
          salaryDate: typeof extra.salaryDate === "string" ? extra.salaryDate : "",
          note: text(extra.note),
          amount: null,
        };
      });
    return { waiting: rows.length === 0 && !isNum(obj.streak), fromPublic: true, rows, streak: isNum(obj.streak) ? obj.streak : null, amount: null };
  }
  if (!block || typeof block !== "object" || Array.isArray(block) || (privateRows.length === 0 && !isNum(obj.amount) && !isNum(obj.streak))) {
    return { waiting: true, rows: [], streak: null, amount: null, fromPublic: false };
  }
  const rows = privateRows
    .slice()
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((item) => ({
      month: item.month,
      mark: statusMark(item.transferred),
      salaryDate: typeof item.salaryDate === "string" ? item.salaryDate : "",
      note: text(item.note),
      amount: item.amount,
      transferred: item.transferred,
    }));
  return { waiting: false, fromPublic: false, rows, streak: isNum(obj.streak) ? obj.streak : null, amount: isNum(obj.amount) ? obj.amount : null };
}

export function statusMark(status) {
  if (status === true || status === "transferred" || status === "done" || status === "paid") {
    return { icon: "✅", label: "Transferred" };
  }
  if (status === false || status === "missed") return { icon: "❌", label: "Missed" };
  if (status == null || status === "pending") return { icon: "⏳", label: "Pending" };
  return { icon: "⏳", label: String(status) };
}

export function savingsRateView(data, rules, hide) {
  const snapshot = pub(data);
  const saved = asObj(data && data.savings && data.savings.savingsRate);
  if (hide && snapshot) {
    const latest = asObj(snapshot.latestMonth);
    if (isNum(latest.savingsRatePct) || isNum(latest.savingsRateTargetPct)) {
      return {
        pct: isNum(latest.savingsRatePct) ? latest.savingsRatePct : null,
        target: isNum(latest.savingsRateTargetPct) ? latest.savingsRateTargetPct : rules.savingsRateTargetPct,
        basis: "",
        fromPublic: true,
      };
    }
  }
  return {
    pct: isNum(saved.pct) ? saved.pct : null,
    target: isNum(saved.targetPct) ? saved.targetPct : rules.savingsRateTargetPct,
    basis: hide ? "" : text(saved.basis),
    fromPublic: false,
  };
}

export function overviewAlerts(data, hide) {
  const snapshot = pub(data);
  if (hide && snapshot && snapshot.alerts && Array.isArray(snapshot.alerts.items)) {
    return snapshot.alerts.items.filter((item) => item && typeof item === "object");
  }
  return asList(data && data.alerts).filter((item) => item && typeof item === "object");
}

export function purchaseVerdict(questions, answers) {
  const lower = questions.map((q) => String(q).toLowerCase());
  const find = (pred) => lower.findIndex(pred);
  const impulse = find((s) => s.includes("impulse"));
  if (impulse >= 0) {
    const improves = find((s) => s.includes("improve"));
    if (improves >= 0 && answers[improves] === false) return { id: "skip", title: "Skip", waitDays: 0 };
    if (answers[impulse] === true) return { id: "wait", title: "Wait 7 days", waitDays: 7 };
    if (answers[impulse] === false && (improves < 0 || answers[improves] === true)) return { id: "buy", title: "Buy", waitDays: 0 };
    return { id: "skip", title: "Skip", waitDays: 0 };
  }
  const need = find((s) => /\bneed\b/.test(s));
  const wait = find((s) => s.includes("wait"));
  const fit = find((s) => s.includes("fit") || s.includes("bucket"));
  if (need >= 0 && answers[need] === false) return { id: "skip", title: "Skip", waitDays: 0 };
  if (wait >= 0 && answers[wait] === true) {
    const days = /48/.test(lower[wait]) ? 2 : 7;
    return { id: "wait", title: days === 2 ? "Wait 48 hours" : "Wait 7 days", waitDays: days };
  }
  if (fit >= 0 && answers[fit] === false) return { id: "skip", title: "Skip", waitDays: 0 };
  return { id: "buy", title: "Buy", waitDays: 0 };
}

export function verdictGlyph(id) {
  if (id === "buy") return "✅";
  if (id === "wait") return "⏳";
  return "❌";
}

export function costPerUse(price, uses) {
  const parsed = (value) => {
    if (typeof value === "number") return value;
    if (typeof value !== "string" || value.trim() === "") return NaN;
    return Number(value.trim().replace(",", "."));
  };
  const amount = parsed(price);
  const count = parsed(uses);
  if (!Number.isFinite(amount) || !Number.isFinite(count) || amount < 0 || count <= 0) return null;
  return amount / count;
}

export function readyDate(from, days) {
  const date = from instanceof Date ? new Date(from.getTime()) : new Date(String(from) + "T00:00:00");
  date.setDate(date.getDate() + days);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + month + "-" + day;
}

export function pacePct(total, avg) {
  if (!isNum(total) || !isNum(avg) || avg <= 0) return null;
  return (total / avg) * 100;
}
