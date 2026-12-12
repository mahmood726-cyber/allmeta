import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Under a header, a row that leaves out its missing year ("B, 0.20, 0.12, G1" under label,est,se,year,group)
// keeps its group, as on main and as in the headerless 5-field rule; a text year with a group beside it is not
// used and the line is named (Claude API review of #832 @79a66d62).
// Run from the repository root: node --test cumulative-subgroup/tests/header-year-text.test.mjs
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const parse = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
const run = t => JSON.parse(JSON.stringify(parse(t)));

test('header: text in the year column with no group is the group', () => {
  const r = run('label, est, se, year, group\nA, 0.10, 0.10, 2015, G1\nB, 0.20, 0.12, G1\nC, 0.30, 0.15, 2017, G2\nD, 0.25, 0.11, G2');
  assert.deepEqual(r.studies.map(s => [s.label, s.year, s.group]),
    [['A', 2015, 'G1'], ['B', null, 'G1'], ['C', 2017, 'G2'], ['D', null, 'G2']]);
});
test('header: text in the year column beside a group is named, not silently dropped', () => {
  const r = run('label, est, se, year, group\nA, 0.10, 0.10, 2015, G1\nB, 0.20, 0.12, early, G1');
  assert.deepEqual(r.studies.map(s => [s.label, s.year, s.group]), [['A', 2015, 'G1'], ['B', null, 'G1']]);
  assert.match(r.warnings.join(' | '), /Line 3:[^|]*"early"/);
});
test('controls: NA in the year column stays a missing year; header without a group column is unchanged', () => {
  const r = run('label, est, se, year, group\nA, 0.10, 0.10, NA, G1');
  assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[null, 'G1']]);
  const r2 = run('label, est, se, year\nA, 0.10, 0.10, 2015\nB, 0.20, 0.12, 2016');
  assert.deepEqual(r2.studies.map(s => [s.year, s.group]), [[2015, null], [2016, null]]);
});
