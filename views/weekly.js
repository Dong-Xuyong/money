import { el } from "../dom.js";
import * as fmt from "../format.js";
import { amount } from "../figures.js";
import {
  alertRulesOf,
  categoryMap,
  numberText,
  pacePct,
  publicWeek,
  rulesOf,
  signedPct,
  topCategoryShares,
  weekAlertView,
  weeksOf,
} from "../practice.js";
import { alertBanner, eyebrow, waitingCard } from "./ui.js";

export function render(root, data, ctx) {
  const weeks = weeksOf(data);
  if (!weeks.length) {
    root.replaceChildren(waitingCard("📊 Weekly"));
    return;
  }
  const selected = weeks.find((week) => week.weekStart === ctx.state.week) || weeks[weeks.length - 1];
  ctx.state.week = selected.weekStart;
  const select = (weekStart) => {
    ctx.state.week = weekStart;
    ctx.rerender();
  };
  let chip = null;
  const chips = weeks.map((week) => {
    const pressed = week === selected;
    const button = el(
      "button",
      { type: "button", class: "chip ui-chip", "aria-pressed": pressed ? "true" : "false", onclick: () => select(week.weekStart) },
      fmt.date(week.weekStart)
    );
    if (pressed) chip = button;
    return button;
  });
  root.replaceChildren(el("div", { class: "card ui-card" }, el("div", { class: "chips" }, chips)), weekCard(data, selected, ctx));
  if (chip) chip.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function weekCard(data, week, ctx) {
  const hide = !!ctx.hideAmounts;
  const snapshot = hide ? publicWeek(data, week.weekStart) : null;
  const rules = rulesOf(data);
  const categories = categoryMap(data);
  const verdict = typeof week.verdict === "string" && week.verdict.trim() ? week.verdict : "—";
  const pace = hide && snapshot && fmt.isNum(snapshot.vs4WeekAvgPct) ? snapshot.vs4WeekAvgPct : pacePct(week.total, week.avg4w);
  const values = {
    pct: numberText(pace),
    month: typeof week.weekStart === "string" ? week.weekStart.slice(0, 7) : "",
  };
  const alerts = (Array.isArray(week.alerts) ? week.alerts : [])
    .map((alert) => weekAlertView(alert, alertRulesOf(data), values))
    .filter(Boolean);
  return el(
    "div",
    { class: "card ui-card money-card" },
    eyebrow("📊 This week"),
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, fmt.date(week.weekStart) + " – " + fmt.date(week.weekEnd)),
      week.partial ? el("span", { class: "badge badge-partial" }, "Partial") : null
    ),
    week.partial ? el("p", { class: "partial-line" }, "⏳ partial, data through " + fmt.date(week.dataThrough)) : null,
    rules.week ? el("p", { class: "muted small" }, rules.week) : null,
    compareBlock(week, snapshot, ctx, hide),
    el("h3", { class: "section-label" }, "Top categories"),
    categoryBlock(week, snapshot, categories, ctx, hide),
    el("h3", { class: "section-label" }, "Verdict"),
    el("p", { class: "verdict" }, verdict),
    alerts.length ? el("div", { class: "alert-stack" }, alerts.map(alertBanner)) : el("p", { class: "muted small" }, "No alerts this week.")
  );
}

function compareBlock(week, snapshot, ctx, hide) {
  if (hide && snapshot && (fmt.isNum(snapshot.spentPctOfWeeklyBudget) || fmt.isNum(snapshot.vs4WeekAvgPct))) {
    return el(
      "div",
      { class: "stats" },
      stat("Of weekly budget", fmt.isNum(snapshot.spentPctOfWeeklyBudget) ? signedPct(snapshot.spentPctOfWeeklyBudget) : "—"),
      stat("Of 4-week average", fmt.isNum(snapshot.vs4WeekAvgPct) ? signedPct(snapshot.vs4WeekAvgPct) : "—")
    );
  }
  const pace = pacePct(week.total, week.avg4w);
  const basis = fmt.isNum(week.avg4w) && week.avg4w > 0 ? week.avg4w : null;
  return el(
    "div",
    {},
    el(
      "div",
      { class: "stats" },
      stat("This week", amount(ctx, week.total, basis)),
      stat("4-week average", hide ? (basis ? "100%" : "—") : ctx.money(week.avg4w))
    ),
    el("p", { class: "muted small num" }, pace == null ? "—" : signedPct(pace) + " of the 4-week average")
  );
}

function categoryBlock(week, snapshot, categories, ctx, hide) {
  if (hide && snapshot && Array.isArray(snapshot.topCategories) && snapshot.topCategories.length) {
    return el(
      "ul",
      { class: "rows" },
      snapshot.topCategories.map((item) => {
        const category = item && categories.get(item.categoryId);
        const name = category && category.name ? category.name : (item && item.categoryId) || "—";
        const emoji = category && category.emoji ? category.emoji + " " : "";
        return row(emoji + name, fmt.isNum(item && item.pctOfSpend) ? signedPct(item.pctOfSpend) : "—", item && item.pctOfSpend);
      })
    );
  }
  const shares = topCategoryShares(week, categories).slice(0, 5);
  if (!shares.length) return el("p", { class: "muted" }, "No category split for this week.");
  const max = shares[0].amount;
  return el(
    "ul",
    { class: "rows" },
    shares.map((item) =>
      row(
        (item.emoji ? item.emoji + " " : "") + item.name,
        hide ? (item.pct == null ? "—" : signedPct(item.pct)) : amount(ctx, item.amount, max),
        hide ? item.pct : item.amount == null || !max ? null : (item.amount / max) * 100
      )
    )
  );
}

function stat(label, value) {
  return el("div", { class: "stat" }, el("span", { class: "label" }, label), el("span", { class: "stat-value" }, value));
}

function row(name, value, pct) {
  const width = fmt.isNum(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  return el(
    "li",
    { class: "row" },
    el(
      "div",
      { class: "row-main", style: { flex: "1" } },
      el("div", { class: "row-title" }, name),
      el(
        "div",
        { class: "progress", role: "progressbar", "aria-label": name, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(width)), "aria-valuetext": typeof value === "string" ? value : name },
        el("div", { class: "progress-fill is-alt", style: { width: width + "%" } })
      )
    ),
    el("div", { class: "row-end" }, el("span", { class: "num" }, value))
  );
}
