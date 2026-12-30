// shared/effect-scale-design.js against rpact 5.0.0 and gsDesign 4.0.0 (fixture from effect-scale-design-r-validation.R):
// 14 designs (5 hazard-ratio, 5 rate, 4 mean; 11 group-sequential incl. OBF K=2..5, Pocock K=3..4, one- and two-sided,
// allocation ratios 0.5, 1, 2). Checked: fixed size vs rpact getSampleSize* and gsDesign nEvents/nBinomial/nNormal,
// the inflation factor recomputed from rpact's critical values, group-sequential maximum size, and the power of the design
// at rpact's maximum size (rpact getPower*, group-sequential). Freedman is reported as a deliberate difference.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../../../../shared/effect-scale-design.js');
const F = JSON.parse(readFileSync(new URL('./effect-scale-design-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const worst = {}; const note = (k, v) => { worst[k] = Math.max(worst[k] || 0, v); };
const arr = x => [].concat(x);
const cfgOf = s => {
  const base = { alpha: s.alpha, sided: s.sided, power: s.power, allocRatio: s.r };
  return s.ep === 'tte' ? { ...base, endpoint: 'tte', hazardRatio: s.hr } : s.ep === 'binary' ? { ...base, endpoint: 'binary', controlRate: s.p0, oddsRatio: s.or } : { ...base, endpoint: 'continuous', delta: s.delta, sd: s.sd };
};

test('fixture: 14 designs', () => { assert.equal(F.designs.length, 14); assert.equal(F.designs.filter(d => d.gsCrit).length, 11); });

for (const d of F.designs) {
  const s = d.spec, cfg = cfgOf(s);
  test(`${s.id} ${s.ep}: fixed size equals rpact and gsDesign`, () => {
    const f = E.fixedSize(cfg), gd = d.gsDesign.nEvents ?? d.gsDesign.nBinomial ?? d.gsDesign.nNormal;
    note('fixed_rpact', rel(f.n, d.rpact.nFixed)); note('fixed_gsDesign', rel(f.n, gd));
    assert.ok(rel(f.n, d.rpact.nFixed) < 1e-9, `${f.n} vs ${d.rpact.nFixed}`);
    assert.ok(rel(f.n, gd) < 1e-9, `${f.n} vs gsDesign ${gd}`);
    if (s.ep === 'binary') assert.ok(rel(d.p1, E.fixedSize({ ...cfg, oddsRatio: s.or }).p1) < 1e-12);
  });
  test(`${s.id} ${s.ep}: power of the fixed design at 0.8 x size equals rpact getPower*`, () => {
    const p = E.fixedPower(cfg, d.power.N);
    note('fixedPower', Math.abs(p - d.power.overallReject));
    assert.ok(Math.abs(p - d.power.overallReject) < 2e-6, `${p} vs ${d.power.overallReject}`);
  });
  if (d.gsCrit) test(`${s.id} ${s.ep}: group-sequential inflation, maximum size and power at that size equal rpact`, () => {
    const design = { infoFracs: arr(d.infoFracs), crit: arr(d.gsCrit) };
    const infl = E.inflationFactor(design, cfg);
    note('inflation', Math.abs(infl - d.inflation)); assert.ok(Math.abs(infl - d.inflation) < 2e-6, `${infl} vs ${d.inflation}`);
    const g = E.groupSequential(cfg, design);
    note('nMaxApprox', rel(g.nMaxApprox, d.rpact.nMax)); assert.ok(rel(g.nMaxApprox, d.rpact.nMax) < 2e-6, `${g.nMaxApprox} vs ${d.rpact.nMax}`);
    note('gsPowerAtNMax', Math.abs(g.powerAtApprox - d.gsPowerAtNMax.overallReject)); assert.ok(Math.abs(g.powerAtApprox - d.gsPowerAtNMax.overallReject) < 5e-6, `${g.powerAtApprox} vs ${d.gsPowerAtNMax.overallReject}`);
    if (s.ep === 'binary') {
      assert.ok(g.solved && g.nMax >= g.nMaxApprox - 1e-6 * g.nMaxApprox || g.nMax < g.nMaxApprox, 'solved size reported');
      const pw = E.gsPower(design.infoFracs, design.crit, s.sided === 2 ? Math.abs(E.drift(cfg, g.nMax)) : E.drift(cfg, g.nMax), s.sided);
      assert.ok(Math.abs(pw - s.power) < 1e-9, `power at the solved size ${pw}`);
      note('rates_shortfall_at_rpact_size', Math.abs(g.powerAtApprox - s.power));
    } else assert.ok(Math.abs(g.nMax - g.nMaxApprox) < 1e-9);
  });
  if (s.ep === 'tte') test(`${s.id}: Freedman differs from Schoenfeld (reported, not a default)`, () => {
    const f = E.fixedSize(cfg); assert.ok(rel(f.freedman, d.freedman) < 1e-12, 'Freedman matches its closed form');
    assert.ok(Math.abs(f.freedman - f.schoenfeld) > 1e-3 * f.schoenfeld, 'the two formulas are not the same');
    assert.equal(E.fixedSize({ ...cfg, tteMethod: 'freedman' }).n, f.freedman);
  });
}

test('rates: unpooled size is smaller than pooled; risk ratio / difference inputs agree with the odds-ratio route', () => {
  const b = { endpoint: 'binary', alpha: .025, sided: 1, power: .9, controlRate: .3 }, p1 = .3 * .6 / (.7 + .3 * .6);
  const a = E.fixedSize({ ...b, oddsRatio: .6 }), c = E.fixedSize({ ...b, riskRatio: p1 / .3 }), d = E.fixedSize({ ...b, riskDifference: p1 - .3 }), e = E.fixedSize({ ...b, p1 });
  assert.ok(rel(a.n, c.n) < 1e-12 && rel(a.n, d.n) < 1e-12 && rel(a.n, e.n) < 1e-12);
  assert.ok(a.unpooled < a.pooled);
});

test('refusals and symmetry', () => {
  assert.throws(() => E.fixedSize({ endpoint: 'tte', hazardRatio: 1 }));
  assert.throws(() => E.fixedSize({ endpoint: 'binary', controlRate: .3, p1: .3 }));
  assert.throws(() => E.fixedSize({ endpoint: 'continuous', delta: 0 }));
  assert.throws(() => E.fixedSize({ endpoint: 'tte', hazardRatio: .7, sided: 3 }));
  assert.throws(() => E.groupSequential({ endpoint: 'tte', hazardRatio: .7 }, { infoFracs: [.5, .9], crit: [3, 2] }));
  assert.ok(E.drift({ endpoint: 'tte', hazardRatio: .7 }, 100) > 0 && E.drift({ endpoint: 'tte', hazardRatio: 1 / .7 }, 100) < 0);
});

test.after(() => { console.log('max deviations:', JSON.stringify(worst)); });

test('one-sided: an effect in either direction gets the power it was sized for, pooled or unpooled', () => {
  const X = createRequire(import.meta.url)('../../../../shared/effect-scale-design.js'), des = { infoFracs: [.5, 1], crit: [2.7965, 1.977] };
  for (const cfg of [{ endpoint: 'binary', p0: .2, p1: .35 }, { endpoint: 'binary', p0: .35, p1: .2 }, { endpoint: 'binary', p0: .35, p1: .2, variance: 'unpooled', allocRatio: 2 },
    { endpoint: 'tte', hazardRatio: 1.4 }, { endpoint: 'continuous', delta: -.4 }]) {
    assert.ok(Math.abs(X.fixedPower(cfg, X.fixedSize(cfg).n) - .8) < 1e-9, JSON.stringify(cfg));
    const g = X.groupSequential(cfg, des);
    assert.ok(g.nMax > g.nFixed && Math.abs(X.gsPower(des.infoFracs, des.crit, Math.abs(X.drift(cfg, g.nMax)), 1) - .8) < 1e-6, JSON.stringify(cfg));
  }
});
