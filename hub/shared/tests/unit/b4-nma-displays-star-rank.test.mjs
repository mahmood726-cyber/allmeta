// nma displays panel, rank probabilities on a star network (every study compares a treatment with the same hub,
// e.g. placebo). netmeta's rankogram model (independent normal values, variances from the least-squares split of
// the pairwise variances) then gives the hub the variance 0 exactly, which arrives as rounding noise (about -7e-18
// on the network below). netmeta::rankogram() draws from that model (mvtnorm::rmvnorm sets such a variance to 0), so
// it gives rank probabilities for every star network; the page must too, not refuse.
// R values below: netmeta 3.4-0, R 4.5.1 (webR), nma/validate/displays-reference.R run on these rows with
// ALM_NSIM = 100000 (set.seed(20261215); netmeta:::ranksampling, the sampler behind rankogram()), common effect
// model; R's variance for the hub there is -2.8e-17 and it returns the probabilities.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const E = globalThis.AlmNmaMultiarm;
const D = require('../../../../nma/displays-panel.js');
const rows = [['S1', 'P', 'A', 0.1644, 0.19717456368256844], ['S2', 'P', 'A', -0.2966, 0.33503930584753144], ['S3', 'P', 'B', -0.6984, 0.3115613203124418],
  ['S4', 'P', 'B', -0.6993, 0.41537986839107166], ['S5', 'P', 'B', -0.8498, 0.3245121458511687], ['S6', 'P', 'C', -0.085, 0.4017838551940936],
  ['S7', 'P', 'C', 0.3765, 0.29186468964128714]].map(([study, t1, t2, est, se]) => ({ study, t1, t2, est, se, v: se * se }));
const Phi = (z) => (z < 0 ? E._dist.pnormUpper(-z) : 1 - E._dist.pnormUpper(z));

for (const model of ['common', 'random']) for (const smallValues of ['desirable', 'undesirable']) {
  test(`star network, ${model}, small values ${smallValues}: rank probabilities are given and equal the closed form`, () => {
    const r = D.analyse(rows, { model, smallValues });
    assert.equal(r.rankError, null, 'rank probabilities are not refused');
    assert.deepEqual(r.trts, ['A', 'B', 'C', 'P']);
    const P = r.rank.rows.map((x) => x.prob), L = model === 'random' ? r.analysis.random : r.analysis.common, hub = 3, sign = smallValues === 'undesirable' ? -1 : 1;
    P.forEach((row, i) => assert.ok(Math.abs(row.reduce((s, p) => s + p, 0) - 1) < 1e-12, 'row ' + i + ' adds to 1'));
    for (let k = 0; k < 4; k++) assert.ok(Math.abs(P.reduce((s, row) => s + row[k], 0) - 1) < 1e-12, 'rank ' + (k + 1) + ' adds to 1');
    // In a star network of two-arm studies the effects against the hub are independent, so the hub is best with
    // probability prod P(effect_k is on the worse side of 0) and worst with prod P(better side).
    const z = [0, 1, 2].map((k) => sign * L.TE[k][hub] / L.seTE[k][hub]);
    const best = z.reduce((p, x) => p * Phi(x), 1), worst = z.reduce((p, x) => p * Phi(-x), 1);
    assert.ok(Math.abs(P[hub][0] - best) < 1e-10, `hub best: ${P[hub][0]} vs ${best}`);
    assert.ok(Math.abs(P[hub][3] - worst) < 1e-10, `hub worst: ${P[hub][3]} vs ${worst}`);
    // and the multivariate normal mode (which is the same model here) agrees within its simulation error
    const mv = D.analyse(rows, { model, smallValues, rankMode: 'mvn', nsim: 200000 }).rank.rows.map((x) => x.prob);
    P.forEach((row, i) => row.forEach((p, k) => assert.ok(Math.abs(p - mv[i][k]) < 5.5 * Math.sqrt(Math.max(p * (1 - p), 1e-6) / 200000) + 1e-6, `rank ${k + 1} of ${r.trts[i]}: ${p} vs mvn ${mv[i][k]}`)));
  });
}

test("star network: R's own simulation (100000 draws) agrees within its simulation error", () => {
  const R = { desirable: [[0.00116, 0.35677, 0.40069, 0.24138], [0.99817, 0.0017, 0.00013, 0], [0.00065, 0.14264, 0.16909, 0.68762], [0.00002, 0.49889, 0.43009, 0.071]],
    undesirable: [[0.24138, 0.40069, 0.35677, 0.00116], [0, 0.00013, 0.0017, 0.99817], [0.68762, 0.16909, 0.14264, 0.00065], [0.071, 0.43009, 0.49889, 0.00002]] };
  const sucraR = { desirable: [0.37257, 0.99934666666666672, 0.15210666666666667, 0.47597666666666666], undesirable: [0.62743, 0.00065333333333333335, 0.84789333333333339, 0.52402333333333329] };
  for (const smallValues of ['desirable', 'undesirable']) {
    const r = D.analyse(rows, { model: 'common', smallValues });
    assert.equal(r.rankError, null);
    r.rank.rows.forEach((row, i) => {
      row.prob.forEach((p, k) => { const z = Math.abs(p - R[smallValues][i][k]) / (Math.sqrt(Math.max(p * (1 - p), 0) / 100000) + 1e-5); assert.ok(z < 4.5, `${smallValues} rank ${k + 1} of ${r.trts[i]}: ${p} vs R ${R[smallValues][i][k]} (z ${z})`); });
      assert.ok(Math.abs(row.sucra - sucraR[smallValues][i]) < 0.004, `${smallValues} SUCRA of ${r.trts[i]}: ${row.sucra} vs R ${sucraR[smallValues][i]}`);
    });
  }
});

test('a variance that is clearly negative is still refused, with the way out', () => {
  assert.throws(() => D.rankogram(['A', 'B', 'C'], [[0, 1, 2], [-1, 0, 1], [-2, -1, 0]], [[0, 1, 1], [1, 0, 3], [1, 3, 0]], {}), /variance that is not positive.*multivariate normal mode/);
});
