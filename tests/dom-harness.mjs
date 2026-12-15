// Minimal DOM so view tests can run in node without a browser.

class Node {
  constructor() {
    this.childNodes = [];
    this.parentNode = null;
  }
}

class El extends Node {
  constructor(tag) {
    super();
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.attrs = {};
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this._value = "";
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
    if (name === "value") this._value = String(value);
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }

  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }

  dispatchEvent(event) {
    const ev = typeof event === "string" ? { type: event } : event;
    ev.target = ev.target || this;
    ev.currentTarget = this;
    for (const fn of this.listeners[ev.type] || []) fn(ev);
  }

  click() {
    this.dispatchEvent("click");
  }

  get value() {
    return this._value;
  }

  set value(value) {
    this._value = String(value);
    this.attrs.value = this._value;
  }

  get textContent() {
    return this.childNodes.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
  }

  set textContent(value) {
    this.childNodes = [String(value)];
  }

  append(...nodes) {
    for (const node of nodes) appendOne(this, node);
  }

  replaceChildren(...nodes) {
    this.childNodes = [];
    this.append(...nodes);
  }

  querySelectorAll(selector) {
    return queryAll(this, selector);
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node instanceof El && matchSimple(node, selector)) return node;
      node = node.parentNode;
    }
    return null;
  }

  scrollIntoView() {}

  focus() {}
}

function appendOne(parent, node) {
  if (node == null || node === false) return;
  if (Array.isArray(node)) {
    for (const item of node) appendOne(parent, item);
    return;
  }
  if (node instanceof Node) {
    node.parentNode = parent;
    parent.childNodes.push(node);
    return;
  }
  parent.childNodes.push(String(node));
}

function matchSimple(el, selector) {
  const attrs = [...String(selector).matchAll(/\[([^\]]+)\]/g)].map((match) => match[1]);
  let rest = String(selector).replace(/\[[^\]]+\]/g, "");
  const classes = [];
  rest = rest.replace(/\.([A-Za-z0-9_-]+)/g, (_, name) => {
    classes.push(name);
    return "";
  });
  let id = null;
  rest = rest.replace(/#([A-Za-z0-9_-]+)/g, (_, name) => {
    id = name;
    return "";
  });
  const tag = rest.trim().toLowerCase();
  if (tag && el.tagName.toLowerCase() !== tag) return false;
  if (id && el.getAttribute("id") !== id) return false;
  const have = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean);
  if (classes.some((name) => !have.includes(name))) return false;
  for (const attr of attrs) {
    const eq = attr.indexOf("=");
    if (eq === -1) {
      if (el.getAttribute(attr) == null) return false;
    } else {
      const key = attr.slice(0, eq);
      const raw = attr.slice(eq + 1).replace(/^["']|["']$/g, "");
      if (el.getAttribute(key) !== raw) return false;
    }
  }
  return true;
}

function queryAll(root, selector) {
  const found = [];
  for (const group of String(selector).split(",").map((part) => part.trim()).filter(Boolean)) {
    let nodes = [root];
    for (const step of group.split(/\s+/)) {
      const next = [];
      for (const node of nodes) {
        for (const child of node.childNodes || []) {
          if (child instanceof El) collect(child, step, next);
        }
      }
      nodes = next;
    }
    found.push(...nodes);
  }
  return found;
}

function collect(node, step, out) {
  if (matchSimple(node, step)) out.push(node);
  for (const child of node.childNodes) {
    if (child instanceof El) collect(child, step, out);
  }
}

export function installDOM() {
  const memory = new Map();
  globalThis.Node = Node;
  globalThis.Element = El;
  globalThis.document = { createElement: (tag) => new El(tag) };
  globalThis.localStorage = {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => memory.set(key, String(value)),
    removeItem: (key) => memory.delete(key),
    _memory: memory,
  };
  return El;
}
