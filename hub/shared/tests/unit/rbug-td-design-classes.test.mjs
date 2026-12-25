// Trial-design package register (rpact 5.0.0, gsDesign 4.0.0; see ALLMETA_VS_TRIAL_DESIGN_PACKAGES.md), classes other
// than close looks. Each test names the register row whose fault the gsdesign page's engine does not show on these inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { exactGs, sum } from './_gs-exact-oracle.mjs';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/gsdesign.js');
const SS = require('../../../../shared/gsd-sample-size.js');

test('G8 (gsDesign(k = 1) always stops): one look is the fixed design for every design type', () => {
  const base = { alpha: 0.025, infoFracs: [1], spend: 'obf', beta: 0.1 };
  const one = G.boundaries({ ...base, twoSided: false, futility: 'none' });
  assert.ok(Math.abs(one[0].z_eff - 1.959963984540054) < 1e-9); assert.ok(Math.abs(one.design.nI[0] - 1) < 1e-9);
  const two = G.boundaries({ ...base, alpha: 0.05, twoSided: true, futility: 'none' });
  assert.ok(Math.abs(two[0].z_eff - 1.959963984540054) < 1e-9);
  for (const binding of [true, false]) {
    const f = G.boundaries({ ...base, twoSided: false, futility: 'betaspend', futSpend: 'hsd', futParam: -2, binding });
    assert.ok(Math.abs(f[0].z_eff - 1.959963984540054) < 1e-6); assert.ok(Math.abs(f.design.nI[0] - 1) < 1e-6);
  }
});

test('G2 (nBinomial / nNormal: size symmetric in direction, power one-tailed): fixed-design sizes do not depend on direction', () => {
  // gsDesign 4.0.0: nBinomial(p1 = .2, p2 = .3) = nBinomial(p1 = .3, p2 = .2) = 783.8941313; nNormal(delta1 = +-1, sd = 2) = 168.118769
  const nb = SS.nBinomial({ alpha: 0.025, beta: 0.1, ratio: 1, p1: 0.2, p2: 0.3 });
  assert.ok(Math.abs(nb - 783.8941313) < 1e-6); assert.equal(nb, SS.nBinomial({ alpha: 0.025, beta: 0.1, ratio: 1, p1: 0.3, p2: 0.2 }));
  const nn = SS.nNormal({ alpha: 0.025, beta: 0.1, ratio: 1, delta1: -1, sd: 2 });
  assert.ok(Math.abs(nn - 168.118769) < 1e-6); assert.equal(nn, SS.nNormal({ alpha: 0.025, beta: 0.1, ratio: 1, delta1: 1, sd: 2 }));
  // gsDesign 4.0.0 nEvents: 161.0686 (ratio 1) and 181.2022 (ratio 2 or 0.5) for hr 0.6 and for 1 / 0.6
  for (const hr of [0.6, 1 / 0.6]) {
    assert.ok(Math.abs(SS.nEvents({ alpha: 0.025, beta: 0.1, ratio: 1, hr }) - 161.0686) < 5e-5);
    for (const ratio of [2, 0.5]) assert.ok(Math.abs(SS.nEvents({ alpha: 0.025, beta: 0.1, ratio, hr }) - 181.2022) < 5e-5);
  }
  // unequal allocation: gsDesign 4.0.0 nBinomial(p1 = .2, p2 = .3, ratio = 2) = 888.800718
  assert.ok(Math.abs(SS.nBinomial({ alpha: 0.025, beta: 0.1, ratio: 2, p1: 0.2, p2: 0.3 }) - 888.800718) < 1e-5);
});

test('G2, power side: the design sized for an effect has the stated power at that effect (exact), one- and two-sided', () => {
  for (const twoSided of [false, true]) {
    const r = SS.size({ alpha: twoSided ? 0.05 : 0.025, infoFracs: [0.5, 1], spend: 'obf', twoSided, futility: 'none', beta: 0.1 },
      { type: 'binary', ratio: 1, p1: 0.2, p2: 0.3 });
    const d = r.design, e = exactGs(d.nI, d.upper.bound, d.lower ? d.lower.bound : null, d.delta);
    assert.ok(Math.abs(sum(e.up) - 0.9) < 2e-5, `${twoSided}: ${sum(e.up)}`);
    assert.ok(r.nMax > 783.89 && r.nMax < 800);
  }
});

test('G13 (ssrCP does no re-estimation for one-sided designs without a lower bound): re-estimation runs for test.type 1', () => {
  const d = G.design({ testType: 1, alpha: 0.025, beta: 0.1, timing: [0.5, 1], sfu: { family: 'LDOF', param: 1 } }), sd = G.simDesignFrom(d);
  const o = { alternative: [0.3], stDev: 1, plannedSubjects: [100, 200], minNumberOfSubjectsPerStage: [100, 50],
    maxNumberOfSubjectsPerStage: [100, 400], maxNumberOfIterations: 20000, seed: 1 };
  const fixed = G.simulateMeans(sd, { ...o, conditionalPower: NaN })[0], ssr = G.simulateMeans(sd, { ...o, conditionalPower: 0.9 })[0];
  assert.equal(fixed.sampleSizes[1], 100);
  assert.ok(ssr.sampleSizes[1] > 200 && ssr.sampleSizes[1] < 400, String(ssr.sampleSizes[1]));   // 266.7 with this seed
  assert.ok(ssr.overallReject > fixed.overallReject + 0.15);
  // the inverse-normal test keeps the type I error under re-estimation (400,000 trials; Monte Carlo SE 0.00025)
  const h0 = G.simulateMeans(sd, { ...o, alternative: [0], conditionalPower: 0.9, maxNumberOfIterations: 400000, seed: 7 })[0];
  assert.ok(Math.abs(h0.overallReject - 0.025) < 0.001, String(h0.overallReject));
});

test('R7 (conditional rejection probability slightly below 0): conditional power stays inside [0, 1] for extreme interim z', () => {
  for (const z of [-40, -20, -10, -8, -3, 0, 3, 8, 10, 20, 40]) for (const theta of [null, 0, 3]) {
    const cp = G.conditionalPower(z, 0.5, 1.97, theta);
    assert.ok(cp >= 0 && cp <= 1, `z ${z} theta ${theta}: ${cp}`);
  }
  assert.equal(G.conditionalPower(-40, 0.5, 1.97, null), 0); assert.equal(G.conditionalPower(40, 0.5, 1.97, null), 1);
});

test('G7 (sfXG2 / sfXG3 return NaN for negative t): spending is 0 at t <= 0, alpha at t >= 1, and bad fractions are refused', () => {
  for (const family of ['LDOF', 'LDPocock', 'Power', 'HSD']) {
    const sf = G.sf[family], g = family === 'HSD' ? -4 : 1;
    assert.equal(sf(0.025, -0.1, g), 0); assert.equal(sf(0.025, 0, g), 0);
    assert.ok(Math.abs(sf(0.025, 1, g) - 0.025) < 1e-12, `${family} at 1: ${sf(0.025, 1, g)}`);
    assert.equal(sf(0.025, 1.5, g), sf(0.025, 1, g));
    assert.throws(() => G.design({ testType: 1, timing: [-0.1, 0.5, 1], sfu: { family, param: 1 } }), /timing must be increasing and > 0/);
    assert.throws(() => G.design({ testType: 1, timing: [0, 0.5, 1], sfu: { family, param: 1 } }), /timing must be increasing and > 0/);
    assert.throws(() => G.design({ testType: 1, timing: [0.5, 1.5], sfu: { family, param: 1 } }), /timing must end at 1/);
  }
});

test('standard designs spend the stated alpha and reach the stated power (exact), design types 1 to 4, K = 2 to 10', () => {
  const fams = [['obf', 1], ['pocock', 1], ['power', 2], ['hsd', -4], ['hsd', 1]];
  for (const K of [2, 3, 5, 10]) for (const [spend, param] of fams) {
    const fr = Array.from({ length: K }, (_, i) => (i + 1) / K);
    for (const o of [{ twoSided: false, futility: 'none' }, { twoSided: true, futility: 'none' },
      { twoSided: false, futility: 'betaspend', futSpend: 'hsd', futParam: -2, binding: false },
      { twoSided: false, futility: 'betaspend', futSpend: 'hsd', futParam: -2, binding: true }]) {
      const rows = G.boundaries({ alpha: o.twoSided ? 0.05 : 0.025, infoFracs: fr, spend, param, beta: 0.1, ...o }), d = rows.design;
      const lower = d.lower ? d.lower.bound : null;
      const a0 = sum(exactGs(d.nI, d.upper.bound, d.testType === 2 || d.testType === 3 ? lower : null).up);
      const pw = sum(exactGs(d.nI, d.upper.bound, lower, d.delta).up);
      assert.ok(Math.abs(a0 - 0.025) < 3e-6, `K ${K} ${spend} type ${d.testType}: alpha ${a0}`);
      assert.ok(Math.abs(pw - 0.9) < 2e-5, `K ${K} ${spend} type ${d.testType}: power ${pw}`);
    }
  }
});
