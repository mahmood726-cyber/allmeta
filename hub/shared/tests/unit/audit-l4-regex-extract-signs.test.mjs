// Audit L4: rct-regex-extract dropped minus signs (MD 0.5, CI -0.2 to 1.4 came out as lower +0.2; negative
// estimates were discarded) and read the decimal comma in "0,70 to 0,91" as the interval "0 to 70".
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { extract } = createRequire(import.meta.url)('../../../../shared/rct-regex-extract.js');
const one = (t) => extract(t).map((r) => [r.effect_type, r.point_estimate, r.ci.lower, r.ci.upper]);

test('negative limits keep their sign', () => {
  assert.deepEqual(one('mean difference 0.5 (95% CI -0.2 to 1.4)'), [['MD', 0.5, -0.2, 1.4]]);
  assert.deepEqual(one('MD 0.5 (95% CI \u22120.2 to 1.4)'), [['MD', 0.5, -0.2, 1.4]]);
});
test('negative estimates are extracted', () => {
  assert.deepEqual(one('MD -0.5 (95% CI -1.2 to 0.8)'), [['MD', -0.5, -1.2, 0.8]]);
  assert.deepEqual(one('RD -2.1% (95% CI -4.0 to -0.2)'), [['RD', -2.1, -4, -0.2]]);
});
test('decimal comma is refused, not read as a wrong interval', () => {
  assert.deepEqual(one('HR 0.80 (95% CI, 0,70 to 0,91)'), []);
});
test('ordinary forms unchanged', () => {
  assert.deepEqual(one('HR 0.80 (95% CI 0.70-0.91)'), [['HR', 0.8, 0.7, 0.91]]);
  assert.deepEqual(one('HR 0.80 (95% CI 0.70, 0.91)'), [['HR', 0.8, 0.7, 0.91]]);
  assert.deepEqual(one('HR 0.80 (95% CI 0.70\u20130.91)'), [['HR', 0.8, 0.7, 0.91]]);
});
