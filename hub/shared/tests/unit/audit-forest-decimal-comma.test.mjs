// Audit L1: forest-plot pooled the decimal-comma row "A, 0,5, 0,2" as effect 0, SE 2 (K = 3, FE 0.00) with no message,
// although the page blocks every other malformed row. It now blocks and names the line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../../../forest-plot/index.html', import.meta.url), 'utf8');
const a = html.indexOf('function parseStudies(text)'), b = html.indexOf('// Two-sided 95% t-quantile');
const parseStudies = new Function(html.slice(a, b) + '; return parseStudies;')();
test('decimal-comma rows block with the line named', () => {
  const r = parseStudies('A, 0,5, 0,2\nB, 0.1, 0.3\nC, 0.3, 0.25');
  assert.equal(r.studies.length, 0);
  assert.ok(r.warnings.some((w) => /^Line 1: looks like a decimal comma/.test(w)), r.warnings.join('|'));
});
test('ordinary rows are unaffected', () => {
  const r = parseStudies('Smith 2020, 0.5, 0.2\nTrial, 0.1, 0.3\nA, 1, 2\nestimate-free label, -0.3, 0.25');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.studies.length, 4);
});
test('a year after a comma in the label is not a decimal comma', () => {
  const r = parseStudies('Smith, 2020, 1, 2\nLee, Kim, 1998, -4, 3');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.studies.map((s) => [s.label, s.est, s.se]), [['Smith, 2020', 1, 2], ['Lee, Kim, 1998', -4, 3]]);
  assert.equal(parseStudies('A, 1,5, 2').studies.length, 0);
});
