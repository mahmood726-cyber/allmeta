// IPD-Meta-Pro AdvancedBayesian.bayesFactor (nothing calls it): the prior density at 0 was that of N(0, 10) whatever prior
// was used, so the Bayes factor was wrong by that ratio. It also read muMean and muSD, which runMCMC never returns (NaN).
// Reference: normal data, prior N(m, s): BF10 = dnorm(y, m, sqrt(s^2 + se^2)) / dnorm(y, 0, se), equal to the
// Savage-Dickey ratio because the posterior is normal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { page } = createRequire(import.meta.url)('../../../../IPD-Meta-Pro/tests/lane-harness.cjs');
const p = page();
const bf = (alt, prior, odds) => { Object.assign(p.sandbox, { __a: alt, __p: prior, __o: odds }); return p.run('AdvancedBayesian.bayesFactor(null, __a, __o, __p)'); };
const dn = (x, m, s) => Math.exp(-(((x - m) / s) ** 2) / 2) / s;
const Y = 0.3, SE = 0.15;
const post = (m, s) => { const w = 1 / s ** 2 + 1 / SE ** 2; return { mean: (m / s ** 2 + Y / SE ** 2) / w, sd: Math.sqrt(1 / w) }; };

for (const [m, s] of [[0, 1], [0, 10], [0, 0.3], [0.5, 0.4]]) {
  test(`prior N(${m}, ${s}): equals the ratio of marginal likelihoods, in both result shapes`, () => {
    const want = dn(Y, m, Math.sqrt(s * s + SE * SE)) / dn(Y, 0, SE), q = post(m, s);
    for (const alt of [{ mu: q }, { muMean: q.mean, muSD: q.sd }]) {
      const r = bf(alt, { priorMuMean: m, priorMuSD: s }, 2);
      assert.ok(Math.abs(r.BF10 / want - 1) < 1e-9, `${r.BF10} against ${want}`);
      assert.ok(Math.abs(r.posteriorOdds / want - 2) < 1e-9);
    }
  });
}
test('without the prior, or without a usable posterior, it refuses', () => {
  for (const [alt, prior] of [[{ mu: post(0, 1) }, undefined], [{ mu: post(0, 1) }, { priorMuSD: 0 }], [{ mu: { mean: 0.3, sd: 0 } }, { priorMuSD: 1 }], [{}, { priorMuSD: 1 }]]) {
    const r = bf(alt, prior);
    assert.equal(r.BF10, null);
    assert.match(r.error, /not available/);
  }
});
test('works on what the page\'s own sampler returns', () => {
  const r = p.run('(function(){var o={priorMuMean:0,priorMuSD:1,priorTauType:"halfnormal",priorTauScale:0.5,iterations:4000,burnin:1000};return AdvancedBayesian.bayesFactor(null, BayesianMCMC.runMCMC([.3,.35,.25,.3],[.09,.09,.09,.09],o),1,o);})()');
  assert.ok(Number.isFinite(r.BF10) && r.BF10 > 0);
});
