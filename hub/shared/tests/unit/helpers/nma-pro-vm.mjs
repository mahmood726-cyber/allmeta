// nma-pro-vm.mjs - run the main inline script of nma-pro-v2/nma-pro-v8.0.html (the shipped page, not a copy) in a node:vm
// context with a no-op DOM, as nma-pro-v2/tests/nmapro6_harness.cjs does, and return a getter for its top-level objects
// (FrequentistNMA, BayesianNMA, importCSV, ...). `html` is the page source.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../../../../../', import.meta.url);
export const html = readFileSync(new URL('nma-pro-v2/nma-pro-v8.0.html', ROOT), 'utf8');

export function loadNmaPro() {
  const noop = () => {};
  const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false,
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop,
    querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
  const s = {
    console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date,
    Error, TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, WeakMap, WeakSet,
    Promise, Symbol, Float64Array, Uint32Array, Int32Array, BigUint64Array, BigInt, setTimeout: noop, setInterval: noop,
    clearTimeout: noop, clearInterval: noop,
    document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el,
      body: el(), documentElement: el(), addEventListener: noop, readyState: 'loading', currentScript: null },
    navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' },
    history: { pushState: noop, replaceState: noop },
    localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, CustomEvent: function () {},
    MutationObserver: function () { this.observe = noop; this.disconnect = noop; },
    matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop,
    getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {}, URL: { createObjectURL: () => '' },
    URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder, performance: { now: () => 0 },
  };
  s.window = s; s.self = s; s.globalThis = s;
  const ctx = vm.createContext(s);
  const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
  const main = blocks.find(m => m[1].includes('const Stats='));
  if (!main) throw new Error('main inline script (const Stats=) not found in nma-pro-v8.0.html');
  for (const m of html.slice(0, main.index).matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"[^>]*><\/script>/g)) {
    vm.runInContext(readFileSync(new URL('shared/' + m[1], ROOT), 'utf8'), ctx, { filename: m[1] });
  }
  vm.runInContext(main[1] + '\n;globalThis.__get = (n) => eval(n);', ctx, { filename: 'nma-pro-v8.0.html' });
  return vm.runInContext('__get', ctx);
}

// Row builders in the shape the data table and importCSV store (every field present, blank = '').
export const countsRow = (name, t1, e1, n1, t2, e2, n2, extra = {}) => ({ name, treatment1: t1, events1: e1, n1, treatment2: t2, events2: e2, n2, yi: '', se: '', vi: '', ...extra });
export const effectRow = (name, t1, t2, yi, se, extra = {}) => ({ name, treatment1: t1, treatment2: t2, yi, se, vi: se * se, events1: '', n1: '', events2: '', n2: '', ...extra });
