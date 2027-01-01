'use strict';
// Runs the Pairwiseai page engine (inline script + the shared scripts the page loads) in a Node vm sandbox and evaluates
// the Copas / fixed-weight selection / selection-CRVE / CR2 functions on the datasets in argv[2]; writes JSON to argv[3].
const fs = require('fs'), path = require('path'), vm = require('vm');
const repo = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(repo, 'Pairwiseai', 'TruthCert-PairwisePro-v1.0-bundle.html'), 'utf8');
const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop,
  querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
const sandbox = {
  console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date, Error,
  TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, Promise, Symbol, Float64Array, Uint32Array,
  setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop,
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el,
    body: el(), documentElement: el(), addEventListener: noop, readyState: 'loading' },
  navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' },
  history: { pushState: noop, replaceState: noop }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  sessionStorage: { getItem: () => null, setItem: noop }, addEventListener: noop, matchMedia: () => ({ matches: false, addEventListener: noop }),
  requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {}, URL: { createObjectURL: () => '' },
  URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);
for (const m of html.matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"><\/script>/g)) {
  const f = path.join(repo, 'shared', m[1]);
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(s => s.includes('function calculatePooledEstimate('));
if (scripts.length !== 1) throw new Error('engine script not found: ' + scripts.length);
vm.runInContext(scripts[0], ctx, { filename: 'TruthCert-PairwisePro-v1.0-bundle.html' });
const get = (n) => vm.runInContext(n, ctx);
const reml = get('estimateTau2_REML'), sel = get('selectionModel'), bounds = get('copasSelectionSensitivityBounds'),
  adj = get('copasSelectionModelAdjusted'), crve = get('stepSelectionCRVE'), cr2 = get('clubSandwichCR2'),
  copasFull = get('copasSelectionModel');
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const d of inp.datasets) {
  const y = d.yi, v = d.vi, o = { };
  const tryit = (f) => { try { return f(); } catch (e) { return { error: String(e && e.message || e) }; } };
  o.tau2 = reml(y, v).tau2;
  o.step = tryit(() => { const r = sel(y, v, 'step'); return { unadj: r.unadjusted, theta: r.adjusted.theta, se: r.adjusted.se }; });
  o.beta = tryit(() => { const r = sel(y, v, 'beta'); return { theta: r.adjusted.theta, se: r.adjusted.se }; });
  o.copasBounds = tryit(() => { const r = bounds(y, v); return { contour: r.sensitivityContour, lower: r.bounds.lower, upper: r.bounds.upper }; });
  o.copasAdj = tryit(() => { const r = adj(y, v); return { success: r.success, theta_unadj: r.theta_unadj, theta_adj: r.theta_adj, se_adj: r.se_adj, gamma0: r.gamma0, gamma1: r.gamma1 }; });
  o.copasModel = tryit(() => { const r = copasFull(y, v); return { success: r.success, theta_unadj: r.theta_unadj, theta_adj: r.theta_adj, se_adj: r.se_adj, gamma0: r.gamma0, gamma1: r.gamma1, rho: r.rho, tau: r.tau }; });
  o.crve = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.crve[nm] = tryit(() => { const r = crve(y, v, cl); return { thetaAdjusted: r.thetaAdjusted, seAdjusted: r.seAdjusted, seRobust: r.seRobust, df: r.df, weights: r.weights }; });
  }
  // CR2 of the inverse-variance mean (weights 1/vi, working variances vi), the model clubSandwich's lm(y ~ 1, weights = 1/vi) fits
  const w = v.map(x => 1 / x), W = w.reduce((a, b) => a + b, 0), th = w.reduce((a, x, i) => a + x * y[i], 0) / W;
  o.cr2 = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.cr2[nm] = tryit(() => { const r = cr2(y, v, cl, th); return { theta: r.theta, se: r.se_robust_CR2, df: r.df, p: r.pValue }; });
  }
  // CR2 with estimating weights that are not 1 / working variance (w_i = 1 / (v_i (1 + i mod 3))), working variances v_i
  const wb = v.map((x, i) => 1 / (x * (1 + (i % 3)))), Wb = wb.reduce((a, b) => a + b, 0), thb = wb.reduce((a, x, i) => a + x * y[i], 0) / Wb;
  o.cr2w = {};
  for (const [nm, cl] of Object.entries(d.clusters)) {
    o.cr2w[nm] = tryit(() => { const r = cr2(y, v, cl, thb, wb); return { theta: r.theta, se: r.se_robust_CR2, df: r.df, p: r.pValue }; });
  }
  out[d.id] = o;
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
