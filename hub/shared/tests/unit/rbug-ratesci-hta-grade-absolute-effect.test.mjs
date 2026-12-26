// HTA GRADE engine (HTA/src/engine/gradeAutomation.js): absolute effect per 1000 from a relative effect and a
// baseline risk. Every measure was multiplied as if it were a risk ratio: OR 0.5 at a baseline risk of 0.5 gave
// "250 fewer per 1000" (correct 167), a risk difference of -0.05 at 0.2 gave "210 fewer" (correct 50), and a mean
// difference was given a number of people. Expected values are closed form (Cochrane Handbook 15.4.4):
// OR: OR p / (1 - p + OR p) - p; RR: p RR - p; HR: 1 - (1 - p)^HR - p; RD: the difference itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { GRADEAutomationEngine } = require('../../../../HTA/src/engine/gradeAutomation.js');
const e = new GRADEAutomationEngine();
const f = (measure, estimate, baselineRisk) => e._formatAbsoluteEffect({ measure, estimate, baselineRisk });

test('odds ratio is converted through the odds', () => {
  assert.equal(f('OR', 0.5, 0.5), '167 fewer per 1000'); // 1/3 - 1/2
  assert.equal(f('Odds ratio', 2, 0.2), '133 more per 1000'); // 1/3 - 1/5
  assert.equal(f('OR', 12, 0.01), '98 more per 1000'); // 0.12 / 1.11 - 0.01; was dropped (estimate of 10 or more)
});
test('hazard ratio uses 1 - (1 - p)^HR', () => {
  assert.equal(f('HR', 0.7, 0.4), '99 fewer per 1000'); // 1 - 0.6^0.7 - 0.4 = -0.09938
  assert.equal(f('hazard ratio', 2, 0.5), '250 more per 1000');
});
test('risk ratio is unchanged', () => {
  assert.equal(f('RR', 0.8, 0.3), '60 fewer per 1000');
  assert.equal(f('risk ratio', 1.5, 0.1), '50 more per 1000');
  assert.equal(f(undefined, 0.75, 0.2), '50 fewer per 1000'); // no measure named: read as a risk ratio, as before
});
test('risk difference is the absolute effect itself', () => {
  assert.equal(f('RD', -0.05, 0.2), '50 fewer per 1000');
  assert.equal(f('risk difference', 0.03, 0.2), '30 more per 1000');
});
test('no number where none is defined', () => {
  assert.equal(f('MD', -2, 0.2), null);
  assert.equal(f('SMD', 0.4, 0.2), null);
  assert.equal(f('logOR', -0.5, 0.2), null);
  assert.equal(f('RR', 3, 0.4), null); // risk of 1200 per 1000
  assert.equal(f('RD', -0.3, 0.2), null); // risk below 0
});
