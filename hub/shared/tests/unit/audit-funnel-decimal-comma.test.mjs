// Audit L1: funnel-plot read the decimal-comma row "A, 0,5, 0,2" as effect 0, SE 2 with no message
// (the Egger/FE/trim-and-fill cards then showed nonsense). The row is still read as typed, but now warns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../../../funnel-plot/index.html', import.meta.url), 'utf8');
const start = html.indexOf('function parseStudies(text)');
const end = html.indexOf('function poolFE(studies)');
const parseStudies = new Function(html.slice(start, end) + '; return parseStudies;')();
test('decimal-comma rows warn', () => {
  const r = parseStudies('A, 0,5, 0,2\nB, 0.1, 0.3\n0,4\t0,2');
  assert.equal(r.studies.length, 3);
  assert.equal(r.warnings.length, 2);
  assert.match(r.warnings[0], /Line 1: looks like a decimal comma/);
  assert.match(r.warnings[1], /Line 3/);
});
test('normal rows do not warn', () => {
  const r = parseStudies('Smith 2020, 0.5, 0.2\nTrial, 0.1, 0.3\nB2, 0.2, 0.1\nA, 1, 2');
  assert.deepEqual(r.warnings, []);
  assert.equal(r.studies.length, 4);
});
