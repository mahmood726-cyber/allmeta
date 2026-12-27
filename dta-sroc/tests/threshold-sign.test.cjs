'use strict';
// Threshold-effect flag must follow the SIGN of the Spearman correlation (node dta-sroc/tests/threshold-sign.test.cjs).
// Threshold effect = a strong POSITIVE correlation between logit(Se) and logit(FPR) (a looser cut-off raises both).
// A strong NEGATIVE correlation is the opposite pattern; the page used to flag |rho| > 0.6 and call both "threshold effect likely".
// Runs the page's own scripts on a minimal DOM stub; the study list is delivered through the page's saved state.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'dta-sroc', 'index.html'), 'utf8');

function runPage(data) {
  const els = {};
  const mk = (id) => new Proxy({ id, value: '', innerHTML: '', textContent: '', disabled: false, hidden: false, style: {}, children: [], dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, getAttribute() { return null; }, appendChild() {}, append() {}, replaceChildren() {}, prepend() {}, remove() {}, focus() {}, click() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, closest() { return null; }, insertAdjacentHTML() {} },
    { get(t, p) { return (p in t || typeof p === 'symbol') ? t[p] : function () { return mk(''); }; } });
  const document = { readyState: 'complete', getElementById: (id) => els[id] || (els[id] = mk(id)), querySelector: (sel) => (/^#[\w-]+$/.test(sel) ? document.getElementById(sel.slice(1)) : null), querySelectorAll: () => [],
    addEventListener() {}, createElement: () => mk(''), createTextNode: (t) => mk(''), createDocumentFragment: () => mk(''), createElementNS: () => mk(''), body: mk('body'), head: mk('head'), documentElement: mk('html') };
  const store = { 'dta-sroc-v1': JSON.stringify({ data, title: 't', method: 'ml', cc: '', cov: '' }) };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } };
  const win = { document, localStorage, location: { hash: '', href: 'http://localhost/dta-sroc/', search: '' }, history: { state: null, replaceState() {}, pushState() {} },
    addEventListener() {}, removeEventListener() {}, console, setTimeout, clearTimeout, requestAnimationFrame: (f) => f(), navigator: {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }) };
  win.window = win; win.self = win; win.globalThis = win;
  const ctx = vm.createContext(Object.assign(win, { Math, JSON, Number, String, Array, Object, Error, Promise, Date, RegExp, Set, Map, isFinite, isNaN, parseFloat, parseInt, encodeURIComponent, decodeURIComponent, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary') }));
  for (const f of ['hub/shared/csv-upload.js', 'hub/shared/axis-controls.js', 'hub/shared/results-export.js', 'hub/shared/url-state.js', 'hub/shared/reset-undo.js', 'hub/shared/tooltips.js', 'shared/dta-bivariate.js', 'dta-sroc/example-datasets.js', 'shared/build-info.js', 'shared/ma-studies-v1.js', 'shared/autosave.js', 'hub/shared/plot-export.js', 'hub/shared/analysis-lifecycle.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  const m = html.match(/<script>\s*\(function \(\) \{\s*"use strict";\s*const LS_KEY = "dta-sroc-v1";[\s\S]*?<\/script>/);
  assert(m, 'main page script not found');
  // render() runs first; the later optional-module wiring needs real file inputs the stub does not have, so its error is ignored.
  try { vm.runInContext(m[0].replace(/^<script>/, '').replace(/<\/script>$/, ''), ctx, { filename: 'dta-sroc/index.html' }); }
  catch (e) { if (!/csv-upload|csvUpload|addEventListener/.test(String(e && e.stack))) throw e; }
  return { stats: els['stats-wrap'].innerHTML, warn: els['warn-banner'].innerHTML };
}

// logit(Se) rises as logit(FPR) falls (Spearman -1, none of it a cut-off effect) and the mirror image (+1).
// positive pairing: Se and FPR both increase together
const posData = ['A, 40, 1, 60, 199', 'B, 50, 3, 50, 197', 'C, 60, 6, 40, 194', 'D, 70, 10, 30, 190', 'E, 80, 20, 20, 180', 'F, 90, 40, 10, 160'].map((r) => r).join('\n');
const negData = ['A, 90, 1, 10, 199', 'B, 80, 3, 20, 197', 'C, 70, 6, 30, 194', 'D, 60, 10, 40, 190', 'E, 50, 20, 50, 180', 'F, 40, 40, 60, 160'].join('\n');

const pos = runPage(posData), neg = runPage(negData);
const rho = (h) => { const m = h.match(/Spearman ρ \(threshold\)<\/span><span class="v">(-?[0-9.]+)/); return m ? parseFloat(m[1]) : null; };
assert(rho(pos.stats) > 0.9, 'positive fixture should have rho ~ +1, got ' + rho(pos.stats));
assert(rho(neg.stats) < -0.9, 'negative fixture should have rho ~ -1, got ' + rho(neg.stats));
assert(/threshold effect likely/.test(pos.warn), 'rho ~ +1 must raise the threshold-effect note');
assert(/⚠/.test(pos.stats.match(/Spearman[\s\S]*?<\/div>/)[0]), 'rho ~ +1 card must carry the warning mark');
assert(!/threshold effect likely/.test(neg.warn), 'rho ~ -1 is not a threshold effect, but the page said it was: ' + neg.warn);
assert(!/⚠/.test(neg.stats.match(/Spearman[\s\S]*?<\/div>/)[0]), 'rho ~ -1 card must not carry the threshold warning mark');
console.log('threshold-sign: OK (rho +' + rho(pos.stats) + ' flagged, ' + rho(neg.stats) + ' not flagged)');
