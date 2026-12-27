// Two-stage REML/ML fits must not be refused because the doses are written in a very small unit.
// The search in the doses' own units can fail on rounding (a Cholesky error at a nearly singular
// between-study covariance). Changing the unit of the dose must only rescale the coefficients.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/dose-response.js');

// [log RR, SE] at doses 10 and 20 for ten studies; the reference dose is 0
const DATA = [
  [[0.234, 0.153], [0.325, 0.085]], [[0.705, 0.148], [1.543, 0.172]], [[1.177, 0.131], [2.405, 0.148]],
  [[1.127, 0.112], [2.505, 0.088]], [[0.742, 0.094], [1.613, 0.092]], [[0.364, 0.132], [0.748, 0.179]],
  [[0.915, 0.152], [2.113, 0.167]], [[0.391, 0.109], [1.168, 0.166]], [[-0.205, 0.173], [-0.535, 0.088]],
  [[0.166, 0.169], [0.432, 0.114]]];
const studies = (unit) => DATA.map((st, i) => ({ id: 's' + (i + 1), rows: [{ dose: 0, cases: 100, n: 1000, logrr: 0, se: null, type: 'ci' },
  ...st.map(([logrr, se], j) => ({ dose: 10 * (j + 1) / unit, cases: 100, n: 1000, logrr, se, type: 'ci' }))] }));

for (const method of ['reml', 'ml']) {
  test(`spline, two-stage ${method}: doses of 0.00001 and 0.00002 give the curve of doses 10 and 20`, () => {
    const opts = { model: 'rcs', knots: 3, covariance: 'indep', proc: '2stage', method };
    const small = D.fitDR(studies(1e6), opts), exact = D.fitDR(studies(1), { ...opts, polish: true });
    assert.ok(small.ok, small.error);
    assert.ok(exact.ok, exact.error);
    for (const dose of [5, 10, 15, 20]) {
      const a = small.predict([dose / 1e6], 0)[0], b = exact.predict([dose], 0)[0];
      assert.ok(Math.abs(a.logRR - b.logRR) < 1e-6, `log RR at ${dose}: ${a.logRR} and ${b.logRR}`);
      assert.ok(Math.abs(a.se - b.se) < 1e-6, `SE at ${dose}: ${a.se} and ${b.se}`);
    }
  });
}

// Not by chance of rounding: every small unit reaches the maximum, for each curve whose fixed start is lost in rounding.
for (const model of ['quadratic', 'rcs']) for (const method of ['reml', 'ml']) {
  test(`${model}, two-stage ${method}: the maximum is reached for doses divided by 1e5, 1e6 and 1e7`, () => {
    const opts = { model, knots: 3, covariance: 'indep', proc: '2stage', method };
    for (const unit of [1e5, 1e6, 1e7]) {
      const fit = D.fitDR(studies(unit), opts), best = D.fitDR(studies(unit), { ...opts, polish: true });
      assert.ok(fit.ok && best.ok, fit.error || best.error);
      assert.ok(best.logLik - fit.logLik < 1e-6, `unit ${unit}: log-likelihood ${fit.logLik}, maximum ${best.logLik}`);
    }
  });
}
