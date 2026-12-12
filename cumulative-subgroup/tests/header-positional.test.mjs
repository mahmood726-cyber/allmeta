import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// A header whose 4th or 5th column name the page does not recognise ("Design", "region",
// "Year of publication"), or a header that stops at label, est, se above wider rows, must not lose
// the column: main skipped the header line and read fields 4 and 5 by position (year, then group).
// Recognised names are read by name; anything else keeps main's positional reading; a row wider than
// its header is read and named, not refused (code-running review of #832 @3d8c7fb5, blocker 1).
// Expected values are what origin/main's parseStudies returns for the same text.
// Run from the repository root: node --test cumulative-subgroup/tests/header-positional.test.mjs
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const parse = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
const run = t => JSON.parse(JSON.stringify(parse(t)));
const compact = r => r.studies.map(s => [s.label, s.est, s.se, s.year, s.group]);

test('designHeader: "Study,logOR,SE,Year,Design" keeps the Design column as the group', () => {
  const r = run('Study,logOR,SE,Year,Design\nA,0.1,0.2,2001,RCT\nB,0.3,0.1,2003,Cohort\nC,-0.1,0.15,2005,RCT');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2001, 'RCT'], ['B', 0.3, 0.1, 2003, 'Cohort'], ['C', -0.1, 0.15, 2005, 'RCT']]);
  assert.doesNotMatch(r.warnings.join(' | '), /"Design" is not used/);
});
test('regionHeader4: "study,est,se,region" keeps the region column as the group', () => {
  const r = run('study,est,se,region\nA,0.1,0.2,Europe\nB,0.3,0.1,Asia\nC,-0.1,0.15,Europe');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, null, 'Europe'], ['B', 0.3, 0.1, null, 'Asia'], ['C', -0.1, 0.15, null, 'Europe']]);
  assert.doesNotMatch(r.warnings.join(' | '), /"region" is not used/);
});
test('yearOfPub: "Author,yi,sei,Year of publication,Subgroup" keeps the years, so the rows can be ordered', () => {
  const r = run('Author,yi,sei,Year of publication,Subgroup\nA,0.1,0.2,2005,X\nB,0.3,0.1,2001,Y\nC,-0.1,0.15,2003,X');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2005, 'X'], ['B', 0.3, 0.1, 2001, 'Y'], ['C', -0.1, 0.15, 2003, 'X']]);
  // A row that leaves out its missing year keeps its group, as under a "year" header.
  const s = run('Author,yi,sei,Year of publication,Subgroup\nA,0.1,0.2,2005,X\nB,0.3,0.1,Y');
  assert.deepEqual(compact(s), [['A', 0.1, 0.2, 2005, 'X'], ['B', 0.3, 0.1, null, 'Y']]);
});
test('shortHeader: 5-field rows under a "study,est,se" header are read by position and named, not refused', () => {
  const r = run('study,est,se\nA,0.1,0.2,2001,X\nB,0.3,0.1,2003,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
  const w = r.warnings.join(' | ');
  assert.doesNotMatch(w, /refused/);
  assert.match(w, /Line 2:[^|]*5 fields where the header has 3/);
  assert.match(w, /Line 3:[^|]*5 fields where the header has 3/);
  // 4-field rows under the same header: main's 4-field rule (a number of 4+ characters is the year, else the group).
  const r4 = run('study,est,se\nA,0.1,0.2,2001\nB,0.3,0.1,Asia');
  assert.deepEqual(compact(r4), [['A', 0.1, 0.2, 2001, null], ['B', 0.3, 0.1, null, 'Asia']]);
  assert.match(r4.warnings.join(' | '), /Line 2:[^|]*4 fields where the header has 3/);
});
test('a comma-split label under a short header keeps main\'s reading and names the line and the repair', () => {
  const r = run('label, est, se\nSmith, 2020, 0.22, 0.11\nJones B, -0.31, 0.14');
  assert.deepEqual(compact(r), [['Smith', 2020, 0.22, 0.11, null], ['Jones B', -0.31, 0.14, null, null]]);
  assert.match(r.warnings.join(' | '), /Line 2:[^|]*quote the label/);
});
test('a row wider than its header is named once; a header as wide as its rows is not', () => {
  const r = run('study,est,se,year\nA,0.1,0.2,2001\nB,0.3,0.1,2003,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2001, null], ['B', 0.3, 0.1, 2003, 'Y']]);
  assert.equal(r.warnings.filter(w => /^Line 3:/.test(w)).length, 1);
  assert.equal(r.warnings.filter(w => /^Line 2:/.test(w)).length, 0);
});
test('controls: recognised names still win over position; a 6th header column is reported', () => {
  // group named in the 4th column: it is the group; the unknown 5th column cannot also be the group.
  const g = run('study,est,se,group,notes\nA,0.1,0.2,RCT,ok\nB,0.3,0.1,Cohort,late');
  assert.deepEqual(compact(g), [['A', 0.1, 0.2, null, 'RCT'], ['B', 0.3, 0.1, null, 'Cohort']]);
  assert.match(g.warnings.join(' | '), /"notes" is not used/);
  // group then year, both named: read by name, not by position.
  const gy = run('study,est,se,group,year\nA,0.1,0.2,RCT,2001');
  assert.deepEqual(compact(gy), [['A', 0.1, 0.2, 2001, 'RCT']]);
  // a 6th header column was never read on main either: reported.
  const six = run('study,est,se,year,group,dose\nA,0.1,0.2,2001,RCT,5');
  assert.deepEqual(compact(six), [['A', 0.1, 0.2, 2001, 'RCT']]);
  assert.match(six.warnings.join(' | '), /"dose" is not used/);
});
// Never worse than main: main read a row of more than 5 fields (label, est, se, year, group, extras
// ignored), so under a header it is read the same way and named, not refused (coordinator, 12 Dec).
test('under a header a row with more than 5 fields is read as on main and named, not refused', () => {
  const r = run('label,est,se,year,group\nA,0.1,0.1,2001,G1\nDose 0.5, 2.5,0.3,0.15,2002,G2');
  assert.deepEqual(compact(r), [['A', 0.1, 0.1, 2001, 'G1'], ['Dose 0.5', 2.5, 0.3, 0.15, '2002']]);
  const w = r.warnings.join(' | ');
  assert.doesNotMatch(w, /refused/);
  assert.match(w, /Line 3:[^|]*6 fields where the header has 5[^|]*ignored[^|]*"Dose 0\.5, 2\.5"/);
  // a trailing notes field under a short header: main ignored it.
  const s = run('study,est,se\nA,0.1,0.2,2001,X,note one\nB,0.3,0.1,2003,Y,note two,more');
  assert.deepEqual(compact(s), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
  assert.match(s.warnings.join(' | '), /Line 2:[^|]*6 fields where the header has 3/);
  assert.match(s.warnings.join(' | '), /Line 3:[^|]*7 fields where the header has 3/);
  // a 7-field row under a 6-column header.
  const h6 = run('study,est,se,year,group,dose\nA,0.1,0.2,2001,RCT,5\nB,0.3,0.1,2003,Cohort,10,extra');
  assert.deepEqual(compact(h6), [['A', 0.1, 0.2, 2001, 'RCT'], ['B', 0.3, 0.1, 2003, 'Cohort']]);
  assert.match(h6.warnings.join(' | '), /Line 3:[^|]*7 fields where the header has 6/);
});
test('wide rows: six are named on their lines, the rest are counted in one summary line', () => {
  const rows = Array.from({ length: 9 }, (_, i) => `S${i},0.${i + 1},0.2,200${i},G,x`).join('\n');
  const r = run('label,est,se,year,group\n' + rows);
  assert.equal(r.studies.length, 9);
  assert.equal(r.warnings.filter(w => /^Line \d+: 6 fields where the header has 5/.test(w)).length, 6);
  assert.equal(r.warnings.filter(w => /^3 more rows are wider than the header/.test(w)).length, 1);
});
// Without a header the rule is unchanged: more than 5 fields is refused.
test('control: without a header a row of more than 5 fields is still refused', () => {
  const r = run('A,0.1,0.1,2001,G1\nDose 0.5, 2.5,0.3,0.15,2002,G2');
  assert.deepEqual(r.studies, []);
  assert.match(r.warnings.join(' '), /Input refused, nothing was computed\. Line 2: 6 fields/);
});
