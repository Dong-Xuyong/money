// Monthly Advice & Action Plan panel, plus the local What-If simulator.
import { el } from "../dom.js";
import * as fmt from "../format.js";
import { simulateWhatIf } from "../advisor.js";
import { amount, amountText } from "../figures.js";
import { signedPct } from "../practice.js";
import { eyebrow } from "./ui.js";

const TRIM_STEPS = [0, 25, 50, 100];

function moneyOrHidden(ctx, value, basis) {
  if (ctx.hideAmounts) return amountText(ctx, value, basis);
  return ctx.money(value);
}

function signedOrHidden(ctx, value, basis) {
  if (ctx.hideAmounts) return amountText(ctx, value, basis, { signed: true });
  return ctx.signedMoney(value);
}

function pctLabel(value) {
  if (!fmt.isNum(value)) return fmt.DASH;
  return fmt.pct(value, Number.isInteger(value) ? 0 : 1);
}

function statusBadge(status) {
  if (status === "on-track") return el("span", { class: "badge badge-active" }, "On track");
  if (status === "short") return el("span", { class: "badge badge-review" }, "Below target");
  if (status === "deficit") return el("span", { class: "badge badge-ended" }, "Deficit");
  if (status === "flat") return el("span", { class: "badge badge-partial" }, "Break-even");
  return el("span", { class: "badge badge-partial" }, "Incomplete");
}

function healthVerdict(health, ctx) {
  if (!ctx.hideAmounts) return health.verdict;
  const label = health.month ? fmt.monthLabel(health.month) : "This month";
  const bits = [];
  if (health.partial) bits.push(label + " is still partial, so treat the figures as early.");
  if (fmt.isNum(health.net) && health.net > 0) bits.push(label + " closed with a surplus.");
  else if (fmt.isNum(health.net) && health.net < 0) bits.push(label + " ran a deficit.");
  else if (fmt.isNum(health.net) && health.net === 0) bits.push(label + " broke even.");
  else bits.push(label + " cash-flow net is unknown.");
  if (fmt.isNum(health.savingsRate) && fmt.isNum(health.savingsRateTarget)) {
    bits.push("Savings rate " + pctLabel(health.savingsRate) + " versus target " + pctLabel(health.savingsRateTarget) + ".");
  } else if (fmt.isNum(health.savingsRate)) {
    bits.push("Savings rate is " + pctLabel(health.savingsRate) + ".");
  } else {
    bits.push("Savings rate is unknown this month.");
  }
  return bits.join(" ");
}

function kpi(label, value, sub, valueClass) {
  return el(
    "div",
    { class: "kpi-card" },
    el("span", { class: "label" }, label),
    el("span", { class: "kpi-value num" + (valueClass ? " " + valueClass : "") }, value),
    sub ? el("div", { class: "kpi-sub muted small" }, sub) : null
  );
}

export function advisorHeroCard(advice, ctx) {
  const health = advice.health;
  const basis = health.income || health.spend || advice.runway.avgMonthlySpend;
  return el(
    "article",
    { class: "card ui-card money-card advisor-hero" },
    el(
      "header",
      { class: "briefing-head" },
      el(
        "div",
        { class: "briefing-head-main" },
        eyebrow("Monthly check-in"),
        el("h2", { class: "briefing-title" }, "Monthly Advice & Action Plan")
      ),
      el(
        "div",
        { class: "briefing-head-meta" },
        statusBadge(health.status),
        health.month ? el("span", { class: "muted small" }, fmt.monthLabel(health.month)) : null,
        health.partial ? el("span", { class: "badge badge-partial" }, "Partial") : null
      )
    ),
    el("p", { class: "advisor-verdict" }, healthVerdict(health, ctx)),
    el(
      "div",
      { class: "kpi-grid", dataset: { count: "4" } },
      kpi("Savings rate", pctLabel(health.savingsRate), fmt.isNum(health.savingsRateTarget) ? "Target " + pctLabel(health.savingsRateTarget) : "No target"),
      kpi("Net", signedOrHidden(ctx, health.net, basis), health.netDelta && fmt.isNum(health.netDelta.diff) ? "vs " + fmt.monthLabel(health.netDelta.prevMonth, { short: true }) : null, "tone-" + fmt.tone(health.net)),
      kpi("Spent", moneyOrHidden(ctx, health.spend, basis), fmt.isNum(health.income) ? "In " + moneyOrHidden(ctx, health.income, basis) : "Income unknown"),
      kpi("Runway", fmt.isNum(advice.runway.runwayMonths) ? advice.runway.runwayMonths + " mo" : fmt.DASH, "Aim for " + advice.runway.targetMonths + " months")
    ),
    actionList(advice, ctx, basis)
  );
}

function actionImpact(ctx, action, basis) {
  if (!fmt.isNum(action.impactMonthly)) return el("span", { class: "muted small" }, "Impact TBD");
  if (ctx.hideAmounts) return el("span", { class: "num advisor-impact" }, amount(ctx, action.impactMonthly, basis), "/mo");
  return el("span", { class: "num advisor-impact" }, ctx.money(action.impactMonthly) + "/mo");
}

function actionCopy(action, ctx) {
  if (!ctx.hideAmounts) return { title: action.title, detail: action.detail };
  const titles = {
    "close-deficit": "Close this month's deficit",
    "close-savings-gap": "Lift the savings rate to target",
    "hit-monthly-target": "Fund the monthly savings target",
    "trim-discretionary": action.title.replace(/€[\d,.]+/g, "the overrun"),
    "review-recurring": "Review flagged subscriptions",
    "audit-fixed": "Audit high fixed costs",
    "build-buffer": "Build the emergency buffer",
    "sweep-surplus": "Sweep the monthly surplus",
    "wait-partial": action.title,
    "track-categories": action.title,
    "confirm-charges": action.title,
    "payday-transfer": action.title,
  };
  return {
    title: titles[action.id] || action.title.replace(/€[\d,.+\u2212-]+/g, "").replace(/\s+/g, " ").trim(),
    detail: "Amounts are hidden. Open the matching tab after this check-in to act on the figures.",
  };
}

function actionList(advice, ctx, basis) {
  return el(
    "div",
    { class: "advisor-actions" },
    el("h3", { class: "section-label" }, "Next-month action plan"),
    el(
      "ol",
      { class: "action-plan" },
      advice.actions.map((action) => {
        const copy = actionCopy(action, ctx);
        return el(
          "li",
          { class: "action-item" },
          el("span", { class: "action-rank num" }, String(action.rank)),
          el(
            "div",
            { class: "action-body" },
            el("div", { class: "action-title" }, copy.title),
            el("p", { class: "muted small" }, copy.detail)
          ),
          actionImpact(ctx, action, basis)
        );
      })
    )
  );
}

export function moversCard(advice, ctx) {
  const movers = advice.movers;
  const basis = movers.trackedTotal;
  if (!movers.weekCount && !movers.topDrivers.length) {
    return el(
      "section",
      { class: "card ui-card money-card" },
      el("h2", { class: "card-title" }, "Category movers & leaks"),
      el("p", { class: "muted" }, "No weekly category spend is recorded for this month yet.")
    );
  }
  const increases = movers.increases.slice(0, 4);
  const discretionary = movers.discretionary.slice(0, 4);
  return el(
    "section",
    { class: "card ui-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "Category movers & leaks"),
      el("span", { class: "muted small" }, movers.weekCount + (movers.weekCount === 1 ? " week" : " weeks"))
    ),
    increases.length
      ? el(
          "div",
          { class: "driver-block" },
          el("h3", { class: "section-label" }, movers.prevMonth ? "Biggest rise vs " + fmt.monthLabel(movers.prevMonth) : "Biggest rises"),
          el(
            "ul",
            { class: "rows" },
            increases.map((item) =>
              el(
                "li",
                { class: "row" },
                el(
                  "div",
                  { class: "row-main" },
                  el("span", { class: "row-title" }, (item.emoji ? item.emoji + " " : "") + item.name),
                  el("span", { class: "muted small" }, item.overCap ? "Over cap" : item.discretionary ? "Discretionary" : "Tracked")
                ),
                el("div", { class: "row-end" }, el("span", { class: "num tone-neg" }, signedOrHidden(ctx, item.delta, basis)))
              )
            )
          )
        )
      : el("p", { class: "muted small" }, movers.prevMonth ? "No category rose versus " + fmt.monthLabel(movers.prevMonth) + "." : "No prior month to compare."),
    discretionary.length
      ? el(
          "div",
          { class: "driver-block" },
          el("h3", { class: "section-label" }, "Top discretionary"),
          el(
            "ul",
            { class: "rows" },
            discretionary.map((item) =>
              el(
                "li",
                { class: "row" },
                el(
                  "div",
                  { class: "row-main" },
                  el("span", { class: "row-title" }, (item.emoji ? item.emoji + " " : "") + item.name),
                  item.overCap ? el("span", { class: "mark mark-over" }, "Over cap") : item.joyJar ? el("span", { class: "mark mark-joy" }, "Joy jar") : null
                ),
                el("div", { class: "row-end" }, el("span", { class: "num" }, moneyOrHidden(ctx, item.amount, basis)))
              )
            )
          )
        )
      : null
  );
}

export function recurringCard(advice, ctx) {
  const rec = advice.recurring;
  const basis = rec.totalMonthly;
  if (!rec.items.length) {
    return el(
      "section",
      { class: "card ui-card money-card" },
      el("h2", { class: "card-title" }, "Recurring & subscription audit"),
      el("p", { class: "muted" }, "No subscriptions or recurring bills in finance.json.")
    );
  }
  return el(
    "section",
    { class: "card ui-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "Recurring & subscription audit"),
      el("a", { class: "drill-link", href: "#subs" }, "Open recurring →")
    ),
    el(
      "div",
      { class: "stats" },
      el("div", { class: "stat" }, el("span", { class: "label" }, "Fixed / mo"), el("span", { class: "stat-value num" }, moneyOrHidden(ctx, rec.totalMonthly, basis))),
      el("div", { class: "stat" }, el("span", { class: "label" }, "Review / mo"), el("span", { class: "stat-value num" }, moneyOrHidden(ctx, rec.reviewMonthly, basis))),
      el("div", { class: "stat" }, el("span", { class: "label" }, "Per year"), el("span", { class: "stat-value num" }, moneyOrHidden(ctx, rec.annualTotal, basis)))
    ),
    rec.flags.length
      ? el(
          "ul",
          { class: "note-list" },
          rec.flags.map((flag) => el("li", {}, ctx.hideAmounts ? hideFlag(flag) : flag.message))
        )
      : el("p", { class: "muted small" }, "No high or review flags on the current recurring list."),
    el(
      "ul",
      { class: "rows" },
      rec.flagged.slice(0, 4).map((item) =>
        el(
          "li",
          { class: "row" },
          el(
            "div",
            { class: "row-main" },
            el("span", { class: "row-title" }, item.name),
            el("span", { class: "muted small" }, item.reasons.join(" · "))
          ),
          el("div", { class: "row-end" }, el("span", { class: "num" }, fmt.isNum(item.monthly) ? moneyOrHidden(ctx, item.monthly, basis) + (ctx.hideAmounts ? "" : "/mo") : fmt.DASH))
        )
      )
    )
  );
}

function hideFlag(flag) {
  if (flag.id === "review-items") return "Some recurring items are marked for review.";
  if (flag.id === "fixed-over-income") return "Known fixed costs exceed this month's income.";
  if (flag.id === "fixed-over-spend") return "Known fixed costs are higher than this month's spend.";
  if (flag.id === "unknown-fixed") return flag.message;
  return "Review the recurring list.";
}

export function runwayCard(advice, ctx) {
  const run = advice.runway;
  const basis = run.targetBuffer || run.avgMonthlySpend;
  return el(
    "section",
    { class: "card ui-card money-card" },
    el("h2", { class: "card-title" }, "Emergency buffer & runway"),
    el(
      "div",
      { class: "stats" },
      el("div", { class: "stat" }, el("span", { class: "label" }, "Runway"), el("span", { class: "stat-value num" }, fmt.isNum(run.runwayMonths) ? run.runwayMonths + " mo" : fmt.DASH)),
      el("div", { class: "stat" }, el("span", { class: "label" }, "Avg spend"), el("span", { class: "stat-value num" }, moneyOrHidden(ctx, run.avgMonthlySpend, basis))),
      el("div", { class: "stat" }, el("span", { class: "label" }, "Buffer"), el("span", { class: "stat-value num" }, moneyOrHidden(ctx, run.buffer, basis)))
    ),
    el("p", { class: "advisor-next" }, ctx.hideAmounts ? hiddenRunway(run) : run.nextStep),
    el("a", { class: "drill-link", href: "#savings" }, "Open savings →")
  );
}

function hiddenRunway(run) {
  if (fmt.isNum(run.runwayMonths) && run.runwayMonths < run.targetMonths) {
    return "Runway is under the " + run.targetMonths + "-month target. Keep the payday transfer pointed at the emergency buffer.";
  }
  if (fmt.isNum(run.runwayMonths)) return "Runway is " + run.runwayMonths + " months of average spend.";
  return "Runway is unknown until spend and a buffer balance are both known.";
}

function extraLabel(ctx, value, basis) {
  if (!fmt.isNum(value) || value === 0) return null;
  return "Extra " + moneyOrHidden(ctx, value, basis);
}

function currentTrim(state, id) {
  const trims = state.whatIfTrim || {};
  return fmt.isNum(trims[id]) ? trims[id] : 0;
}

export function whatIfCard(advice, ctx) {
  const state = ctx.state;
  if (!state.whatIfTrim) state.whatIfTrim = {};
  if (!fmt.isNum(state.whatIfTarget)) state.whatIfTarget = advice.whatIf.currentTargetPct;
  const projection = simulateWhatIf(advice, {
    categoryTrimPct: state.whatIfTrim,
    savingsTargetPct: state.whatIfTarget,
  });
  const basis = advice.whatIf.income || projection.projectedMonthly;
  const target = fmt.isNum(state.whatIfTarget) ? state.whatIfTarget : 0;

  const setTrim = (id, pct) => {
    state.whatIfTrim = { ...state.whatIfTrim, [id]: pct };
    ctx.rerender();
  };
  const bumpTarget = (delta) => {
    const next = Math.max(0, Math.min(80, Math.round(((fmt.isNum(state.whatIfTarget) ? state.whatIfTarget : 0) + delta) * 10) / 10));
    state.whatIfTarget = next;
    ctx.rerender();
  };

  return el(
    "section",
    { class: "card ui-card money-card whatif-card" },
    el("h2", { class: "card-title" }, "What-if monthly savings"),
    el("p", { class: "muted small" }, "Trim discretionary categories or change the savings-rate target to see 6-month and 12-month impact. Nothing here is saved."),
    advice.whatIf.categories.length
      ? advice.whatIf.categories.map((category) =>
          el(
            "div",
            { class: "whatif-row" },
            el(
              "div",
              { class: "whatif-label" },
              el("span", { class: "row-title" }, (category.emoji ? category.emoji + " " : "") + category.name),
              el("span", { class: "muted small num" }, moneyOrHidden(ctx, category.amount, basis))
            ),
            el(
              "div",
              { class: "chips", "aria-label": "Trim " + category.name },
              TRIM_STEPS.map((step) =>
                el(
                  "button",
                  {
                    type: "button",
                    class: "chip ui-chip trim-chip",
                    "aria-pressed": currentTrim(state, category.id) === step ? "true" : "false",
                    "aria-label": (step === 0 ? "Keep " : "Trim " + step + "% of ") + category.name,
                    onclick: () => setTrim(category.id, step),
                  },
                  step === 0 ? "Keep" : "−" + step + "%"
                )
              )
            )
          )
        )
      : el("p", { class: "muted" }, "No discretionary categories to trim this month."),
    el(
      "div",
      { class: "whatif-target" },
      el("span", { class: "label" }, "Savings target"),
      el(
        "div",
        { class: "whatif-target-controls" },
        el("button", { type: "button", class: "stepper-btn", "aria-label": "Lower savings target", onclick: () => bumpTarget(-1) }, "‹"),
        el("span", { class: "num whatif-target-value" }, pctLabel(target)),
        el("button", { type: "button", class: "stepper-btn", "aria-label": "Raise savings target", onclick: () => bumpTarget(1) }, "›")
      )
    ),
    el(
      "div",
      { class: "kpi-grid", dataset: { count: "3" } },
      kpi("Monthly", fmt.isNum(projection.baselineMonthly) || projection.trimTotal > 0 ? moneyOrHidden(ctx, projection.projectedMonthly, basis) : fmt.DASH, extraLabel(ctx, projection.extraMonthly, basis)),
      kpi("6 months", fmt.isNum(projection.baselineMonthly) || projection.trimTotal > 0 ? moneyOrHidden(ctx, projection.sixMonth, basis) : fmt.DASH, extraLabel(ctx, projection.extraSixMonth, basis)),
      kpi("12 months", fmt.isNum(projection.baselineMonthly) || projection.trimTotal > 0 ? moneyOrHidden(ctx, projection.twelveMonth, basis) : fmt.DASH, extraLabel(ctx, projection.extraTwelveMonth, basis))
    )
  );
}

export function advisorCards(advice, ctx) {
  return [advisorHeroCard(advice, ctx), moversCard(advice, ctx), recurringCard(advice, ctx), runwayCard(advice, ctx), whatIfCard(advice, ctx)];
}
