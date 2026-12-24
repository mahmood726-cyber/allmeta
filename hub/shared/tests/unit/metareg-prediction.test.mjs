// shared/metareg-prediction.js against validation/metareg-prediction/reference.json (written by check.R)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/metareg-prediction.js');
const ref = JSON.parse(readFileSync(new URL('../../../../validation/metareg-prediction/reference.json', import.meta.url), 'utf8'));
const sq = a => a.map(q => q * q);

test('limits equal the independent R implementation', () => {
  assert.equal(ref.sets.length, 8);
  for (const s of ref.sets) {
    const r = P.interval(s.y, sq(s.se), s.x, s.x0);
    assert.ok(Math.abs(r.lo - s.lo) < 1e-7 && Math.abs(r.hi - s.hi) < 1e-7, s.name);
  }
});

test('moving or rescaling the data moves or rescales the limits', () => {
  const s = ref.sets[1], v = sq(s.se), a = P.interval(s.y, v, s.x, s.x0);
  const b = P.interval(s.y.map(q => 100 * q + 7), v.map(q => 1e4 * q), s.x.map(q => 3 * q - 1), 3 * s.x0 - 1);
  assert.ok(Math.abs(b.lo - (100 * a.lo + 7)) < 1e-6 && Math.abs(b.hi - (100 * a.hi + 7)) < 1e-6);
  const c = P.interval(s.y.map(q => -q), v, s.x, s.x0);
  assert.ok(Math.abs(c.lo + a.hi) < 1e-9 && Math.abs(c.hi + a.lo) < 1e-9);
});

test('identical effects still give an interval of positive width', () => {
  const r = P.interval([0.2, 0.2, 0.2, 0.2, 0.2], [0.04, 0.05, 0.03, 0.06, 0.04], [1, 2, 3, 4, 5], 3);
  assert.ok(r.pTau0 > 0.999 && r.lo < 0.2 && r.hi > 0.2);
});

test('input that cannot be used is refused', () => {
  assert.throws(() => P.interval([1, 2, 3], [1, 1, 1], [1, 2, 3], 1), /at least 4/);
  assert.throws(() => P.interval([1, 2, 3, 4], [1, 1, 0, 1], [1, 2, 3, 4], 1), /variances above 0/);
  assert.throws(() => P.interval([1, 2, 3, 4], [1, 1, 1, 1], [2, 2, 2, 2], 1), /does not vary/);
  assert.throws(() => P.interval([1, 2, 3, 4], [1, 1, 1, 1], [1, 2, 3, 4], NaN), /must be numbers/);
});
