'use strict';
// Pinning test, mixmeta 1.2.2 register row 1 (fault class A): an iterative covariance fit that stops at a false
// optimum and still reports convergence (mixmeta, fibrinogen, bscov = "id", ML: tau2 7.9e-9, logLik -87.851,
// converged TRUE; maximum tau2 0.01123, logLik -78.881).
// The page offers one between-study structure (unstructured 2 x 2) for REML, ML and the meta-regression, and a
// univariate REML fit per outcome. Each reported log-likelihood is compared here with an independent multistart
// maximiser of the exact likelihood (own Cholesky parameterisation, own Nelder-Mead with restarts, 16 random starts
// over six orders of magnitude plus G = 0) in rbug-mixmeta-multivariate-ma-independent.cjs; it shares no code with the page.
// Data: the six outcome pairs of mixmeta::fibrinogen as stored in validate/plus/corpus.json, and 12 seeded simulated
// sets (k 5 to 40, tau near 0, between-study correlation near +/-1, rows with a missing outcome).
// Weak claim only: on these inputs the page does not stop more than 1e-6 below the best log-likelihood found.
const { test } = require('node:test'), assert = require('node:assert/strict');
const engine = require('../../shared/multivariate-ma.js');
require('../../shared/stats-qt.js');
const est = require('../estimators.js'), mr = require('../metareg.js');
const corpus = require('../validate/plus/corpus.json');

const { negll, rng, bestLogLik, bestUni } = require('./rbug-mixmeta-multivariate-ma-independent.cjs'); // independent of the page's code

// ---- data ----
function normal(R) { return Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R()); }
function simulate(seed, k, tau, rho, miss) {
  const R = rng(seed), out = [];
  for (let i = 0; i < k; i++) {
    const sd = [0.2 * Math.exp(0.6 * normal(R)), 0.2 * Math.exp(0.6 * normal(R))], rw = 0.2 + 0.5 * R(), c = rw * sd[0] * sd[1];
    const u1 = normal(R), u2 = rho * u1 + Math.sqrt(Math.max(0, 1 - rho * rho)) * normal(R), e1 = normal(R), e2 = rw * e1 + Math.sqrt(1 - rw * rw) * normal(R);
    const row = { y: [0.3 + tau[0] * u1 + sd[0] * e1, 0.6 + tau[1] * u2 + sd[1] * e2], v: [sd[0] * sd[0], sd[1] * sd[1]], cov: c, xm: normal(R) };
    if (R() < miss) row.y[R() < 0.5 ? 0 : 1] = NaN; // a missing outcome: the page omits such a row
    out.push(row);
  }
  return out;
}
const sets = [];
corpus.configurations.filter(c => /^mixmeta::fibrinogen::/.test(c.id)).forEach(c => sets.push({ id: c.id, rows: c.rows.map((r, i) => ({ y: r.y, v: r.v, cov: r.cov, xm: Math.sin(1.7 * i) })) }));
[[5, 0.02, 0, 0], [8, 0.3, 0.97, 0], [12, 0.3, -0.97, 0.15], [20, 0.25, 0.5, 0.2], [40, 0.001, 0.3, 0], [30, 0.4, 0.9, 0.1],
 [6, 0.5, -0.99, 0], [10, 0.001, 0, 0.2], [15, 0.2, 0.99, 0], [25, 0.05, -0.5, 0.1], [7, 1, 0.8, 0], [35, 0.3, -0.9, 0.2]].forEach((s, i) =>
  sets.push({ id: 'sim' + (i + 1) + ' k=' + s[0] + ' tau=' + s[1] + ' rho=' + s[2] + ' miss=' + s[3], rows: simulate(500 + i, s[0], [s[1], 1.3 * s[1]], s[2], s[3]) }));
assert.equal(sets.length, 18);

const TOL = 1e-6;
for (const set of sets) {
  test('class A: reported logLik is not below the independent multistart optimum: ' + set.id, () => {
    const rows = set.rows.filter(r => r.y.every(Number.isFinite)), k = rows.length;   // the page's complete-row rule
    const ind = rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]], x: [1] }));
    const f = engine.fit(ind.map(r => ({ y: r.y, S: r.S })));
    const bestR = bestLogLik(ind, true, 11) + Math.log(k);                             // + 1/2 log|X'X| (mixmeta / metafor scale)
    assert.ok(f.logLik >= bestR - TOL, 'REML ' + f.logLik + ' < ' + bestR + ' (' + f.optimizer.boundary + ', ' + f.diagnostic.verdict + ')');
    assert.notEqual(f.diagnostic.verdict, 'no valid fit');
    const ml = est.compute(rows, f, 95).estimators.ML, bestM = bestLogLik(ind, false, 12);
    assert.equal(ml.status, 'ok'); assert.ok(ml.logLik >= bestM - TOL, 'ML ' + ml.logLik + ' < ' + bestM + ' (' + ml.boundary + ')');
    [0, 1].forEach(j => { const u = engine.fitUnivariate(rows.map(r => r.y[j]), rows.map(r => r.v[j])), b = bestUni(rows.map(r => r.y[j]), rows.map(r => r.v[j])); assert.ok(u.logLik >= b - TOL, 'univariate ' + j + ': ' + u.logLik + ' < ' + b); });
    if (k >= 6) for (const method of ['REML', 'ML']) {
      const r = mr.fit({ y: rows.map(x => x.y), S: rows.map(x => [x.v[0], x.cov, x.v[1]]), X: rows.map(x => [x.xm]), names: ['x'] }, { method });
      assert.equal(r.status, 'ok', r.reason);
      const b = bestLogLik(ind.map((x, i) => ({ y: x.y, S: x.S, x: [1, rows[i].xm] })), method === 'REML', 13);
      assert.ok(r.logLik >= b - TOL, 'meta-regression ' + method + ' ' + r.logLik + ' < ' + b + ' (converged ' + r.converged + ')');
    }
  });
}
test('class A: the independent likelihood reproduces the stored R reference (mvmeta refined, metafor scale) on the fibrinogen pairs', () => {
  const ref = require('../validate/plus/reference.json');
  corpus.configurations.forEach((c, i) => {
    if (!/^mixmeta::fibrinogen::/.test(c.id)) return;
    const s = ref.configurations[i].supplied, rows = c.rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]], x: [1] }));
    assert.ok(Math.abs(-negll(rows, s.G, true) + Math.log(rows.length) - s.logLik) < 1e-8, c.id + ' objective at the reference G');
    assert.ok(Math.abs(bestLogLik(rows, true, 21) + Math.log(rows.length) - s.logLik) < 1e-6, c.id + ' pinned logLik is the multistart optimum');
  });
});
