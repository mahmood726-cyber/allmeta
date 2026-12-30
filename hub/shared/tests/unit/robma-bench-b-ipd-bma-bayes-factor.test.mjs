// RoBMA 5.0.0 fault-register benchmark, lane B, fault class F5 (censored / overflowing Bayes factors).
// IPD-Meta-Pro, "40. Bayesian Model Avg" (BeyondR40.bayesianModelAveraging): BF10 = exp(-0.5 * (BIC1 - BIC0)).
// With 12 studies of SE 0.05 around an effect of 1.0 (pooled z = 69) the fixed-effect Bayes factor is 10^1038:
// exp() returns Infinity, and the result panel (JSON.stringify of the result) shows "bf10_fixedEffect": null,
// that is "no value", beside "bf10_randomEffects": 2.9e17 and "posteriorProbEffect": 1.
//
// Independent reference (python 3, 24 Dec 2026), closed form for the page's own BIC approximation:
//   ln BF10(fixed) = [logLik(mean) - logLik(0)] - 0.5 ln k = z^2 / 2 - 0.5 ln k,  z = sum(w y) / sqrt(sum w)
//   data(0.3, 0.1, 8):   ln BF = 34.960279229   (log10 15.183056355, BF 1.5242505311152368e15)
//   data(1.0, 0.05, 12): ln BF = 2390.764213342 (log10 1038.295705386)
//   data(3, 0.01, 30):   ln BF = 1349998.299401309 (log10 586296.812008762)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const data = (mu, se, k) => Array.from({ length: k }, (_, i) => ({ study: 'S' + i, yi: mu + 0.01 * ((i * 7) % 5 - 2), vi: se * se, se }));
// the text the result panel shows: JSON.stringify(result, null, 2)
const shown = (d) => { p.sandbox.__d = d; return JSON.parse(p.run('JSON.stringify(BeyondR40.bayesianModelAveraging(__d), null, 2)')); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a}, reference ${b}`);

test('a Bayes factor inside the range of a double is unchanged, and its log10 is given', () => {
  const r = shown(data(0.3, 0.1, 8));
  near(r.bayesFactors.bf10_fixedEffect / 1.5242505311152368e15, 1, 1e-9, 'BF10 fixed effect');
  near(r.bayesFactors.log10.bf10_fixedEffect, 15.183056355, 1e-8, 'log10 BF10 fixed effect');
  near(r.bayesFactors.log10.bf10_randomEffects, Math.log10(r.bayesFactors.bf10_randomEffects), 1e-9, 'log10 BF10 random effects');
  near(r.bayesFactors.log10.bfRE_FE, Math.log10(r.bayesFactors.bfRE_FE), 1e-9, 'log10 BF RE vs FE');
});

test('a Bayes factor past the range of a double is shown as a bound with its log10, never as null', () => {
  for (const [mu, se, k, log10] of [[1.0, 0.05, 12, 1038.295705386], [3, 0.01, 30, 586296.812008762]]) {
    const r = shown(data(mu, se, k));
    assert.notEqual(r.bayesFactors.bf10_fixedEffect, null, `bf10_fixedEffect is shown as null for data(${mu}, ${se}, ${k})`);
    assert.equal(r.bayesFactors.bf10_fixedEffect, '> 1.7976931348623157e+308');
    near(r.bayesFactors.log10.bf10_fixedEffect, log10, 1e-6 * log10, 'log10 BF10 fixed effect');
    assert.equal(r.bayesFactors.interpretation.effect, 'Strong evidence for effect');
    // the probability of an effect is printed as 1: its complement is given on the log10 scale, and is not minus infinity
    assert.ok(r.posteriorProbEffect > 1 - 1e-12, 'P(effect) is 1 to 12 decimals');
    assert.ok(Number.isFinite(r.log10PosteriorProbNoEffect) && r.log10PosteriorProbNoEffect < -15, `log10 P(no effect): ${r.log10PosteriorProbNoEffect}`);
  }
});

test('the random- vs fixed-effect Bayes factor is bounded the same way when it overflows', () => {
  // 40 studies of SE 0.02 alternating around -5.5 and 6.5: the fixed-effect model is overwhelmingly worse
  const r = shown(Array.from({ length: 40 }, (_, i) => ({ study: 'S' + i, yi: (i % 2 ? 6 : -6) + 0.5, vi: 0.0004, se: 0.02 })));
  assert.notEqual(r.bayesFactors.bfRE_FE, null);
  assert.equal(r.bayesFactors.bfRE_FE, '> 1.7976931348623157e+308');
  assert.ok(r.bayesFactors.log10.bfRE_FE > 308);
  assert.equal(r.bayesFactors.interpretation.heterogeneity, 'Evidence for heterogeneity');
});

test('the development module carries the same change as the served page', () => {
  const mod = fs.readFileSync(path.join(app, 'dev', 'modules', '02_22_beyond-r40.js'), 'utf8');
  assert.match(mod, /log10PosteriorProbNoEffect/);
  assert.match(mod, /bf10_fixedEffect: bfShown\(lnBF10_fe\)/);
});
