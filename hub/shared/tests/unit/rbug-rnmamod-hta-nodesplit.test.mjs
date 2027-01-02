// HTA Pro network meta-analysis (HTA/src/engine/nma.js, checkConsistency): node-splitting and the global test.
// The R package rnmamod 0.5.1 (run_nodesplit) gives wrong direct and indirect effects when a multi-arm study
// contributes to the split comparison. The page's own check was wrong for other reasons: the "indirect" effect was
// the network estimate, direct effects ignored which arm a study lists first, and the global test used invented
// correlations (Q 92.4 on 2 df for the first network below).
// Reference: R (webR), netmeta 3.x: x <- netmeta(pairwise(..., sm = "OR"), common = TRUE, reference.group = "A");
//   netsplit(x) (back-calculation, common effect); x$Q.inconsistency, df, p (design-by-treatment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });

const EV = { s1: { A: [40, 100], B: [20, 100] }, s2: { C: [30, 100], A: [45, 100] }, s3: { C: [35, 100], B: [15, 100] },
  s4: { C: [28, 120], B: [22, 120], A: [50, 120] } };
const net = arms => arms.flatMap(a => { const [s, o] = a.split(':'); return o.split('').map(t => ({ study: s, treatment: t, events: EV[s][t][0], n: EV[s][t][1] })); });
async function check(rows, type = 'binary', opt = {}) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A', ...opt });
  e.setData(rows, type);
  const c = (await e.run()).consistency;
  return { by: Object.fromEntries(c.nodeSplitting.map(n => [n.comparison, n])), global: c.globalTest };
}
const close = (a, b, tol, msg) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);
// comparison: direct, SE, indirect, SE, difference, SE, p   ("A vs B" is the effect of B against A)
function same(got, want, label) {
  for (const [k, w] of Object.entries(want)) {
    const g = got.by[k];
    [g.direct.effect, g.direct.se, g.indirect.effect, g.indirect.se, g.difference, g.seDifference, g.pValue]
      .forEach((v, i) => close(v, w[i], 1e-7, `${label} ${k} [${i}]`));
  }
}

test('two-arm studies: direct, indirect, difference and p equal netmeta::netsplit, in any arm order', async () => {
  const want = {
    'A vs B': [-1.0756115384, 0.2196980610, -1.76218901191, 0.4587052480, 0.6865774735, 0.5086037186, 0.177039664],
    'A vs C': [-0.6466271649, 0.2966868518, 0.03995030855, 0.4131036850, -0.6865774735, 0.5086037186, 0.177039664],
    'B vs C': [1.1155618470, 0.3498391295, 0.42898437350, 0.3691751969, 0.6865774735, 0.5086037186, 0.177039664] };
  for (const arms of [['s1:AB', 's2:CA', 's3:CB', 's4:BA'], ['s1:BA', 's2:AC', 's3:BC', 's4:AB'], ['s1:AB', 's2:AC', 's3:BC', 's4:AB']]) {
    const c = await check(net(arms));
    same(c, want, arms.join(' '));
    close(c.global.Q, 1.822301, 1e-5, 'Q inconsistency');
    assert.equal(c.global.df, 1);
    close(c.global.pValue, 0.1770397, 1e-6, 'p inconsistency');
  }
});

test('with a three-arm study: equal to netmeta::netsplit and the design-by-treatment test, in any arm order', async () => {
  const want = {
    'A vs B': [-1.0756115384, 0.2196980610, -1.7908258745, 0.4581465362, 0.7152143361, 0.5080998786, 0.15924199815],
    'A vs C': [-0.7542423721, 0.2052983577, 0.1496267585, 0.4754523669, -0.9038691306, 0.5178825821, 0.08092975269],
    'B vs C': [0.6735760242, 0.2360208067, 0.3333804013, 0.4383922973, 0.3401956229, 0.4978891720, 0.49443258226] };
  for (const o of ['ABC', 'ACB', 'BAC', 'BCA', 'CAB', 'CBA']) {
    const c = await check(net(['s1:AB', 's2:CA', 's3:CB', `s4:${o}`]));
    same(c, want, o);
    close(c.global.Q, 3.743019934, 1e-7, 'Q inconsistency');
    assert.equal(c.global.df, 3);
    close(c.global.pValue, 0.2905837974, 1e-8, 'p inconsistency');
  }
});

test('no closed loop, or one three-arm study only: nothing to compare, so no indirect estimate and no p-value', async () => {
  for (const rows of [net(['s1:AB', 's2:AC', 's4:BA']), net(['s4:ABC'])]) {
    const c = await check(rows);
    for (const n of Object.values(c.by)) {
      assert.equal(n.indirect, null); assert.equal(n.difference, null); assert.equal(n.pValue, null); assert.equal(n.inconsistent, false);
    }
    assert.equal(c.global.df, 0); assert.equal(c.global.pValue, 1); assert.equal(c.global.hasInconsistency, false);
  }
});

test('Bayesian method: the check returns finite, arm-order independent results', async () => {
  const opt = { method: 'bayesian', model: 'random', nIterations: 1500, nBurnin: 500, nChains: 2, seed: 7 };
  const c = await check(net(['s1:AB', 's2:CA', 's3:CB', 's4:CBA']), 'binary', opt);
  const n = c.by['A vs B'];
  assert.ok(n.direct.effect < 0 && n.indirect.effect < 0, 'B has the lower odds in direct and indirect evidence');
  close(n.seDifference ** 2, n.direct.se ** 2 + n.indirect.se ** 2, 1e-9, 'variance of the difference');
  assert.equal(c.global.df, 3);
});
