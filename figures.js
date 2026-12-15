// Euro text, or a percentage bar when Hide amounts is on. Hidden output never includes a currency amount.
import { el } from "./dom.js";
import * as fmt from "./format.js";
import { signedPct } from "./practice.js";

export function amount(ctx, value, basis, opts = {}) {
  if (!ctx || !ctx.hideAmounts) return opts.signed ? ctx.signedMoney(value) : ctx.money(value);
  return hidden(value, opts.publicPct, basis, opts);
}

export function amountText(ctx, value, basis, opts = {}) {
  if (!ctx || !ctx.hideAmounts) return opts.signed ? ctx.signedMoney(value) : ctx.money(value);
  const pct = knownPct(value, opts.publicPct, basis);
  if (pct == null) return "hidden";
  const sign = opts.signed && fmt.isNum(value) && value < 0 ? "−" : opts.signed && fmt.isNum(value) && value > 0 ? "+" : "";
  return sign + signedPct(Math.abs(pct));
}

function knownPct(value, publicPct, basis) {
  if (fmt.isNum(publicPct)) return publicPct;
  if (!fmt.isNum(value) || !fmt.isNum(basis) || basis === 0) return null;
  return (Math.abs(value) / Math.abs(basis)) * 100;
}

function hidden(value, publicPct, basis, opts) {
  if (!fmt.isNum(value) && !fmt.isNum(publicPct)) return fmt.DASH;
  const pct = knownPct(value, publicPct, basis);
  const width = pct == null ? 100 : Math.max(0, Math.min(100, pct));
  const sign = opts.signed && fmt.isNum(value) && value < 0 ? "−" : opts.signed && fmt.isNum(value) && value > 0 ? "+" : "";
  const label = pct == null ? "Hidden" : sign + signedPct(Math.abs(pct));
  return el(
    "span",
    { class: "figure-hidden" },
    el("span", { class: "num" }, label),
    el(
      "span",
      {
        class: "progress figure-bar",
        role: "progressbar",
        "aria-label": "Hidden amount",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-valuenow": pct == null ? null : String(Math.round(width)),
        "aria-valuetext": label,
      },
      el("span", { class: "progress-fill" + (opts.alt ? " is-alt" : ""), style: { width: width + "%" } })
    )
  );
}
