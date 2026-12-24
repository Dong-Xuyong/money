import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const themeSource = fs.readFileSync(new URL("../dong-ui/theme.js", import.meta.url), "utf8");

function createClassList(initial = []) {
  const set = new Set(initial);
  return {
    toggle(name, force) {
      if (force === true) set.add(name);
      else if (force === false) set.delete(name);
      else if (set.has(name)) set.delete(name);
      else set.add(name);
      return set.has(name);
    },
    contains(name) {
      return set.has(name);
    },
  };
}

function loadTheme({ stored = null, prefersDark = false } = {}) {
  const memory = new Map();
  if (stored) memory.set("dong-ui-theme", stored);

  const listeners = { storage: [], change: [] };
  const meta = {
    attrs: { name: "theme-color", content: "#141414" },
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attrs, name);
    },
    setAttribute(name, value) {
      this.attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
  };

  const documentElement = {
    classList: createClassList(),
    style: {},
  };

  const document = {
    documentElement,
    head: { appendChild() {} },
    readyState: "complete",
    bodyChildren: [],
    querySelectorAll(selector) {
      if (selector === 'meta[name="theme-color"]') return [meta];
      if (selector === "[data-dong-theme-toggle]") return [];
      return [];
    },
    createElement() {
      return {
        attrs: {},
        setAttribute(name, value) {
          this.attrs[name] = String(value);
        },
      };
    },
    addEventListener() {},
    dispatchEvent() {},
  };

  const media = {
    matches: prefersDark,
    addEventListener(type, fn) {
      if (type === "change") listeners.change.push(fn);
    },
  };

  const context = {
    document,
    localStorage: {
      getItem: (key) => (memory.has(key) ? memory.get(key) : null),
      setItem: (key, value) => memory.set(key, String(value)),
      removeItem: (key) => memory.delete(key),
    },
    matchMedia: () => media,
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
    addEventListener(type, fn) {
      (listeners[type] ||= []).push(fn);
    },
  };
  context.window = context;
  context.globalThis = context;

  vm.runInNewContext(themeSource, context, { filename: "dong-ui/theme.js" });
  return { context, documentElement, meta, memory, listeners, media };
}

test("theme.js applies the Hub localStorage preference without injecting a toggle", () => {
  const dark = loadTheme({ stored: "dark", prefersDark: false });
  assert.equal(dark.documentElement.classList.contains("dark"), true);
  assert.equal(dark.documentElement.style.colorScheme, "dark");
  assert.equal(dark.meta.attrs.content, "#141414");
  assert.equal(dark.context.DongUI.getTheme(), "dark");
  assert.equal(typeof dark.context.document.querySelectorAll("[data-dong-theme-toggle]").length, "number");
  assert.equal(dark.context.document.querySelectorAll("[data-dong-theme-toggle]").length, 0);

  const light = loadTheme({ stored: "light", prefersDark: true });
  assert.equal(light.documentElement.classList.contains("dark"), false);
  assert.equal(light.documentElement.style.colorScheme, "light");
  assert.equal(light.meta.attrs.content, "#f6f4ef");
  assert.equal(light.context.DongUI.getTheme(), "light");
});

test("theme.js falls back to prefers-color-scheme when Hub storage is empty", () => {
  const dark = loadTheme({ stored: null, prefersDark: true });
  assert.equal(dark.context.DongUI.getTheme(), "dark");
  assert.equal(dark.documentElement.classList.contains("dark"), true);

  const light = loadTheme({ stored: null, prefersDark: false });
  assert.equal(light.context.DongUI.getTheme(), "light");
  assert.equal(light.documentElement.classList.contains("dark"), false);
});

test("theme.js follows Hub theme changes from shared localStorage", () => {
  const env = loadTheme({ stored: "light", prefersDark: false });
  assert.equal(env.documentElement.classList.contains("dark"), false);

  env.memory.set("dong-ui-theme", "dark");
  for (const fn of env.listeners.storage) fn({ key: "dong-ui-theme" });

  assert.equal(env.context.DongUI.getTheme(), "dark");
  assert.equal(env.documentElement.classList.contains("dark"), true);
  assert.equal(env.meta.attrs.content, "#141414");
});
