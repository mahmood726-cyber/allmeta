// proportion-ma single rates, square-root scale (IRS): a confidence or prediction limit that is below 0 on the
// square-root scale must be shown as a rate of 0, not squared. Found while running the fault classes registered for
// the R package meta (back-transformation and study intervals at zero events, register rows 31-35) through the page.
//
// meta 8.3-0 (webR, R 4.5.1) squares the negative limit, as the page did:
//   metarate(c(0,1,12,2,30), c(110,95,300,210,500), sm = "IRS", method.tau = "DL", prediction = TRUE)
//   study 1 (0 events):  0.0000 [0.0087; 0.0087]      the interval does not contain the estimate
//   Random effects model 0.0183 [0.0027; 0.0479]
//   Prediction interval         [0.0183; 0.1646]      lower limit sqrt-scale -0.1351, squared 0.01825
// meta itself returns 0 in the same situation for the arcsine proportion (PAS), the Freeman-Tukey rate (IRFT) and
// the raw rate (IR); with sm = "PAS" on the same counts it prints "Prediction interval [0.0000; 0.1590]".
// A rate cannot be negative and sqrt(rate) < 0 has no solution, so the limit on the rate scale is 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const S = require('../../../../proportion-ma/single-arm.js');
const rows = S.parse('A, 0, 110\nB, 1, 95\nC, 12, 300\nD, 2, 210\nE, 30, 500', 'rate').rows;

test('IRS: a negative limit on the square-root scale is a rate of 0', () => {
  assert.equal(S.backtransform(-0.0934, 'IRS'), 0);
  assert.equal(S.backtransform(0, 'IRS'), 0);
  assert.equal(S.backtransform(3, 'IRS'), 9);
  assert.ok(Number.isNaN(S.backtransform(NaN, 'IRS')));
});

test('IRS: study with no events: the interval contains the estimate', () => {
  const f = S.fit(rows, { sm: 'IRS', tau: 'DL', ci: 'classic', studyCi: 'NAsm' }), a = f.studies[0];
  assert.equal(a.te, 0); assert.ok(a.lower < 0, 'the limit is below 0 on the analysis scale (as R)');
  assert.equal(a.display.est, 0); assert.equal(a.display.lower, 0);
  assert.ok(Math.abs(a.display.upper - 0.008730588) < 1e-9, 'upper limit as meta 8.3-0');
  for (const s of f.studies) assert.ok(s.display.lower <= s.display.est && s.display.est <= s.display.upper, s.label + ': lower <= estimate <= upper');
});

test('IRS: prediction interval below 0 on the square-root scale starts at 0', () => {
  const f = S.fit(rows, { sm: 'IRS', tau: 'DL', ci: 'classic' });
  assert.ok(Math.abs(f.predict.lower - -0.1350992) < 1e-6, 'analysis scale as meta 8.3-0');
  assert.equal(f.display.predictLower, 0);
  assert.ok(Math.abs(f.display.predictUpper - 0.1645687) < 1e-6, 'upper limit as meta 8.3-0');
  assert.ok(Math.abs(f.display.random - 0.0183022) < 1e-6 && Math.abs(f.display.randomLower - 0.0026792) < 1e-6, 'pooled rate and its (positive) lower limit unchanged');
  assert.ok(f.notes.some((n) => /below 0 on the square-root scale is shown as 0/.test(n)), 'the page says so');
  // Hartung-Knapp with two studies: the pooled interval itself goes below 0
  const g = S.fit(rows.slice(0, 2), { sm: 'IRS', tau: 'DL', ci: 'HK' });
  assert.ok(g.random.lower < 0); assert.equal(g.display.randomLower, 0);
  assert.ok(g.display.randomLower <= g.display.random);
});

test('IRS: nothing changes when every limit is positive on the square-root scale', () => {
  const big = S.parse('A, 40, 110\nB, 31, 95\nC, 120, 300\nD, 62, 210\nE, 130, 500', 'rate').rows, f = S.fit(big, { sm: 'IRS', tau: 'REML' });
  assert.ok(f.predict.lower > 0);
  assert.equal(f.display.predictLower, f.predict.lower * f.predict.lower);
  assert.ok(!f.notes.some((n) => /square-root scale is shown as 0/.test(n)));
  f.studies.forEach((s) => { assert.equal(s.display.lower, s.lower * s.lower); });
});
