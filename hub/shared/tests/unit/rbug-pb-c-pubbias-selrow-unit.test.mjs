// pubbias-tests main table, row "Selection model (Vevea-Hedges, ML)" (shared/selmodel.js): the adjusted mean, the
// weight and the likelihood-ratio p-value must not depend on the unit of the effects.
// TEST ONLY: fails on main on purpose (see the pull request for the decision).
//
// Fault class P1 (unit invariance), found while checking the page against fault classes seen in publication-bias R
// packages (weightr: a different fit after multiplying the effects by a constant). shared/selmodel.js searches with
// Nelder-Mead from a simplex with an absolute step (0.3 in the unit of the effects) and starts tau^2 at
// max(1e-6, tau^2). With effects in a smaller unit the search can end at tau^2 = 0 with a lower likelihood.
//
// 12 simulated studies (below). Per original unit:
//   as entered          mu 0.18759  delta2 100  LRT 2.1770  p 0.1401  tau^2 0.0162
//   effects, SEs x 0.1  mu 0.13658  delta2 100  LRT 1.9372  p 0.1640  tau^2 0
// Reference: the page's own selection-model panel (pubbias-tests/selmodel-panel.js, checked against metafor 4.8-0)
// gives mu 0.18759, LRT 2.1770, tau^2 0.0162 in both units.
// In 200 simulated data sets (k = 5 to 20) the row changed at the precision the page shows (3 decimals) in 13 with
// effects x 0.01, 5 with x 0.0001, 2 with x 0.1 and 1 each with x 10 and x 100.
// Dividing the effects by the median SE before the search does not cure it: in 120 simulated data sets the row
// differed from the validated panel (LRT by more than 0.001) in 3 as entered and in 4 after standardising. The
// search itself stops short in about 3% of sets, in any unit.
// PR #1614 (open) makes the SE of this engine unit-free; the SE is not shown on this page and that PR leaves mu, delta
// and the LRT as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const SM = require('../../../../shared/selmodel.js');
const P = require('../../../../pubbias-tests/selmodel-panel.js');

const yi = [0.2123, -0.0961, 0.8336, 0.4608, 0.801, -0.1904, -0.2452, -0.1302, 0.3787, 0.0879, 0.03, -0.328];
const vi = [0.012737, 0.145025, 0.191657, 0.195726, 0.229271, 0.047632, 0.22673, 0.10665, 0.079247, 0.035131, 0.009763, 0.096805];
const row = (c) => SM.fit(yi.map((y) => y * c), vi.map((v) => v * c * c), { steps: [0.025], method: 'REML' });   // the page's call

test('as entered, the row agrees with the validated panel', () => {
  const a = row(1), p = P.fit(yi, vi, { type: 'stepfun', steps: [0.025] });
  assert.ok(Math.abs(a.mu - p.mu) < 1e-4, 'mu ' + a.mu + ' vs panel ' + p.mu);
  assert.ok(Math.abs(a.LRT - p.LRT) < 1e-4);
});

for (const c of [0.1, 0.01]) test('effects and SEs x ' + c + ': same adjusted mean, weight and LRT p as entered', () => {
  const a = row(1), b = row(c);
  assert.ok(Math.abs(a.mu - b.mu / c) < 5e-4, 'adjusted mean ' + a.mu.toFixed(4) + ' as entered, ' + (b.mu / c).toFixed(4) + ' per original unit');
  assert.ok(Math.abs(a.LRTp - b.LRTp) < 5e-4, 'LRT p ' + a.LRTp.toFixed(4) + ' as entered, ' + b.LRTp.toFixed(4));
  assert.ok(Math.abs(a.delta[1] - b.delta[1]) < 5e-4 * Math.max(1, a.delta[1]));
});

test('control (passes on main): the validated panel gives the same fit in both units', () => {
  const p1 = P.fit(yi, vi, { type: 'stepfun', steps: [0.025] }), p2 = P.fit(yi.map((y) => y * 0.1), vi.map((v) => v * 0.01), { type: 'stepfun', steps: [0.025] });
  assert.ok(Math.abs(p1.mu - p2.mu / 0.1) < 1e-6 && Math.abs(p1.LRT - p2.LRT) < 1e-6);
});
