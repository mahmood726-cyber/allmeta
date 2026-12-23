// HTA Pro Cox regression and accelerated-failure-time engine (coxRegression.js) against an independent R reference
// (hta-cox-r-validation.R -> .json; 38 data sets: 12 to 300 patients, 1 to 3 covariates, untied / lightly tied /
// heavily tied times, and times in units 1000 times larger).
//
// survival::coxph and survreg are compiled and cannot run in webR. The reference is base R: Newton-Raphson on the
// exact score and information of the Breslow and Efron partial likelihoods, and maximum likelihood for the AFT
// models (the survreg parameterisation), refined by Newton steps on numDeriv derivatives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { CoxRegressionEngine } = loadHTA([...CORE, 'engine/coxRegression.js'], ['CoxRegressionEngine'], { AlmTail });
const fx = readFixture('hta-cox-r-validation.json');
const eng = new CoxRegressionEngine();
const dataOf = c => c.time.map((t, i) => { const o = { time: t, event: c.event[i], covariates: {} }; c.covariates.forEach((n, j) => { o.covariates[n] = c.x[j][i]; }); return o; });

for (const ties of ['breslow', 'efron']) {
  test(`Cox model, ${ties} ties: coefficients, SEs, log-likelihood, baseline hazard and concordance equal R`, () => {
    for (const c of fx.cases) {
      const f = eng.coxPH(dataOf(c), c.covariates, { tieMethod: ties }), R = c[ties];
      assert.ok(f.converged, `${c.id} converged`);
      f.coefficients.forEach((q, j) => {
        assert.ok(Math.abs(q.beta - R.beta[j]) <= 1e-9 * R.se[j], `${c.id} beta ${q.name}: page ${q.beta} R ${R.beta[j]}`);
        assert.ok(relDiff(q.se, R.se[j]) <= 1e-9, `${c.id} se ${q.name}: page ${q.se} R ${R.se[j]}`);
        assert.ok(relDiff(q.hr, Math.exp(R.beta[j])) <= 1e-9, `${c.id} HR`);
        assert.ok(relDiff(q.hrLower, Math.exp(R.beta[j] - 1.959963984540054 * R.se[j])) <= 1e-8, `${c.id} HR lower`);
        assert.ok(relDiff(q.hrUpper, Math.exp(R.beta[j] + 1.959963984540054 * R.se[j])) <= 1e-8, `${c.id} HR upper`);
      });
      assert.ok(Math.abs(f.logLik - R.ll) <= 1e-9 * Math.max(1, Math.abs(R.ll)), `${c.id} logLik: page ${f.logLik} R ${R.ll}`);
      assert.ok(Math.abs(f.aic - (-2 * R.ll + 2 * c.covariates.length)) <= 1e-8 * Math.max(1, Math.abs(R.ll)), `${c.id} AIC`);
      assert.ok(Math.abs(f.concordance - R.C) <= 1e-12, `${c.id} concordance: page ${f.concordance} R ${R.C}`);
      // baseline cumulative hazard: the Breslow estimator at the fitted coefficients (for both tie methods)
      assert.equal(f._baselineHazard.length, R.H0.length, `${c.id} baseline event times`);
      f._baselineHazard.forEach((h, i) => {
        assert.equal(h.time, R.H0t[i]);
        assert.ok(relDiff(h.cumHazard, R.H0[i]) <= 1e-9, `${c.id} H0(${h.time}): page ${h.cumHazard} R ${R.H0[i]}`);
      });
      // predicted survival for a new patient: exp(-H0(t) exp(x'b))
      const x = Object.fromEntries(c.covariates.map((n, j) => [n, c.x[j][0]]));
      const xb = c.covariates.reduce((a, n, j) => a + R.beta[j] * c.x[j][0], 0);
      const k = Math.floor(R.H0.length / 2);
      const pr = eng.predictSurvival(f, x, [R.H0t[k]])[0];
      assert.ok(Math.abs(pr.survival - Math.exp(-R.H0[k] * Math.exp(xb))) <= 1e-9, `${c.id} predicted survival`);
    }
  });
}

test('with untied times Breslow and Efron give the same fit; with ties they differ', () => {
  let tied = 0;
  for (const c of fx.cases) {
    const d = dataOf(c), b = eng.coxPH(d, c.covariates, { tieMethod: 'breslow' }), e = eng.coxPH(d, c.covariates, { tieMethod: 'efron' });
    const ev = c.time.filter((t, i) => c.event[i] === 1);
    if (new Set(ev).size === ev.length) assert.ok(Math.abs(b.logLik - e.logLik) <= 1e-9, `${c.id}: no ties, same likelihood`);
    else { tied++; assert.ok(e.logLik > b.logLik, `${c.id}: Efron likelihood is above Breslow with ties`); }
  }
  assert.ok(tied >= 15);
});

for (const dist of ['weibull', 'lognormal', 'loglogistic']) {
  test(`accelerated failure time, ${dist}: estimates, SEs and log-likelihood equal R (survreg parameterisation)`, () => {
    let nCases = 0;
    for (const c of fx.cases) {
      const R = c[dist]; if (!R) continue; nCases++;
      const f = eng.aft(dataOf(c), c.covariates, dist);
      assert.ok(f.converged, `${c.id} converged`);
      assert.ok(Math.abs(f.logLik - R.ll) <= 1e-9 * Math.max(1, Math.abs(R.ll)), `${c.id} logLik: page ${f.logLik} R ${R.ll}`);
      f._params.forEach((q, j) => assert.ok(Math.abs(q - R.par[j]) <= 1e-6 * R.se[j], `${c.id} parameter ${j}: page ${q} R ${R.par[j]}`));
      // R's SEs come from a numerical Hessian (numDeriv), good to about 1e-5
      f.coefficients.forEach((q, j) => assert.ok(relDiff(q.se, R.se[j]) <= 1e-4, `${c.id} se ${q.name}: page ${q.se} R ${R.se[j]}`));
      assert.ok(relDiff(f.sigma, Math.exp(R.par[R.par.length - 1])) <= 1e-6, `${c.id} scale`);
      // the intercept has a z and p like every other coefficient
      const b0 = f.coefficients[0];
      assert.ok(relDiff(b0.zValue, R.par[0] / R.se[0]) <= 1e-4, `${c.id} intercept z: page ${b0.zValue}`);
      // predicted survival for a new patient at the median follow-up time
      const x = Object.fromEntries(c.covariates.map((n, j) => [n, c.x[j][0]]));
      const mu = R.par[0] + c.covariates.reduce((a, n, j) => a + R.par[j + 1] * c.x[j][0], 0);
      const t = [...c.time].sort((a, b) => a - b)[Math.floor(c.time.length / 2)], z = (Math.log(t) - mu) / Math.exp(R.par[R.par.length - 1]);
      const S = dist === 'weibull' ? Math.exp(-Math.exp(z)) : dist === 'lognormal' ? AlmTail.pnormUpper(z) : 1 / (1 + Math.exp(z));
      assert.ok(Math.abs(eng.predictSurvival(f, x, [t])[0].survival - S) <= 1e-7, `${c.id} predicted survival`);
    }
    assert.ok(nCases >= 35);
  });
}
