import { el } from "../dom.js";
import * as fmt from "../format.js";
import { costPerUse, purchaseVerdict, questionsOf, readyDate, verdictGlyph } from "../practice.js";
import { addWaiting, readWaiting, removeWaiting } from "../waiting.js";
import { eyebrow } from "./ui.js";

export function render(root, data, ctx) {
  const questions = questionsOf(data);
  const state = ctx.state;
  if (!Array.isArray(state.answers)) state.answers = [];
  if (typeof state.step !== "number") state.step = 0;
  if (state.step > questions.length) state.step = questions.length;
  if (typeof state.price !== "string") state.price = "";
  if (typeof state.uses !== "string") state.uses = "";
  if (typeof state.label !== "string") state.label = "";

  const flow = el("div", { class: "check-flow" });
  if (state.step >= questions.length) flow.append(resultCard(questions, state, ctx));
  else flow.append(questionCard(questions, state, ctx));
  flow.append(waitingCard(ctx));
  root.replaceChildren(flow);
}

function questionCard(questions, state, ctx) {
  const step = state.step;
  const question = questions[step];
  const cost = costPerUse(state.price, state.uses);
  return el(
    "div",
    { class: "card dx-card money-card check-card" },
    eyebrow("🛒 Purchase check"),
    el("p", { class: "section-label" }, "Question " + (step + 1) + " of " + questions.length),
    el("h2", { class: "check-question" }, question),
    step === 1 ? costFields(state, ctx, cost) : null,
    el(
      "div",
      { class: "choice-row" },
      el("button", { type: "button", class: "btn dx-btn choice choice-no", onclick: () => answer(state, ctx, false) }, "No"),
      el("button", { type: "button", class: "btn dx-btn choice choice-yes", onclick: () => answer(state, ctx, true) }, "Yes")
    ),
    step > 0
      ? el(
          "button",
          {
            type: "button",
            class: "btn btn-ghost dx-btn dx-btn--ghost",
            onclick: () => {
              state.step -= 1;
              ctx.rerender();
            },
          },
          "Back"
        )
      : null
  );
}

function costFields(state, ctx, cost) {
  return el(
    "div",
    { class: "cost-box" },
    el("p", { class: "section-label" }, "Cost per use, optional"),
    el(
      "label",
      { class: "field" },
      el("span", { class: "field-label" }, "Price"),
      el("input", {
        type: "text",
        inputmode: "decimal",
        autocomplete: "off",
        value: state.price,
        "aria-label": "Price",
        oninput: (event) => {
          state.price = event.target.value;
          paintCost(event.target, state, ctx);
        },
      })
    ),
    el(
      "label",
      { class: "field" },
      el("span", { class: "field-label" }, "Expected uses"),
      el("input", {
        type: "text",
        inputmode: "decimal",
        autocomplete: "off",
        value: state.uses,
        "aria-label": "Expected uses",
        oninput: (event) => {
          state.uses = event.target.value;
          paintCost(event.target, state, ctx);
        },
      })
    ),
    el("p", { class: "cost-line num", "data-cost": "1" }, costLine(cost, ctx))
  );
}

function paintCost(node, state, ctx) {
  const host = node.closest ? node.closest(".cost-box") : null;
  const line = host && host.querySelector ? host.querySelector("[data-cost]") : null;
  if (!line) return;
  line.textContent = costLine(costPerUse(state.price, state.uses), ctx);
}

function costLine(cost, ctx) {
  if (cost == null) return "Add a price and how often you'll use it.";
  if (ctx.hideAmounts) return "Cost per use hidden";
  return ctx.money(cost) + " per use";
}

function answer(state, ctx, yes) {
  state.answers[state.step] = yes;
  state.step += 1;
  ctx.rerender();
}

function resultCard(questions, state, ctx) {
  const verdict = purchaseVerdict(questions, state.answers);
  const glyph = verdictGlyph(verdict.id);
  const cost = costPerUse(state.price, state.uses);
  return el(
    "div",
    { class: "card dx-card money-card check-card" },
    eyebrow("🛒 Result"),
    el("h2", { class: "check-result" }, glyph + " " + verdict.title),
    cost == null ? null : el("p", { class: "cost-line num" }, costLine(cost, ctx)),
    verdict.id === "wait" ? waitForm(state, ctx, verdict.waitDays) : null,
    el(
      "button",
      {
        type: "button",
        class: "btn btn-ghost dx-btn dx-btn--ghost",
        onclick: () => {
          state.step = 0;
          state.answers = [];
          state.price = "";
          state.uses = "";
          state.label = "";
          ctx.rerender();
        },
      },
      "Start over"
    )
  );
}

function waitForm(state, ctx, days) {
  return el(
    "div",
    { class: "wait-form" },
    el("p", { class: "muted" }, "Keep it on this device until " + fmt.date(readyDate(new Date(), days)) + "."),
    el(
      "label",
      { class: "field" },
      el("span", { class: "field-label" }, "Waiting list"),
      el("input", {
        type: "text",
        value: state.label,
        "aria-label": "What are you waiting on?",
        placeholder: "What is it?",
        oninput: (event) => {
          state.label = event.target.value;
        },
      })
    ),
    el(
      "button",
      {
        type: "button",
        class: "btn dx-btn",
        onclick: () => {
          const label = state.label.trim() || "Purchase";
          addWaiting({ id: String(Date.now()), label, readyOn: readyDate(new Date(), days) });
          state.label = "";
          ctx.rerender();
        },
      },
      "Add to waiting list"
    )
  );
}

function waitingCard(ctx) {
  const items = readWaiting();
  return el(
    "div",
    { class: "card dx-card" },
    el("h2", { class: "card-title" }, "Waiting list"),
    items.length
      ? el(
          "ul",
          { class: "rows" },
          items.map((item) =>
            el(
              "li",
              { class: "row" },
              el(
                "div",
                { class: "row-main" },
                el("div", { class: "row-title" }, item.label),
                el("p", { class: "muted small" }, "Buy from " + fmt.date(item.readyOn))
              ),
              el(
                "div",
                { class: "row-end" },
                el(
                  "button",
                  {
                    type: "button",
                    class: "btn btn-ghost dx-btn dx-btn--ghost",
                    onclick: () => {
                      removeWaiting(item.id);
                      ctx.rerender();
                    },
                  },
                  "Remove"
                )
              )
            )
          )
        )
      : el("p", { class: "muted" }, "Nothing waiting on this device.")
  );
}
