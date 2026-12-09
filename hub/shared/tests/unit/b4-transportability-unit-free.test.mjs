// [B4] transportability (shared/transportability-v1.js): the transported effect must not depend on the outcome
// unit. Multiplying every effect and SE by s multiplies tau2 by s^2 and every effect, SE, bound, slope and shift by
// s; q, t and p are unchanged (the Paule-Mandel equation sum w_i(tau2) r_i^2 = k - 2 is unit-free). The page's
// default example (transportability/tests/reference-default.R) is used. R reference, run here with metafor 4.4.0:
//   rma(yi * 1e9, sei = sei * 1e9, mods = ~ x, method = "PM")$tau2 / 1e18 = 14.642011669091,
//   coef = 39.6430254035303, -1.33486614148328.
// (metafor itself is only close at x1, 14.6420343 from its default uniroot tolerance, and at x1e-9 returns
// 9.3e13: its bracket is absolute. The page's bracket was absolute the other way: from 1e9 on, tau2 > 2^60 was
// refused as "could not be resolved", and at 1e+-150 the 2x2 normal equations over/underflowed to "singular".)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const T = require('../../../../shared/transportability-v1.js');

const yi = [-12.4, -10.3, -17.8, -5.4, -4.2, -3, -2.1, -15], sei = [0.6, 0.9, 0.7, 0.5, 0.6, 0.7, 1, 1.1];
const x = [37.9, 38, 38, 38.3, 32.9, 33.5, 30.5, 41], target = 31;
const run = s => T.transport({ studies: yi.map((y, i) => ({ est: y * s, se: sei[i] * s, x: x[i] })), target });
const R = { tau2: 14.642011669091, slope: -1.33486614148328, intercept: 39.6430254035303 };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

test('control: at x1 the page matches metafor PM (rescaled reference) to 1e-9', () => {
  const r = run(1);
  assert.equal(r.ok, true, r.error);
  assert.ok(rel(r.tau2, R.tau2) <= 1e-9, `tau2 ${r.tau2}`);
  assert.ok(rel(r.slope.est, R.slope) <= 1e-9, `slope ${r.slope.est}`);
  assert.ok(rel(r.transported.est - r.slope.est * target, R.intercept) <= 1e-9, 'intercept');
});

for (const s of [1e-150, 1e-9, 1e9, 1e12, 1e150]) {
  test(`transport at outcome unit x${s} is the x1 analysis rescaled`, () => {
    const base = run(1), r = run(s);
    assert.equal(r.ok, true, `refused: ${r.error}`);
    assert.ok(rel(r.tau2 / (s * s), R.tau2) <= 1e-9, `tau2/s^2 ${r.tau2 / (s * s)} vs metafor ${R.tau2}`);
    for (const [path, f] of [['slope.est', o => o.slope.est], ['slope.se', o => o.slope.se], ['slope.ciLo', o => o.slope.ciLo],
      ['transported.est', o => o.transported.est], ['transported.se', o => o.transported.se], ['transported.ciHi', o => o.transported.ciHi],
      ['atTrialMean.est', o => o.atTrialMean.est], ['atTrialMean.ciLo', o => o.atTrialMean.ciLo], ['shift', o => o.shift]]) {
      assert.ok(rel(f(r) / s, f(base)) <= 1e-12, `${path}: ${f(r) / s} vs ${f(base)}`);
    }
    for (const [path, f] of [['q', o => o.q], ['slope.t', o => o.slope.t], ['slope.p', o => o.slope.p], ['trialMean', o => o.trialMean]]) {
      assert.ok(rel(f(r), f(base)) <= 1e-12, `${path}: ${f(r)} vs ${f(base)}`);
    }
    assert.equal(r.sensitivity.significant, base.sensitivity.significant);
  });
}

test('control: a constant modifier and k < 3 are still refused at every unit', () => {
  for (const s of [1e-9, 1, 1e9]) {
    assert.equal(T.transport({ studies: yi.map((y, i) => ({ est: y * s, se: sei[i] * s, x: 1 })), target }).ok, false);
    assert.equal(T.transport({ studies: yi.slice(0, 2).map((y, i) => ({ est: y * s, se: sei[i] * s, x: x[i] })), target }).ok, false);
  }
});

// Review round (agy): the scale was chosen from the SEs alone, so tiny SEs with ordinary effects pushed tau2 past
// the 2^60 bracket in the scaled units and a case the unscaled fit handles (tau2 = 200/3 exactly: equal weights,
// residuals -10/3, 20/3, -10/3, sum r^2 = 200/3 = (k - 2) * (tau2 + 1e-18)) was refused. R (webR 4.5.1, metafor 4.8):
// rma(c(0,10,0), sei = rep(1e-9,3), mods = ~ c(0,1,2), method = "PM")$tau2 = 66.6666666045785 (uniroot tolerance).
test('tiny SEs with ordinary effects are fitted, not refused (scale follows effects too)', () => {
  const r = T.transport({ studies: [{ est: 0, se: 1e-9, x: 0 }, { est: 10, se: 1e-9, x: 1 }, { est: 0, se: 1e-9, x: 2 }], target: 1 });
  assert.equal(r.ok, true, r.error);
  assert.ok(rel(r.tau2, 200 / 3) <= 1e-12, `tau2 ${r.tau2}`);
  assert.ok(Math.abs(r.slope.est) <= 1e-12, `slope ${r.slope.est}`);
});

// A result that overflows (or is not finite) when scaled back is refused, never returned as ok with Infinity;
// subnormal and near-overflow SEs do not produce an infinite scale factor.
test('extreme magnitudes: every returned number is finite, or the fit is refused', () => {
  const cases = [
    [{ est: 1.5e308, se: 1.5e308, x: 0 }, { est: -1.5e308, se: 1.5e308, x: 1 }, { est: 1.5e308, se: 1.5e308, x: 2 }],
    [{ est: 1e308, se: 1, x: 0 }, { est: -1e308, se: 1, x: 1 }, { est: 1e308, se: 1, x: 2 }],
    [{ est: 5e-324, se: 5e-324, x: 0 }, { est: 1e-323, se: 5e-324, x: 1 }, { est: 0, se: 5e-324, x: 2 }],
    [{ est: 0, se: 1e-310, x: 0 }, { est: 3e-310, se: 1e-310, x: 1 }, { est: 1e-310, se: 2e-310, x: 2 }],
  ];
  const allFinite = o => Object.values(o).every(v => typeof v === 'boolean' || (typeof v === 'object' ? allFinite(v) : Number.isFinite(v)));
  for (const studies of cases) {
    const r = T.transport({ studies, target: 1 });
    if (r.ok) assert.ok(allFinite(r), 'ok result with a non-finite number: ' + JSON.stringify(r));
    else assert.match(r.error, /numerical range|could not be resolved/);
  }
});
