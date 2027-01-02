// shared/ma-core.js pool() and predictionInterval(): an impossible confidence level or a negative
// sampling variance is refused. Before the fix (same five studies, REML):
//   level 0 or NaN  -> the 95% interval, silently;   level 95 -> ciLo and ciHi NaN;
//   level -0.5      -> ciLo 0.508 above ciHi 0.315;  level "0.9" (text) -> used as 0.9;
//   vi = 0.04, -0.04, 0.02 -> mu = 0, Q = -3.5 and a confidence interval.
// The pages that pass a level (missing-outcome-ma, quantile-ma, spec-collapse) check it first, so
// no page showed these numbers; the fault is in the shared engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/ma-core.js');
const yi = [0.1, 0.3, 0.5, 0.2, 0.9], vi = [0.04, 0.06, 0.03, 0.09, 0.05];
const Z = (lv) => ({ 0.95: 1.959963984540054, 0.5: 0.6744897501960817, 0.3: 0.38532046640756773, 0.999: 3.2905267314919255 })[lv];

test('a level outside (0, 1) is refused, with or without the Hartung-Knapp adjustment', () => {
  for (const level of [0, 1, 95, -0.5, NaN, Infinity, '0.9'])
    for (const knha of [false, true])
      assert.throws(() => M.pool(yi, vi, { method: 'REML', level, knha }), (e) => e instanceof RangeError && e.code === 'ERR_MA_LEVEL', `level ${String(level)}`);
});

test('no level means 95%, and valid levels below 50% give ordered limits of the right width', () => {
  const base = M.pool(yi, vi, { method: 'REML' });
  assert.deepEqual(M.pool(yi, vi, { method: 'REML', level: 0.95 }), base);
  assert.deepEqual(M.pool(yi, vi, { method: 'REML', level: undefined }), base);
  for (const level of [0.95, 0.5, 0.3, 0.999]) {
    const r = M.pool(yi, vi, { method: 'REML', level });
    assert.ok(r.ciLo < r.mu && r.mu < r.ciHi);
    assert.ok(Math.abs((r.ciHi - r.ciLo) / (2 * r.se) - Z(level)) < 1e-7, `level ${level}`);
  }
  const a = M.pool(yi, vi, { method: 'REML', level: 0.3 }), b = M.pool(yi, vi, { method: 'REML', level: 0.7 });
  assert.ok(b.ciHi - b.ciLo > a.ciHi - a.ciLo, 'a 70% interval is wider than a 30% interval');
});

test('predictionInterval refuses the same levels', () => {
  const fit = { mu: 0.4, se: 0.14, tau2: 0.05, k: 5 };
  for (const level of [0, 1, 95, -0.5, NaN]) assert.throws(() => M.predictionInterval(fit, level), (e) => e.code === 'ERR_MA_LEVEL');
  const p = M.predictionInterval(fit), q = M.predictionInterval(fit, 0.95);
  assert.deepEqual(p, q);
  assert.ok(p.lo < fit.mu && fit.mu < p.hi);
});

test('a negative sampling variance is refused', () => {
  for (const method of ['FE', 'DL', 'PM', 'REML'])
    assert.throws(() => M.pool([0.3, 0.5, 0.1], [0.04, -0.04, 0.02], { method }), (e) => e instanceof RangeError && e.code === 'ERR_MA_NEGATIVE_VARIANCE', method);
  assert.throws(() => M.pool([0.3, 0.5, 0.1], [0.04, 0, 0.02], { method: 'DL' }), RangeError);   // zero variance: refused before and after
});
