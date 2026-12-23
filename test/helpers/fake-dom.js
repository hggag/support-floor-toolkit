/**
 * A very small fake browser, just enough to run the extension's content scripts
 * inside Node's `vm` module and observe what they do. It is NOT a DOM
 * implementation; it supports only what these scripts use.
 */
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..", "..");

function matchesSimple(el, sel) {
  // one compound selector such as `p`, `.a`, `p.a.b`, `#id`, `iframe.ze`
  const m = sel.match(/^([a-z0-9]*)((?:[.#][\w-]+)*)$/i);
  if (!m) return false;
  if (m[1] && el.tagName.toLowerCase() !== m[1].toLowerCase()) return false;
  for (const part of m[2].match(/[.#][\w-]+/g) || []) {
    if (part[0] === "." && !el.classList.contains(part.slice(1))) return false;
    if (part[0] === "#" && el.id !== part.slice(1)) return false;
  }
  return true;
}

function matches(el, selector) {
  return selector.split(",").some((s) => {
    const parts = s.trim().split(/\s+/);
    if (!matchesSimple(el, parts[parts.length - 1])) return false;
    let anc = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      while (anc && !matchesSimple(anc, parts[i])) anc = anc.parentNode;
      if (!anc) return false;
      anc = anc.parentNode;
    }
    return true;
  });
}

class FakeElement {
  constructor(tagName = "div", ownerDocument = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.listeners = {};
    this.dispatched = [];
    this.style = {};
    this.id = "";
    this.value = "";
    this.innerText = "";
    this.textContent = "";
    this.title = "";
    this.options = [];
    this._classes = new Set();
    this._html = "";
    const self = this;
    this.classList = {
      add: (...c) => c.forEach((x) => self._classes.add(x)),
      remove: (...c) => c.forEach((x) => self._classes.delete(x)),
      toggle: (c) => (self._classes.has(c) ? (self._classes.delete(c), false) : (self._classes.add(c), true)),
      contains: (c) => self._classes.has(c),
    };
  }
  get className() { return [...this._classes].join(" "); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerHTML() { return this._html; }
  set innerHTML(v) {
    this._html = String(v);
    this.children = [];
    // Create flat stand-ins for the elements that carry an id, so that
    // getElementById works after a template was assigned.
    for (const m of this._html.matchAll(/<(\w+)([^>]*)>/g)) {
      const id = (m[2].match(/\bid="([^"]+)"/) || [])[1];
      if (!id) continue;
      const child = new FakeElement(m[1], this.ownerDocument);
      child.id = id;
      const cls = (m[2].match(/\bclass="([^"]+)"/) || [])[1];
      if (cls) child.className = cls;
      this.appendChild(child);
    }
  }
  get offsetWidth() { return 300; }
  get offsetHeight() { return 40; }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const sibs = this.parentNode.children;
    return sibs[sibs.indexOf(this) + 1] || null;
  }
  appendChild(child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatchEvent(event) {
    this.dispatched.push(event.type);
    (this.listeners[event.type] || []).forEach((fn) => fn(event));
    return true;
  }
  /** test helper: fire a click with the usual event methods */
  click() {
    const event = { type: "click", stopPropagation() { this.stopped = true; }, preventDefault() { this.prevented = true; } };
    this.dispatchEvent(event);
    if (!event.stopped && this.ownerDocument) this.ownerDocument.dispatchEvent({ type: "click" });
    return event;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matches(child, selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  getBoundingClientRect() {
    const left = parseFloat(this.style.left) || 100;
    const top = parseFloat(this.style.top) || 100;
    return { left, top, right: left + 54, bottom: top + 54 };
  }
  focus() { this.focused = true; }
  setPointerCapture() {}
  releasePointerCapture() {}
}

class FakeDocument {
  constructor() {
    this.listeners = {};
    this.documentElement = new FakeElement("html", this);
    this.head = this.documentElement.appendChild(new FakeElement("head", this));
    this.body = this.documentElement.appendChild(new FakeElement("body", this));
  }
  createElement(tag) { return new FakeElement(tag, this); }
  getElementById(id) {
    const found = this.documentElement.querySelectorAll("#" + id)[0];
    return found || null;
  }
  querySelector(s) { return this.documentElement.querySelector(s); }
  querySelectorAll(s) { return this.documentElement.querySelectorAll(s); }
  addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn); }
  dispatchEvent(event) { (this.listeners[event.type] || []).forEach((fn) => fn(event)); }
}

/** helper to build and attach an element in one call */
function make(document, parent, tag, props = {}) {
  const el = document.createElement(tag);
  const { className, ...rest } = props;
  if (className) el.className = className;
  Object.assign(el, rest);
  (parent || document.body).appendChild(el);
  return el;
}

/**
 * Creates a sandbox with a fake browser and runs the given extension files in
 * it, in order, like a manifest "js" array would (classic scripts, one shared
 * global scope).
 */
function createBrowser({ host, files, storage = {}, fetchResult = [] }) {
  const document = new FakeDocument();
  const store = { ...storage };
  const opened = [];
  const timeouts = [];
  const intervals = new Map();
  let nextId = 1;
  const messageListeners = [];

  const chrome = {
    storage: {
      local: {
        get(keys, cb) {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) if (k in store) out[k] = JSON.parse(JSON.stringify(store[k]));
          cb(out);
        },
        set(obj, cb) {
          for (const [k, v] of Object.entries(obj)) store[k] = JSON.parse(JSON.stringify(v));
          if (cb) cb();
        },
        remove(key, cb) {
          delete store[key];
          if (cb) cb();
        },
      },
    },
    runtime: {
      getURL: (p) => "chrome-extension://abc/" + p,
      onMessage: { addListener: (fn) => messageListeners.push(fn) },
    },
  };

  const sandbox = {
    document,
    chrome,
    Event: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
    console,
    fetch: () => Promise.resolve({ json: () => Promise.resolve(fetchResult) }),
    setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return timeouts.length; },
    setInterval: (fn, ms) => { const id = nextId++; intervals.set(id, { fn, ms }); return id; },
    clearInterval: (id) => intervals.delete(id),
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.location = { host };
  sandbox.innerWidth = 1280;
  sandbox.innerHeight = 800;
  sandbox.open = (url, target) => opened.push({ url, target });
  sandbox.addEventListener = () => {};
  Object.defineProperty(sandbox.window, "location", { value: sandbox.location });
  vm.createContext(sandbox);

  const run = () => {
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), sandbox, { filename: file });
  };

  return {
    document, chrome, store, opened, messageListeners, sandbox, run,
    timeouts, intervals,
    /** run every pending interval callback once */
    tick() { for (const { fn } of [...intervals.values()]) fn(); },
    /** run (and drop) all pending timeouts */
    flushTimeouts() { const list = timeouts.splice(0); list.forEach((t) => t.fn()); },
  };
}

module.exports = { FakeElement, FakeDocument, createBrowser, make, root };
