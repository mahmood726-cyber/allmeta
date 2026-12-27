// Risk differences of 0.3 - 0.2 and 0.2 - 0.1 are equal, but floating point leaves -2.8e-17 between them; the
// interaction panel refused that as a negative contrast ("recode strata"). A contrast of zero needs no bias to explain it: E-value 1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { interaction } = createRequire(import.meta.url)('../../../../evalue/parity-b5.js');
const make = (p1_1, p1_0, p0_1, p0_0, more) => ({ stat: 'est', p1_1, p1_0, p0_1, p0_0, n1_1: 1000, n1_0: 1000, n0_1: 1000, n0_0: 1000, f1: 0.5, f0: 0.5, ...more });

test('equal risk differences give an E-value of 1 for every rounding of the four risks', () => {
  let below = 0;
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) for (let d = 1; d <= 9; d++) for (let e = 1; e <= 9; e++) {
    if (a - b !== d - e) continue;
    const x = make(a / 10, b / 10, d / 10, e / 10);
    if ((x.p1_1 - x.p1_0) - (x.p0_1 - x.p0_0) < 0) below++;
    assert.equal(interaction(x).evalues[0].evalue, 1, JSON.stringify(x));
  }
  assert.ok(below > 0, 'the grid contains contrasts that round below zero');
});

test('a contrast that is really negative is still refused', () => {
  assert.throws(() => interaction(make(0.3, 0.2, 0.2, 0.0999999)), /recode strata/);
  assert.throws(() => interaction(make(0.15, 0.1, 0.3, 0.1)), /recode strata/);
});
