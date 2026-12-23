import * as fmt from "./format.js";
import { el } from "./dom.js";
import { guardedTokenClear, guardedTokenSave } from "./sync-gate.js";

const TOKEN_KEY = "dong-gh-sync";
const HIDE_KEY = "money-hide-amounts";
const REPO = "Dong-Xuyong/progress-sync";
// GhSync.load(appId) reads `${appId}.json` from REPO; the root file wins, the nested one is the fallback.
const DATA_PATHS = ["finance", "progress-sync/finance"];
const FIXTURES = { 1: "fixtures/finance.sample.json", nulls: "fixtures/finance.nulls.json" };
const REFRESH_MS = 60_000;

// All hash routes remain 100% supported. Default landing view is #advice (Monthly Financial Briefing).
const VIEWS = [
  { id: "advice", label: "Briefing", group: "advice", load: () => import("./views/advice.js") },
  { id: "months", label: "Trends", group: "months", load: () => import("./views/months.js") },
  { id: "subs", label: "Recurring", group: "subs", load: () => import("./views/subs.js") },
  { id: "savings", label: "Savings", group: "plan", load: () => import("./views/savings.js") },
  { id: "categories", label: "Categories", group: "plan", load: () => import("./views/categories.js") },
  { id: "budget", label: "Budget", group: "plan", load: () => import("./views/budget.js") },
  { id: "weekly", label: "Weekly", group: "plan", load: () => import("./views/weekly.js") },
  { id: "check", label: "Check", group: "plan", load: () => import("./views/check.js") },
  { id: "overview", label: "Overview", group: "plan", load: () => import("./views/overview.js") },
];

const PRIMARY_TABS = [
  { group: "advice", href: "#advice", label: "Briefing" },
  { group: "months", href: "#months", label: "Trends" },
  { group: "subs", href: "#subs", label: "Recurring" },
  { group: "plan", href: "#savings", label: "Plan" },
];

const PLAN_SUB_TABS = VIEWS.filter((v) => v.group === "plan");

const params = new URLSearchParams(location.search);
const FIXTURE_URL = FIXTURES[params.get("demo")] || null;
const DEMO = !!FIXTURE_URL;

const state = {
  data: null,
  source: null,
  loading: false,
  error: null,
  lastSync: null,
  view: null,
  lastPlanView: "savings",
  viewState: Object.fromEntries(VIEWS.map((v) => [v.id, {}])),
};

const $ = (id) => document.getElementById(id);

function readToken() {
  try {
    const cfg = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
    return cfg && typeof cfg.token === "string" && cfg.token.trim() ? cfg : null;
  } catch (_) {
    return null;
  }
}

function saveToken(token) {
  const value = String(token || "").trim();
  if (!value) return false;
  const prev = readToken();
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...(prev || {}), token: value, repo: (prev && prev.repo) || REPO }));
  return true;
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function hideAmounts() {
  try {
    return localStorage.getItem(HIDE_KEY) === "1";
  } catch (_) {
    return false;
  }
}

function setHideAmounts(on) {
  try {
    if (on) localStorage.setItem(HIDE_KEY, "1");
    else localStorage.removeItem(HIDE_KEY);
  } catch (_) {
    /* private mode */
  }
}

function validate(data) {
  if (!data || typeof data !== "object") throw new Error("finance.json is empty or not an object");
  if (data.app !== "finance") throw new Error(`Unexpected app "${data.app}" in finance.json`);
  if (data.version !== 1) throw new Error(`Unsupported finance.json version ${data.version}; this page reads v1`);
  return data;
}

async function loadRemote() {
  const gh = window.GhSync;
  if (!gh || typeof gh.load !== "function") throw new Error("GitHub sync script failed to load");
  for (const path of DATA_PATHS) {
    let incoming = null;
    await gh.load(path, (d) => {
      incoming = d;
    });
    if (incoming) return { data: incoming, source: `${REPO}/${path}.json` };
  }
  throw new Error(`finance.json not found in ${REPO} (tried ${DATA_PATHS.map((p) => p + ".json").join(", ")})`);
}

async function loadDemo() {
  const res = await fetch(FIXTURE_URL, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${FIXTURE_URL} (${res.status})`);
  return { data: await res.json(), source: FIXTURE_URL };
}

async function refresh() {
  if (state.loading) return;
  if (!DEMO && !readToken()) {
    state.data = null;
    renderChrome();
    return;
  }
  state.loading = true;
  state.error = null;
  renderChrome();
  try {
    const { data, source } = DEMO ? await loadDemo() : await loadRemote();
    state.data = validate(data);
    state.source = source;
    state.lastSync = new Date();
  } catch (err) {
    state.error = err && err.message ? String(err.message) : "Could not load finance data";
  } finally {
    state.loading = false;
    renderChrome();
    renderView();
  }
}

function currentViewId() {
  const id = location.hash.replace(/^#\/?/, "").split("?")[0];
  if (id === "plan") return state.lastPlanView || "savings";
  return VIEWS.some((v) => v.id === id) ? id : VIEWS[0].id;
}

function currentViewMeta() {
  const id = currentViewId();
  return VIEWS.find((v) => v.id === id) || VIEWS[0];
}

function renderChrome() {
  const connected = DEMO || !!readToken();
  const showConnect = !connected || state.settingsOpen;
  const active = currentViewMeta();
  if (active.group === "plan") state.lastPlanView = active.id;

  $("connect").hidden = !showConnect;
  $("connect-clear").hidden = !readToken();
  $("connect-cancel").hidden = !connected;
  $("demo-banner").hidden = !DEMO;
  $("nav-bar").hidden = !connected;
  $("sub-tabs").hidden = !connected || active.group !== "plan" || !!state.settingsOpen;
  $("views").hidden = !connected || !!state.settingsOpen;

  const hidden = hideAmounts();
  document.body.classList.toggle("hide-amounts", hidden);
  const hideBtn = $("hide-amounts-btn");
  hideBtn.setAttribute("aria-pressed", hidden ? "true" : "false");
  hideBtn.textContent = hidden ? "Show amounts" : "Hide amounts";
  syncFullscreenButton();
  $("main").setAttribute("aria-busy", state.loading ? "true" : "false");

  const label = $("sync-label");
  const text = $("sync-text");
  let mode;
  let msg;
  if (!connected) {
    mode = "off";
    msg = "Not connected";
  } else if (state.loading) {
    mode = "busy";
    msg = "Syncing…";
  } else if (state.error) {
    mode = "off";
    msg = state.error;
  } else if (DEMO) {
    mode = "demo";
    msg = "Example data";
  } else {
    mode = "ok";
    msg = "Updated " + fmt.dateTime(state.data && state.data.updatedAt);
  }
  label.className = "topbar-sync topbar-sync-" + mode;
  label.title = state.source ? `${msg} · ${state.source}` : msg;
  text.textContent = msg;

  $("connect-error").hidden = !state.error || connected;
  $("connect-error").textContent = state.error || "";
  const err = $("load-error");
  err.hidden = !state.error || !connected;
  $("load-error-text").textContent = state.error || "";

  for (const btn of document.querySelectorAll("#tabs .dx-tab")) {
    if (btn.dataset.group === active.group) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
    if (btn.dataset.group === "plan") {
      btn.setAttribute("href", "#" + state.lastPlanView);
    }
  }

  for (const btn of document.querySelectorAll("#sub-tabs .sub-tab")) {
    if (btn.dataset.view === active.id) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  }
}

function viewContext(id) {
  const currency = (state.data && state.data.currency) || "EUR";
  return {
    fmt,
    el,
    currency,
    money: (v, opts) => fmt.money(v, { currency, ...opts }),
    signedMoney: (v, opts) => fmt.signedMoney(v, { currency, ...opts }),
    demo: DEMO,
    hideAmounts: hideAmounts(),
    state: state.viewState[id],
    rerender: () => renderView(),
  };
}

let renderSeq = 0;

async function renderView() {
  const id = currentViewId();
  for (const v of VIEWS) $("view-" + v.id).hidden = v.id !== id;
  renderChrome();
  if (!state.data) return;
  const root = $("view-" + id);
  const seq = ++renderSeq;
  try {
    const mod = await VIEWS.find((v) => v.id === id).load();
    if (seq !== renderSeq) return;
    mod.render(root, state.data, viewContext(id));
  } catch (err) {
    if (seq !== renderSeq) return;
    console.error(err);
    root.replaceChildren(
      el(
        "div",
        { class: "card ui-card notice notice-error" },
        el("h2", { class: "card-title" }, "This view failed to render"),
        el("p", { class: "muted" }, String((err && err.message) || err))
      )
    );
  }
}

function openSettings(open) {
  state.settingsOpen = open;
  renderChrome();
  if (open) $("token-input").focus();
  else renderView();
}

function bind() {
  $("tabs").replaceChildren(
    ...PRIMARY_TABS.map((tab) =>
      el("a", { class: "dx-tab", href: tab.href, dataset: { group: tab.group } }, tab.label)
    )
  );
  $("sub-tabs").replaceChildren(
    ...PLAN_SUB_TABS.map((v) =>
      el("a", { class: "sub-tab ui-chip", href: "#" + v.id, dataset: { view: v.id } }, v.label)
    )
  );
  for (const v of VIEWS) {
    $("views").append(
      el("section", { id: "view-" + v.id, class: "view", dataset: { view: v.id }, "aria-label": v.label, hidden: true })
    );
  }

  window.addEventListener("hashchange", () => renderView());
  $("refresh-btn").addEventListener("click", () => refresh());
  $("hide-amounts-btn").addEventListener("click", () => {
    setHideAmounts(!hideAmounts());
    renderChrome();
    renderView();
  });
  $("fullscreen-btn").addEventListener("click", () => toggleFullscreen());
  document.addEventListener("fullscreenchange", () => syncFullscreenButton());
  $("settings-btn").addEventListener("click", () => openSettings(!state.settingsOpen));
  $("connect-cancel").addEventListener("click", () => openSettings(false));
  $("error-retry").addEventListener("click", () => refresh());

  $("connect-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("token-input");
    const outcome = guardedTokenSave(saveToken, input.value, {
      hasExisting: !!readToken(),
      repo: REPO,
    });
    if (!outcome.ok) {
      if (!outcome.cancelled) input.focus();
      return;
    }
    input.value = "";
    state.settingsOpen = false;
    refresh();
  });
  $("connect-clear").addEventListener("click", () => {
    const outcome = guardedTokenClear(clearToken);
    if (!outcome.ok) return;
    state.data = null;
    state.error = null;
    state.settingsOpen = false;
    renderChrome();
  });

  window.addEventListener("focus", () => {
    if (!DEMO) refresh();
  });
  setInterval(() => {
    if (!DEMO && document.visibilityState === "visible") refresh();
  }, REFRESH_MS);
}

function fullscreenOn() {
  return document.fullscreenElement != null || document.documentElement.classList.contains("money-fullscreen");
}

function syncFullscreenButton() {
  const button = $("fullscreen-btn");
  if (!button) return;
  const on = fullscreenOn();
  button.setAttribute("aria-pressed", on ? "true" : "false");
  button.textContent = on ? "Exit full screen" : "Full screen";
}

async function toggleFullscreen() {
  const shell = $("app");
  if (fullscreenOn()) {
    document.documentElement.classList.remove("money-fullscreen");
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch (_) {
        /* already left */
      }
    }
  } else {
    let usedApi = false;
    if (shell.requestFullscreen) {
      try {
        await shell.requestFullscreen();
        usedApi = true;
      } catch (_) {
        usedApi = false;
      }
    }
    if (!usedApi) document.documentElement.classList.add("money-fullscreen");
  }
  syncFullscreenButton();
}

bind();
renderView();
refresh();
