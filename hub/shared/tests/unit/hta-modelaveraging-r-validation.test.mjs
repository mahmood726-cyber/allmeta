// HTA Pro modelAveraging.js against an independent R reference (hta-modelaveraging-r-validation.R -> .json):
// information-criterion weights, model-averaged predictions, censored maximum-likelihood fits of six
// survival distributions on 8 data sets, and the weighted survival curve. The reference is base R
// (optim/optimize on the censored log-likelihoods from 8 starts); flexsurv cannot run in webR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { ModelAveragingEngine } = loadHTA([...CORE, 'engine/modelAveraging.js'], ['ModelAveragingEngine'], { AlmTail });
const fx = readFixture('hta-modelaveraging-r-validation.json');
const e = new ModelAveragingEngine();
const PN = { exponential: ['lambda'], weibull: ['shape', 'scale'], lognormal: ['mu', 'sigma'], loglogistic: ['alpha', 'beta'], gamma: ['shape', 'rate'], gompertz: ['b', 'eta'] };
const Z = 1.959963984540054;

test('AIC, BIC and DIC weights equal R', () => {
  fx.ic.forEach((c, i) => { for (const f of ['aic', 'bic', 'dic']) {
    const r = e[f + 'Weights'](c.ic.map((v, j) => ({ name: 'm' + j, [f]: v })));
    r.forEach((x, j) => assert.ok(Math.abs(x.weight - c.w[j]) <= 1e-14, `set ${i} ${f} weight ${j}`));
  } });
});

test('model-averaged prediction, its uncertainty and interval equal R', () => {
  fx.average.forEach((c, i) => {
    const r = e.modelAverage(c.pred.map((p, k) => ({ predictions: p, variance: c.var[k], weight: c.w[k] })));
    r.averaged.forEach((v, j) => {
      assert.ok(relDiff(v, c.avg[j]) <= 1e-13, `set ${i} average ${j}`);
      assert.ok(relDiff(r.uncertainty[j], c.unc[j]) <= 1e-13, `set ${i} uncertainty ${j}`);
      assert.ok(Math.abs(r.credibleInterval[j].lower - c.lower[j]) <= 1e-12, `set ${i} lower ${j}: ${r.credibleInterval[j].lower} vs ${c.lower[j]}`);
      assert.ok(Math.abs(r.credibleInterval[j].upper - c.upper[j]) <= 1e-12, `set ${i} upper ${j}`);
    });
  });
});

const fits = fx.fits.map(c => ({ c, r: e.fitCompare(c.time.map((t, j) => ({ time: t, event: c.event[j] })), c.dists) }));

test('censored maximum-likelihood fits reach the R optimum (6 distributions x 8 data sets)', () => {
  for (const [i, { c, r }] of fits.entries()) r.forEach((m, k) => {
    assert.ok(!m.error, `set ${i} ${m.name}: ${m.error}`);
    assert.ok(Math.abs(m.logLik - c.loglik[k]) <= 1e-9, `set ${i} ${m.name} logLik: page ${m.logLik} R ${c.loglik[k]}`);
    PN[m.name].forEach((p, j) => assert.ok(relDiff(m.params[p], c.params[k][j]) <= 2e-5, `set ${i} ${m.name} ${p}: page ${m.params[p]} R ${c.params[k][j]}`));
    assert.ok(Math.abs(m.aic - c.aic[k]) <= 1e-8 && Math.abs(m.bic - c.bic[k]) <= 1e-8, `set ${i} ${m.name} AIC/BIC`);
    assert.ok(Math.abs(m.weight - c.aicWeight[k]) <= 1e-9, `set ${i} ${m.name} AIC weight`);
    assert.ok(Math.abs(m.bicWeight - c.bicWeight[k]) <= 1e-9, `set ${i} ${m.name} BIC weight`);
  });
});

test('fitted survival curves and the weighted curve equal R', () => {
  for (const [i, { c, r }] of fits.entries()) {
    r.forEach((m, k) => fx.times.forEach((t, j) => {
      const S = e._survivalFunction(m.name, m.params, t);
      assert.ok(Math.abs(S - c.surv[k][j]) <= 1e-6, `set ${i} ${m.name} S(${t}): page ${S} R ${c.surv[k][j]}`);
    }));
    const sp = e.survivalPrediction(r, fx.times);
    sp.survival.forEach((s, j) => {
      assert.ok(Math.abs(s - c.survAveraged[j]) <= 1e-6, `set ${i} averaged S(${fx.times[j]})`);
      const lo = Math.max(0, c.survAveraged[j] - Z * c.survBetweenSD[j]), hi = Math.min(1, c.survAveraged[j] + Z * c.survBetweenSD[j]);
      assert.ok(Math.abs(sp.ci[j].lower - lo) <= 1e-6 && Math.abs(sp.ci[j].upper - hi) <= 1e-6, `set ${i} interval at ${fx.times[j]}`);
    });
  }
});

test('gamma survival function equals pgamma(lower.tail = FALSE) where the old continued fraction failed', () => {
  // R: pgamma(8, shape = 0.7069734, rate = 0.3, lower.tail = FALSE) etc. are in the fixture curves; here: bounded in [0, 1]
  for (const shape of [0.3, 0.7, 1, 2.5, 12]) for (const x of [0.01, 0.5, 2, 9, 40]) {
    const S = e._survivalFunction('gamma', { shape, rate: 1 }, x);
    assert.ok(S >= 0 && S <= 1, `S(${x}; shape ${shape}) = ${S}`);
    assert.ok(Math.abs(S - AlmTail.pgammaUpper(x, shape)) <= 1e-15);
  }
});
