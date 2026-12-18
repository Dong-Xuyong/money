// Monthly Advice. Reads finance.json monthlyReviews[] (newest first).
//
// Canonical lines, then fallbacks. The first non-empty string wins.
// Each key is read on the review, then on review.lines, before the next key:
//   where the money went: whereMoneyWent, whereItWent, spending, summary
//   one change:           oneChange, change, nextChange, action
//   one win:              oneWin, win, highlight
// If that line is still missing and summaryLines is a non-empty array, a
// string at summaryLines[0], [1], or [2] fills went, change, or win.
// A numeric `spending` (or the other "went" keys), on the review or on lines,
// is shown as money only when no sentence is present. Null stays unknown.
// Optional metadata, when the key is present: month, updatedAt, savingsRate,
// totalSpent, verdict, notes, partial.
import { el } from "../dom.js";
import * as fmt from "../format.js";
import { eyebrow } from "./ui.js";

const WENT_KEYS = ["whereMoneyWent", "whereItWent", "spending", "summary"];
const CHANGE_KEYS = ["oneChange", "change", "nextChange", "action"];
const WIN_KEYS = ["oneWin", "win", "highlight"];

const EMPTY = "Bellemere's monthly review will appear here once written to finance.json.";

export function render(root, data, ctx) {
  const items = reviewItems(data);
  if (!items.length) {
    root.replaceChildren(emptyCard());
    return;
  }

  const selected = items.find((item) => item.key === ctx.state.reviewKey) || items[0];
  ctx.state.reviewKey = selected.key;
  const select = (key) => {
    ctx.state.reviewKey = key;
    ctx.rerender();
  };

  let selectedChip = null;
  const chips = items.map((item) => {
    const pressed = item === selected;
    const chip = el(
      "button",
      {
        type: "button",
        class: "chip",
        "aria-pressed": pressed ? "true" : "false",
        onclick: () => select(item.key),
      },
      item.label
    );
    if (pressed) selectedChip = chip;
    return chip;
  });

  root.replaceChildren(
    el("div", { class: "card dx-card" }, el("div", { class: "chips", "aria-label": "Months" }, chips)),
    reviewCard(selected.review, ctx)
  );
  if (selectedChip) selectedChip.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function emptyCard() {
  return el(
    "div",
    { class: "card dx-card empty" },
    eyebrow("Monthly advice"),
    el("h2", { class: "card-title" }, "Monthly Advice"),
    el("p", { class: "muted" }, EMPTY)
  );
}

function reviewCard(review, ctx) {
  const title = cardTitle(review);
  const updated = updatedLine(review);
  const stats = metaStats(review, ctx);
  const verdict = sentence(review.verdict);
  const notes = noteItems(review.notes);
  const advice = extractAdviceLines(review);
  return el(
    "article",
    { class: "card dx-card money-card" },
    eyebrow("Monthly advice"),
    el(
      "div",
      { class: "card-head" },
      el("h2", { class: "card-title" }, title),
      review.partial === true ? el("span", { class: "badge badge-partial" }, "Partial") : null
    ),
    updated ? el("p", { class: "muted small" }, "Updated " + updated) : null,
    el(
      "div",
      { class: "advice-lines" },
      line("advice-went", "Where the money went", advice.went || wentAmount(review, ctx)),
      line("advice-change", "One change", advice.change || fmt.DASH),
      line("advice-win", "One win", advice.win || fmt.DASH)
    ),
    stats.length ? el("div", { class: "stats advice-meta" }, stats) : null,
    verdict ? el("h3", { class: "section-label" }, "Verdict") : null,
    verdict ? el("p", { class: "verdict" }, verdict) : null,
    notes.length ? el("ul", { class: "note-list" }, notes.map((note) => el("li", {}, note))) : null
  );
}

function line(kind, label, text) {
  return el(
    "section",
    { class: "advice-line " + kind },
    el("h3", { class: "section-label" }, label),
    el("p", {}, text)
  );
}

function metaStats(review, ctx) {
  const stats = [];
  if (Object.prototype.hasOwnProperty.call(review, "savingsRate")) {
    stats.push(stat("Savings rate", rateText(review.savingsRate)));
  }
  if (Object.prototype.hasOwnProperty.call(review, "totalSpent")) {
    stats.push(stat("Spent", spentText(review.totalSpent, ctx)));
  }
  return stats;
}

function stat(label, value) {
  return el("div", { class: "stat" }, el("span", { class: "label" }, label), el("span", { class: "stat-value num" }, value));
}

function reviewItems(data) {
  const list = data && Array.isArray(data.monthlyReviews) ? data.monthlyReviews : [];
  const items = [];
  list.forEach((review, index) => {
    if (!review || typeof review !== "object" || Array.isArray(review)) return;
    items.push({ review, index, key: reviewKey(review, index), label: "" });
  });
  items.sort((a, b) => {
    const ma = monthKey(a.review);
    const mb = monthKey(b.review);
    if (ma !== mb) {
      if (!ma) return 1;
      if (!mb) return -1;
      return mb.localeCompare(ma);
    }
    const sa = stamp(a.review);
    const sb = stamp(b.review);
    if (sa !== sb) {
      if (!sa) return 1;
      if (!sb) return -1;
      return sb.localeCompare(sa);
    }
    return a.index - b.index;
  });
  const bases = items.map((item) => baseLabel(item.review));
  return items.map((item, index) => {
    const base = bases[index];
    const shared = bases.filter((label) => label === base).length > 1;
    if (!shared) return { ...item, label: base };
    const day = stamp(item.review) ? fmt.date(item.review.updatedAt) : "";
    const extra = day && day !== fmt.DASH && day !== base ? day : String(item.index + 1);
    return { ...item, label: base + " · " + extra };
  });
}

function reviewKey(review, index) {
  return [monthKey(review), stamp(review), String(index)].join("|");
}

function monthKey(review) {
  const named = validMonth(review.month);
  if (named) return named;
  const updated = stamp(review);
  return updated ? validMonth(updated.slice(0, 7)) : "";
}

function validMonth(value) {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})$/.exec(value) : null;
  if (!match) return "";
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? match[1] + "-" + match[2] : "";
}

function stamp(review) {
  return typeof review.updatedAt === "string" ? review.updatedAt : "";
}

function baseLabel(review) {
  const named = validMonth(review.month);
  if (named) return fmt.monthLabel(named);
  if (stamp(review) && fmt.date(review.updatedAt) !== fmt.DASH) return fmt.date(review.updatedAt);
  return "Review";
}

function cardTitle(review) {
  const label = baseLabel(review);
  return label === "Review" ? "Monthly review" : label;
}

function updatedLine(review) {
  if (!stamp(review)) return "";
  const day = fmt.date(review.updatedAt);
  return day === fmt.DASH ? "" : day;
}

// Sentences for the three advice lines. Empty string means still missing.
// Key order is the priority: for each key, the review itself wins over lines.
function extractAdviceLines(review) {
  return {
    went: adviceLine(review, WENT_KEYS, 0),
    change: adviceLine(review, CHANGE_KEYS, 1),
    win: adviceLine(review, WIN_KEYS, 2),
  };
}

function adviceLine(review, keys, index) {
  const nested = linesObject(review);
  for (const key of keys) {
    const top = sentence(review[key]);
    if (top) return top;
    const inner = nested ? sentence(nested[key]) : "";
    if (inner) return inner;
  }
  return summaryLine(review, index);
}

function linesObject(review) {
  const lines = review.lines;
  if (!lines || typeof lines !== "object" || Array.isArray(lines)) return null;
  return lines;
}

function summaryLine(review, index) {
  const list = review.summaryLines;
  if (!Array.isArray(list) || list.length === 0) return "";
  return sentence(list[index]);
}

function wentAmount(review, ctx) {
  const nested = linesObject(review);
  for (const key of WENT_KEYS) {
    if (fmt.isNum(review[key])) return ctx.hideAmounts ? "Hidden" : ctx.money(review[key]);
    if (nested && fmt.isNum(nested[key])) return ctx.hideAmounts ? "Hidden" : ctx.money(nested[key]);
  }
  return fmt.DASH;
}

function sentence(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function rateText(value) {
  const n = value && typeof value === "object" && !Array.isArray(value) && fmt.isNum(value.pct) ? value.pct : value;
  if (!fmt.isNum(n)) return fmt.DASH;
  return fmt.pct(n, Number.isInteger(n) ? 0 : 1);
}

function spentText(value, ctx) {
  if (!fmt.isNum(value)) return fmt.DASH;
  if (ctx.hideAmounts) return "Hidden";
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
