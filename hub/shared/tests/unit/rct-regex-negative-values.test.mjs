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

test('a minus with a space after it, or written as a Unicode hyphen, keeps the sign', () => {
  assert.deepEqual(got('MD 1.2 (95% CI \u2212 0.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('mean difference \u2212 2.3 (95% CI \u2212 4.1 to \u2212 0.5)'), [['MD', -2.3, -4.1, -0.5]]);
  assert.deepEqual(got('MD 1.2 (95% CI \u20110.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('MD \u20102.3 (95% CI \u20104.1 to \u20100.5)'), [['MD', -2.3, -4.1, -0.5]]);
});

test('a dash used as punctuation is not a sign', () => {
  for (const t of ['HR 0.75 (95% CI -0.62-0.91)', 'HR 0.75 (95% CI\u20130.62\u20130.91)', 'HR 0.75 (95% CI \u2013 0.62 to 0.91)', 'HR-0.75 (95% CI 0.62-0.91)'])
    assert.deepEqual(got(t), [['HR', 0.75, 0.62, 0.91]], t);
  assert.deepEqual(got('mean difference \u2013 2.3 (95% CI 1.0 to 3.6)'), [['MD', 2.3, 1, 3.6]]);
  assert.deepEqual(got('MD 1.6 (95% CI \u2013 0.4 to 2.8)'), [['MD', 1.6, 0.4, 2.8]]);
  assert.deepEqual(got('MD 1.2 (95% CI \u2013 0.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
});

test('a log ratio or an ARR with a negative limit is not reported as a ratio', () => {
  assert.deepEqual(got('log hazard ratio 0.1 (95% CI -0.05 to 0.3)'), []);
  assert.deepEqual(got('ARR 1.2 (95% CI, \u20130.4\u20132.8)'), [['RD', 1.2, -0.4, 2.8]]);
});

test('an unsure dash before the lower limit is settled by the middle of the interval or nothing is reported', () => {
  assert.deepEqual(got('MD 1.4 (95% CI: - 0.4 to 2.8)'), []);          // neither -0.4 (middle 1.2) nor 0.4 (middle 1.6)
  assert.deepEqual(got('MD 1.2 (95% CI: - 0.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('MD 1.0 (95% CI: - 0.01 to 2.0)'), []);         // both fit
});

test('several spaces after a minus keep the sign', () => {
  assert.deepEqual(got('MD 1.2 (95% CI \u2212  0.4 to 2.8)'), [['MD', 1.2, -0.4, 2.8]]);
  assert.deepEqual(got('MD \u2212  1.2 (95% CI \u2212  2.8 to  0.4)'), [['MD', -1.2, -2.8, 0.4]]);
});

test('a log ratio is not a ratio, also with the abbreviation and with positive limits', () => {
  for (const t of ['log hazard ratio (HR) 0.1 (95% CI -0.05 to 0.3)', 'log odds ratio 0.2 (95% CI 0.1 to 0.3)', 'log-transformed odds ratio (OR) 0.2 (95% CI 0.1 to 0.3)'])
    assert.deepEqual(got(t), [], t);
  assert.deepEqual(got('log-rank P=0.02; hazard ratio (HR) 0.7 (95% CI 0.5 to 0.9)'), [['HR', 0.7, 0.5, 0.9]]);
});

test('a ratio written with a minus sign is refused with a message, not turned positive', () => {
  for (const t of ['HR -0.75 (95% CI 0.62 to 0.91)', 'HR 0.1 (95% CI -0.05 to 0.3)', 'HR \u22120.75 (95% CI 0.62 to 0.91)', 'odds ratio, -1.2 (95% CI, 0.8 to 1.9)',
    'OR 1.2 (95% CI -0.4 to 2.8)', 'HR 0.75 (95% CI -0.62 to 0.91)',
    'HR 0.75 (95% CI 0.62 to -0.91)', 'hazard ratio (HR) -0.75 (95% CI 0.62 to 0.91)']) {
    const rows = X.extract(t);
    assert.deepEqual(got(t), [], t);
    assert.equal(rows.refused.length, 1, t);
    assert.match(rows.refused[0], /ratio cannot be negative/);
  }
  assert.equal(X.extract('HR 0.75 (95% CI 0.62 to 0.91)').refused.length, 0);
});
