// EVPPI of the pooled effect on draws from the page's DECISION TREE and PARTITIONED SURVIVAL models, against the R packages
// (HTA/validation/pooled-evppi-tree-survival-packages.R: voi::evpi, voi::evppi(so), a base-R natural-spline lm, and voi::evppi(gam) for information).
// Also states, from the Markov and the tree/survival draws together, the tolerance against voi's GAM that is really met.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE } from './_hta_load.mjs';

const { PooledEvppi: E, PooledTree: T, PooledSurvival: S } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/decisionTree.js', 'engine/pooledTree.js', 'engine/partitioned_survival.js', 'engine/pooledSurvival.js', 'engine/pooledEvppi.js'], ['PooledEvppi', 'PooledTree', 'PooledSurvival']);
const here = path.dirname(fileURLToPath(import.meta.url)), val = path.join(here, '../../../../HTA/validation');
const J = (f) => JSON.parse(fs.readFileSync(path.join(val, f), 'utf8'));
const ts = J('pooled-evppi-tree-survival-draws.json'), tsr = J('pooled-evppi-tree-survival-result.json'), mk = J('pooled-evppi-model-draws.json'), mkr = J('pooled-evppi-real-packages-result.json');
const within = (got, want, k) => Math.abs(got - want) <= k * Math.max(1, Math.abs(want));
const sd = (y) => { const m = y.reduce((a, b) => a + b, 0) / y.length; return Math.sqrt(y.reduce((a, b) => a + (b - m) ** 2, 0) / (y.length - 1)); };

test('the package result file covers the six tree and survival cases and passed with no failure and no skip', () => {
  assert.equal(ts.cases.length, 6); assert.equal(tsr.cases.length, 6); assert.equal(tsr.counts.FAIL, 0); assert.equal(tsr.counts.SKIP, 0); assert.ok(tsr.counts.PASS >= 100);
  assert.ok(ts.cases.filter(c => c.name.startsWith('tree')).length === 3 && ts.cases.filter(c => c.name.startsWith('survival')).length === 3);
});

test('the draws in the file ARE what the page models produce (seeded, regenerated here)', () => {
  const byName = Object.fromEntries(ts.cases.map(c => [c.name, c]));
  for (const [name, P] of [['tree_hr_confidence', T], ['survival_pfs_hr_confidence', S], ['survival_os_hr_prediction', S]]) {
    const c = byName[name], d = P.sample(c.spec, c.n, c.seed, c.kind); let worst = 0;
    for (let i = 0; i < 50; i++) { const r = P.run(c.spec, d[i], []); worst = Math.max(worst, Math.abs(d[i].logEffect - c.theta[i]), Math.abs(r.incrementalCost - c.dC[i]) / Math.max(1, Math.abs(c.dC[i])), Math.abs(r.incrementalQaly - c.dQ[i]) / Math.max(1e-9, Math.abs(c.dQ[i]))); }
    assert.ok(worst < 1e-12, name + ' drift ' + worst);
  }
});

test('EVPI equals voi::evpi, the block estimator equals voi::evppi(so) and the regression equals the base-R natural-spline lm, for tree and survival', () => {
  let cells = 0;
  ts.cases.forEach((c, ci) => {
    const r = E.evppiFromDraws(c.theta, c.dC, c.dQ, c.wtp, { df: 5, blocks: 50 }), ref = tsr.cases[ci]; assert.equal(ref.name, c.name); assert.equal(r.errors.length, 0, r.errors.join('|'));
    ref.results.forEach((x, i) => { cells++; const t = (v, k) => k * Math.max(1, Math.abs(v)), w = c.name + ' wtp ' + x.wtp;
      assert.ok(within(r.evpi[i], x.evpi, 1e-10), w + ' evpi ' + r.evpi[i] + ' vs ' + x.evpi); assert.ok(within(r.evppiBlocks[i], x.voiSo, 1e-10), w + ' block vs voi so ' + r.evppiBlocks[i] + ' vs ' + x.voiSo);
      assert.ok(Math.abs(r.evppiBlocks[i] - x.evppiSo) <= t(x.evppiSo, 1e-10), w + ' block vs base R'); assert.ok(Math.abs(r.evppi[i] - x.evppiReg) <= t(x.evppiReg, 1e-8), w + ' regression vs base-R ns lm ' + r.evppi[i] + ' vs ' + x.evppiReg); });
  });
  assert.ok(cells >= 40, 'cells ' + cells);
});

test('against voi::evppi(gam): the tolerance really met, by signal strength, over the Markov, tree and survival draws (information, stated on the page)', () => {
  const groups = { strong: [], smallShare: [], noise: [] };
  [[mk, mkr], [ts, tsr]].forEach(([dr, rs]) => dr.cases.forEach((c, ci) => { const r = E.evppiFromDraws(c.theta, c.dC, c.dQ, c.wtp, { df: 5, blocks: 50 });
    rs.cases[ci].results.forEach((x, i) => { if (!(x.voiGam > 0.01 * x.evpi) || !(x.evpi > 0)) return; const y = c.dC.map((v, k) => x.wtp * c.dQ[k] - v), signal = x.evpi / sd(y), share = x.voiGam / x.evpi, rel = Math.abs(r.evppi[i] - x.voiGam) / x.voiGam;
      (signal < 0.02 ? groups.noise : share >= 0.5 ? groups.strong : groups.smallShare).push(rel); }); }));
  const mx = (a) => a.length ? Math.max(...a) : 0;
  console.log(`vs voi gam: EVPPI >= half of EVPI and EVPI >= 2% of SD(net benefit): ${groups.strong.length} cells, max ${(mx(groups.strong) * 100).toFixed(2)}%; smaller share: ${groups.smallShare.length} cells, max ${(mx(groups.smallShare) * 100).toFixed(1)}%; EVPI below 2% of SD: ${groups.noise.length} cells, max ${(mx(groups.noise) * 100).toFixed(1)}%`);
  assert.ok(groups.strong.length >= 10, 'strong cells ' + groups.strong.length); assert.ok(mx(groups.strong) <= 0.035, 'max relative difference in the strong group ' + mx(groups.strong));
  assert.ok(mx(groups.smallShare) <= 0.2, 'smaller-share group ' + mx(groups.smallShare)); assert.ok(mx(groups.noise) <= 0.8, 'noise group ' + mx(groups.noise));
  assert.ok(mx(groups.noise) > 0.5, 'the noise group really is the bad one (the statement on the page is not vacuous)');
});

test('negative control: the comparison used above fails on a tampered voi number and passes on the true one', () => {
  const c = ts.cases[0], ref = tsr.cases[0].results.find(x => x.evpi > 1), r = E.evppiFromDraws(c.theta, c.dC, c.dQ, c.wtp, { df: 5, blocks: 50 }), i = c.wtp.indexOf(ref.wtp);
  assert.ok(within(r.evpi[i], ref.evpi, 1e-10) && within(r.evppiBlocks[i], ref.voiSo, 1e-10), 'true values pass');
  assert.ok(!within(r.evpi[i], ref.evpi + 1, 1e-10), 'EVPI + 1 fails'); assert.ok(!within(r.evppiBlocks[i], ref.voiSo * 1.0001 + 1e-6, 1e-10), 'voi so * 1.0001 fails');
});
