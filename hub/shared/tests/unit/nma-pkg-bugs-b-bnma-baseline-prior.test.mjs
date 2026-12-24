// bayesian-nma MCMC panel: the answer must not depend on where zero sits on the outcome scale.
// Class: "location or unit of the outcome changes the result" (23 Dec audit of NMA packages: pcnetmeta P01, gemtc G02).
// Before the fix the study baselines had the prior N(0, (15 x om.scale)^2), where om.scale is the largest DIFFERENCE
// between two arms. When the baselines sit far from 0 on that scale (rare events, body weight in grams, any
// outcome measured from a distant origin) the prior pulled each baseline towards 0 and the treatment effect absorbed
// the pull: rare events gave log OR -0.115 where the data say +0.078; adding 5000 to every mean moved a mean
// difference from 0.0093 to 0.39.
// Expected values are closed forms (inverse-variance weights, Mantel-Haenszel-free crude log odds ratio).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../../../../bayesian-nma/mcmc-panel.js');
const E = require('../../../../bayesian-nma/mcmc-engine.js');
const RUN = { nChain: 4, nAdapt: 2000, nIter: 20000, seed: 1, linearModel: 'fixed' };

const base = [[1, 'A', .010], [1, 'B', .020], [2, 'A', .012], [2, 'B', .021], [3, 'A', .011], [3, 'B', .022], [4, 'B', .02], [4, 'C', .035], [5, 'A', .01], [5, 'C', .03]];
const text = (scale, shift) => base.map(r => `${r[0]}, ${r[1]}, ${r[2] * scale + shift}, ${0.02 * scale}, 50`).join('\n');

test('arm means: adding a constant to every mean leaves the mean differences where they were', () => {
  const ref = P.analyse(text(1, 0), 'normal', RUN);
  for (const shift of [50, 5000, -5000, 1e6]) {
    const r = P.analyse(text(1, shift), 'normal', RUN);
    r.vsRef.forEach((c, i) => {
      const z = Math.abs(c.mean - ref.vsRef[i].mean) / ref.vsRef[i].sd;
      assert.ok(z < 0.1, `shift ${shift}: ${c.name} ${c.mean} vs ${ref.vsRef[i].mean} (${z.toFixed(2)} posterior SDs away)`);
      assert.ok(Math.abs(c.sd / ref.vsRef[i].sd - 1) < 0.05, `shift ${shift}: ${c.name} sd`);
    });
    assert.ok(Math.abs(r.dic.Dbar - ref.dic.Dbar) < 0.5, `shift ${shift}: residual deviance ${r.dic.Dbar} vs ${ref.dic.Dbar}`);
  }
});

test('arm means: shift and rescale together (x1000, +5000) only rescale the answer', () => {
  const ref = P.analyse(text(1, 0), 'normal', { ...RUN, linearModel: 'random' });
  const r = P.analyse(text(1000, 5000), 'normal', { ...RUN, linearModel: 'random' });
  r.vsRef.forEach((c, i) => assert.ok(Math.abs(c.mean / 1000 - ref.vsRef[i].mean) / ref.vsRef[i].sd < 0.1, `${c.name}: ${c.mean / 1000} vs ${ref.vsRef[i].mean}`));
  assert.ok(Math.abs(r.sd.mean / 1000 / ref.sd.mean - 1) < 0.1, 'heterogeneity SD rescales');
});

test('arm means far from zero: the fixed-effect answer is the inverse-variance mean of the differences', () => {
  // body weight in grams, two studies; variance of each difference 2 * se^2
  const r = P.analyse('1, A, 70000, 200\n1, B, 70500, 200\n2, A, 71000, 250\n2, B, 71400, 250', 'normal', RUN);
  const w1 = 1 / 80000, w2 = 1 / 125000, expected = (500 * w1 + 400 * w2) / (w1 + w2), se = Math.sqrt(1 / (w1 + w2));
  assert.ok(Math.abs(r.vsRef[0].mean - expected) < 0.05 * se, `${r.vsRef[0].mean} vs ${expected}`);
  assert.ok(Math.abs(r.vsRef[0].sd / se - 1) < 0.03, `sd ${r.vsRef[0].sd} vs ${se}`);
});

test('rare events with a small effect: the log odds ratio keeps its sign and size', () => {
  let t = '', a = 0, b = 0;
  for (let i = 1; i <= 4; i++) { t += `${i}, A, ${10 + i}, 1000\n${i}, B, ${11 + i}, 1000\n`; a += 10 + i; b += 11 + i; }
  const crude = Math.log((b / (4000 - b)) / (a / (4000 - a)));           // 0.078: the four studies have equal arms
  const r = P.analyse(t, 'binom', RUN);
  assert.ok(Math.abs(r.vsRef[0].mean - crude) < 0.02, `log OR ${r.vsRef[0].mean} vs crude ${crude}`);
});

test('the engine can still be given gemtc\'s own baseline prior, and reports the prior it used', () => {
  const parsed = P.parse(text(1, 5000), 'normal');
  const wide = E.model(P.toData(parsed), { likelihood: 'normal', linearModel: 'fixed' });
  const gem = E.model(P.toData(parsed), { likelihood: 'normal', linearModel: 'fixed', baselinePrior: 'gemtc' });
  assert.equal(gem.muPriorSd, gem.rePriorSd);
  assert.ok(wide.muPriorSd > 15 * 5000 && wide.rePriorSd === gem.rePriorSd, 'effects keep gemtc\'s prior; only the baselines change');
  assert.throws(() => E.model(P.toData(parsed), { likelihood: 'normal', baselinePrior: 'nonsense' }), /baseline prior/);
  const rep = P.analyse(text(1, 5000), 'normal', RUN);
  assert.equal(rep.baselinePriorSd, wide.muPriorSd);
  assert.match(P.toCSV(rep), /prior sd of study baselines/);
  assert.match(P.rScript(parsed, RUN), /Study baselines: gemtc/);
});
