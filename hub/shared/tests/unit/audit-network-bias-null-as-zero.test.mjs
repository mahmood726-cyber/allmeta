// Audit L2 (23 Dec 2026): poolWithBias used the global isFinite(), which coerces, so a row whose
// effect was null, "" or true was pooled as an effect of 0 (or 1) instead of being skipped like NaN.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const NB = require('../../../../shared/network-bias-adjust.js');

for (const bad of [null, '', '  ', true, false, NaN, 'abc', undefined]) {
  test(`poolWithBias skips a row whose effect is ${JSON.stringify(bad)}`, () => {
    const r = NB.poolWithBias([{ y: bad, se: 0.1 }, { y: 1, se: 0.1 }, { y: 1, se: 0.1 }]);
    assert.equal(r.ok, true);
    assert.equal(r.mu, 1);
  });
  test(`poolWithBias skips a row whose SE is ${JSON.stringify(bad)}`, () => {
    const r = NB.poolWithBias([{ y: 5, se: bad }, { y: 1, se: 0.1 }]);
    assert.equal(r.mu, 1);
  });
}
test('numeric strings still pool', () => {
  const r = NB.poolWithBias([{ y: '1', se: '0.1' }, { y: 3, se: 0.1 }]);
  assert.equal(r.mu, 2);
});
