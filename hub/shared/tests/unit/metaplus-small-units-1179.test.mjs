// Synthetic unit-conversion counterexample from review #1179; no research data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const y = [0, .02, -.02, .05, -.05, 2, 2.02, 1.98, 2.05, 1.95];
const se = Array(10).fill(.03);
const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} vs ${b}`);

// Independent normal-density evaluation of the fitted mixture, including its Jacobian.
function mixtureLL(y, se, par) {
  const [mu, t1, t2, logit] = par, pi = 1 / (1 + Math.exp(-logit));
  const density = (r, v) => Math.exp(-r * r / (2 * v)) / Math.sqrt(2 * Math.PI * v);
  return y.reduce((sum, v, i) => sum + Math.log(
    (1 - pi) * density(v - mu, t1 + se[i] ** 2) + pi * density(v - mu, t2 + se[i] ** 2)), 0);
}

test('mixture fit retains the better likelihood and variances across outcome units', () => {
  const base = M.fit(y, se, { random: 'mixture' });
  for (const scale of [1e-9, 1e-5, 1e5]) {
    const yy = y.map(v => v * scale), ss = se.map(v => v * scale);
    const par = [base.coef[0] * scale, base.tau2 * scale ** 2, base.tau2out * scale ** 2, base.par[3]];
    const expected = mixtureLL(yy, ss, par);
    close(expected, base.ll - y.length * Math.log(scale), 'density Jacobian');
    for (const fast of [false, true]) {
      const m = M.fit(yy, ss, { random: 'mixture', fast });
      close(m.ll, expected, `log likelihood at scale ${scale}, fast=${fast}`);
      close(m.tau2 / scale ** 2, base.tau2, 'narrow variance');
      close(m.tau2out / scale ** 2, base.tau2out, 'wide variance');
      close(m.pOutlier, base.pOutlier, 'mixing probability');
      close(m.AIC, base.AIC + 2 * y.length * Math.log(scale), 'AIC');
      close(m.BIC, base.BIC + 2 * y.length * Math.log(scale), 'BIC');
      close(M.loglik('mixture', m.d, m.par), m.ll, 'returned parameters and data use original units');
      assert.deepEqual(m.d.y, yy);
      assert.deepEqual(m.d.se, ss);
    }
  }
});

test('small-unit analysis retains both confidence regions and outlier probabilities', () => {
  const base = M.analyse(y, se, { random: 'mixture' });
  for (const scale of [1e-9, 1e-5]) {
    const a = M.analyse(y.map(v => v * scale), se.map(v => v * scale), { random: 'mixture' });
    const m = a.model, row = a.rows[0];
    assert.equal(row.intervals.length, 2, `confidence regions at scale ${scale}`);
    close(row.p, base.rows[0].p, 'mean-test p');
    row.intervals.forEach((r, i) => {
      for (const key of ['lb', 'ub']) {
        close(r[key] / scale, base.rows[0].intervals[i][key], 'profile endpoint');
        close(2 * (m.ll - M.profileLL(m, 0, r[key]).ll), M._chisq1Quantile(.95), 'endpoint deviance');
      }
    });
    assert.ok(!row.intervals.some(r => r.lb <= scale && scale <= r.ub), 'valley excluded');
    assert.ok(a.outlierProb !== null, 'components are distinct');
    // Either of the two equally supported, reflected modes may be selected.
    const sameMode = (row.est / scale < 1) === (base.rows[0].est < 1);
    const reflected = [5, 7, 6, 9, 8, 0, 2, 1, 4, 3];
    a.outlierProb.forEach((p, i) => close(p, base.outlierProb[sameMode ? i : reflected[i]], 'posterior outlier probability'));
    close(M.outlierTester(m, 1).observed, M.outlierTester(base.model, 1).observed, 'LR against normal');
  }
});

test('small-unit moderator profiles restore coefficients and warm-start parameters', () => {
  const yy = [.1, .3, .5, -.2, .45, 2.5, .25, .35], ss = [.2, .15, .25, .3, .2, .2, .18, .22];
  const X = [[-1, 0, 1, -1, 0, 1, -1, 1]], scale = 1e-5;
  const base = M.fit(yy, ss, { random: 'mixture', X });
  const m = M.fit(yy.map(v => v * scale), ss.map(v => v * scale), { random: 'mixture', X });
  base.coef.forEach((v, j) => close(m.coef[j] / scale, v, 'coefficient'));
  for (const j of [0, 1]) {
    const ci = M.profileCI(base, j, .90), scaled = M.profileCI(m, j, .90);
    for (const key of ['lb', 'ub']) close(scaled[key] / scale, ci[key], 'moderator profile bound');
    const value = base.coef[j] + .1;
    const p = M.profileLL(base, j, value, base.par), q = M.profileLL(m, j, value * scale, m.par);
    close(q.ll, p.ll - yy.length * Math.log(scale), 'constrained likelihood');
    close(q.par[j] / scale, value, 'fixed coefficient');
  }
});

test('small-unit bootstrap preserves observed and simulated LR statistics', () => {
  const yy = [.10, .30, .50, -.20, .45, .74, .25, .35], ss = [.20, .15, .25, .30, .20, .20, .18, .22];
  const runs = [1, 1e-5].map(scale => M.testOutliers(
    M.fit(yy.map(v => v * scale), ss.map(v => v * scale), { random: 'mixture' }), 99, 1));
  close(runs[0].observed, runs[1].observed, 'observed LR');
  runs[0].sims.forEach((v, i) => close(v, runs[1].sims[i], `simulation ${i}`));
  assert.equal(runs[0].p, runs[1].p);
});
