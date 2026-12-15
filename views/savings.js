import * as fmt from "../format.js";
import { el } from "../dom.js";
import { amount } from "../figures.js";
import { emergencyPct, signedPct } from "../practice.js";

/**
 * @param {HTMLElement} root  The <section id="view-savings" class="view"> mount point.
 * @param {object} data       The whole finance.json v1 object. Read-only.
 * @param {object} ctx        ViewContext from the shell.
 */
export function render(root, data, ctx) {
  const ef = data.savings?.emergencyFund ?? {};
  const target = data.savings?.monthlyTarget;
  const cards = [emergencyCard(ef, ctx, data), targetCard(ef, target, ctx), balancesCard(data, ctx)];
  const investing = investingCard(data, ctx);
  if (investing) cards.push(investing);
  root.replaceChildren(...cards);
}

function emergencyCard(ef, ctx, data) {
  if (ctx.hideAmounts) return hiddenEmergency(data);
  const ratio = fmt.ratio(ef.current, ef.goal);
  const status = fundStatus(ratio, ef, ctx);
  const note = typeof ef.note === "string" && ef.note !== "" ? ef.note : null;
  return el(
    "div",
    { class: "card dx-card" },
    el("h2", { class: "card-title" }, "Emergency fund"),
    el(
      "div",
      { class: "stat-big num" },
      ctx.money(ef.current),
      el("span", { class: "muted" }, " of " + ctx.money(ef.goal))
    ),
    el(
      "div",
      {
        class: "progress",
        role: "progressbar",
        "aria-label": "Emergency fund",
        "aria-valuemin": 0,
        "aria-valuemax": fmt.isNum(ef.goal) ? ef.goal : null,
        "aria-valuenow": fmt.isNum(ef.current) ? ef.current : null,
        "aria-valuetext": status,
      },
      el("div", { class: "progress-fill", style: { width: (ratio == null ? 0 : ratio * 100) + "%" } })
    ),
    el("p", { class: "muted small num" }, status),
    el("p", { class: "muted small" }, "As of " + fmt.date(ef.currentAt)),
    note ? el("p", { class: "muted small" }, note) : null
  );
}

function hiddenEmergency(data) {
  const view = emergencyPct(data, true);
  const pct = view.pct;
  const width = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const status = pct == null ? "— · — to go" : pct >= 100 ? "Goal reached" : signedPct(pct);
  return el(
    "div",
    { class: "card dx-card" },
    el("h2", { class: "card-title" }, "Emergency fund"),
    el("div", { class: "stat-big num" }, status),
    el(
      "div",
      {
        class: "progress",
        role: "progressbar",
        "aria-label": "Emergency fund",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": pct == null ? null : Math.round(width),
        "aria-valuetext": status,
      },
      el("div", { class: "progress-fill", style: { width: width + "%" } })
    ),
    el("p", { class: "muted small num" }, status)
  );
}

function fundStatus(ratio, ef, ctx) {
  if (ratio == null) return fmt.DASH + " · " + fmt.DASH + " to go";
  if (ratio >= 1) return "Goal reached";
  return fmt.pct(ratio * 100) + " · " + ctx.money(ef.goal - ef.current) + " to go";
}

function targetCard(ef, target, ctx) {
  if (ctx.hideAmounts) {
    const pct = fmt.isNum(target) && fmt.isNum(ef.goal) && ef.goal > 0 ? (target / ef.goal) * 100 : null;
    return el(
      "div",
      { class: "card dx-card" },
      el("div", { class: "label" }, "Monthly savings target"),
      el("div", { class: "stat-value num" }, pct == null ? fmt.DASH : signedPct(pct) + " of the goal")
    );
  }
  const knownTarget = fmt.isNum(target) && target > 0;
  const value = fmt.isNum(target) ? ctx.money(target) + "/mo" : fmt.DASH;
  const remaining = fmt.isNum(ef.goal) && fmt.isNum(ef.current) ? ef.goal - ef.current : null;
  const pace =
    remaining != null && remaining > 0 && knownTarget
      ? "≈ " + Math.ceil(remaining / target) + " months to the goal at this pace"
      : null;
  return el(
    "div",
    { class: "card dx-card" },
    el("div", { class: "label" }, "Monthly savings target"),
    el("div", { class: "stat-value num" }, value),
    pace ? el("p", { class: "muted small" }, pace) : null
  );
}

function balancesCard(data, ctx) {
  const accounts = Array.isArray(data?.accounts) ? data.accounts : [];
  let basis = null;
  for (const account of accounts) {
    const value = account && account.balance;
    if (fmt.isNum(value) && (basis === null || Math.abs(value) > basis)) basis = Math.abs(value);
  }
  return el(
    "div",
    { class: "card dx-card" },
    el("h2", { class: "card-title" }, "Balances"),
    accounts.length
      ? el(
          "ul",
          { class: "rows" },
          accounts.map((account) => balanceRow(account && typeof account === "object" ? account : {}, ctx, basis))
        )
      : el("p", { class: "muted" }, "No accounts in finance.json.")
  );
}

function balanceRow(account, ctx, basis) {
  const name =
    typeof account.name === "string" && account.name !== "" ? account.name : account.id != null ? String(account.id) : fmt.DASH;
  return el(
    "li",
    { class: "row" },
    el(
      "div",
      { class: "row-main" },
      el("div", { class: "row-title" }, name),
      el("div", { class: "muted small" }, "As of " + fmt.date(account.balanceAt))
    ),
    el("div", { class: "row-end" }, el("span", { class: "num" }, ctx.hideAmounts ? amount(ctx, account.balance, basis) : ctx.money(account.balance)))
  );
}

function investingCard(data, ctx) {
  const goal = data && data.savings && data.savings.investingGoal;
  if (!goal || typeof goal !== "object" || Array.isArray(goal)) return null;
  const name = typeof goal.name === "string" && goal.name ? goal.name : "Investing goal";
  const pct = fmt.isNum(goal.pctReached) ? goal.pctReached : null;
  const width = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  return el(
    "div",
    { class: "card dx-card" },
    el("h2", { class: "card-title" }, "📈 " + name),
    el("div", { class: "stat-value num" }, pct == null ? fmt.DASH : signedPct(pct)),
    el(
      "div",
      {
        class: "progress",
        role: "progressbar",
        "aria-label": name,
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": pct == null ? null : Math.round(width),
        "aria-valuetext": pct == null ? fmt.DASH : signedPct(pct),
      },
      el("div", { class: "progress-fill is-alt", style: { width: width + "%" } })
    ),
    ctx.hideAmounts ? null : el("p", { class: "muted small num" }, ctx.money(goal.current) + " of " + ctx.money(goal.goal)),
    !ctx.hideAmounts && typeof goal.note === "string" && goal.note ? el("p", { class: "muted small" }, goal.note) : null
  );
}
