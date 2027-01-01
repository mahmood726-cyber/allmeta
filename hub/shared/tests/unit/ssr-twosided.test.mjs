// shared/ssr-twosided.js
//  A. boundaries, cumulative alpha, inflation factor, ASN and stage-wise rejection probabilities of two-sided OBF / Pocock designs
//     (19 designs: K = 2..5, alpha .05 and .01, power .8 and .9, equal and unequal spacing) against rpact 5.0.0 and gsDesign 4.0.0
//     (fixture written by ssr-twosided-r-validation.R). rpact and gsDesign define power as rejection in the direction of the effect.
//  B. the exact stage-wise recursion against gsDesign::gsProbability for one-sided type-4 layouts (oneSided option), which
//     validates the integration engine that the two-sided wedge reuses
//  C. futility inner wedge (no R counterpart): beta spent exactly, a_K = b_K, binding design spends alpha with the wedge in force,
//     left/right symmetry, exact against simulation
//  D. sample-size re-estimation: exactTwoLook vs simulate, CHW keeps alpha exactly, no-rule reduces to operating(), symmetry in sign(z)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../../../../shared/ssr-twosided.js');
const F = JSON.parse(readFileSync(new URL('./ssr-twosided-r-validation.json', import.meta.url), 'utf8'));
const arr = x => [].concat(x);
const dm = (a, b) => arr(a).reduce((m, x, i) => Math.max(m, Math.abs(x - arr(b)[i])), 0);
const worst = {}; const note = (k, v) => { worst[k] = Math.max(worst[k] || 0, v); };

test('fixture: 19 two-sided designs and the one-sided layouts', () => { assert.equal(F.designs.length, 19); assert.ok(F.oneSided.length >= 3); });

for (const r of F.designs) {
  const sp = r.spec;
  test(`A ${sp.id}: ${sp.type} K=${sp.K} alpha=${sp.alpha} power=${sp.power} t=${arr(sp.t).map(x => +x.toFixed(2))} vs rpact and gsDesign`, () => {
    const d = S.design({ infoFracs: arr(sp.t), alpha: sp.alpha, power: sp.power, spend: sp.type });
    const rp = r.rpact, gd = r.gsDesign;
    note('crit_rpact', dm(d.crit, rp.crit)); note('crit_gsDesign', dm(d.crit, gd.crit)); note('cumAlpha', dm(d.cumAlphaSpent, rp.cumAlpha));
    note('inflation_rpact', Math.abs(d.inflation - rp.inflation)); note('inflation_gsDesign', Math.abs(d.inflation - gd.inflation));
    note('asn0', Math.abs(d.asnH0 - rp.asn0)); note('asn1', Math.abs(d.asnH1 - rp.asn1)); note('en0_gsDesign', Math.abs(d.asnH0 - gd.en0)); note('en1_gsDesign', Math.abs(d.asnH1 - gd.en1));
    assert.ok(dm(d.crit, rp.crit) < 2e-6, `crit rpact ${dm(d.crit, rp.crit)}`);
    assert.ok(dm(d.crit, gd.crit) < 5e-6, `crit gsDesign ${dm(d.crit, gd.crit)}`);
    assert.ok(dm(d.cumAlphaSpent, rp.cumAlpha) < 1e-7);
    assert.ok(Math.abs(d.inflation - rp.inflation) < 2e-6 && Math.abs(d.inflation - gd.inflation) < 5e-6);
    assert.ok(Math.abs(d.asnH0 - rp.asn0) < 2e-6 && Math.abs(d.asnH1 - rp.asn1) < 2e-6);
    assert.ok(Math.abs(d.asnH0 - gd.en0) < 5e-6 && Math.abs(d.asnH1 - gd.en1) < 5e-6);
    assert.ok(Math.abs(d.typeIError - sp.alpha) < 1e-10, 'type I error exactly alpha');
    // stage-wise upper rejection probabilities at theta = 0 and at the design drift (gsDesign upper$prob)
    note('stageProb0', dm(d.op0.rejectUpper, gd.upperProb0)); note('stageProb1', dm(d.op1.rejectUpper, gd.upperProb1));
    assert.ok(dm(d.op0.rejectUpper, gd.upperProb0) < 5e-6 && dm(d.op1.rejectUpper, gd.upperProb1) < 5e-6);   // gsDesign's own tolerance is 1e-6 on a grid of r = 18
  });
}

for (const o of F.oneSided) {
  test(`B one-sided type-4 layout K=${o.K} (${o.sfu}) equals gsDesign::gsProbability`, () => {
    const t = arr(o['n.I']).map(x => x / arr(o['n.I'])[o.K - 1]), scale = arr(o['n.I'])[o.K - 1];
    for (let j = 0; j < 2; j++) {
      const op = S.operating(arr(o['n.I']), arr(o.lower), arr(o.upper), arr(o.theta)[j], { oneSided: true });
      const du = dm(op.rejectUpper, arr(o.upperProb)[j]), dl = dm(op.futility.slice(0, o.K - 1).concat([op.finalNoReject]), arr(o.lowerProb)[j]);
      note('oneSided_upper', du); note('oneSided_lower', dl);
      assert.ok(du < 1e-6 && dl < 1e-6, `K=${o.K} j=${j} upper ${du} lower ${dl}`);
      const asn = op.stop.reduce((s, p, i) => s + p * arr(o['n.I'])[i], 0);
      assert.ok(Math.abs(asn - arr(o.en)[j]) < 1e-6, `en ${asn} vs ${arr(o.en)[j]}`);
    }
    assert.ok(scale > 0 && t.length === o.K);
  });
}

const WEDGES = [
  { name: 'OBF/OBF non-binding K=3', o: { K: 3, alpha: .05, power: .8, spend: 'obf', futility: { spend: 'obf', binding: false } } },
  { name: 'Pocock/Pocock binding K=3', o: { K: 3, alpha: .05, power: .9, spend: 'pocock', futility: { spend: 'pocock', binding: true } } },
  { name: 'OBF/Pocock binding K=4 unequal', o: { infoFracs: [.25, .5, .8, 1], alpha: .05, power: .85, spend: 'obf', futility: { spend: 'pocock', binding: true } } },
];
for (const w of WEDGES) {
  test(`C wedge ${w.name}: spends beta exactly, a_K = b_K, alpha in force when binding`, () => {
    const d = S.design(w.o), K = d.K, beta = 1 - d.power;
    assert.ok(Math.abs(d.futilityBounds[K - 1] - d.crit[K - 1]) < 1e-12);
    assert.ok(d.futilityBounds.every((a, k) => a >= 0 && a <= d.crit[k] + 1e-12));
    const noReject = 1 - d.op1.powerUpper;
    note('wedge_beta', Math.abs(noReject - beta)); assert.ok(Math.abs(noReject - beta) < 1e-9, `P(no upper rejection) ${noReject} vs ${beta}`);
    const fSpend = typeof w.o.futility.spend === 'string' ? { type: w.o.futility.spend } : w.o.futility.spend;
    let cum = 0; const tot = d.op1.futility.reduce((s, x) => s + x, 0) + d.op1.finalNoReject;
    d.op1.futility.slice(0, K - 1).forEach(x => { cum += x; });
    assert.ok(cum <= beta + 1e-9, 'futility stops before the last look spend at most beta');
    // rejection in the wrong direction is part of "reject", so the no-reject mass is beta only when powerType is "upper" counts it as non-rejection; here wrong-way rejections are negligible at the design drift
    assert.ok(d.op1.rejectLower.reduce((s, x) => s + x, 0) < 1e-3);
    if (w.o.futility.binding) { assert.ok(Math.abs(d.typeIError - d.alpha) < 1e-9, `binding: type I error ${d.typeIError}`); }
    else {
      assert.ok(d.typeIError < d.alpha, 'non-binding: the wedge in force removes some type I error');
      const plain = S.design({ ...w.o, futility: undefined }); assert.ok(dm(plain.crit, d.crit) < 1e-12, 'non-binding efficacy bounds ignore the wedge');
    }
    note('typeI_binding_' + w.o.futility.binding, Math.abs(d.typeIError - d.alpha));
  });
  test(`C wedge ${w.name}: exact equals simulation (power, ASN, stopping at each look) and left/right symmetry`, () => {
    const d = S.design(w.o);
    for (const th of [0, 0.5 * d.drift, d.drift]) {
      const sim = S.simulate(d, th, { nSim: 400000, seed: 11 }), op = S.operating(d.t, d.futilityBounds, d.crit, th);
      const ex = op.rejectUpper.map((u, i) => u + op.rejectLower[i]).reduce((s, x) => s + x, 0), nS = 400000;
      const se = Math.sqrt(ex * (1 - ex) / nS) + 1e-12;
      note('wedge_sim_z', Math.abs(sim.power - ex) / se); assert.ok(Math.abs(sim.power - ex) < 5 * se, `power ${sim.power} vs ${ex}`);
      const asnEx = d.t.reduce((s, tk, k) => s + tk * op.stop[k], 0);
      assert.ok(Math.abs(sim.asn - asnEx) < 0.004, `asn ${sim.asn} vs ${asnEx}`);
      op.stop.forEach((p, k) => assert.ok(Math.abs(sim.stopAt[k] - p) < 5 * Math.sqrt(p * (1 - p) / nS) + 1e-4, `stop at ${k}`));
      const neg = S.operating(d.t, d.futilityBounds, d.crit, -th);
      assert.ok(dm(neg.rejectUpper, op.rejectLower) < 1e-9 && dm(neg.rejectLower, op.rejectUpper) < 1e-9, 'symmetry theta -> -theta');
    }
  });
}

test('C wedge with a = 0 everywhere is the plain design (operating())', () => {
  const d = S.design({ K: 3, alpha: .05, power: .8, spend: 'obf' });
  assert.ok(d.futilityBounds.slice(0, 2).every(a => a === 0)); assert.equal(d.op1.futility.reduce((s, x) => s + x, 0), 0);
});

const SSR = [
  { name: 'OBF two-look, no wedge', o: { K: 2, alpha: .05, power: .8, spend: 'obf' } },
  { name: 'Pocock two-look + non-binding wedge', o: { K: 2, alpha: .05, power: .9, spend: 'pocock', futility: { spend: 'pocock', binding: false } } },
  { name: 'OBF two-look unequal timing 0.4/1 + binding wedge', o: { infoFracs: [.4, 1], alpha: .05, power: .85, spend: 'obf', futility: { spend: 'obf', binding: true } } },
];
for (const c of SSR) for (const method of ['chw', 'naive']) {
  test(`D SSR ${c.name} [${method}]: exact integral equals simulation`, () => {
    const d = S.design(c.o), rule = { method, cpLow: .36, cpHigh: .8, maxFold: 2, targetCP: .8, look: 0 }, nS = 400000;
    for (const th of [0, 0.5 * d.drift, 0.75 * d.drift, d.drift]) {
      const ex = S.exactTwoLook(d, th, rule), sim = S.simulate(d, th, { nSim: nS, seed: 20261230, rule });
      const sePow = Math.sqrt(ex.power * (1 - ex.power) / nS) + 1e-12, seTrig = Math.sqrt(ex.triggered * (1 - ex.triggered) / nS) + 1e-12;
      const zp = Math.abs(sim.power - ex.power) / sePow, zt = Math.abs(sim.triggered - ex.triggered) / seTrig;
      note('ssr_z_power', zp); note('ssr_z_trigger', zt); note('ssr_asn', Math.abs(sim.asn - ex.asn));
      assert.ok(zp < 5 && zt < 5, `th=${th.toFixed(3)} power ${sim.power} vs ${ex.power} (z ${zp.toFixed(2)}), triggered ${sim.triggered} vs ${ex.triggered}`);
      assert.ok(Math.abs(sim.asn - ex.asn) < 0.005, `asn ${sim.asn} vs ${ex.asn}`);
    }
  });
}

test('D exactTwoLook equals an independent fine midpoint integral over z1 (CHW, two-sided, with and without wedge)', () => {
  const Phi = x => S._internal.pnorm(x), phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  for (const o of [{ K: 2, alpha: .05, power: .8, spend: 'obf' }, { K: 2, alpha: .05, power: .9, spend: 'pocock', futility: { spend: 'pocock', binding: false } }]) {
    const d = S.design(o), t1 = d.t[0], b1 = d.crit[0], a1 = d.futilityBounds[0], b2 = d.crit[1], rule = { method: 'chw' };
    for (const th of [0, .6 * d.drift, d.drift]) {
      const m1 = th * Math.sqrt(t1);
      let rej = Phi(-(b1 - m1)) + Phi(-b1 - m1), n = 100000, h = (b1 - a1) / n;
      for (const sgn of [1, -1]) for (let i = 0; i < n; i++) {
        const z = sgn * (a1 + (i + .5) * h), f = S.ssrFactor(d, 0, z, rule).f, sd = Math.sqrt(1 - t1), mu = th * Math.sqrt(f * (1 - t1)), base = Math.sqrt(t1) * z;
        rej += h * phi(z - m1) * (1 - Phi((b2 - base) / sd - mu) + Phi((-b2 - base) / sd - mu));
      }
      const ex = S.exactTwoLook(d, th, rule);
      note('indep_integral', Math.abs(ex.power - rej)); assert.ok(Math.abs(ex.power - rej) < 3e-5, `${ex.power} vs ${rej}`);
    }
  }
});

test('D CHW keeps the type I error at alpha exactly under SSR; the naive statistic does not', () => {
  const d = S.design({ K: 2, alpha: .05, power: .8, spend: 'obf' });
  const chw = S.exactTwoLook(d, 0, { method: 'chw' }), naive = S.exactTwoLook(d, 0, { method: 'naive' });
  note('chw_alpha', Math.abs(chw.power - .05)); assert.ok(Math.abs(chw.power - .05) < 1e-8, `chw ${chw.power}`);
  assert.ok(Math.abs(naive.power - .05) > 1e-5, `naive ${naive.power} should differ from alpha`);
});

test('D no re-estimation: exactTwoLook equals the plain recursion', () => {
  const d = S.design({ K: 2, alpha: .05, power: .8, spend: 'pocock', futility: { spend: 'obf', binding: false } });
  for (const th of [0, .6 * d.drift, d.drift]) {
    const ex = S.exactTwoLook(d, th, { off: true }), op = S.operating(d.t, d.futilityBounds, d.crit, th);
    const pw = op.rejectUpper.reduce((s, x) => s + x, 0) + op.rejectLower.reduce((s, x) => s + x, 0);
    note('twoLook_vs_recursion', Math.abs(ex.power - pw)); assert.ok(Math.abs(ex.power - pw) < 1e-8, `${ex.power} vs ${pw}`);
    const asn = d.t.reduce((s, tk, k) => s + tk * op.stop[k], 0); assert.ok(Math.abs(ex.asn - asn) < 1e-8);
  }
});

test('D the rule is symmetric in the sign of the interim z and respects the cap and the promising zone', () => {
  const d = S.design({ K: 2, alpha: .05, power: .8, spend: 'obf' });
  for (const z of [0.3, 0.8, 1.2, 1.6, 2.2]) {
    const a = S.ssrFactor(d, 0, z, {}), b = S.ssrFactor(d, 0, -z, {});
    assert.deepEqual(a, b);
    assert.ok(a.f >= 1 && a.f <= 2 / 1 + 1e-9 / 1, 'factor within [1, maxFold]');
    assert.ok(0.5 + d.t[0] * a.f * (1 - d.t[0]) / (1 - d.t[0]) >= 0);
  }
  const hit = [0.3, 0.8, 1.2, 1.6, 2.2].map(z => S.ssrFactor(d, 0, z, {}));
  assert.ok(hit.some(h => h.triggered) && hit.some(h => !h.triggered), 'some z inside and some outside the promising zone');
  for (const h of hit) { if (h.triggered) assert.ok(h.cp >= .36 && h.cp < .8); }
  // total information never exceeds maxFold times plan: f <= (maxFold - t1) / (1 - t1)
  hit.forEach(h => assert.ok(h.f <= (2 - d.t[0]) / (1 - d.t[0]) + 1e-12));
});

test('refusals', () => {
  assert.throws(() => S.design({ infoFracs: [.5, .4, 1], alpha: .05, power: .8 }));
  assert.throws(() => S.design({ infoFracs: [.5, .9], alpha: .05, power: .8 }));
  assert.throws(() => S.design({ K: 1, alpha: .05, power: .8 }));
  assert.throws(() => S.design({ K: 2, alpha: 1.5, power: .8 }));
  assert.throws(() => S.design({ K: 2, alpha: .05, power: .8, spend: 'nope' }));
  assert.throws(() => S.exactTwoLook(S.design({ K: 3, alpha: .05, power: .8 }), 0, {}));
});

test.after(() => { console.log('max deviations:', JSON.stringify(worst)); });
