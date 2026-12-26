import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const G = createRequire(import.meta.url)('../../../../shared/crossed-ma.js');
test('profile intervals of an ordinary two-term fit survive a warm-start miss (retry is cold)', () => {
  const f = G.fit({
    yi: [0.2445,-0.709,-0.1134,0.1047,0.199,-0.5734,-0.2006,-0.09394,-0.1056,-0.189],
    vi: [0.1669,0.002749,0.007805,0.2812,0.1392,0.5591,0.00101,0.06821,0.002758,0.006027],
    columns: { a: 'a2,a0,a1,a1,a2,a0,a1,a1,a1,a1'.split(','), b: 'b2,b0,b1,b1,b3,b3,b3,b1,b3,b2'.split(',') },
    terms: ['a', 'b'], method: 'ML' });
  assert.ok(f.terms.every(t => Number.isFinite(t.lower) && t.lower <= t.upper));
});
