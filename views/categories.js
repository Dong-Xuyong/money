import { el } from "../dom.js";
import * as fmt from "../format.js";
import { BUCKETS, BUCKET_META, alertRulesOf, asList, signedPct } from "../practice.js";
import { eyebrow, levelClass, marks, waitingCard } from "./ui.js";

export function render(root, data, ctx) {
  const categories = asList(data && data.categories).filter((item) => item && typeof item === "object");
  const rules = alertRulesOf(data);
  const cards = [];
  cards.push(categories.length ? listCard(categories, ctx) : waitingCard("🗂️ Categories"));
  cards.push(rules.length ? rulesCard(rules) : waitingCard("When you get an alert"));
  root.replaceChildren(...cards);
}

function listCard(categories, ctx) {
  const groups = new Map();
  for (const category of categories) {
    const bucket = BUCKETS.includes(category.bucket) ? category.bucket : "other";
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(category);
  }
  const order = BUCKETS.filter((id) => groups.has(id));
  if (groups.has("other")) order.push("other");
  return el(
    "div",
    { class: "card dx-card money-card" },
    eyebrow("🗂️ Categories"),
    el("h2", { class: "card-title" }, "Buckets and caps"),
    order.map((bucket) => group(bucket, groups.get(bucket), ctx))
  );
}

function group(bucket, items, ctx) {
  const meta = BUCKET_META[bucket] || { name: bucket, emoji: "•" };
  return el(
    "section",
    { class: "cat-group" },
    el("h3", { class: "section-label" }, meta.emoji + " " + meta.name),
    el(
      "ul",
      { class: "rows" },
      items.map((category) => categoryRow(category, ctx))
    )
  );
}

function categoryRow(category, ctx) {
  const name = typeof category.name === "string" && category.name ? category.name : category.id || "—";
  const emoji = typeof category.emoji === "string" && category.emoji ? category.emoji + " " : "";
  const chips = [el("span", { class: "mark" }, BUCKETS.includes(category.bucket) ? category.bucket : category.bucket || "—")];
  if (category.joyJar === true) chips.push(el("span", { class: "mark mark-joy" }, "🫙 Joy jar"));
  if (category.archived === true) chips.push(el("span", { class: "badge badge-ended" }, "Archived"));
  return el(
    "li",
    { class: "row" },
    el("div", { class: "row-main" }, el("div", { class: "row-title" }, emoji + name), marks(chips)),
    el("div", { class: "row-end" }, el("span", { class: "num" }, capLabel(category, ctx)))
  );
}

function capLabel(category, ctx) {
  if (!fmt.isNum(category.monthlyCap)) return "No cap";
  if (ctx.hideAmounts) return "Capped";
  return ctx.money(category.monthlyCap);
}

function rulesCard(rules) {
  return el(
    "div",
    { class: "card dx-card money-card" },
    el("h2", { class: "card-title" }, "When you get an alert"),
    el(
      "ul",
      { class: "rows" },
      rules.map((rule) => {
        const level = levelClass(rule.level);
        const threshold = !fmt.isNum(rule.threshold)
          ? ""
          : typeof rule.metric === "string" && /pct|percent/i.test(rule.metric)
            ? signedPct(rule.threshold)
            : String(rule.threshold);
        const detail = [rule.metric, rule.comparator, threshold].filter((part) => typeof part === "string" && part).join(" ");
        return el(
          "li",
          { class: "row" },
          el(
            "div",
            { class: "row-main" },
            el("div", { class: "row-title" }, el("span", { class: "badge alert-badge alert-" + level }, level), " ", typeof rule.message === "string" ? rule.message : "—"),
            detail ? el("p", { class: "muted small" }, detail) : null
          )
        );
      })
    )
  );
}
