// Monthly Financial Briefing (default view & #advice deep link).
// Centers Bellemere's monthlyReviews[] advice lines alongside MoM deltas,
// 25-15-50-10 bucket split & outliers, top category drivers, and monthly habits.
import { el } from "../dom.js";
import * as fmt from "../format.js";
import { signedPct } from "../practice.js";
import {
  extractAdviceLines,
  extractWentAmount,
  monthSnapshot,
  reviewBaseLabel,
  reviewItems,
  reviewStamp,
  sentence,
} from "../briefing.js";
import { hasAdviceSource, monthlyAdvice } from "../advisor.js";
import { monthEntries } from "../briefing.js";
import { advisorCards } from "./advisor-panel.js";
import { alertBanner, eyebrow, splitList, statusChip } from "./ui.js";

export { extractAdviceLines };

const EMPTY = "Bellemere's monthly review will appear here once written to finance.json.";

export function render(root, data, ctx) {
  const items = reviewItems(data);
  const hide = !!(ctx && ctx.hideAmounts);

  if (!items.length) {
    if (!hasAdviceSource(data)) {
      root.replaceChildren(emptyCard(data));
      return;
    }
    const months = monthEntries(data);
    const selectedMonth = months.find((row) => row.month === ctx.state.adviceMonth) || months[months.length - 1] || null;
    const monthYm = selectedMonth ? selectedMonth.month : "";
    ctx.state.adviceMonth = monthYm;
    const selectMonth = (month) => {
      ctx.state.adviceMonth = month;
      ctx.state.whatIfTrim = {};
      ctx.rerender();
    };
    const advice = monthlyAdvice(data, { month: monthYm });
    const switcher = months.length ? monthChipSwitcher(months.map((row) => ({ key: row.month, label: fmt.monthLabel(row.month) })), monthYm, selectMonth) : { node: null, selectedChip: null };
    root.replaceChildren(...[switcher.node, ...advisorCards(advice, ctx), emptyCard(data)].filter(Boolean));
    if (switcher.selectedChip) switcher.selectedChip.scrollIntoView({ block: "nearest", inline: "nearest" });
    return;
  }

  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.key === ctx.state.reviewKey)
  );
  const selected = items[selectedIndex] || items[0];
  ctx.state.reviewKey = selected.key;
  if (ctx.state.adviceMonth !== selected.month) {
    ctx.state.adviceMonth = selected.month;
    ctx.state.whatIfTrim = {};
  }

  const select = (key) => {
    ctx.state.reviewKey = key;
    ctx.rerender();
  };

  const snap = monthSnapshot(data, selected, items, hide);
  const advice = monthlyAdvice(data, { month: selected.month });

  const { node: switcher, selectedChip } = monthSwitcher(items, selectedIndex, select);
  const hero = briefingHeroCard(snap, ctx, hide);
  const details = detailGrid(snap, ctx, hide);

  root.replaceChildren(...[switcher, ...advisorCards(advice, ctx), hero, details].filter(Boolean));
  if (selectedChip) selectedChip.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function monthChipSwitcher(items, selectedKey, select) {
  let selectedChip = null;
  const chips = items.map((item) => {
    const pressed = item.key === selectedKey;
    const chip = el(
      "button",
      {
        type: "button",
        class: "chip ui-chip",
        "aria-pressed": pressed ? "true" : "false",
        onclick: () => select(item.key),
      },
      item.label
    );
    if (pressed) selectedChip = chip;
    return chip;
  });
  return {
    node: el("div", { class: "card ui-card switcher-card" }, el("div", { class: "chips", "aria-label": "Months" }, chips)),
    selectedChip,
  };
}

function emptyCard(data) {
  const hasMonths = Array.isArray(data && data.months) && data.months.length > 0;
  return el(
    "div",
    { class: "card ui-card empty briefing-empty" },
    eyebrow("Monthly briefing"),
    el("h2", { class: "card-title" }, "Monthly Advice"),
    el("p", { class: "muted" }, EMPTY),
    hasMonths
      ? el("div", { class: "empty-actions" }, el("a", { class: "btn btn-ghost ui-btn ui-btn-ghost", href: "#months" }, "View monthly cash-flow trends"))
      : null
  );
}

function monthSwitcher(items, selectedIndex, select) {
  const selected = items[selectedIndex];
  const newer = selectedIndex > 0 ? items[selectedIndex - 1] : null;
  const older = selectedIndex < items.length - 1 ? items[selectedIndex + 1] : null;

  let selectedChip = null;
  const chips = items.map((item) => {
    const pressed = item === selected;
    const chip = el(
      "button",
      {
        type: "button",
        class: "chip ui-chip",
        "aria-pressed": pressed ? "true" : "false",
        onclick: () => select(item.key),
      },
      item.label
    );
    if (pressed) selectedChip = chip;
    return chip;
  });

  const node = el(
    "div",
    { class: "card ui-card switcher-card" },
    el(
      "div",
      { class: "switcher-row" },
      items.length > 1
        ? el(
            "button",
            {
              type: "button",
              class: "stepper-btn",
              "aria-label": newer ? "Newer month: " + newer.label : "No newer month",
              title: newer ? newer.label : "Latest month",
              disabled: !newer,
              onclick: newer ? () => select(newer.key) : null,
            },
            "‹"
          )
        : null,
      el("div", { class: "chips", "aria-label": "Months" }, chips),
      items.length > 1
        ? el(
            "button",
            {
              type: "button",
              class: "stepper-btn",
              "aria-label": older ? "Older month: " + older.label : "No older month",
              title: older ? older.label : "Earliest month",
              disabled: !older,
              onclick: older ? () => select(older.key) : null,
            },
            "›"
          )
        : null
    )
  );
  return { node, selectedChip };
}

function briefingHeroCard(snap, ctx, hide) {
  const review = snap.review;
  const title = cardTitle(review);
  const updated = updatedLine(review);
  const verdict = sentence(review.verdict);
  const notes = noteItems(review.notes);
  const advice = extractAdviceLines(review);
  const kpis = kpiItems(snap, ctx, hide);

  return el(
    "article",
    { class: "card ui-card money-card briefing-hero" },
    el(
      "header",
      { class: "briefing-head" },
      el(
        "div",
        { class: "briefing-head-main" },
        eyebrow("Monthly briefing"),
        el("h2", { class: "briefing-title" }, title)
      ),
      el(
        "div",
        { class: "briefing-head-meta" },
        review.partial === true
          ? el("span", { class: "badge badge-partial" }, "Partial")
          : review.partial === false
            ? el("span", { class: "badge badge-active" }, "Complete")
            : null,
        updated ? el("span", { class: "muted small briefing-updated" }, "Updated " + updated) : null
      )
    ),
    verdict
      ? el(
          "div",
          { class: "briefing-verdict-wrap" },
          el("h3", { class: "section-label sr-label" }, "Verdict"),
          el("p", { class: "briefing-verdict" }, verdict)
        )
      : null,
    el(
      "div",
      { class: "advice-lines" },
      adviceBlock("advice-went", "Where the money went", advice.went || wentAmountText(review, ctx, hide)),
      el(
        "div",
        { class: "advice-pair" },
        adviceBlock("advice-win", "One win", advice.win || fmt.DASH),
        adviceBlock("advice-change", "One change for next month", advice.change || fmt.DASH)
      )
    ),
    kpis.length ? el("div", { class: "kpi-grid", dataset: { count: String(kpis.length) } }, kpis) : null,
    notes.length
      ? el(
          "div",
          { class: "briefing-notes" },
          el("h3", { class: "section-label" }, "Notes"),
          el("ul", { class: "note-list" }, notes.map((note) => el("li", {}, note)))
        )
      : null
  );
}

function adviceBlock(kind, label, text) {
  return el(
    "section",
    { class: "advice-line " + kind },
    el("h3", { class: "section-label" }, label),
    el("p", {}, text)
  );
}

function kpiItems(snap, ctx, hide) {
  const items = [];
  const review = snap.review;

  if (snap.hasReviewSpent) {
    const val = spentText(review.totalSpent, ctx, hide);
    const sub = deltaBadge(snap.spentDelta, ctx, { invertTone: true });
    items.push(kpiCard("Spent", val, sub));
  } else if (!hide && fmt.isNum(snap.outFlow)) {
    const val = ctx.money(snap.outFlow);
    const sub = deltaBadge(snap.spentDelta, ctx, { invertTone: true });
    items.push(kpiCard("Spent", val, sub));
  }

  if (snap.hasReviewRate) {
    const val = rateText(review.savingsRate);
    const sub = savingsRateSub(snap);
    items.push(kpiCard("Savings rate", val, sub));
  }

  if (!hide && snap.hasFlowData && fmt.isNum(snap.net)) {
    const val = ctx.signedMoney(snap.net);
    const sub = deltaBadge(snap.netDelta, ctx, { invertTone: false });
    items.push(kpiCard("Net cash flow", val, sub, "tone-" + fmt.tone(snap.net)));
  }

  if (snap.joy) {
    const val = snap.joy.pct == null ? fmt.DASH : signedPct(snap.joy.pct);
    const sub = joySub(snap.joy, ctx, hide);
    items.push(kpiCard("Joy jar", val, sub));
  }

  return items;
}

function kpiCard(label, value, sub, valueClass) {
  return el(
    "div",
    { class: "kpi-card" },
    el("span", { class: "label" }, label),
    el("span", { class: "kpi-value num" + (valueClass ? " " + valueClass : "") }, value),
    sub ? el("div", { class: "kpi-sub" }, sub) : null
  );
}

function deltaBadge(delta, ctx, { invertTone = false } = {}) {
  if (!delta || !fmt.isNum(delta.diff)) return null;
  const prevLabel = delta.prevMonth ? " vs " + fmt.monthLabel(delta.prevMonth, { short: true }) : "";
  const pctPart =
    fmt.isNum(delta.pct) && Math.abs(delta.pct) < 999
      ? " (" + (delta.pct > 0 ? "+" : "") + Math.round(delta.pct) + "%)"
      : "";
  const good = invertTone ? delta.diff < 0 : delta.diff > 0;
  const bad = invertTone ? delta.diff > 0 : delta.diff < 0;
  const cls = good ? "delta-pill delta-good" : bad ? "delta-pill delta-bad" : "delta-pill delta-flat";
  return el("span", { class: cls + " num" }, ctx.signedMoney(delta.diff) + pctPart + prevLabel);
}

function savingsRateSub(snap) {
  const parts = [];
  if (snap.savingsRateDelta && fmt.isNum(snap.savingsRateDelta.diff)) {
    const d = Math.round(snap.savingsRateDelta.diff * 10) / 10;
    const sign = d > 0 ? "+" : d < 0 ? "\u2212" : "";
    const abs = Number.isInteger(Math.abs(d)) ? String(Math.abs(d)) : Math.abs(d).toFixed(1);
    const prev = snap.savingsRateDelta.prevMonth ? " vs " + fmt.monthLabel(snap.savingsRateDelta.prevMonth, { short: true }) : "";
    const cls = d > 0 ? "delta-pill delta-good" : d < 0 ? "delta-pill delta-bad" : "delta-pill delta-flat";
    parts.push(el("span", { class: cls + " num" }, sign + abs + " pts" + prev));
  } else if (fmt.isNum(snap.savingsRateTarget)) {
    parts.push(el("span", { class: "muted small num" }, "Target " + signedPct(snap.savingsRateTarget)));
  }
  return parts.length ? parts : null;
}

function joySub(joy, ctx, hide) {
  const bits = [];
  if (joy.status) bits.push(statusChip(joy.status));
  if (!hide && !joy.fromPublic && fmt.isNum(joy.spent) && fmt.isNum(joy.cap)) {
    bits.push(el("span", { class: "muted small num" }, ctx.money(joy.spent) + " / " + ctx.money(joy.cap)));
  }
  return bits.length ? bits : null;
}

function detailGrid(snap, ctx, hide) {
  const left = snap.split ? splitDetailCard(snap.split) : null;
  const right = driversDetailCard(snap, ctx, hide);
  if (!left && !right) return null;
  return el("div", { class: left && right ? "briefing-grid" : "briefing-grid is-single" }, left, right);
}

function splitDetailCard(split) {
  const outlierSummary = split.outliers.length
    ? split.outliers
        .map((row) => {
          if (row.negative) return `${row.name} is negative (${signedPct(row.actual)})`;
          const over = Math.round(row.delta * 10) / 10;
          return `${row.name} at ${signedPct(row.actual)} (+${over} pts over ${signedPct(row.target)} target)`;
        })
        .join("; ") + "."
    : null;

  return el(
    "section",
    { class: "card ui-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "25 · 15 · 50 · 10 split"),
      split.partial
        ? el("span", { class: "badge badge-partial" }, "Partial")
        : el("span", { class: "muted small" }, fmt.monthLabel(split.month))
    ),
    outlierSummary
      ? el("p", { class: "outlier-callout" }, el("strong", {}, "Outlier: "), outlierSummary)
      : el("p", { class: "muted small" }, "All four buckets are within target for " + fmt.monthLabel(split.month) + "."),
    splitList(split.rows.map((r) => ({ id: r.id, target: r.target, actual: r.actual })))
  );
}

function driversDetailCard(snap, ctx, hide) {
  const hasDrivers = snap.drivers && snap.drivers.items.length > 0;
  const hasOneOffs = snap.oneOffs && snap.oneOffs.length > 0;
  const hasPayday = !!snap.payday;
  const hasAlerts = snap.alerts && snap.alerts.length > 0;
  if (!hasDrivers && !hasOneOffs && !hasPayday && !hasAlerts) return null;

  const sections = [];

  if (hasDrivers) {
    const top = snap.drivers.items.slice(0, 5);
    const maxVal = hide ? Math.max(...top.map((d) => d.sharePct || 0), 1) : Math.max(...top.map((d) => d.amount || 0), 1);
    sections.push(
      el(
        "div",
        { class: "driver-block" },
        el(
          "div",
          { class: "card-head" },
          el("h2", { class: "card-title" }, "Top spending drivers"),
          el("span", { class: "muted small" }, snap.drivers.weekCount + (snap.drivers.weekCount === 1 ? " week tracked" : " weeks tracked"))
        ),
        el(
          "ul",
          { class: "rows driver-rows" },
          top.map((item) => {
            const fillPct = hide
              ? Math.max(0, Math.min(100, item.sharePct || 0))
              : Math.max(0, Math.min(100, ((item.amount || 0) / maxVal) * 100));
            const valueText = hide
              ? item.sharePct == null
                ? fmt.DASH
                : signedPct(item.sharePct)
              : ctx.money(item.amount);
            const shareText = !hide && fmt.isNum(item.sharePct) ? signedPct(item.sharePct) + " of tracked" : "";
            const capText = !hide && fmt.isNum(item.cap) ? "Cap " + ctx.money(item.cap) : "";
            const subLine = [shareText, capText].filter(Boolean).join(" · ");
            return el(
              "li",
              { class: "row" },
              el(
                "div",
                { class: "row-main", style: { flex: "1" } },
                el(
                  "div",
                  { class: "driver-title-row" },
                  el("span", { class: "row-title" }, (item.emoji ? item.emoji + " " : "") + item.name),
                  item.overCap ? el("span", { class: "mark mark-over" }, "Over cap") : null,
                  item.joyJar && !item.overCap ? el("span", { class: "mark mark-joy" }, "Joy jar") : null
                ),
                el(
                  "div",
                  {
                    class: "progress driver-bar",
                    role: "progressbar",
                    "aria-label": item.name,
                    "aria-valuemin": "0",
                    "aria-valuemax": "100",
                    "aria-valuenow": String(Math.round(fillPct)),
                    "aria-valuetext": valueText,
                  },
                  el("div", {
                    class: "progress-fill" + (item.overCap ? " is-over" : " is-alt"),
                    style: { width: fillPct + "%" },
                  })
                ),
                subLine ? el("span", { class: "muted small num" }, subLine) : null
              ),
              el("div", { class: "row-end" }, el("span", { class: "num driver-amt" }, valueText))
            );
          })
        )
      )
    );
  }

  if (hasOneOffs) {
    sections.push(
      el(
        "div",
        { class: "driver-block" },
        el("h3", { class: "section-label" }, "One-offs this month"),
        el(
          "ul",
          { class: "rows" },
          snap.oneOffs.map((item) =>
            el(
              "li",
              { class: "row" },
              el(
                "div",
                { class: "row-main" },
                el("span", { class: "row-title" }, sentence(item.label) || fmt.DASH),
                el("span", { class: "muted small" }, fmt.date(item.date))
              ),
              el("div", { class: "row-end" }, el("span", { class: "num" }, ctx.money(item.amount)))
            )
          )
        )
      )
    );
  }

  if (hasPayday) {
    const p = snap.payday;
    sections.push(
      el(
        "div",
        { class: "driver-block" },
        el(
          "div",
          { class: "card-head" },
          el("h3", { class: "section-label" }, "Payday transfer"),
          p.streak ? el("span", { class: "mark" }, p.streak + (p.streak === 1 ? " mo streak" : " mo streak")) : null
        ),
        el(
          "div",
          { class: "payday-inline" },
          el(
            "div",
            { class: "row-main" },
            el("span", { class: "row-title" }, p.mark.icon + " " + p.mark.label),
            p.salaryDate ? el("span", { class: "muted small" }, "Salary " + fmt.date(p.salaryDate)) : null,
            p.note ? el("span", { class: "muted small" }, p.note) : null
          ),
          !hide && !p.fromPublic && fmt.isNum(p.amount)
            ? el("span", { class: "num row-title" }, ctx.money(p.amount))
            : null
        )
      )
    );
  }

  if (hasAlerts) {
    sections.push(
      el(
        "div",
        { class: "driver-block" },
        el("h3", { class: "section-label" }, "Active alerts"),
        el("div", { class: "alert-stack" }, snap.alerts.map(alertBanner))
      )
    );
  }

  sections.push(
    el(
      "div",
      { class: "drilldown-links" },
      el("a", { class: "drill-link", href: "#months" }, "Compare all months \u2192"),
      el("a", { class: "drill-link", href: "#subs" }, "Review recurring \u2192")
    )
  );

  return el("section", { class: "card ui-card money-card drivers-card" }, ...sections);
}

function cardTitle(review) {
  const label = reviewBaseLabel(review);
  return label === "Review" ? "Monthly review" : label;
}

function updatedLine(review) {
  const stamp = reviewStamp(review);
  if (!stamp) return "";
  const day = fmt.date(stamp);
  return day === fmt.DASH ? "" : day;
}

function wentAmountText(review, ctx, hide) {
  const val = extractWentAmount(review);
  if (!fmt.isNum(val)) return fmt.DASH;
  return hide ? "Hidden" : ctx.money(val);
}

function rateText(value) {
  const n = value && typeof value === "object" && !Array.isArray(value) && fmt.isNum(value.pct) ? value.pct : value;
  if (!fmt.isNum(n)) return fmt.DASH;
  return fmt.pct(n, Number.isInteger(n) ? 0 : 1);
}

function spentText(value, ctx, hide) {
  if (!fmt.isNum(value)) return fmt.DASH;
  if (hide) return "Hidden";
  return ctx.money(value);
}

function noteItems(notes) {
  if (typeof notes === "string") {
    const text = notes.trim();
    return text ? [text] : [];
  }
  if (!Array.isArray(notes)) return [];
  return notes.map((note) => (typeof note === "string" ? note.trim() : "")).filter(Boolean);
}
