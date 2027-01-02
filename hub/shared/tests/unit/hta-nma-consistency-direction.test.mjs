// HTA engine checkConsistency(): a study entered as A vs B was averaged with studies entered as B vs A without changing its
// sign, and the "indirect" estimate was the network estimate, which already holds the direct one.
// Reference: netmeta 3.4-0, netsplit(netmeta(te, se, t1, t2, sm = "MD", random = FALSE), method = "Back-calculation").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js'), AlmMaCore = require('../../../../shared/ma-core.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail, AlmMaCore });

async function run(te, se, t1, t2) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed' });
  // netmeta's TE is t1 minus t2; a contrast here is treatment2 minus treatment1
  e.contrasts = te.map((y, i) => ({ study: 's' + i, treatment1: t2[i], treatment2: t1[i], effect: y, variance: se[i] ** 2, se: se[i] }));
  e.studies = e.contrasts.map(c => c.study); e.treatments = [...new Set([...t1, ...t2])].sort();
  e.contrastCovariances = new Map(); e.rawData = []; e.network = e.buildNetworkStructure();
  e.results = e.runFrequentistNMA();
  return e.checkConsistency();
}
const split = async (...a) => (await run(...a)).nodeSplitting;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-8, `${what}: ${a}, R ${b}`);

test('reversed rows keep their direction, and direct against indirect is netsplit\'s', async () => {
  const rows = await split([0.50, -0.30, 0.40, 0.90, 0.35, -0.20, 0.60], [0.20, 0.25, 0.30, 0.22, 0.28, 0.35, 0.26], [...'ABACCBA'], [...'BACABCB']);
  const R = { 'A vs B': [-0.4691589776, 0.1338784065, 0.1539123079, 0.2815650307],
    'A vs C': [0.4453757225, 0.1774090991, -0.1776955630, 0.2563753221],
    'B vs C': [0.2914634146, 0.2186432666, 0.9145347002, 0.2222552950] }; // R lists B:C, the other way round
  assert.equal(rows.length, 3);
  for (const r of rows) {
    const [d, dse, i, ise] = R[r.comparison];
    near(r.direct.effect, d, r.comparison); near(r.direct.se, dse, r.comparison);
    near(r.indirect.effect, i, r.comparison); near(r.indirect.se, ise, r.comparison);
    near(r.pValue, 0.04566480909, r.comparison);
  }
});

test('a comparison with no indirect route is not tested', async () => {
  const rows = await split([0.5, 0.2], [0.2, 0.3], ['A', 'A'], ['B', 'C']);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.indirect, null);
    assert.equal(row.pValue, null);
    assert.equal(row.inconsistent, false);
  }
});

// netmeta 3.4-0, decomp.design(), "Between designs" (common effect).
test('the overall test is the between-designs Q, not a sum of the z with an assumed correlation', async () => {
  const g = async (...a) => (await run(...a)).globalTest;
  const three = await g([0.50, -0.30, 0.40, 0.90, 0.35, -0.20, 0.60], [0.20, 0.25, 0.30, 0.22, 0.28, 0.35, 0.26], [...'ABACCBA'], [...'BACABCB']);
  near(three.Q, 3.993916296, 'Q'); assert.equal(three.df, 1); near(three.pValue, 0.045664809087, 'p');
  const four = await g([0.52, 0.47, 1.01, 0.55, 0.38, -0.52, 1.45, 0.41], [0.2, 0.25, 0.3, 0.22, 0.28, 0.35, 0.26, 0.3], [...'BACCDBDD'], [...'ABABCCAB']);
  near(four.Q, 4.946755881, 'Q'); assert.equal(four.df, 3); near(four.pValue, 0.175737716547, 'p');
});
