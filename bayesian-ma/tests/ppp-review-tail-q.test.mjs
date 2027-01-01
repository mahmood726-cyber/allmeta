import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';

test('one-study Q is exactly zero and its inclusive predictive p-value is one', () => {
  const studies = [{ est: 0.1, se: 0.2 }];
  const opts = { parameter: 'tau', value: 0.3, statistic: 'q', n: 100, seed: 1 };
  const result = P.pppvalue(studies, opts);
  assert.equal(result.observed, 0);
  assert.ok(result.replicates.statistic.every(q => q === 0));
  assert.equal(result.p, 1);
  assert.equal(result.nTail, 100);
  assert.equal(P.statisticOf(studies, [0.1], opts), 0);
  assert.match(P.renderResult(result), /Cochran Q, observed 0/);
  assert.match(P.renderResult(result), /<strong>1<\/strong>/);
});

test('identical estimates have exactly zero Q with unequal weights', () => {
  const studies = [0.2, 0.3, 0.4].map(se => ({ est: 0.1, se }));
  assert.equal(P.statisticOf(studies, studies.map(s => s.est), { statistic: 'q' }), 0);
});

for (const [type, df, expectedCdf] of [
  ['halfcauchy', undefined, 0.5],
  ['halft', 1, 0.5],
  ['halft', 3, 1 / 3 + Math.sqrt(3) / (2 * Math.PI)]
]) test(`${type} df=${df}: prior draws retain mass above an extreme scale`, () => {
  const scale = 1e24;
  const result = P.pppvalue([-2, 0.1, 2].map(est => ({ est, se: 0.1 })), {
    parameter: 'mu', value: 0, prior: true, statistic: 'q', n: 1000, seed: 1,
    tauPrior: { type, scale, df }, muPrior: { type: 'normal', mean: 0, sd: 1 }
  });
  // Analytic half-Cauchy/half-t CDFs at one scale; fixed-seed Monte Carlo tolerance.
  const cdf = result.replicates.tau.filter(t => t <= scale).length / result.n;
  assert.ok(Math.abs(cdf - expectedCdf) < 0.05, `CDF(scale): ${cdf} vs ${expectedCdf}`);
});

test('one-study flat-mu posterior preserves the extreme half-Cauchy prior median', () => {
  // Integrating the one-study likelihood over flat mu gives 1: posterior(tau) = prior(tau).
  const scale = 1e24;
  const median = P.statisticOf([{ est: 0.1, se: 0.2 }], [0.1], {
    parameter: 'tau', statistic: 'median', tauPrior: { type: 'halfcauchy', scale }
  });
  assert.ok(Math.abs(median / scale - 1) < 1e-6, `median/scale = ${median / scale}`);
});
