// dose-response-ma: with meta-regression on the covariate the non-linearity test disappeared from the headline and the
// tests table without a word (found while checking the Wald rows of the dosresmeta 2.2.0 fault register, I025 and neighbours).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const page = dosePage();
const Z = { 1: 1, 2: 3, 3: 2, 4: 5, 5: 9, 6: 4 };
const withCovariate = page.exampleRows.map(l => l + ', ' + Z[l.split(',')[0].trim()]).join('\n');

test('without a covariate a curved model reports its non-linearity test (unchanged)', () => {
  const r = page.run({ shape: 'quadratic', method: 'FE' });
  assert.match(r.tests, /Wald test for non-linearity \(terms after the first = 0\) χ² = [\d.]+, df = 1, p/);
  assert.ok(r.last.waldNonlinearity && r.last.waldNonlinearity.df === 1);
});

for (const [shape, nonlinear] of [['quadratic', 2], ['spline3', 2], ['spline4', 4]]) test(`${shape} with a covariate: the table says that no non-linearity test is given, and why`, () => {
  const r = page.run({ data: withCovariate, shape, mod: true, method: 'FE' });
  assert.equal(r.last.waldNonlinearity, null);
  assert.match(r.tests, new RegExp(`Wald test for non-linearity not reported with a covariate: the shape of the curve then depends on the covariate \\(${nonlinear} non-linear coefficients\\)`), r.tests);
  assert.match(r.tests, /Wald test, all dose coefficients = 0 χ² = [\d.]+, df = \d/);
});

test('a linear curve with a covariate has no non-linearity row at all', () => {
  assert.doesNotMatch(page.run({ data: withCovariate, mod: true }).tests, /non-linearity/);
});
