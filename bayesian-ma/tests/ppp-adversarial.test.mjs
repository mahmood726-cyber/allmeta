import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import P from '../ppp.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ppp-bayesmeta-reference.json', import.meta.url)));
const studies = fixture.y.map((est, i) => ({ est, se: fixture.se[i] }));
const single = [{ est: 0.1, se: 0.2 }];

test('wide log-normal posterior mean covers the moment tail', () => {
  // One study and flat mu: posterior(tau) = prior(tau), hence E[tau] = exp(m+s^2/2).
  const r = P.pppvalue(single, { tauPrior: { type: 'lognormal', meanlog: -1, sdlog: 5 },
    parameter: 'tau', statistic: 'mean', n: 20, seed: 1 });
  const expected = Math.exp(-1 + 25 / 2);
  assert.ok(Math.abs(r.observed - expected) < 1e-6, `${r.observed} vs ${expected}`);
});

test('wide log-normal second moments cover their shifted tail', () => {
  const meanlog = -1, sdlog = 5;
  const mean = Math.exp(meanlog + sdlog ** 2 / 2);
  const variance = Math.expm1(sdlog ** 2) * Math.exp(2 * meanlog + sdlog ** 2);
  // Center the test value one analytic SD below the mean, so t = 1.
  const t = P.statisticOf(single, [0.1], { parameter: 'tau', statistic: 't',
    value: mean - Math.sqrt(variance), tauPrior: { type: 'lognormal', meanlog, sdlog } });
  assert.ok(Math.abs(t - 1) < 1e-6, `t = ${t}`);
});

test('unresolved bounded conditional sampling is refused before reporting a p-value', () => {
  // This marginal posterior is resolved, but tau | mu=10 is concentrated at 0.5.
  // The old sampler put 42.26% below .499 (base-R integrate gives 7.2226%).
  assert.throws(() => P.pppvalue(studies, { value: 10,
    tauPrior: { type: 'uniform', upper: 0.5 }, statistic: 'q', n: 10000, seed: 1 }),
  /conditional.*sampl.*converg/i);
});

test('unsafe seeds are rejected rather than collapsing the replicate stream', () => {
  for (const seed of [1e20, '1e20', NaN, Infinity, -Infinity, '', ' ', 1.5]) {
    assert.throws(() => P.pppvalue(studies, { statistic: 'q', n: 1000, seed }), /seed.*integer/i);
  }
});

test('safe integer seeds are reduced before adding the replicate index', () => {
  const seed = Number.MAX_SAFE_INTEGER;
  const a = P.pppvalue(studies, { statistic: 'q', n: 1000, seed });
  const b = P.pppvalue(studies, { statistic: 'q', n: 1000, seed: seed >>> 0 });
  assert.equal(new Set(a.replicates.statistic).size, a.n);
  assert.deepEqual(a.replicates, b.replicates);
});
