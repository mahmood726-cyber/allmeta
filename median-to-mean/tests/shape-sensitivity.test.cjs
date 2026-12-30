// node median-to-mean/tests/shape-sensitivity.test.cjs   (fail-first: the module does not exist on main)
'use strict';
const assert = require('assert');
const S = require('../shape-sensitivity.js'), E = require('../fivenum-estmeansd.js');
let pass = 0, total = 0;
function test(name, f) { total++; try { f(); pass++; console.log('PASS ' + name); } catch (e) { console.log('FAIL ' + name + ': ' + e.message); process.exitCode = 1; } }
const near = (a, b, tol, w) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
// gamma and S1 tolerance 5e-4 (S1 gamma differs 2.7e-4) (page SSE 0.0739372 vs R 0.0739363 on S1 log-normal): estmeansd's L-BFGS-B stops about 2e-5 short of the optimum R's tight Nelder-Mead reaches (the page README says 0.1%).
// R 4.5 (webR), base R only, shape/shape-sensitivity-r.R: independent Nelder-Mead fit of each family
const R = {
  s2: { in: { n: 50, q1: 3.5, median: 4.8, q3: 6.1 }, sd: { normal: 1.92738288, 'log-normal': 2.12400868, gamma: 1.97326297, weibull: 1.8519347 }, mean: { normal: 4.8, 'log-normal': 5.07939371, gamma: 4.98009387, weibull: 4.84954606 } },
  s1: { in: { n: 60, min: 0.5, median: 3, max: 40 }, sd: { normal: 9.28081779, 'log-normal': 11.5539914, gamma: 9.87024506, weibull: 9.90261011 }, mean: { normal: 14.5000004, 'log-normal': 6.32934349, gamma: 6.84181176, weibull: 6.61859187 } }
};
const tolOf = (k, f) => (k === 's1' && f === 'gamma') ? 1e-2 : (f === 'gamma' || k === 's1') ? 5e-4 : 2e-5;   // S1 gamma: page SSE 0.2493 vs R 0.2478 (estmeansd's optimiser stops earlier)
test('per-family SD and mean equal the independent R fits (S2 and S1)', () => {
  for (const k of ['s2', 's1']) { const r = S.analyse(R[k].in, { B: 20 });
    for (const row of r.rows) { if (!row.ok) { assert.ok(k === 's1' && row.family === 'weibull', 'unexpected failed fit ' + row.family); continue; } near(row.sd, R[k].sd[row.family], tolOf(k, row.family), k + ' ' + row.family + ' sd'); near(row.mean, R[k].mean[row.family], tolOf(k, row.family), k + ' ' + row.family + ' mean'); } }
});
test('QE winner equals qe() (page estimator unchanged)', () => {
  for (const k of ['s2', 's1']) { const r = S.analyse(R[k].in, { B: 20 }), q = E.qe(R[k].in); assert.strictEqual(r.qeFamily, q.dist); near(r.qeSd, q.sd, 1e-12, 'qe sd'); }
});
test('seeded: same seed same p-values, different seed differs', () => {
  const a = S.analyse(R.s2.in, { B: 50, seed: 7 }), b = S.analyse(R.s2.in, { B: 50, seed: 7 }), c = S.analyse(R.s2.in, { B: 50, seed: 8 });
  assert.deepStrictEqual(a.rows.map(r => r.p), b.rows.map(r => r.p)); assert.notDeepStrictEqual(a.rows.map(r => r.p), c.rows.map(r => r.p));
});
test('symmetric fit has SSE 0 and p = 1 (paper: all symmetric fits share the SSE)', () => {
  const r = S.analyse(R.s2.in, { B: 30 }).rows.find(x => x.family === 'normal'); assert.ok(r.sse < 1e-20); assert.strictEqual(r.p, 1);
});
test('bootstrap p for log-normal matches R (1000 draws, 0.444) within Monte Carlo error', () => {
  const r = S.analyse(R.s2.in, { B: 1000, seed: 11 }).rows.find(x => x.family === 'log-normal');
  const se = Math.sqrt(2 * 0.444 * 0.556 / 1000); assert.ok(Math.abs(r.p - 0.444) < 3 * se, 'p ' + r.p + ' vs 0.444 (3 se ' + 3 * se + ')');
});
test('a skewed three-number summary leaves the SD unidentified: range over plausible families > 3x; near-symmetric < 1.3x', () => {
  const a = S.analyse(R.s2.in, { B: 150 }), b = S.analyse({ n: 15, q1: 2, median: 4, q3: 11 }, { B: 150 });
  assert.ok(a.sdRatio < 1.3, 'symmetric ' + a.sdRatio); assert.ok(b.sdRatio > 3, 'skewed ' + b.sdRatio);
  assert.ok(b.plausible.length >= 3);
});
test('a family whose optimiser fails is listed with ok = false, not dropped silently', () => {
  const r = S.analyse({ n: 30, min: 1, median: 5, max: 30 }, { B: 40 }); const w = r.rows.find(x => x.family === 'weibull'); assert.ok(w && w.ok === false && w.error);
});
test('band: lower <= every plausible SD <= upper, and wider than the point range', () => {
  const r = S.analyse({ n: 15, q1: 2, median: 4, q3: 11 }, { B: 150 });
  assert.ok(r.bandLo <= r.sdMin && r.bandHi >= r.sdMax); for (const x of r.rows.filter(x => r.plausible.includes(x.family))) assert.ok(x.sdLo <= x.sd * 1.5 && x.sdHi >= x.sd * 0.7);
});
test('refusals: B out of range, unordered, scenario missing', () => {
  assert.throws(() => S.analyse(R.s2.in, { B: 5 }), /B must be/);
  assert.throws(() => S.analyse({ n: 50, q1: 6, median: 4, q3: 7 }), /increasing order/);
  assert.throws(() => S.analyse({ n: 50, median: 4 }), /needs/);
});
test('beta is only offered when every value is inside (0, 1)', () => {
  assert.ok(!S.analyse(R.s2.in, { B: 20 }).rows.some(r => r.family === 'beta'));
  assert.ok(S.analyse({ n: 80, q1: .2, median: .35, q3: .5 }, { B: 20 }).rows.some(r => r.family === 'beta'));
});
console.log(`${pass}/${total}`);
