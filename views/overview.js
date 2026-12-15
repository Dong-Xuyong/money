import { el } from "../dom.js";
import * as fmt from "../format.js";
import {
  BUCKETS,
  WAITING,
  actualFlag,
  dataThrough,
  emergencyPct,
  joyView,
  lastMonths,
  overviewAlerts,
  paydayRows,
  rulesOf,
  savingsRateView,
  signedPct,
  splitSource,
} from "../practice.js";
import { alertBanner, eyebrow, jarGraphic, marks, milestones, splitList, statusChip, waitingCard } from "./ui.js";

export function render(root, data, ctx) {
  const hide = !!(ctx && ctx.hideAmounts);
  const rules = rulesOf(data);
  root.replaceChildren(
    ...[
      hero(data),
      alertsCard(data, hide),
      splitCard(data, rules, hide),
      emergencyCard(data, rules, ctx, hide),
      joyCard(data, ctx, hide),
      paydayCard(data, rules, ctx, hide),
      rateCard(data, rules, hide),
    ].filter(Boolean)
  );
}

function hero(data) {
  const through = dataThrough(data);
  return el(
    "div",
    { class: "card dx-card money-card" },
    eyebrow("💰 Overview"),
    el("h2", { class: "card-title money-display" }, "This month at a glance"),
    through ? el("p", { class: "data-through" }, "Data through " + fmt.date(through)) : null
  );
}

function alertsCard(data, hide) {
  const alerts = overviewAlerts(data, hide);
  if (!alerts.length) return null;
  return el("div", { class: "alert-stack", "aria-label": "⚠️ Alerts" }, alerts.map(alertBanner));
}

function splitCard(data, rules, hide) {
  const source = splitSource(data, rules, hide);
  const chips = BUCKETS.map((id) => rules.targets[id] + "% " + id);
  const body = source.waiting
    ? el("p", { class: "muted" }, WAITING)
    : splitList(BUCKETS.map((id) => ({ id, target: source.targets[id], actual: source.actual ? source.actual[id] : null })));
  const month = source.month ? fmt.monthLabel(source.month) : "";
  return el(
    "div",
    { class: "card dx-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "25 · 15 · 50 · 10"),
      source.partial ? el("span", { class: "badge badge-partial" }, "Partial") : null
    ),
    el("p", { class: "section-label" }, rules.basis),
    month ? el("p", { class: "muted small" }, month) : null,
    marks(chips.map((chip) => el("span", { class: "mark" }, chip))),
    meaningLine(rules),
    body,
    source.waiting ? null : flagNote(source)
  );
}

function meaningLine(rules) {
  const bits = BUCKETS.map((id) => {
    const meaning = rules.meaning[id];
    return typeof meaning === "string" && meaning ? id + ": " + meaning : "";
  }).filter(Boolean);
  return bits.length ? el("p", { class: "muted small" }, bits.join(" · ")) : null;
}

function flagNote(source) {
  const flagged = BUCKETS.some((id) => actualFlag(source.actual && source.actual[id], source.targets[id]));
  return flagged ? el("p", { class: "muted small" }, "⚠️ Marks a bucket over its target, or below zero.") : null;
}

function emergencyCard(data, rules, ctx, hide) {
  const fund = (data && data.savings && data.savings.emergencyFund) || {};
  const view = emergencyPct(data, hide);
  const goal = fmt.isNum(fund.goal) ? fund.goal : rules.emergencyFundGoal;
  const pct = view.pct;
  const width = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const status = pct == null ? "—" : pct >= 100 ? "Goal reached" : signedPct(pct);
  const showEuros = !hide && !view.fromPublic;
  return el(
    "div",
    { class: "card dx-card money-card" },
    el("h2", { class: "card-title" }, "🛟 Emergency fund"),
    milestones(pct),
    el(
      "div",
      { class: "stat-big num" },
      showEuros ? ctx.money(fund.current) : status,
      showEuros ? el("span", { class: "muted" }, " of " + ctx.money(goal)) : null
    ),
    el(
      "div",
      {
        class: "progress progress-lg",
        role: "progressbar",
        "aria-label": "Emergency fund",
        "aria-valuemin": "0",
        "aria-valuemax": showEuros && fmt.isNum(goal) ? goal : 100,
        "aria-valuenow": showEuros && fmt.isNum(fund.current) ? fund.current : pct == null ? null : Math.round(width),
        "aria-valuetext": status,
      },
      el("div", { class: "progress-fill", style: { width: width + "%" } })
    ),
    el("p", { class: "muted small num" }, showEuros ? fundStatus(fund, ctx) : status),
    showEuros ? el("p", { class: "muted small" }, "As of " + fmt.date(fund.currentAt)) : null,
    showEuros && typeof fund.note === "string" && fund.note ? el("p", { class: "muted small" }, fund.note) : null
  );
}

function fundStatus(fund, ctx) {
  if (!fmt.isNum(fund.current) || !fmt.isNum(fund.goal) || fund.goal <= 0) return "— · — to go";
  const ratio = fund.current / fund.goal;
  if (ratio >= 1) return "Goal reached";
  return fmt.pct(ratio * 100) + " · " + ctx.money(fund.goal - fund.current) + " to go";
}

function joyCard(data, ctx, hide) {
  const view = joyView(data, hide);
  if (view.waiting) return waitingCard("🫙 Joy jar");
  const history = lastMonths(view.history, 6);
  const capLine = !hide && !view.fromPublic ? capSpent(view, ctx) : null;
  return el(
    "div",
    { class: "card dx-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "🫙 Joy jar" + (view.month ? " · " + fmt.monthLabel(view.month) : "")),
      statusChip(view.status)
    ),
    el("div", { class: "jar-row" }, jarGraphic(view.pct, view.status), el("div", {}, el("div", { class: "stat-big num" }, view.pct == null ? "—" : signedPct(view.pct)), capLine)),
    view.current
      ? el(
          "p",
          { class: "muted small" },
          fmt.monthLabel(view.current.month) + (view.current.partial ? " so far" : "") + ": " + (view.current.status || "—") + (view.current.pct == null ? "" : " · " + signedPct(view.current.pct))
        )
      : null,
    history.length
      ? el(
          "div",
          { class: "history-strip", "aria-label": "Joy jar, last months" },
          history.map((item) =>
            el(
              "div",
              { class: "history-cell history-" + (item.status || "unknown") },
              el("span", { class: "history-month" }, fmt.monthLabel(item.month, { short: true })),
              el("span", { class: "history-mark" }, item.partial ? "⏳" : joyGlyph(item.status)),
              el("span", { class: "num small" }, signedPct(fmt.isNum(item.pctUsed) ? item.pctUsed : item.pct))
            )
          )
        )
      : null
  );
}

function capSpent(view, ctx) {
  if (!fmt.isNum(view.spent) && !fmt.isNum(view.cap)) return null;
  return el("p", { class: "muted small num" }, ctx.money(view.spent) + " of " + ctx.money(view.cap));
}

function joyGlyph(status) {
  if (status === "under") return "✅";
  if (status === "near") return "⚠️";
  if (status === "over") return "❌";
  return "—";
}

function paydayCard(data, rules, ctx, hide) {
  const view = paydayRows(data, hide);
  if (view.waiting) return waitingCard("📅 Payday transfer");
  const amount = hide || view.fromPublic ? null : fmt.isNum(view.amount) ? view.amount : rules.paydayAmount;
  const rule = (amount == null ? "Within " : ctx.money(amount) + " within ") + rules.paydayWithinDays + " days of " + rules.paydayTrigger;
  return el(
    "div",
    { class: "card dx-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "📅 Payday transfer"),
      el("span", { class: "mark" }, view.streak ? "🔥 " + view.streak + (view.streak === 1 ? " month" : " months") : "No streak yet")
    ),
    el("p", { class: "section-label" }, rule),
    view.rows.length
      ? el(
          "ul",
          { class: "rows" },
          view.rows.map((row) =>
            el(
              "li",
              { class: "row" },
              el(
                "div",
                { class: "row-main" },
                el("div", { class: "row-title" }, row.mark.icon + " " + fmt.monthLabel(row.month) + " · " + row.mark.label),
                row.salaryDate ? el("p", { class: "muted small" }, "Salary " + fmt.date(row.salaryDate)) : null,
                row.note ? el("p", { class: "muted small" }, row.note) : null
              ),
              el("div", { class: "row-end" }, el("span", { class: "num" }, hide || view.fromPublic ? "" : ctx.money(row.amount)))
            )
          )
        )
      : el("p", { class: "muted" }, "No payday months yet.")
  );
}

function rateCard(data, rules, hide) {
  const view = savingsRateView(data, rules, hide);
  const pct = view.pct == null ? "—" : signedPct(view.pct);
  const target = signedPct(view.target);
  const width = view.pct == null || !fmt.isNum(view.target) || view.target <= 0 ? 0 : Math.max(0, Math.min(100, (view.pct / view.target) * 100));
  return el(
    "div",
    { class: "card dx-card money-card" },
    el("div", { class: "label" }, "Savings rate"),
    el("div", { class: "stat-value num" }, pct + " of " + target + " target"),
    el(
      "div",
      {
        class: "progress",
        role: "progressbar",
        "aria-label": "Savings rate",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": String(Math.round(width)),
        "aria-valuetext": pct,
      },
      el("div", { class: "progress-fill is-alt", style: { width: width + "%" } })
    ),
    view.basis ? el("p", { class: "muted small" }, view.basis) : null
  );
}
