// Runs RobustTailedNMA.analyze from nma-pro-v8.0.html (PAGE env overrides the path) on robust_tail/networks.json and
// writes {id: {tau2, effects: {t: {estimate, se, ci_lower, ci_upper}}, converged, iterations}} JSON to stdout.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(process.env.PAGE || path.join(root, 'nma-pro-v8.0.html'), 'utf8');
const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop,
  querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
const s = {
  console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date,
  Error, TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, Promise, Symbol,
  Float64Array, Uint32Array, Int32Array, BigUint64Array, BigInt, setTimeout: noop, setInterval: noop,
  clearTimeout: noop, clearInterval: noop,
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el,
    body: el(), documentElement: el(), addEventListener: noop, readyState: 'loading', currentScript: null },
  navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' },
  history: { pushState: noop, replaceState: noop }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop }, addEventListener: noop, removeEventListener: noop,
  dispatchEvent: noop, CustomEvent: function () {}, matchMedia: () => ({ matches: false, addEventListener: noop }),
  requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {},
  URL: { createObjectURL: () => '' }, URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder
};
s.window = s; s.self = s; s.globalThis = s;
const ctx = vm.createContext(s);
const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const main = blocks.find(m => m[1].includes('const Stats='));
if (!main) throw new Error('main inline script not found');
for (const m of html.slice(0, main.index).matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"[^>]*><\/script>/g)) {
  const f = path.join(root, '..', 'shared', m[1]);
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
vm.runInContext(main[1] + '\n;globalThis.__R = RobustTailedNMA;', ctx, { filename: 'nma-pro-v8.0.html' });
const R = vm.runInContext('__R', ctx);
// rows: every pairwise contrast of each study's arms (sorted), yi = m_a - m_b, vi = v_a + v_b
function rows(net) {
  const out = [];
  for (const st of net.studies) {
    const arms = [...st.arms].sort((a, b) => (a.t < b.t ? -1 : 1));
    for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++)
      out.push({ name: st.name, treatment1: arms[i].t, treatment2: arms[j].t, yi: arms[i].m - arms[j].m, vi: arms[i].v + arms[j].v, se: Math.sqrt(arms[i].v + arms[j].v) });
  }
  return out;
}
const nets = JSON.parse(fs.readFileSync(path.join(__dirname, 'networks.json'), 'utf8'));
const res = {};
for (const net of nets) {
  const r = R.analyze(rows(net), { reference: net.reference, effectMeasure: 'MD', estimator: net.estimator,
    smallStudyCorrection: net.hksj ? 'hksj' : 'none', nu: net.nu, seed: 1 });
  if (!r.applicable) { res[net.id] = { error: r.message }; continue; }
  const e = {};
  for (const [t, v] of Object.entries(r.effects.effects)) if (t !== net.reference) e[t] = { estimate: v.estimate, se: v.se, ci_lower: v.ci_lower, ci_upper: v.ci_upper };
  res[net.id] = { tau2: r.tau2Robust, converged: r.converged, iterations: r.iterations, effects: e };
}
process.stdout.write(JSON.stringify(res, null, 1));
