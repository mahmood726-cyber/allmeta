// bayesmeta bench, lane A: a proper tau prior that the panel's quadrature grid cannot integrate must be refused,
// not fitted. Fault class of finding 13 of the 24 Dec audit of bayesmeta 3.5: integrate(0, Inf) misses a proper
// prior (there: a wide one, uniform(0, 10000) or half-normal(1e5), which is then called improper and the Bayes
// factors are withheld). The page integrates wide priors correctly (pinned in the bench pins file), but its grid
// (20-point Gauss-Legendre panels of width 0.25 in log tau, from e^-40 to e^80 RMS standard errors) missed
//   * a very narrow log-normal prior (sdlog 0.003: log marginal likelihood off by 0.73, tau median 0.3700 for
//     0.3679 under the prior alone; sdlog 0.001: log marginal likelihood off by 11), and
//   * a prior lying almost wholly below or above the grid (half-normal scale 1e-20: log BF for tau = 0 of 4070
//     where the truth is 0; log-normal meanlog 200: tau median at the grid's upper end),
// in each case with no message. The fit is now refused when the grid holds less or more than 1 +- 1e-6 of the
// prior mass. Truths: closed-form log-normal quantiles; a common-effect limit for a prior concentrated at 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const BF = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../bayesian-ma/bayes-full.js'));
const Y = [0.1, 0.35, -0.2, 0.8, 0.4], SE = [0.2, 0.15, 0.3, 0.25, 0.1];
const studies = Y.map((y, i) => ({ est: y, se: SE[i] }));
const normalMu = { type: 'normal', mean: 0, sd: 2 };
const REFUSED = /tau prior .* cannot be integrated accurately/;

for (const pr of [
  { type: 'lognormal', meanlog: -1, sdlog: 0.003 }, { type: 'lognormal', meanlog: -1, sdlog: 0.001 }, { type: 'lognormal', meanlog: -1.07, sdlog: 0.001 },
  { type: 'halfnormal', scale: 1e-20 }, { type: 'halfnormal', scale: 1e-30 }, { type: 'exponential', rate: 1e20 },
  { type: 'lognormal', meanlog: -60, sdlog: 1 }, { type: 'lognormal', meanlog: 200, sdlog: 1 }, { type: 'halft', df: 0.01, scale: 0.5 }]) {
  test('refused, not fitted: ' + JSON.stringify(pr), () => {
    assert.throws(() => BF.fit(studies, { tauPrior: pr, muPrior: normalMu }), REFUSED);
  });
}
test('k = 1, flat effect prior: the posterior of tau is the prior; log-normal quantiles are exact where the prior is fitted', () => {
  for (const sdlog of [1, 0.3, 0.1, 0.03]) {
    const r = BF.fit([{ est: 0.2, se: 0.3 }], { tauPrior: { type: 'lognormal', meanlog: -1, sdlog } });
    assert.ok(Math.abs(r.tau.median / Math.exp(-1) - 1) < 1e-9, 'median, sdlog ' + sdlog);
    assert.ok(Math.abs(r.tau.upper / Math.exp(-1 + 1.959963984540054 * sdlog) - 1) < 1e-9, '97.5%, sdlog ' + sdlog);
  }
});
test('a prior concentrated near 0 that the grid does hold gives the common-effect result and a log Bayes factor of 0', () => {
  let A = 1 / 4, B = 0;
  Y.forEach((y, i) => { A += 1 / SE[i] ** 2; B += y / SE[i] ** 2; });
  for (const scale of [1e-6, 1e-10, 1e-12]) {
    const r = BF.fit(studies, { tauPrior: { type: 'halfnormal', scale }, muPrior: normalMu });
    assert.ok(Math.abs(r.mu.mean - B / A) < 1e-9 && Math.abs(r.mu.sd - 1 / Math.sqrt(A)) < 1e-9, 'scale ' + scale);
    assert.ok(Math.abs(r.log_bf_tau0) < 1e-4, 'log BF ' + r.log_bf_tau0);
  }
});
test('ordinary and wide proper priors are still fitted', () => {
  for (const pr of [{ type: 'halfnormal', scale: 0.5 }, { type: 'halfnormal', scale: 1e5 }, { type: 'halfcauchy', scale: 0.5 }, { type: 'halfcauchy', scale: 1e5 },
    { type: 'halft', df: 1, scale: 0.5 }, { type: 'halft', df: 3, scale: 0.5 }, { type: 'halft', df: 0.5, scale: 0.5 }, { type: 'uniform', upper: 2 }, { type: 'uniform', upper: 10000 },
    { type: 'exponential', rate: 2 }, { type: 'lognormal', meanlog: -1, sdlog: 1 }, { type: 'lognormal', meanlog: -1.28, sdlog: 0.87 }, { type: 'dumouchel' }, { type: 'conventional' }, { type: 'jeffreys' }])
    assert.doesNotThrow(() => BF.fit(studies, { tauPrior: pr, muPrior: normalMu }), JSON.stringify(pr));
});
