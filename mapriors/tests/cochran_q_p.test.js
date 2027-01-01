// node mapriors/tests/cochran_q_p.test.js [page]
// Requirement: the Cochran Q p-value shown in the prior-data conflict banner (runAutoConflictDetection) is R's
// pchisq(Q, k - 1, lower.tail = FALSE). Defect (index.html chi2CDF): a Wilson-Hilferty normal approximation, so the
// banner said p = 0.079 for Q = 3 on 1 df (R 0.0833), and Q = 2.65 on 1 df (R 0.1036) was shown below 0.10.
// Reference values: R 4.6.0 (2026-04-24 ucrt), sprintf("%.17g", pchisq(x, df, lower.tail = FALSE)).
// Node only: the page's inline scripts run in a vm with a minimal DOM (same loader as csv_import.test.js).
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load() {
  const els = new Map();
  const el = id => { if (!els.has(id)) {
    const o = { value: '', textContent: '', innerHTML: '', className: '', style: { display: 'none' }, disabled: false, dispatchEvent() { return true; } };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {},
    Event: function (type) { this.type = type; } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { el, run: s => vm.runInContext(s, sandbox) };
}
const app = load();
// Upper tail as the page computes it for the banner (before the fix the page had only chi2CDF, so use 1 - chi2CDF).
const upper = (x, df) => app.run('typeof chi2Upper === "function" ? chi2Upper(' + x + ',' + df + ') : 1 - chi2CDF(' + x + ',' + df + ')');
// The banner for k studies that all sit on the MAP mean (no single-study conflict), with Cochran Q = Q.
function banner(Q, k) {
  app.run('studies = ' + JSON.stringify(Array.from({ length: k }, (_, i) => ({ trial: 'S' + i }))) + ';'
    + 'mapResult = { type: "binary", Q: ' + Q + ', k: ' + k + ', yi: ' + JSON.stringify(Array(k).fill(0)) + ', vi: ' + JSON.stringify(Array(k).fill(0.1))
    + ', map_mu: 0, map_se: 0.5 }; runAutoConflictDetection();');
  const b = app.el('pdcAutoBanner');
  return { cls: b.className, html: b.innerHTML };
}
let passed = 0, total = 0;
function test(name, f) { total++; try { f(); passed++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); } }

const R = [ // [x, df, pchisq(x, df, lower.tail = FALSE)]
  [3, 1, 0.083264516663550558], [1.5, 10, 0.99893532222721426], [0.5, 1, 0.47950012218695348], [10, 1, 0.0015654022580025519],
  [3.84, 1, 0.050043521248705224], [7, 7, 0.42887985755305469], [14.07, 7, 0.049950250317479482], [2, 2, 0.36787944117144233],
  [20, 10, 0.029252688076961079], [40, 20, 0.0049954123083075872], [0.01, 3, 0.99973483494134441], [60, 30, 0.00092068239614866631],
  [100, 99, 0.45295851132093135], [25, 4, 5.0309817823062081e-05]];
test('Q1 upper tail equals R pchisq(lower.tail = FALSE) to relative 1e-10 on 14 (x, df) pairs', () => {
  const bad = R.map(([x, df, p]) => ({ x, df, p, got: upper(x, df) })).filter(c => !(Math.abs(c.got - c.p) <= 1e-10 * c.p));
  assert.strictEqual(bad.length, 0, bad.map(c => `x=${c.x} df=${c.df}: page ${c.got} R ${c.p} rel ${((c.got - c.p) / c.p).toExponential(2)}`).join('; '));
});
test('Q2 edge cases: x <= 0 gives p = 1, chi2CDF(x, df) = 1 - p, no NaN for x up to 1e4', () => {
  assert.strictEqual(upper(0, 3), 1); assert.strictEqual(upper(-1, 3), 1);
  assert.ok(Math.abs(app.run('chi2CDF(3, 1)') - (1 - 0.083264516663550558)) < 1e-12, 'chi2CDF(3, 1)');
  for (const df of [1, 2, 7, 50]) for (const x of [1e-8, 0.3, 50, 1e3, 1e4]) assert.ok(Number.isFinite(upper(x, df)), `x=${x} df=${df}`);
});
test('Q3 banner: Q = 3 on 1 df (k = 2) reads "Cochran Q p=0.083" (R 0.0833; Wilson-Hilferty gave 0.079)', () => {
  const b = banner(3, 2);
  assert.ok(b.html.includes('Cochran Q p=0.083'), b.html);
});
test('Q4 banner: Q = 2.65 on 1 df is green, p=0.104 (R 0.1036; Wilson-Hilferty 0.0993 put it below 0.10)', () => {
  const b = banner(2.65, 2);
  assert.ok(/\bgreen\b/.test(b.cls) && b.html.includes('p=0.104'), b.cls + ' | ' + b.html);
});
test('Q5 banner: Q = 6.6 on 1 df is yellow, p=0.010 (R 0.0102; Wilson-Hilferty 0.0099 put it below 0.01)', () => {
  const b = banner(6.6, 2);
  assert.ok(/\byellow\b/.test(b.cls) && b.html.includes('p=0.010'), b.cls + ' | ' + b.html);
});
test('Q6 control: one study cannot establish consistency or support borrowing', () => {
  const b = banner(0, 1);
  assert.ok(b.html.includes('Only one historical study.') && b.html.includes('cannot support borrowing'), b.html);
  assert.ok(!/NaN|Cochran Q p=/.test(b.html), b.html);
});
console.log(passed + '/' + total + ' passed');
process.exitCode = passed === total ? 0 : 1;
