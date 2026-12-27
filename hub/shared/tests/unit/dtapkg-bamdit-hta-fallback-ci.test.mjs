// DTA package register (24 Dec 2026), lane B: neighbour of bamdit rows B5/B6 (a spread given on the wrong scale).
// HTA/src/engine/frontierMeta.js, DTAMetaAnalysis.bivariate(). With 4 or more studies it uses the shared Reitsma
// engine. With 2 or 3 studies it falls back to the plain mean of the study logits, and built the 95% interval of the
// pooled sensitivity and specificity from the standard deviation of ONE study's logit (between-study variance plus
// mean within-study variance) instead of the standard error of the mean of n studies: too wide by sqrt(n).
// networkDTA() derives the standard error of a difference between two tests from these limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const F = require('../../../../HTA/src/engine/frontierMeta.js');
const expit = (x) => 1 / (1 + Math.exp(-x)), Z = 1.959963984540054;
const rows = (a, test = 'A') => a.map((r, i) => ({ id: test + i, test, tp: r[0], fp: r[1], fn: r[2], tn: r[3] }));

test('three identical studies (80/20/20/80): the interval of the pooled sensitivity is that of the mean of three, not of one study', () => {
  const D = new F.DTAMetaAnalysis(), r = D.bivariate(rows([[80, 20, 20, 80], [80, 20, 20, 80], [80, 20, 20, 80]]));
  // by hand: each study logit = ln(80.5/20.5) with variance v = 1/80.5 + 1/20.5; no spread between studies;
  // the mean of 3 independent values has variance v/3
  const y = Math.log(80.5 / 20.5), v = 1 / 80.5 + 1 / 20.5;
  assert.ok(Math.abs(r.pooledEstimates.sensitivity.estimate - expit(y)) < 1e-12);
  const one = [expit(y - Z * Math.sqrt(v)), expit(y + Z * Math.sqrt(v))], mean3 = [expit(y - Z * Math.sqrt(v / 3)), expit(y + Z * Math.sqrt(v / 3))];
  assert.ok(Math.abs(one[0] - 0.7074) < 1e-4 && Math.abs(one[1] - 0.8644) < 1e-4 && Math.abs(mean3[0] - 0.7480) < 1e-4 && Math.abs(mean3[1] - 0.8386) < 1e-4);
  for (const key of ['sensitivity', 'specificity']) {
    const ci = r.pooledEstimates[key].ci95;
    assert.ok(Math.abs(ci[0] - mean3[0]) < 1e-6 && Math.abs(ci[1] - mean3[1]) < 1e-6, `${key}: ${ci[0]} to ${ci[1]}, expected ${mean3[0]} to ${mean3[1]} (one study alone: ${one[0]} to ${one[1]})`);
  }
});

test('two studies that differ: variance of the mean = (between-study variance + mean within-study variance) / 2', () => {
  const D = new F.DTAMetaAnalysis(), data = [[90, 30, 10, 70], [60, 10, 40, 90]], r = D.bivariate(rows(data));
  const y = data.map((d) => Math.log((d[0] + 0.5) / (d[2] + 0.5))), v = data.map((d) => 1 / (d[0] + 0.5) + 1 / (d[2] + 0.5));
  const m = (y[0] + y[1]) / 2, s2 = (y[0] - m) ** 2 + (y[1] - m) ** 2, vbar = (v[0] + v[1]) / 2, tau2 = Math.max(0, s2 - vbar);   // the fallback's own moment estimate
  assert.ok(Math.abs(r.betweenStudyVariance.tau2_Se - tau2) < 1e-12, 'moment estimate of the between-study variance as documented in the code');
  const se = Math.sqrt((tau2 + vbar) / 2), ci = r.pooledEstimates.sensitivity.ci95;
  assert.ok(Math.abs(ci[0] - expit(m - Z * se)) < 1e-6 && Math.abs(ci[1] - expit(m + Z * se)) < 1e-6, `${ci[0]} to ${ci[1]}, expected ${expit(m - Z * se)} to ${expit(m + Z * se)}`);
});

test('four or more studies are not touched: interval from the shared Reitsma engine', () => {
  const B = require('../../../../shared/dta-bivariate.js'); globalThis.AlmDTABivariate = B;
  const data = [[80, 20, 20, 80], [82, 18, 18, 82], [78, 22, 22, 78], [81, 19, 21, 79], [70, 30, 25, 75]];
  const r = new F.DTAMetaAnalysis().bivariate(rows(data)), f = B.fit(data.map((d) => ({ tp: d[0], fp: d[1], fn: d[2], tn: d[3] })), { method: 'reml' });
  assert.match(r.estimator || '', /REML/);
  assert.deepEqual(Array.from(r.pooledEstimates.sensitivity.ci95), Array.from(f.sensCI));
  delete globalThis.AlmDTABivariate;
});
