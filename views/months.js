// Trends / Months tab. Selected month lives in ctx.state.month and survives re-renders.
import { amount, amountText } from "../figures.js";
import { trendSummary } from "../briefing.js";
import { eyebrow } from "./ui.js";

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function flowMax(months, isNum) {
  let max = null;
  for (const month of months) {
    const combined = asObject(month.combined);
    for (const key of ["in", "out"]) {
      const value = combined[key];
      if (isNum(value) && (max === null || value > max)) max = value;
    }
  }
  return max;
}

/**
 * @param {HTMLElement} root
 * @param {object} data
 * @param {{ el: Function, fmt: object, money: Function, signedMoney: Function, state: object, rerender: Function }} ctx
 */
export function render(root, data, ctx) {
  const { el, fmt } = ctx;
  const trends = trendSummary(data);
  const months = trends.months;
  if (!months.length) {
    root.replaceChildren(el("div", { class: "card ui-card empty" }, el("p", { class: "muted" }, "No months in finance.json yet.")));
    return;
  }

  const selected = months.find((month) => month.month === ctx.state.month) || months[months.length - 1];
  const select = (month) => {
    ctx.state.month = month;
    ctx.rerender();
  };

  let selectedChip = null;
  const chips = months.map((month) => {
    const pressed = month === selected;
    const chip = el(
      "button",
      {
        type: "button",
        class: "chip ui-chip",
        "aria-pressed": pressed ? "true" : "false",
        onclick: () => select(month.month),
      },
      fmt.monthLabel(month.month)
    );
    if (pressed) selectedChip = chip;
    return chip;
  });

  const deltas = trends.deltasByMonth.get(selected.month) || {};
  const overview = trendStripCard(el, fmt, ctx, trends, selected, deltas);
  const chart = chartCard(el, fmt, ctx, months, selected, select);
  const summary = summaryCard(el, fmt, ctx, data, selected, deltas);

  root.replaceChildren(
    el("div", { class: "card ui-card switcher-card" }, el("div", { class: "chips", "aria-label": "Months" }, chips)),
    overview,
    chart,
    summary
  );
  if (selectedChip) selectedChip.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function trendStripCard(el, fmt, ctx, trends, selected, deltas) {
  const max = flowMax(trends.months, fmt.isNum);
  const avgLabel = trends.basedOnComplete ? "Avg monthly out" : "Avg out (partial)";
  const avgNetLabel = trends.basedOnComplete ? "Avg monthly net" : "Avg net (partial)";

  const outDeltaText =
    !ctx.hideAmounts && deltas.out && fmt.isNum(deltas.out.diff)
      ? ctx.signedMoney(deltas.out.diff) + " vs " + fmt.monthLabel(deltas.prevMonth, { short: true })
      : fmt.DASH;
  const outDeltaTone =
    !ctx.hideAmounts && deltas.out && fmt.isNum(deltas.out.diff)
      ? deltas.out.diff < 0
        ? "tone-pos"
        : deltas.out.diff > 0
          ? "tone-neg"
          : "tone-zero"
      : "tone-unknown";

  return el(
    "div",
    { class: "card ui-card money-card" },
    eyebrow("Cash-flow trends"),
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, trends.months.length + (trends.months.length === 1 ? " month tracked" : " months tracked")),
      el("span", { class: "muted small" }, "Selected: " + fmt.monthLabel(selected.month))
    ),
    el(
      "div",
      { class: "stats" },
      stat(el, avgLabel, amount(ctx, trends.avgOut, max)),
      stat(el, avgNetLabel, amount(ctx, trends.avgNet, max, { signed: true }), "tone-" + fmt.tone(trends.avgNet)),
      stat(el, "Out vs prior", ctx.hideAmounts ? "Hidden" : outDeltaText, ctx.hideAmounts ? "tone-unknown" : outDeltaTone)
    )
  );
}

function summaryCard(el, fmt, ctx, data, month, deltas) {
  const combined = asObject(month.combined);
  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  const flows = asObject(month.accounts);
  const seen = new Set();
  const basis = flowBasis(combined, fmt);

  const accountRows = [];
  for (const account of accounts) {
    if (!account || typeof account !== "object") continue;
    const id = account.id;
    if (id != null) seen.add(String(id));
    const name = typeof account.name === "string" && account.name ? account.name : id != null ? String(id) : "—";
    accountRows.push(accountRow(el, ctx, fmt, name, id != null ? flows[id] : null, basis));
  }
  for (const id of Object.keys(flows)) {
    if (seen.has(id)) continue;
    accountRows.push(accountRow(el, ctx, fmt, id, flows[id], basis));
  }

  const noteTexts = Array.isArray(month.notes) ? month.notes.filter((note) => typeof note === "string" && note !== "") : [];
  const notes = noteTexts.length ? el("ul", { class: "note-list" }, noteTexts.map((note) => el("li", {}, note))) : null;

  return el(
    "div",
    { class: "card ui-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, fmt.monthLabel(month.month)),
      month.partial ? el("span", { class: "badge badge-partial" }, "Partial") : null
    ),
    el(
      "div",
      { class: "stats" },
      stat(el, "In", amount(ctx, combined.in, basis), null, deltaCaption(el, fmt, ctx, deltas.in, false)),
      stat(el, "Out", amount(ctx, combined.out, basis), null, deltaCaption(el, fmt, ctx, deltas.out, true)),
      stat(
        el,
        "Net",
        amount(ctx, combined.net, basis, { signed: true }),
        "tone-" + fmt.tone(combined.net),
        deltaCaption(el, fmt, ctx, deltas.net, false)
      )
    ),
    el(
      "div",
      { class: "table-wrap" },
      el(
        "table",
        { class: "table" },
        el(
          "thead",
          {},
          el("tr", {}, el("th", {}, "Account"), el("th", {}, "In"), el("th", {}, "Out"), el("th", {}, "Net"))
        ),
        el("tbody", {}, accountRows, el("tr", { class: "is-total" }, el("td", {}, "Combined"), ...flowCells(el, ctx, fmt, combined, basis)))
      )
    ),
    notes
  );
}

function deltaCaption(el, fmt, ctx, delta, invertTone) {
  if (ctx.hideAmounts || !delta || !fmt.isNum(delta.diff)) return null;
  const prev = delta.prevMonth ? " vs " + fmt.monthLabel(delta.prevMonth, { short: true }) : "";
  const good = invertTone ? delta.diff < 0 : delta.diff > 0;
  const bad = invertTone ? delta.diff > 0 : delta.diff < 0;
  const cls = good ? "tone-pos" : bad ? "tone-neg" : "muted";
  return el("span", { class: "small num " + cls }, ctx.signedMoney(delta.diff) + prev);
}

function stat(el, label, value, tone, sub) {
  return el(
    "div",
    { class: "stat" },
    el("span", { class: "label" }, label),
    el("span", { class: tone ? "stat-value num " + tone : "stat-value num" }, value),
    sub || null
  );
}

function flowBasis(combined, fmt) {
  let max = null;
  const src = combined && typeof combined === "object" ? combined : {};
  for (const key of ["in", "out"]) {
    const value = src[key];
    if (fmt.isNum(value) && (max === null || Math.abs(value) > max)) max = Math.abs(value);
  }
  return max;
}

function accountRow(el, ctx, fmt, name, flow, basis) {
  return el("tr", {}, el("td", {}, name), ...flowCells(el, ctx, fmt, flow, basis));
}

function flowCells(el, ctx, fmt, flow, basis) {
  const src = flow && typeof flow === "object" ? flow : {};
  return [
    el("td", {}, amount(ctx, src.in, basis)),
    el("td", {}, amount(ctx, src.out, basis)),
    el("td", { class: "tone-" + fmt.tone(src.net) }, amount(ctx, src.net, basis, { signed: true })),
  ];
}

function chartCard(el, fmt, ctx, months, selected, select) {
  const max = flowMax(months, fmt.isNum);
  const columns = months.map((month) => {
    const combined = asObject(month.combined);
    const text = fmt.monthLabel(month.month) + ": in " + amountText(ctx, combined.in, max) + ", out " + amountText(ctx, combined.out, max);
    return el(
      "button",
      {
        type: "button",
        class: "bar-col",
        "aria-pressed": month === selected ? "true" : "false",
        "aria-label": text,
        title: text,
        onclick: () => select(month.month),
      },
      el("div", { class: "bar-stack" }, bar(el, fmt, "in", combined.in, max), bar(el, fmt, "out", combined.out, max)),
      el("div", { class: "bar-label" }, fmt.monthLabel(month.month, { short: true }))
    );
  });

  return el(
    "div",
    { class: "card ui-card money-card" },
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, "In vs out"),
      el("span", { class: "muted small" }, "Tap a month to inspect")
    ),
    el("div", { class: "bars" }, columns),
    el(
      "div",
      { class: "legend" },
      legendItem(el, "bar-in", "In"),
      legendItem(el, "bar-out", "Out"),
      legendItem(el, "bar-unknown", "Unknown")
    )
  );
}

function bar(el, fmt, kind, value, max) {
  if (!fmt.isNum(value)) return el("div", { class: "bar bar-unknown", style: { height: "12%" } });
  const height = !fmt.isNum(max) || max === 0 ? "0%" : (value / max) * 100 + "%";
  return el("div", { class: "bar bar-" + kind, style: { height } });
}

function legendItem(el, barClass, label) {
  return el("span", {}, el("span", { class: "legend-dot " + barClass, "aria-hidden": "true" }), label);
}
