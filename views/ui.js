import { el } from "../dom.js";
import * as fmt from "../format.js";
import { BUCKET_META, WAITING, actualFlag, clampWidth, signedPct } from "../practice.js";

export function waitingCard(title) {
  return el(
    "div",
    { class: "card dx-card empty" },
    el("h2", { class: "card-title" }, title),
    el("p", { class: "muted" }, WAITING)
  );
}

export function eyebrow(text) {
  return el("span", { class: "eyebrow" }, text);
}

export function marks(items) {
  return el(
    "ul",
    { class: "stack" },
    items.filter(Boolean).map((item) => el("li", {}, item))
  );
}

export function levelClass(level) {
  if (level === "warn" || level === "over" || level === "info") return level;
  return "info";
}

export function alertBanner(alert) {
  const level = levelClass(alert && alert.level);
  const glyph = level === "over" ? "⛔" : level === "warn" ? "⚠️" : "ℹ️";
  const message = alert && typeof alert.message === "string" && alert.message ? alert.message : "—";
  return el(
    "p",
    { class: "alert-banner alert-" + level, role: level === "info" ? "status" : "alert" },
    el("span", { class: "alert-glyph", "aria-hidden": "true" }, glyph),
    el("span", {}, message)
  );
}

export function splitList(rows) {
  return el(
    "div",
    { class: "split" },
    rows.map((row) => {
      const meta = BUCKET_META[row.id] || { name: row.id, emoji: "•" };
      const known = fmt.isNum(row.actual);
      const flagged = actualFlag(row.actual, row.target);
      const actualLabel = !known ? "—" : (flagged ? "⚠️ " : "") + signedPct(row.actual);
      const width = clampWidth(row.actual);
      return el(
        "div",
        { class: "split-row" },
        el(
          "div",
          { class: "split-head" },
          el("span", { class: "split-name" }, meta.emoji + " " + meta.name),
          el("span", { class: "num split-fig" }, "target " + signedPct(row.target) + " · " + actualLabel)
        ),
        el(
          "div",
          {
            class: "progress split-track",
            role: "progressbar",
            "aria-label": meta.name,
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-valuenow": String(Math.round(width)),
            "aria-valuetext": actualLabel,
          },
          el("div", { class: "progress-fill split-fill split-" + row.id, style: { width: width + "%" } }),
          el("span", { class: "split-tick", style: { left: clampWidth(row.target) + "%" }, "aria-hidden": "true" })
        )
      );
    })
  );
}

export function jarGraphic(pct, status) {
  const height = pct == null ? 0 : clampWidth(pct);
  const label = pct == null ? "Joy jar" : "Joy jar " + signedPct(pct);
  return el(
    "div",
    { class: "jar" + (status ? " jar-" + status : ""), role: "img", "aria-label": label },
    el("div", { class: "jar-lip", "aria-hidden": "true" }),
    el("div", { class: "jar-body" }, el("div", { class: "jar-fill", style: { height: height + "%" } }))
  );
}

export function statusChip(status) {
  if (status === "under") return el("span", { class: "mark mark-under" }, "✅ Under");
  if (status === "near") return el("span", { class: "mark mark-near" }, "⚠️ Near");
  if (status === "over") return el("span", { class: "mark mark-over" }, "❌ Over");
  return el("span", { class: "mark" }, "—");
}

const MILESTONES = [
  { pct: 25, emoji: "🌱" },
  { pct: 50, emoji: "🌿" },
  { pct: 75, emoji: "🌳" },
  { pct: 100, emoji: "🏆" },
];

export function milestones(pct) {
  return el(
    "div",
    { class: "miles", "aria-hidden": "true" },
    MILESTONES.map((mile) =>
      el(
        "span",
        { class: "mile" + (fmt.isNum(pct) && pct >= mile.pct ? " is-on" : ""), style: { left: mile.pct + "%" } },
        el("span", { class: "mile-emoji" }, mile.emoji),
        el("span", { class: "mile-pct" }, mile.pct + "%")
      )
    )
  );
}
