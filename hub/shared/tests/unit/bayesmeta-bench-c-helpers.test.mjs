// bayesmeta bench, lane C (24 Dec 2026): pins for bayesmeta 3.5 fault classes on shared helpers.
//   findings 17-22, 42, 60  density / CDF helpers: wrong or positive values below the support, NA turned into 0.
//   findings 3, 5, 6, 14, 27, 28  results that change with the unit or the location of the outcome.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const BMA = require('../../../../shared/bma-tau.js');
const RB = require('../../../../shared/reverse-bayes.js');
const PS = require('../../../../shared/prior-sensitivity.js');

test('bma-tau prior densities (on tau^2): 0 below the support and at infinity, NaN for a missing value, uniform 0 above its bound', () => {
  const P = { hn: BMA.halfNormal(0.5), hc: BMA.halfCauchy(0.5), ig: BMA.invGamma(0.1, 0.1), un: BMA.uniform(5) };
  for (const [n, f] of Object.entries(P)) {
    assert.equal(f(-1), 0, n + ' at -1'); assert.equal(f(Infinity), 0, n + ' at Inf'); assert.ok(Number.isNaN(f(NaN)), n + ' at NaN');
    assert.ok(f(1) > 0 && Number.isFinite(f(1)), n + ' at 1');
  }
  assert.equal(P.un(25.0001), 0); assert.ok(Math.abs(P.un(25) - 0.02) < 1e-15); assert.equal(P.un(0), 0); assert.equal(P.ig(0), 0);
});

test('reverse-Bayes: every unit-free quantity is the same when the estimate and SE are multiplied by 1000 or 1e-6', () => {
  const b = RB.analyze(0.5, 0.2);
  assert.ok(Math.abs(b.sceptical.priorSD - 0.25258122) < 1e-8 && Math.abs(b.intrinsic.scepticalP - 0.077099872) < 1e-9);
  for (const c of [1000, 1e-6, 1e6]) {
    const r = RB.analyze(0.5 * c, 0.2 * c);
    assert.ok(Math.abs(r.sceptical.priorSD / c / b.sceptical.priorSD - 1) < 1e-12, 'prior SD x' + c);
    for (const k of ['zLimit', 'pLimit', 'scepticalP', 'predictiveZ']) assert.ok(Math.abs(r.intrinsic[k] / b.intrinsic[k] - 1) < 1e-12, k + ' x' + c);
    assert.ok(Math.abs(r.pObs / b.pObs - 1) < 1e-12);
  }
  const far = RB.analyze(200, 0.2);     // z = 1000
  assert.equal(far.z, 1000); assert.ok(far.sceptical.exists && far.sceptical.priorSD > 0 && Number.isFinite(far.sceptical.priorSD));
  assert.ok('error' in RB.analyze(0.5, 0));
});

test('prior-sensitivity panel: mean, SD, limits and tau are the same after adding 20, 30 or 200 to every estimate', () => {
  const y = [0.1, 0.35, -0.2, 0.8, 0.4], v = [0.2, 0.15, 0.3, 0.25, 0.1].map((s) => s * s);
  const REF = { halfNormal: [0.3207729889, 0.1621841534, -0.0279415060, 0.638036199], halfCauchy: [0.3215007331, 0.1660814314, -0.0290673649, 0.638850720], uniform: [0.3215581360, 0.1440059894, 0.0125071867, 0.605409406] };
  for (const family of Object.keys(REF)) {
    const b = PS.fit(y, v, { family, scale: 0.5 });
    [b.mean, b.sd, b.lo, b.hi].forEach((x, i) => assert.ok(Math.abs(x - REF[family][i]) < 2e-9, `${family} item ${i}: ${x}`));
    for (const sh of [20, 30, 200]) {
      const r = PS.fit(y.map((a) => a + sh), v, { family, scale: 0.5 });
      assert.ok(Math.abs(r.mean - sh - b.mean) < 1e-8 && Math.abs(r.sd / b.sd - 1) < 1e-8, `${family} at ${sh}`);
      assert.ok(Math.abs(r.lo - sh - b.lo) < 1e-7 && Math.abs(r.hi - sh - b.hi) < 1e-7 && Math.abs(r.tauMean / b.tauMean - 1) < 1e-8, `${family} limits at ${sh}`);
    }
  }
});
