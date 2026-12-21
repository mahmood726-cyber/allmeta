import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../ppp.js';

test('conditional Jeffreys sampling refuses an unresolved upper integration boundary', () => {
  // Base-R integrate() of p(tau) * prod(dnorm(y, mu=1, sqrt(se^2+tau^2)))
  // over (0, Inf): P(tau > 1.44 | mu=1, y) = 0.382609211204, median = 1.20112240873.
  // The data-scaled grid ends near 1.44; bisection alone cannot certify its domain.
  const studies = [{ est: 0, se: 2e-11 }, { est: 1e-10, se: 2e-11 }];
  assert.throws(() => P.pppvalue(studies, {
    tauPrior: { type: 'jeffreys' }, value: 1, statistic: 'q', seed: 1, n: 4000
  }), /conditional.*(?:boundary|tail).*converg/i);
});

for (const parameter of ['mu', 'tau']) {
  for (const statistic of ['mean', 't']) {
    test(`statisticOf refuses a nonexistent ${parameter} ${statistic} moment`, () => {
      const studies = [{ est: 0.1, se: 0.2 }, { est: 0.4, se: 0.2 }];
      const opts = { tauPrior: { type: 'jeffreys' }, parameter, statistic, n: 1, seed: 1 };
      const message = new RegExp(`posterior ${statistic === 't' ? 'SD' : 'mean'} of ${parameter} does not exist`);
      assert.throws(() => P.pppvalue(studies, opts), message);
      assert.throws(() => P.statisticOf(studies, [0.1, 0.4], opts), message);
    });
  }
}

test('resolved Jeffreys sampling and moment-free summaries remain available', () => {
  const studies = [{ est: 0.1, se: 0.2 }, { est: 0.4, se: 0.2 }];
  const opts = { tauPrior: { type: 'jeffreys' }, value: 0.25, seed: 1, n: 10 };
  assert.ok(Number.isFinite(P.pppvalue(studies, { ...opts, statistic: 'q' }).p));
  for (const parameter of ['mu', 'tau']) {
    for (const statistic of ['median', 'cdf', 'q']) {
      assert.ok(Number.isFinite(P.statisticOf(studies, [0.1, 0.4], { ...opts, parameter, statistic })));
    }
  }
  // A proper normal effect prior restores mu moments even with two studies.
  for (const statistic of ['mean', 't']) {
    assert.ok(Number.isFinite(P.statisticOf(studies, [0.1, 0.4], {
      ...opts, statistic, muPrior: { type: 'normal', mean: 0, sd: 1 }
    })));
  }
});
