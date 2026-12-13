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
// A year range or season ("1998-2001", "2019/20") orders by its first year, as main's parseFloat read it;
// it must not become the group or be dropped (Fable review of #832 @75578603).
test('year ranges and seasons are read by their first year, with or without a header', () => {
  const rows = 'A, 0.10, 0.10, 1998-2001, G1\nB, 0.20, 0.12, 2019/20, G1\nC, 0.30, 0.15, 2005–2007, G2';
  const want = [['A', 1998, 'G1'], ['B', 2019, 'G1'], ['C', 2005, 'G2']];
  assert.deepEqual(run('label, est, se, year, group\n' + rows).studies.map(s => [s.label, s.year, s.group]), want);
  assert.deepEqual(run(rows).studies.map(s => [s.label, s.year, s.group]), want);
  const four = run('label, est, se, year\nA, 0.10, 0.10, 1998-2001\nB, 0.20, 0.12, 2019/20');
  assert.deepEqual(four.studies.map(s => [s.year, s.group]), [[1998, null], [2019, null]]);
  const bare = run('A, 0.10, 0.10, 1998-2001\nB, 0.20, 0.12, 2019/20');
  assert.deepEqual(bare.studies.map(s => [s.year, s.group]), [[1998, null], [2019, null]]);
});
// A full date in the year column orders by its year, as main's parseFloat read it; it must not lose the year
// or become the group (agy review of #832 @dac9981f).
test('dates are read by their year, with or without a header', () => {
  const want = [['A', 2020, 'G1'], ['B', 2018, 'G2'], ['C', 2019, 'G2'], ['D', 2017, 'G1'], ['E', 2016, 'G1']];
  const rows = 'A,0.1,0.2,2020-01-15,G1\nB,0.3,0.1,2018/06/01,G2\nC,0.2,0.1,2019-3-7,G2\nD,0.2,0.1,2017-05-02T10:30:00Z,G1\nE,0.2,0.1,2016 Jun,G1';
  for (const head of ['study,est,se,date,group\n', 'study,est,se,year,group\n', 'study,est,se,when,group\n', '']) {
    const r = run(head + rows);
    assert.deepEqual(r.studies.map(s => [s.label, s.year, s.group]), want, JSON.stringify(head));
    assert.equal(r.warnings.filter(w => /^Line/.test(w)).length, 0, JSON.stringify(head) + ' ' + r.warnings.join(' | '));
  }
  for (const head of ['study,est,se,date\n', '']) {
    const r = run(head + 'A,0.1,0.2,2020-01-15\nB,0.3,0.1,2018/06/01\nC,0.3,0.1,2016 Jun');
    assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[2020, null], [2018, null], [2016, null]], JSON.stringify(head));
  }
  // Controls: text that only starts with digits is still not a year.
  const c = run('A,0.1,0.1,1st,G1\nB,0.2,0.2,2019x2,G2\nC,0.2,0.2,2019 pilot,G2');
  assert.deepEqual(c.studies.map(s => s.year), [null, null, null]);
});
