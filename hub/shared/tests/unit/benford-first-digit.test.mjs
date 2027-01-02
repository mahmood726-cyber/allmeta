// Benford first digit of small decimals. Multiplying by 10 until >= 1 drifts in binary: 0.0003 became
// 2.9999999999999996 and was counted as a 2, 0.0006 as a 5. The expected digit here is the one typed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const B = createRequire(import.meta.url)('../../../../shared/benford-v1.js');

test('first digit equals the first digit typed, 1e-30 to 1e30', () => {
  const bad = [];
  for (let e = -30; e <= 30; e++) for (let m = 1; m < 1000; m++)
    if (B.firstDigit(Number(m + 'e' + e)) !== Number(String(m)[0])) bad.push(m + 'e' + e);
  assert.deepEqual(bad, []);
});

test('zero and non-numbers have no first digit', () => {
  for (const v of [0, -0, NaN, Infinity, 'abc']) assert.equal(B.firstDigit(v), null);
});
