// Audit lane L3: km-fusion parsePoints decides percent vs proportion once for the whole list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const F = require('../../../../shared/km-fusion-v1.js');

test('a percent curve ending at 1% or 0.5% stays in percent', () => {
  const p = F.parsePoints('0,100\n5,60\n10,1\n15,0.5\n');
  assert.deepEqual(p.map(x => x.s), [1, 0.6, 0.01, 0.005]);
});
test('a proportion list is unchanged, 1.0 included', () => {
  const p = F.parsePoints('0,1\n5,0.6\n10,0.2\n');
  assert.deepEqual(p.map(x => x.s), [1, 0.6, 0.2]);
});
test('header and comment lines are skipped, order is by time', () => {
  const p = F.parsePoints('# anchors\ntime,surv\n10,40\n0,100\n5,70\n');
  assert.deepEqual(p.map(x => [x.t, x.s]), [[0, 1], [5, 0.7], [10, 0.4]]);
});
