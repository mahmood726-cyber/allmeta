// shared/rct-regex-extract.js (rct-extractor's offline engine) read numbers without a sign.
// A negative bound lost its minus sign and became a different, wrong number:
//   "MD 1.2 (95% CI -0.4 to 2.8)" was extracted as MD 1.2, CI 0.4 to 2.8 (now "significant").
// A negative estimate (very common for MD / SMD / RD) was dropped silently.
// Signs written as "-" (hyphen-minus), U+2212 (minus) or U+2013 (en dash, used for minus by
// several journals) must be kept; a dash BETWEEN two numbers is still the range separator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const X = createRequire(import.meta.url)('../../../../shared/rct-regex-extract.js');
const got = t => X.extract(t).map(r => [r.effect_type, r.point_estimate, r.ci.lower, r.ci.upper]);

test('a negative lower bound keeps its sign', () => {
  assert.deepEqual(got('MD 1.2 (95% CI -0.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('MD 1.2 (95% CI \u22120.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
});

test('negative estimates are extracted with their sign', () => {
  assert.deepEqual(got('The mean difference was \u22122.3 (95% CI \u22124.1 to \u22120.5).'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('mean difference -2.3 (95% CI -4.1 to -0.5)'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('SMD \u22120\u00b742 (95% CI \u22120\u00b761 to \u22120\u00b723)'), [['SMD', -0.42, -0.61, -0.23]]);
  assert.deepEqual(got('risk difference \u20133.1 (95% CI \u20135.2 to \u20131.0)'), [['RD', -3.1, -5.2, -1]]);
  assert.deepEqual(got('mean difference -2.3 (95% CI -4.1, -0.5)'), [['MD', -2.3, -4.1, -0.5]]);
});

test('a dash between two numbers is still the range, never a sign', () => {
  assert.deepEqual(got('HR 0.75 (95% CI 0.62-0.91)'), [['HR', 0.75, 0.62, 0.91]]);
  assert.deepEqual(got('odds ratio 1.5 (95% CI 1.1\u20132.0)'), [['OR', 1.5, 1.1, 2]]);
  assert.deepEqual(got('MD -2.3 (95% CI -4.1--0.5)'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('hazard ratio, 0.80; 95% CI, 0.73 to 0.87'), [['HR', 0.8, 0.73, 0.87]]);
});
