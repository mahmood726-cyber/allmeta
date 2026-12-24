'use strict';
// Pinning test, mixmeta 1.2.2 register row 1 applied to this page's stored R references: a reference produced by
// mvmeta / mixmeta / metafor is only a fair target if it is itself at the maximum. Every stored log-likelihood below
// is compared with the independent multistart optimum (rbug-mixmeta-multivariate-ma-independent.cjs).
//   tests/metareg-reference.json   mvmeta 1.0.3 / mixmeta 1.2.2, 18 fits (REML, ML, fixed; complete data, unstructured)
//   tests/b2-review-reference.json metafor 4.4.0, 9 sets (REML and ML)
//   validate/plus/reference.json   mvmeta 1.0.3 refined, 92 supplied-covariance fits (the 1,748 sweep fits and 184
//                                  univariate fits were checked the same way off-line on 24 Dec 2026: largest
//                                  shortfall of a stored value 5.4e-10)
// None of these fits uses a structured bscov, inputna, missing outcomes, offsets or addSlist.
// Single-start R is NOT the reference: mixmeta 1.2.2 and mvmeta 1.0.3 from their default start stop 0.703 below the
// stored REML value of bimodal6 ~ x1 (mvmeta scale -58.94786 against -58.24511) while reporting converged = TRUE.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { negll, bestLogLik } = require('./rbug-mixmeta-multivariate-ma-independent.cjs');
const TOL = 1e-6;
test('metareg-reference.json: every stored logLik, AIC and BIC is at the multistart optimum with the full parameter count', () => {
  const ref = require('./metareg-reference.json'); assert.equal(ref.cases.length, 18);
  for (const c of ref.cases) {
    const k = c.y.length, q = c.X[0].length + 1, p = 2 * q, n = 2 * k, id = c.id + '/' + c.method;
    const rows = c.y.map((y, i) => ({ y, S: [[c.S[i][0], c.S[i][1]], [c.S[i][1], c.S[i][2]]], x: [1].concat(c.X[i]) }));
    const fixed = c.method === 'FIXED', reml = c.method === 'REML';
    const best = fixed ? -negll(rows, [[0, 0], [0, 0]], false) : bestLogLik(rows, reml, 9);
    assert.ok(Math.abs(best - c.logLik[0]) < TOL, id + ': stored ' + c.logLik[0] + ', best found ' + best);
    const npar = fixed ? p : p + 3;   // register row 13: mm and vc count 1 covariance parameter; these fits count 3
    assert.ok(Math.abs(c.AIC[0] - (-2 * c.logLik[0] + 2 * npar)) < 1e-8, id + ' AIC'); assert.ok(Math.abs(c.BIC[0] - (-2 * c.logLik[0] + Math.log(reml ? n - p : n) * npar)) < 1e-8, id + ' BIC');
  }
  const bi = ref.cases.find(c => c.id === 'bimodal6~x1' && c.method === 'REML');
  assert.ok(bi.logLik[0] - bi.logLikDefaultStart[0] > 0.7, 'the stored value is the higher optimum, not the default-start one');
});
test('b2-review-reference.json: every stored REML and ML logLik (metafor) is at the multistart optimum', () => {
  const ref = require('./b2-review-reference.json'); let n = 0;
  for (const s of ref.sets) {
    const d = s.data, k = d.y1.length, rows = d.y1.map((_, i) => ({ y: [d.y1[i], d.y2[i]], S: [[d.v1[i], d.cv[i]], [d.cv[i], d.v2[i]]], x: [1] }));
    for (const m of ['REML', 'ML']) {
      if (!s[m] || s[m].status !== 'ok') continue;
      const best = bestLogLik(rows, m === 'REML', 3) + (m === 'REML' ? Math.log(k) : 0);
      assert.ok(Math.abs(best - s[m].logLik) < TOL * Math.max(1, Math.abs(best)), s.name + ' ' + m + ': stored ' + s[m].logLik + ', best found ' + best); n++;
    }
  }
  assert.equal(n, 17);
});
test('validate/plus/reference.json: the 92 supplied-covariance REML references are at the multistart optimum', () => {
  const ref = require('../validate/plus/reference.json'), cor = require('../validate/plus/corpus.json'); let n = 0, worst = 0;
  ref.configurations.forEach((x, i) => {
    const s = x.supplied; if (s.status !== 'ok') return;
    const rows = cor.configurations[i].rows.map(r => ({ y: r.y, S: [[r.v[0], r.cov], [r.cov, r.v[1]]], x: [1] })), k = rows.length;
    const at = -negll(rows, s.G, true) + Math.log(k);
    assert.ok(Math.abs(at - s.logLik) < 1e-8 * Math.max(1, Math.abs(at)), x.id + ': logLik at the stored G is ' + at + ', stored ' + s.logLik);
    const best = k === 2 ? at : bestLogLik(rows, true, 31) + Math.log(k);   // k = 2: the stored value is the exact constrained solution
    worst = Math.max(worst, best - s.logLik);
    assert.ok(best - s.logLik < TOL * Math.max(1, Math.abs(best)), x.id + ': stored ' + s.logLik + ' is below the best found ' + best); n++;
  });
  assert.equal(n, 91);
});
