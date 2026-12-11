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
