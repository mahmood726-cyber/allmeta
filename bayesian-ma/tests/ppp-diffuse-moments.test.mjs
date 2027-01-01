import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';

// Synthetic one-study case. Independent base-R 4.6.0 integrate() on log(tau):
// weight = tau * halfCauchy(tau; 0.5) * dnorm(1; 0, sqrt(sd^2 + 0.2^2 + tau^2)).
// Conditional mu has mean sd^2/(sd^2+0.2^2+tau^2) and variance
// sd^2*(0.2^2+tau^2)/(sd^2+0.2^2+tau^2). Normalize and integrate its centered
// second moment, and tau's first moment, over [-60, log(sd)+40] in 99 panels.
// R rel.tol=1e-11. Large-sd limits independently give t ~ sqrt(pi/sd) and
// E[tau] ~ log(4*sd)/pi. Relative tolerance matters for these very small t values.
const references = [
  { sd: 1e12, t: 1.7724538509052542e-6, tauMean: 9.236498386861376 },
  { sd: 1e20, t: 1.7724538509055157e-10, tauMean: 15.09998317789386 }
];
const studies = [{ est: 1, se: 0.2 }];

for (const ref of references) {
  for (const [parameter, statistic, expected] of [
    ['mu', 't', ref.t], ['tau', 'mean', ref.tauMean]
  ]) test(`normal effect SD ${ref.sd}: ${parameter} ${statistic} resolves the moment tail`, () => {
    const opts = { parameter, statistic, value: 0, n: 20, seed: 1,
      tauPrior: { type: 'halfcauchy', scale: 0.5 },
      muPrior: { type: 'normal', mean: 0, sd: ref.sd } };
    const result = P.pppvalue(studies, opts);
    for (const actual of [result.observed, P.statisticOf(studies, [1], opts)]) {
      assert.ok(Math.abs(actual / expected - 1) < 1e-6,
        `${parameter} ${statistic}: ${actual} vs R ${expected}`);
    }
    assert.ok(result.replicates.statistic.every(Number.isFinite));
  });
}
