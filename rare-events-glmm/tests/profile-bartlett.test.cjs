'use strict';
// Profile-likelihood intervals with the simplified Bartlett correction for CM.EL (rare-events-glmm/profile-bartlett.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../profile-bartlett.js');
const G = require('../../shared/rare-events-glmm.js');
const REF = require('./fixtures/profile-bartlett-r.json');   // limits printed by the page's downloadable base-R script
const near = (a, b, tol, what) => assert.ok(a === b || Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const num = x => x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x;
const rows = d => d.ai.map((a, i) => ({ label: 'S' + (i + 1), events_T: a, n_T: d.n1[i], events_C: d.ci[i], n_C: d.n2[i] }));

// Reference integral: fixed fine trapezoid over +-10 SD, no adaptation, exact conditional probabilities at every node.
const brute = (T, b, t) => {
  const n = 4000, h = 20 / n, v = []; let m = -Infinity, s = 0;
  for (let i = 0; i <= n; i++) { const z = -10 + i * h, x = P.exact(T, b + t * z).l - z * z / 2; v.push(x); if (x > m) m = x; }
  for (const x of v) s += Math.exp(x - m);
  return -(m + Math.log(s * h / Math.sqrt(2 * Math.PI)));
};
test('the integrated likelihood equals a brute-force integral, also far from the estimate with a large tau', () => {
  // At (-6, 5.5) and (-10, 10) adaptive Gauss-Hermite quadrature with 128 nodes was wrong by 18 to 740 log units.
  for (const d of [REF.sets.k3, REF.sets.het]) for (const T of P.setup(rows(d)).Ts) for (const [b, t] of [[-0.4, 0.03], [0, 1], [-6, 5.5], [-10, 10]])
    near(P.nll([T], b, t), brute(T, b, t), 1e-6, `nll(${b}, ${t})`);
});
test('near the fit the likelihood equals the page engine\'s CM.EL objective', () => {
  for (const n of ['page', 'k3', 'het']) {
    const d = REF.sets[n], S = P.setup(rows(d)), m = P.maximum(S);
    for (const t of [0, 0.1, 0.5]) near(P.nll(S.Ts, m.theta, t), G.objective('CM.EL', rows(d), [m.theta, t ? Math.log(t * t) : null]), 1e-6, `${n} nll(${t})`);
  }
});
test('limits agree with the separate base-R implementation', () => {
  for (const [name, d] of Object.entries(REF.sets)) {
    const r = P.analyse(rows(d), 95);
    for (const kind of ['none', 'published', 'corrected']) {
      near(r.intervals[kind].lo, num(d.r[kind][0]), 2e-4, `${name} ${kind} lower`);
      near(r.intervals[kind].hi, num(d.r[kind][1]), 2e-4, `${name} ${kind} upper`);
    }
  }
});
test('factors: equal weights give 1 + 2/k (published) and 1 + 3/(2k) (Michael 2026)', () => {
  const same = rows({ ai: [9, 9, 9, 9, 9], n1: Array(5).fill(100), ci: [11, 11, 11, 11, 11], n2: Array(5).fill(100) }), S = P.setup(same), c = P.correction(S.Ts, 0.2, 0.7);
  near(P.divisor(c, 'published'), 1 + 2 / 5, 1e-12, 'published'); near(P.divisor(c, 'corrected'), 1 + 3 / 10, 1e-12, 'corrected');
  assert.equal(P.divisor(c, 'none'), 1); assert.throws(() => P.divisor(c, 'x'), /Unknown/);
});
test('intervals nest, and swapping the arms mirrors them', () => {
  const d = REF.sets.het, r = P.analyse(rows(d), 95).intervals, m = P.analyse(rows({ ai: d.ci, n1: d.n2, ci: d.ai, n2: d.n1 }), 95).intervals;
  assert.ok(r.published.lo < r.corrected.lo && r.corrected.lo < r.none.lo && r.none.hi < r.corrected.hi && r.corrected.hi < r.published.hi);
  for (const k of Object.keys(r)) { near(r[k].lo, -m[k].hi, 1e-5, k); near(r[k].hi, -m[k].lo, 1e-5, k); }
});
test('complete separation, which rma.glmm cannot fit, gives a one-sided interval', () => {
  const r = P.analyse(rows(REF.sets.sep), 95);
  assert.equal(r.theta, -Infinity); assert.equal(r.intervals.published.lo, -Infinity);
  assert.ok(r.intervals.published.hi < 0 && r.intervals.none.hi < r.intervals.published.hi);
  assert.equal(G.fitModel('CM.EL', rows(REF.sets.sep)).ok, false);
});
test('p-value and interval agree about OR = 1', () => {
  for (const d of Object.values(REF.sets)) for (const x of Object.values(P.analyse(rows(d), 95).intervals)) assert.equal(x.p0 < 0.05, x.lo > 0 || x.hi < 0);
});
test('bad input fails closed', () => {
  assert.throws(() => P.parse('A, 1, 10, 2'), /Line 1/);
  assert.throws(() => P.parse('A, 1.5, 10, 2, 10'), /Line 1/);
  assert.throws(() => P.parse('A, 11, 10, 2, 10'), /Line 1/);
  const ok = rows(REF.sets.k3);
  for (const l of [0.95, 100, NaN, 'x']) assert.throws(() => P.analyse(ok, l), /Confidence level/);
  assert.throws(() => P.analyse(ok.slice(0, 1), 95), /at least 2 studies/);
  assert.throws(() => P.analyse([{ label: 'a', events_T: 0, n_T: 9, events_C: 0, n_C: 9 }, ok[0]], 95), /at least 2 studies/);
});
