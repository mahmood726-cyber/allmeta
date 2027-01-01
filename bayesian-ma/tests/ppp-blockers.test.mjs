import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';

const studies = [0.1, 0.5, -0.2, 0.3, 0.8].map((est, i) => ({
  est, se: [0.2, 0.15, 0.3, 0.25, 0.2][i]
}));
const single = [{ est: 0.1, se: 0.2 }];
const heavy = { type: 'halft', scale: 0.5, df: 0.1 };

test('zero heterogeneity with a greater alternative uses the point null', () => {
  for (const prior of [false, true]) {
    const opts = { parameter: 'tau', value: 0, statistic: 'median', n: 60, seed: 1,
      prior, ...(prior ? { muPrior: { type: 'normal', mean: 0, sd: 1 } } : {}) };
    const result = P.pppvalue(studies, { ...opts, alternative: 'greater' });
    const point = P.pppvalue(studies, { ...opts, alternative: 'two.sided', rejection: 'upper.tail' });
    assert.deepEqual(result.replicates, point.replicates);
    assert.ok(result.replicates.tau.every(t => t === 0));
    assert.equal(result.p, point.p);
  }
});

test('one-study flat-mu half-t posterior retains its heavy prior tail', () => {
  // With one study and flat mu the tau posterior is exactly its prior.
  // R 4.6.0: 0.5 * qt(0.75, 0.1); CDF at that median is exactly 0.5.
  const median = 84.11803659885483;
  const opts = { parameter: 'tau', tauPrior: heavy };
  const actual = P.statisticOf(single, [0.1], { ...opts, statistic: 'median' });
  assert.ok(Math.abs(actual - median) < 1e-6, `median ${actual} vs ${median}`);
  const cdf = P.statisticOf(single, [0.1], { ...opts, statistic: 'cdf', value: median });
  assert.ok(Math.abs(cdf - 0.5) < 1e-8, `CDF ${cdf}`);
  // The marginal mu distribution is symmetric about the only observed effect,
  // even when the tau grid spans more than 100 orders of magnitude.
  const muMedian = P.statisticOf(single, [0.1], {
    tauPrior: heavy, parameter: 'mu', statistic: 'median'
  });
  assert.ok(Math.abs(muMedian - 0.1) < 1e-6, `mu median ${muMedian}`);
});

for (const prior of [false, true]) test(`${prior ? 'prior' : 'posterior'} predictive tau draws include the heavy tail beyond the old cutoff`, () => {
  const result = P.pppvalue(single, {
    tauPrior: heavy, prior, statistic: 'q', n: 4000, seed: 1,
    ...(prior ? { muPrior: { type: 'normal', mean: 0, sd: 1 } } :
      { parameter: 'tau', value: 0, alternative: 'less' })
  });
  const cutoff = 0.2 * Math.exp(25);
  const fraction = result.replicates.tau.filter(t => t > cutoff).length / result.n;
  // R: 2 * pt(-cutoff / 0.5, df=0.1); binomial sampling tolerance.
  assert.ok(Math.abs(fraction - 0.0751) < 0.02, `tail fraction ${fraction}`);
});

test('concentrated bounded posterior refuses unconverged quadrature', () => {
  const st = [0, 20, -20].map(est => ({ est, se: 0.1 }));
  const opts = { parameter: 'tau', statistic: 't', value: 0.499,
    tauPrior: { type: 'uniform', upper: 0.5 }, n: 5, seed: 1 };
  // Independent base-R integration: mean 0.4998312, t 4.929419.
  // Fail closed rather than returning the old t=45.3434 (mean=0.4995737).
  assert.throws(() => P.pppvalue(st, opts), /quadrature.*converg/i);
  for (const statistic of ['mean', 'median', 't', 'cdf']) {
    assert.throws(() => P.statisticOf(st, st.map(s => s.est), { ...opts, statistic }),
      /quadrature.*converg/i);
  }
});
