// HTA mcda.js and networkMCDA.js against base R (hta-mcda-r-validation.R):
// additive value model, rank-sum weights, dominance and one-way weight
// sensitivity are deterministic and must match to rounding; SMAA rank
// acceptability and probabilistic treatment ranking are simulations and must
// lie within 4.5 standard errors of the R reference (exact quadrature for two
// criteria, 20,000 draws otherwise).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const H = loadHTA([...CORE, 'engine/mcda.js', 'engine/networkMCDA.js'], ['MCDAEngine', 'NetworkMCDAEngine']);
const fx = readFixture('hta-mcda-r-validation.json');
const NSIM = 40000;
const setup = p => {
  const C = p.lo.length, A = p.values.length;
  const criteria = p.lo.map((lo, j) => ({ name: `c${j + 1}`, direction: p.dir[j], scale: [lo, p.hi[j]] }));
  const alternatives = p.values.map((row, i) => ({ name: `T${i + 1}`, values: Object.fromEntries(row.map((v, j) => [`c${j + 1}`, v])) }));
  const weights = Object.fromEntries(p.weights.map((w, j) => [`c${j + 1}`, w]));
  return { C, A, criteria, alternatives, weights };
};
const close = (got, want, tol, msg) => assert.ok(Math.abs(got - want) <= tol, `${msg}: ${got} vs R ${want}`);
const zOK = (got, want, n1, n2, msg) => {
  const se = Math.sqrt(Math.max(want * (1 - want), 1e-4) * (1 / n1 + (n2 ? 1 / n2 : 0)));
  assert.ok(Math.abs(got - want) < 4.5 * se, `${msg}: ${got} vs R ${want}`);
};

test('weighted sum: normalised values, scores and ranks', () => {
  fx.problems.forEach((p, s) => {
    const { criteria, alternatives, weights } = setup(p);
    const res = Array.from(new H.MCDAEngine().weightedSum(alternatives, criteria, weights));
    assert.equal(res.length, alternatives.length);
    for (const r of res) {
      const i = +r.name.slice(1) - 1;
      p.norm[i].forEach((v, j) => close(r.normalizedValues[`c${j + 1}`], v, 1e-13, `problem ${s + 1} ${r.name} c${j + 1}`));
      close(r.score, p.score[i], 1e-13, `problem ${s + 1} ${r.name} score`);
      assert.equal(r.rank, p.rank[i], `problem ${s + 1} ${r.name} rank`);
    }
  });
});

test('rank-sum weights, dominance and one-way weight sensitivity', () => {
  fx.problems.forEach((p, s) => {
    const { criteria, alternatives, weights, A } = setup(p);
    const e = new H.MCDAEngine();
    const w = e.swingWeight(p.ranks.map((rank, j) => ({ criterion: `c${j + 1}`, rank })));
    p.rankSumWeights.forEach((v, j) => close(w[`c${j + 1}`], v, 1e-14, `problem ${s + 1} rank-sum weight ${j + 1}`));
    const dom = Array.from(e.detectDominance(alternatives, criteria));
    const got = new Array(A).fill(-1);
    for (const d of dom) got[+d.name.slice(1) - 1] = +d.dominatedBy.slice(1) - 1;
    assert.deepEqual(got, p.dominatedBy, `problem ${s + 1} dominance`);
    const sens = e.weightSensitivity(alternatives, criteria, weights, `c${p.target + 1}`, 20);
    p.sens.forEach((row, i) => row.forEach((v, a) => close(sens.scores[`T${a + 1}`][i], v, 1e-13, `problem ${s + 1} sensitivity step ${i} T${a + 1}`)));
  });
});

test('SMAA rank acceptability and central weights', () => {
  fx.problems.forEach((p, s) => {
    const { criteria, alternatives, C } = setup(p);
    const dists = p.shape.map((a, j) => ({ criterion: `c${j + 1}`, dist: { type: 'gamma', shape: a, scale: 1 } }));
    const res = Array.from(new H.MCDAEngine({ seed: 2026 }).rankAcceptability(alternatives, criteria, dists, NSIM));
    res.forEach((r, i) => {
      Array.from(r.rankProb).forEach((v, k) => zOK(v, p.racc[i][k], NSIM, p.nref, `problem ${s + 1} ${r.name} P(rank ${k + 1})`));
      if (C === 2 && p.racc[i][0] > 0.02) close(r.centralWeight.c1, p.centralW1[i], 0.01, `problem ${s + 1} ${r.name} central weight`);
    });
  });
});

test('network MCDA: evaluation and probabilistic ranking', () => {
  fx.problems.forEach((p, s) => {
    const { criteria, alternatives, weights, A } = setup(p);
    const names = alternatives.map(a => a.name);
    const nma = { treatments: names, effects: {}, uncertainty: {} };
    criteria.forEach((c, j) => {
      nma.effects[c.name] = Object.fromEntries(names.map((n, i) => [n, p.values[i][j]]));
      nma.uncertainty[c.name] = Object.fromEntries(names.map((n, i) => [n, p.se[i][j]]));
    });
    const e = new H.NetworkMCDAEngine({ seed: 2026 });
    const ev = e.evaluate(nma, criteria, weights);
    for (const r of Array.from(ev.rankings)) {
      const i = +r.name.slice(1) - 1;
      close(r.score, p.score[i], 1e-13, `problem ${s + 1} ${r.name} score`);
      assert.equal(r.rank, p.rank[i], `problem ${s + 1} ${r.name} rank`);
    }
    const got = new Array(A).fill(-1);
    for (const d of Array.from(ev.dominance)) got[+d.dominated.slice(1) - 1] = +d.by.slice(1) - 1;
    // The same treatments are dominated; when several dominate one, this engine
    // names the best-scoring dominator and R the first, so check the one named does dominate.
    assert.deepEqual(got.map(d => d >= 0), p.dominatedBy.map(d => d >= 0), `problem ${s + 1} dominated set`);
    got.forEach((d, i) => { if (d < 0) return;
      assert.ok(p.norm[d].every((v, j) => v >= p.norm[i][j] - 1e-12) && p.norm[d].some((v, j) => v > p.norm[i][j] + 1e-12), `problem ${s + 1}: T${d + 1} dominates T${i + 1}`); });
    const pr = Array.from(e.probabilisticRanking(nma, criteria, weights, NSIM).treatments);
    pr.forEach((t, i) => {
      Array.from(t.rankProb).forEach((v, k) => zOK(v, p.prank[i][k], NSIM, 20000, `problem ${s + 1} ${t.name} P(rank ${k + 1})`));
      close(t.meanRank, p.prank[i].reduce((a, v, k) => a + v * (k + 1), 0), 0.03, `problem ${s + 1} ${t.name} mean rank`);
    });
  });
});

test('two treatments on one criterion: P(best) is the normal probability', () => {
  const x = fx.exact2;
  const nma = { treatments: ['T1', 'T2'], effects: { c1: { T1: x.m[0], T2: x.m[1] } }, uncertainty: { c1: { T1: x.se[0], T2: x.se[1] } } };
  const pr = Array.from(new H.NetworkMCDAEngine({ seed: 7 }).probabilisticRanking(nma, [{ name: 'c1', direction: 'maximize', scale: [0, 20] }], { c1: 1 }, NSIM).treatments);
  pr.forEach((t, i) => zOK(t.bestProb, x.pbest[i], NSIM, 0, `${t.name} P(best)`));
});
