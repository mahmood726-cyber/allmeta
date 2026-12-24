import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';

const single = [{ est: 0.1, se: 0.2 }];
const halfTMean = 2 * Math.sqrt(3) / Math.PI;
const cases = [
  { name: 'exponential rate 1e8', tauPrior: { type: 'exponential', rate: 1e8 },
    scale: 1e-8, mean: 1, t: 1, cdf: -Math.expm1(-1) },
  { name: 'exponential rate 1e-12', tauPrior: { type: 'exponential', rate: 1e-12 },
    scale: 1e12, mean: 1, t: 1, cdf: -Math.expm1(-1) },
  { name: 'uniform upper 1e-8', tauPrior: { type: 'uniform', upper: 1e-8 },
    scale: 1e-8, mean: 0.5, t: Math.sqrt(3), cdf: 0.5, at: 0.5 },
  { name: 'half-t scale 1e-12', tauPrior: { type: 'halft', scale: 1e-12, df: 3 },
    scale: 1e-12, mean: halfTMean, t: halfTMean / Math.sqrt(3 - halfTMean ** 2),
    cdf: 1 / 3 + Math.sqrt(3) / (2 * Math.PI) }
];

function close(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: ${actual} vs ${expected}`);
}

for (const c of cases) test(`${c.name}: one-study posterior retains prior mass and moments`, () => {
  // With flat mu and one study, the likelihood integrates to 1, so the tau
  // posterior equals its prior. Expectations are analytical distribution identities.
  const opts = { parameter: 'tau', value: 0, tauPrior: c.tauPrior, n: 2, seed: 1 };
  const result = P.pppvalue(single, { ...opts, statistic: 't' });
  close(result.observed, c.t, 'predictive observed t');
  for (const t of result.replicates.statistic) close(t, c.t, 'replicate t');
  close(P.statisticOf(single, [0.1], { ...opts, statistic: 't' }), c.t, 'standalone t');
  close(P.statisticOf(single, [0.1], { ...opts, statistic: 'mean' }) / c.scale, c.mean, 'scaled mean');
  close(P.statisticOf(single, [0.1], {
    ...opts, statistic: 'cdf', value: c.scale * (c.at ?? 1)
  }), c.cdf, 'CDF');
});

for (const parameter of ['mu', 'tau']) {
  for (const alternative of ['greater', 'less', 'two.sided']) {
    test(`${parameter} ${alternative}: displayed null matches the simulated domain`, () => {
      const result = P.pppvalue([...single, { est: 0.5, se: 0.2 }], {
        parameter, alternative, value: 0.2, statistic: 'q', seed: 1, n: 2
      });
      for (const draw of result.replicates[parameter]) {
        assert.ok(alternative === 'greater' ? draw <= 0.2 : alternative === 'less' ? draw >= 0.2 : draw === 0.2);
      }
      const label = parameter === 'mu' ? 'effect (mu)' : 'heterogeneity (tau)';
      const relation = alternative === 'greater' ? '\u2264' : alternative === 'less' ? '\u2265' : '=';
      assert.ok(P.renderResult(result).includes(`<th scope="row">Null hypothesis</th><td>${label} ${relation} 0.2</td>`),
        `expected ${label} ${relation} 0.2`);
    });
  }
}
