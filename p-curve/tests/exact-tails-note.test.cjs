'use strict';
// Stouffer rows of the p-curve page follow the p-curve app 4.x code: pp-values bounded to [2.2e-16, 1 - 2.2e-16] and,
// in the t family, a non-central t upper tail taken as 1 - lower (R's pnt, good to about 1e-12). A very small p-value
// sits on that floor. The page keeps the app's value and must say so, giving the value without the floor.
//   node --test p-curve/tests/exact-tails-note.test.cjs
// Reference for "without the floor": round5-precision-2027-01-02/exact.cjs (E_s[PhiBar(x s - ncp)] by Gauss-Legendre,
// upper normal quantile of the ratio, no bound), checked against R's pt(..., ncp) where R is accurate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function makeEl(id) { const L = {}; return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [],
  addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, click() { (L.click || []).forEach(f => f({ type: 'click' })); },
  setAttribute() {}, getAttribute() { return null; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } }; }
const els = {};
const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); }, querySelector() { return null; },
  querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
vm.runInContext('var window = this;', ctx);
document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
const run = (text, family, df) => { const $ = id => document.getElementById(id); $('src').value = text; $('test').value = family; $('df').value = String(df); $('btn-run').click(); return ctx._almLastPcurve(); };

// dat.lehmann2018 (metadat): two-sided p of yi / sqrt(vi), the 26 below .05 (17 below .025); one is 7.96e-23.
const LEHMANN = '7.9571385617074293e-23 1.9935774350908754e-05 0.00063356630184285823 0.0012748812768918704 0.0015259884751487787 0.0018838093729338112 0.0032967957329383974 0.0037057720474785111 0.006781049600461918 0.0090623239837021221 0.015203126295266028 0.015942326443214534 0.017396214892608518 0.021199966640961878 0.02210985225683058 0.024043136319341931 0.024066523997288747 0.025939073517582699 0.031985008548662139 0.033405806132645058 0.039296856844413461 0.041121228828339254 0.041979556453803295 0.043178538789183943 0.049043944666637043 0.049613113737175092';

test('t family: the app value is kept and the value without the numerical floor is shown beside it', () => {
  const r = run(LEHMANN, 't', 100);
  assert.ok(Math.abs(r.flat_half_z - 0.9929115021) < 2e-4, 'app 4.x formula in R gives 0.99291; page ' + r.flat_half_z);
  assert.ok(r.exact_tails, 'exact_tails reported');
  assert.ok(Math.abs(r.exact_tails.flat_half_z - 1.3362) < 5e-4, 'half-curve flatness without the floor 1.3362; page ' + r.exact_tails.flat_half_z);
  assert.ok(Math.abs(r.exact_tails.flat_full_z - 0.4448) < 5e-4, 'full-curve flatness without the floor 0.4448; page ' + r.exact_tails.flat_full_z);
  const body = document.getElementById('tests-body').innerHTML;
  assert.match(body, /data-q="exact_tails_note"/);
  assert.match(body, /Z = 1\.34/); assert.match(body, /Z = 0\.44/);
  assert.match(body, /8\.0e-23/);
});
test('z family: the bound at 1 - 2.2e-16 moves the full-curve flatness Z in the second decimal, the half-curve Z not', () => {
  const r = run(LEHMANN, 'z', 100);
  assert.ok(Math.abs(r.flat_half_z - 1.1737942688) < 1e-8);
  assert.ok(Math.abs(r.exact_tails.flat_half_z - 1.1758) < 5e-4, String(r.exact_tails.flat_half_z));
  assert.ok(Math.abs(r.flat_full_z - 0.2861771611) < 1e-8);
  assert.ok(Math.abs(r.exact_tails.flat_full_z - 0.2958) < 5e-4, String(r.exact_tails.flat_full_z));
  const body = document.getElementById('tests-body').innerHTML;
  assert.match(body, /Flatness \(full\) Z = 0\.30/);
  assert.doesNotMatch(body, /Flatness \(half\) Z =/);
});
test('ordinary p-values: same values, no note', () => {
  const r = run('0.001 0.004 0.012 0.02 0.031 0.044', 't', 30);
  for (const q of ['skew_full_z', 'skew_half_z', 'flat_full_z', 'flat_half_z']) assert.ok(Math.abs(r.exact_tails[q] - r[q]) < 1e-9, q);
  assert.doesNotMatch(document.getElementById('tests-body').innerHTML, /exact_tails_note/);
});
test('right-skew rows: a p-value below 1.1e-17 is bounded by the app; the unbounded Z is shown', () => {
  const r = run('1e-40 0.001 0.02 0.03 0.04', 'z', 100);
  assert.ok(r.exact_tails.skew_full_z < r.skew_full_z - 0.5, r.exact_tails.skew_full_z + ' v ' + r.skew_full_z);
  assert.match(document.getElementById('tests-body').innerHTML, /data-q="exact_tails_note"/);
});
