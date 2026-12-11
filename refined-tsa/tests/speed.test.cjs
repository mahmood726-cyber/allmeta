'use strict';
// Fifteen monitored looks: plain bisection re-integrated the whole design about 45 times (14 s on the page).
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../../shared/refined-tsa.js');
test('a 15-look design is solved quickly, with the same inflation factor as plain bisection', () => {
  const timing = Array.from({ length: 15 }, (_, i) => (i + 1) / 15), t = process.hrtime.bigint();
  const d = T.design({ timing, alpha: 0.05, beta: 0.1, side: 2, futility: 'none' });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  assert.ok(Math.abs(d.root - 1.0560316533620973) < 1e-11, String(d.root));
  assert.ok(Math.abs(d.power - 0.9) < 1e-11, String(d.power));
  // Compare with one evaluation of the design on this machine, so a slow machine does not matter.
  const t1 = process.hrtime.bigint();
  T.crossingProbs(timing.map((x) => x * d.root), d.upper, 2, d.delta, null, false);
  const one = Number(process.hrtime.bigint() - t1) / 1e6;
  assert.ok(ms < 30 * one, `${ms.toFixed(0)} ms for the design, ${one.toFixed(0)} ms for one evaluation`);
});

test('the inflation factor with futility is the root, not a point of the search grid (gsDesign: 1.0733, 1.1065)', () => {
  for (const [timing, R] of [[[0.05, 0.1, 0.5, 0.55, 0.97, 1], 1.0733], [[0.2, 0.5, 0.9, 0.98, 1], 1.1065]]) {
    const d = T.design({ timing, alpha: 0.025, beta: 0.1, side: 1, futility: 'non-binding' });
    assert.ok(Math.abs(d.root - R) < 6e-5, `${d.root} vs ${R}`);
  }
});

test('a binding futility design converges to the same answer as the plain fixed point, in far fewer evaluations', () => {
  const timing = Array.from({ length: 10 }, (_, i) => (i + 1) / 10), t = process.hrtime.bigint();
  const d = T.design({ timing, alpha: 0.05, beta: 0.1, side: 2, futility: 'binding' });
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  assert.ok(Math.abs(d.root - 1.0977147025675038) < 1e-10, String(d.root));   // the plain fixed point, 23 steps
  assert.ok(Math.abs(d.upper[9] - 2.0136474565328895) < 1e-10, String(d.upper[9]));
  const t1 = process.hrtime.bigint();
  T.crossingProbs(timing.map((x) => x * d.root), d.upper, 2, d.delta, d.futUpper, true);
  const one = Number(process.hrtime.bigint() - t1) / 1e6;
  assert.ok(ms < 250 * one, `${ms.toFixed(0)} ms for the design, ${one.toFixed(0)} ms for one evaluation`);
});
