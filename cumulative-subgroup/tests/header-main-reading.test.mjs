import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Readings that main gives and this parser must keep: nothing main read is refused, and a second column
// named like the group or the year does not replace the one main read (review of #768 @b8d38454, 12 Dec).
// Run from the repository root: node --test cumulative-subgroup/tests/header-main-reading.test.mjs
const html = fs.readFileSync(process.env.CUMSUB_PAGE || new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const parse = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
const run = t => JSON.parse(JSON.stringify(parse(t)));
const compact = r => r.studies.map(s => [s.label, s.est, s.se, s.year, s.group]);

test('a 6th column named like a group does not replace the 5th column named group (main: Europe/Asia)', () => {
  const r = run('study,est,se,year,group,arm\nA,0.1,0.1,2001,Europe,Treatment\nB,0.2,0.1,2002,Europe,Control\nC,0.8,0.1,2003,Asia,Treatment\nD,0.9,0.1,2004,Asia,Control');
  assert.deepEqual(compact(r), [['A', 0.1, 0.1, 2001, 'Europe'], ['B', 0.2, 0.1, 2002, 'Europe'], ['C', 0.8, 0.1, 2003, 'Asia'], ['D', 0.9, 0.1, 2004, 'Asia']]);
  assert.match(r.warnings.join(' | '), /Header column "arm" is not used: "group" \(column 5\) is already the group/);
});
test('a second column named like a year does not replace the 4th column named year (main: 2005/2001)', () => {
  const r = run('study,est,se,year,order,group\nA,0.1,0.2,2005,2,X\nB,0.3,0.25,2001,1,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2005, 'X'], ['B', 0.3, 0.25, 2001, 'Y']]);
  assert.match(r.warnings.join(' | '), /Header column "order" is not used: "year" \(column 4\) is already the year/);
});
test('control: a single named group or year column is read wherever it stands, with no note', () => {
  const r = run('study,est,se,group,year\nA,0.1,0.2,X,2005\nB,0.3,0.25,Y,2001');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2005, 'X'], ['B', 0.3, 0.25, 2001, 'Y']]);
  assert.deepEqual(r.warnings, []);
});
test('rows wider than a "study,est,se" header are read by position, as on main, and named', () => {
  const r = run('study,est,se\nA,0.1,0.2,2001,X\nB,0.3,0.1,2003,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
  const w = r.warnings.join(' | ');
  assert.doesNotMatch(w, /refused/);
  assert.match(w, /Line 2:[^|]*5 fields where the header has 3/);
  assert.match(w, /Line 3:[^|]*5 fields where the header has 3/);
  // 4-field rows: main's 4-field rule (a number of 4+ characters is the year, else the group).
  const r4 = run('study,est,se\nA,0.1,0.2,2001\nB,0.3,0.1,Asia');
  assert.deepEqual(compact(r4), [['A', 0.1, 0.2, 2001, null], ['B', 0.3, 0.1, null, 'Asia']]);
  assert.match(r4.warnings.join(' | '), /Line 2:[^|]*4 fields where the header has 3/);
});
test('a row wider than a 4-column header is read by position, as on main; a row as wide as the header is not named', () => {
  const r = run('study,est,se,year\nA,0.1,0.2,2001\nB,0.3,0.1,2003,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2001, null], ['B', 0.3, 0.1, 2003, 'Y']]);
  assert.equal(r.warnings.filter(w => /^Line 3:/.test(w)).length, 1);
  assert.equal(r.warnings.filter(w => /^Line 2:/.test(w)).length, 0);
  const g = run('study,est,se,group\nA,0.1,0.2,2001,X\nB,0.3,0.1,2003,Y');
  assert.deepEqual(compact(g), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
});
test('under a header, fields after the 5th are ignored, as on main, and the line is named', () => {
  const s = run('study,est,se\nA,0.1,0.2,2001,X,note one\nB,0.3,0.1,2003,Y,note two,more');
  assert.deepEqual(compact(s), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
  assert.match(s.warnings.join(' | '), /Line 2:[^|]*6 fields where the header has 3/);
  assert.match(s.warnings.join(' | '), /Line 3:[^|]*7 fields where the header has 3/);
  const h6 = run('study,est,se,year,group,dose\nA,0.1,0.2,2001,RCT,5\nB,0.3,0.1,2003,Cohort,10,extra');
  assert.deepEqual(compact(h6), [['A', 0.1, 0.2, 2001, 'RCT'], ['B', 0.3, 0.1, 2003, 'Cohort']]);
  assert.match(h6.warnings.join(' | '), /Line 3:[^|]*7 fields where the header has 6/);
});
test('without a header a row of more than 5 fields is read as on main (extras ignored) and named, not refused', () => {
  const r = run('A,0.1,0.1,2001,Europe,ok\nB,0.2,0.1,2002,Asia,ok');
  assert.deepEqual(compact(r), [['A', 0.1, 0.1, 2001, 'Europe'], ['B', 0.2, 0.1, 2002, 'Asia']]);
  const w = r.warnings.join(' | ');
  assert.doesNotMatch(w, /refused/);
  assert.match(w, /Line 1: 6 fields where a row has at most 5/);
  assert.match(w, /Line 2: 6 fields where a row has at most 5/);
  // A possible split label: main's reading, the line named with the repair.
  const s = run('A,0.1,0.1,2001,G1\nDose 0.5, 2.5,0.3,0.15,2002,G2');
  assert.deepEqual(compact(s), [['A', 0.1, 0.1, 2001, 'G1'], ['Dose 0.5', 2.5, 0.3, 0.15, '2002']]);
  assert.match(s.warnings.join(' | '), /Line 2: 6 fields[^|]*"Dose 0\.5, 2\.5"/);
  // A quoted label is named too.
  assert.match(run('"A",0.1,0.1,2001,Europe,ok').warnings.join(' | '), /Line 1: 6 fields/);
});
test('wide rows: six are named on their lines, the rest are counted in one summary line', () => {
  const rows = Array.from({ length: 9 }, (_, i) => `S${i},0.${i + 1},0.2,200${i},G,x`).join('\n');
  for (const head of ['label,est,se,year,group\n', '']) {
    const r = run(head + rows);
    assert.equal(r.studies.length, 9);
    assert.equal(r.warnings.filter(w => /^Line \d+: 6 fields/.test(w)).length, 6);
    assert.equal(r.warnings.filter(w => /^3 more rows are wider/.test(w)).length, 1);
  }
});
