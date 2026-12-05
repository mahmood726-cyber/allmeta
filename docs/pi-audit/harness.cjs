'use strict';
// Prediction-interval audit harness (docs/pi-audit). Dependency-free: a permissive DOM stub,
// classic <script> blocks (inline and src) run in one vm context, in page order.
// A page's top-level function declarations and window hooks become reachable from node.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = process.env.PI_AUDIT_ROOT ? path.resolve(process.env.PI_AUDIT_ROOT) : path.resolve(__dirname, '..', '..');

function makeElement(id, store) {
  const listeners = {};
  const el = {
    _listeners: listeners,
    id, value: '', checked: false, disabled: false, hidden: false, textContent: '', innerHTML: '', innerText: '',
    dataset: {}, style: { setProperty() {}, removeProperty() {} }, children: [], childNodes: [], options: [], files: [],
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, hasAttribute() { return false; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); }, removeEventListener() {},
    dispatchEvent(ev) { (listeners[ev && ev.type] || []).forEach((fn) => fn.call(el, ev)); return true; },
    appendChild(c) { return c; }, append() {}, prepend() {}, insertBefore(c) { return c; }, removeChild(c) { return c; },
    replaceChildren() {}, remove() {}, insertAdjacentHTML() {}, insertAdjacentElement() {}, before() {}, after() {},
    querySelector() { return makeElement(null, store); }, querySelectorAll() { return []; },
    closest() { return null; }, matches() { return false; }, focus() {}, blur() {}, click() {}, scrollIntoView() {},
    getBoundingClientRect() { return { x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600 }; },
    getContext() { return null; }, cloneNode() { return makeElement(null, store); }, contains() { return false; },
    get parentNode() { return makeElement(null, store); }, get parentElement() { return makeElement(null, store); },
    get firstChild() { return null; }, get lastChild() { return null; }, get nextSibling() { return null; },
    get firstElementChild() { return makeElement(null, store); }, get lastElementChild() { return makeElement(null, store); },
    offsetWidth: 800, offsetHeight: 600, clientWidth: 800, clientHeight: 600, scrollTop: 0, tagName: 'DIV', nodeType: 1,
  };
  return el;
}

function makeDocument(store) {
  const get = (id) => { if (!store.has(id)) store.set(id, makeElement(id, store)); return store.get(id); };
  return {
    readyState: 'loading', title: '', cookie: '',
    documentElement: makeElement('html', store), body: makeElement('body', store), head: makeElement('head', store),
    getElementById: get,
    querySelector(sel) { const m = /^#([\w-]+)$/.exec(sel); return m ? get(m[1]) : makeElement(null, store); },
    querySelectorAll() { return []; }, getElementsByTagName() { return []; }, getElementsByClassName() { return []; },
    getElementsByName() { return []; },
    createElement() { return makeElement(null, store); }, createElementNS() { return makeElement(null, store); },
    createTextNode() { return makeElement(null, store); }, createDocumentFragment() { return makeElement(null, store); },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
    execCommand() { return false; },
  };
}

function storageStub() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } }; }

// Extract classic scripts from the page in document order: { src } or { code }.
function pageScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    const type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs) || [])[1] || '';
    if (type && !/javascript|ecmascript/i.test(type)) continue; // module, json, template: skipped
    const src = (/\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs) || [])[1];
    if (src) out.push({ src }); else out.push({ code: m[2] });
  }
  return out;
}

// Load one app folder's page. opts.transform(name, code) may rewrite a script's source
// (used by the planted-defect tests). Returns { g, errors, store }.
function loadPage(app, opts) {
  opts = opts || {};
  const dir = path.join(ROOT, app);
  const htmlPath = path.join(dir, opts.page || 'index.html');
  // opts.scripts: explicit list of src paths (relative to the folder) instead of the page's own tags,
  // for monolith apps whose engine bundle is driven without its HTML shell.
  const html = opts.scripts ? opts.scripts.map((s) => `<script src="${s}"></script>`).join('\n') : fs.readFileSync(htmlPath, 'utf8');
  const store = new Map();
  const document = makeDocument(store);
  const ctx = vm.createContext({});
  const g = vm.runInContext('this', ctx);
  const noop = () => {};
  Object.assign(g, {
    window: g, self: g, globalThis: g, document,
    console: { log: noop, warn: noop, error: noop, info: noop, debug: noop, table: noop, group: noop, groupEnd: noop },
    navigator: { userAgent: 'node', language: 'en', languages: ['en'], clipboard: {}, serviceWorker: undefined },
    location: { href: 'http://127.0.0.1/' + app + '/', search: '', hash: '', pathname: '/' + app + '/', origin: 'http://127.0.0.1', protocol: 'http:', host: '127.0.0.1', reload: noop, replace: noop },
    localStorage: storageStub(), sessionStorage: storageStub(),
    setTimeout: () => 0, clearTimeout: noop, setInterval: () => 0, clearInterval: noop,
    requestAnimationFrame: () => 0, cancelAnimationFrame: noop, queueMicrotask: noop, requestIdleCallback: () => 0,
    addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true,
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop, addListener: noop, removeListener: noop }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    history: { replaceState: noop, pushState: noop, state: null },
    Event: class { constructor(t, o) { this.type = t; Object.assign(this, o || {}); } },
    CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
    KeyboardEvent: class {}, MouseEvent: class {},
    HTMLElement: class {}, Element: class {}, Node: class {}, HTMLInputElement: class {}, SVGElement: class {},
    MutationObserver: class { observe() {} disconnect() {} }, ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} disconnect() {} },
    fetch: () => Promise.reject(new Error('offline audit harness')),
    Worker: class { postMessage() {} terminate() {} addEventListener() {} },
    URL, URLSearchParams, TextEncoder, TextDecoder, crypto: globalThis.crypto, structuredClone,
    btoa: (s) => Buffer.from(String(s), 'latin1').toString('base64'), atob: (s) => Buffer.from(String(s), 'base64').toString('latin1'),
    performance: { now: () => Date.now(), mark: noop, measure: noop },
    Blob: class {}, FileReader: class {}, Image: class {}, alert: noop, confirm: () => false, prompt: () => null,
    open: () => null, print: noop, scrollTo: noop, devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800,
  });
  const errors = [];
  for (const s of pageScripts(html)) {
    let code, name;
    if (s.src) {
      if (/^(https?:)?\/\//i.test(s.src)) continue;
      const p = path.resolve(dir, s.src.split(/[?#]/)[0]);
      if (!fs.existsSync(p)) { errors.push('missing script ' + s.src); continue; }
      code = fs.readFileSync(p, 'utf8'); name = path.relative(ROOT, p).replace(/\\/g, '/');
    } else { code = s.code; name = app + '/' + (opts.page || 'index.html') + '#inline'; }
    if (opts.transform) code = opts.transform(name, code);
    try { vm.runInContext(code, ctx, { filename: name, timeout: 30000 }); }
    catch (e) { errors.push(name + ': ' + String(e && e.message).slice(0, 160)); }
  }
  // Set element values, then fire an event on an element (as a user would) or call a hook.
  const set = (vals) => { for (const [id, v] of Object.entries(vals)) { const el = document.getElementById(id); if (typeof v === 'boolean') el.checked = v; else el.value = v; } };
  const fire = (id, type) => { const el = document.getElementById(id); const fns = el._listeners[type] || []; if (!fns.length) throw new Error('no ' + type + ' listener on #' + id); fns.forEach((fn) => fn.call(el, { type, target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} })); };
  // Top-level let/const/class bindings of classic scripts are not window properties; evaluate reaches them.
  const evaluate = (code) => vm.runInContext(code, ctx);
  return { g, errors, store, document, set, fire, evaluate };
}

// Load a single UMD-style shared engine (and its dependencies) into a fresh context.
function loadEngines(files, opts) {
  opts = opts || {};
  const ctx = vm.createContext({});
  const g = vm.runInContext('this', ctx);
  Object.assign(g, { window: g, self: g, globalThis: g, console: { log() {}, warn() {}, error() {} } });
  for (const f of files) {
    let code = fs.readFileSync(path.join(ROOT, 'shared', f), 'utf8');
    if (opts.transform) code = opts.transform('shared/' + f, code);
    vm.runInContext(code, ctx, { filename: 'shared/' + f });
  }
  return g;
}

module.exports = { ROOT, loadPage, loadEngines, pageScripts };
