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
// Season and range years (review of #768 @3a07602e): main read "2016/17" as 2016 (the number the field
// starts with). The reading is kept and each row is named.
const yearsOf = r => r.studies.map(s => s.year), groupsOf = r => r.studies.map(s => s.group);
test('season years on 4-field rows without a header are the year main read, not a subgroup each, and each line is named', () => {
  const r = run('Study A,-0.40,0.10,2016/17\nStudy B,0.10,0.15,2012/13\nStudy C,0.00,0.20,2014/15\nStudy D,-0.30,0.20,2010/11');
  assert.deepEqual(yearsOf(r), [2016, 2012, 2014, 2010]);
  assert.deepEqual(groupsOf(r), [null, null, null, null]);
  const w = r.warnings.join(' | ');
  for (const [line, text, yr] of [[1, '2016/17', 2016], [2, '2012/13', 2012], [3, '2014/15', 2014], [4, '2010/11', 2010]])
    assert.match(w, new RegExp('Line ' + line + ': year "' + text + '" is read as ' + yr + '\\b'));
});
test('season years under a header ("Season", "date", "year") keep the year main read, and each line is named', () => {
  const r = run('Study,logOR,SE,Season,Region\nA,-0.4,0.1,2016-17,North\nB,0.1,0.15,2012-13,South');
  assert.deepEqual(compact(r), [['A', -0.4, 0.1, 2016, 'North'], ['B', 0.1, 0.15, 2012, 'South']]);
  assert.match(r.warnings.join(' | '), /Line 2: year "2016-17" is read as 2016\b/);
  assert.match(r.warnings.join(' | '), /Line 3: year "2012-13" is read as 2012\b/);
  const d = run('study,est,se,date\nA,0.1,0.2,2001-03\nB,0.3,0.1,1999-11');
  assert.deepEqual(compact(d), [['A', 0.1, 0.2, 2001, null], ['B', 0.3, 0.1, 1999, null]]);
  assert.match(d.warnings.join(' | '), /Line 2: year "2001-03" is read as 2001\b/);
  const s4 = run('Study,logOR,SE,Season\nA,-0.4,0.1,2016/17\nB,0.1,0.15,2012/13');   // 4th column by position
  assert.deepEqual(compact(s4), [['A', -0.4, 0.1, 2016, null], ['B', 0.1, 0.15, 2012, null]]);
  assert.match(s4.warnings.join(' | '), /Line 3: year "2012\/13" is read as 2012\b/);
});
test('season years on 5-field rows without a header, and on a row wider than its header, keep the year main read', () => {
  const r = run('A,0.1,0.2,2005-06,Eu\nB,0.3,0.1,2003\u201304,As\nC,0.2,0.1,2007/2008,Eu');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, 2005, 'Eu'], ['B', 0.3, 0.1, 2003, 'As'], ['C', 0.2, 0.1, 2007, 'Eu']]);
  assert.equal(r.warnings.filter(w => /^Line [123]: year "/.test(w)).length, 3);
  const w = run('study,est,se\nA,0.1,0.2,2016/17,X\nB,0.3,0.1,2014/15');
  assert.deepEqual(compact(w), [['A', 0.1, 0.2, 2016, 'X'], ['B', 0.3, 0.1, 2014, null]]);
  assert.match(w.warnings.join(' | '), /Line 2: year "2016\/17" is read as 2016\b/);
  assert.match(w.warnings.join(' | '), /Line 3: year "2014\/15" is read as 2014\b/);
});
test('season years: six lines are named, the rest counted; plain years get no note; "100mg" on a 4-field row stays the group', () => {
  const r = run(Array.from({ length: 9 }, (_, i) => `S${i},0.${i + 1},0.2,201${i}/1${i + 1}`).join('\n'));
  assert.deepEqual(yearsOf(r), [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018]);
  assert.equal(r.warnings.filter(w => /^Line \d+: year "/.test(w)).length, 6);
  assert.equal(r.warnings.filter(w => /^3 more rows have a year that is not a single number/.test(w)).length, 1);
  assert.deepEqual(run('A,0.1,0.2,2014\nB,0.3,0.1,2016\nC,0.3,0.1,1994a').warnings, []);
  const c = run('A,0.1,0.1,first,G1\nB,0.2,0.2,100mg');
  assert.deepEqual(compact(c), [['A', 0.1, 0.1, null, 'G1'], ['B', 0.2, 0.2, null, '100mg']]);
});
// An estimate or SE with trailing characters ("0.1*", "0.2%", "2020a"; review of #768 @3a07602e, coordinator's
// ruling 12 Dec): main pooled the number the cell starts with. That reading is kept, and the line is named with
// the cell quoted. A cell that starts with no number ("J", "NA") still skips its row, as on main.
test('an estimate or SE with trailing characters is read as on main (the leading number) and the line quotes the cell', () => {
  const r = run('A,0.1*,0.2\nB,0.2,0.2%\nC,-0.3**,0.15 \nD,0.4,0.1');
  assert.deepEqual(compact(r), [['A', 0.1, 0.2, null, null], ['B', 0.2, 0.2, null, null], ['C', -0.3, 0.15, null, null], ['D', 0.4, 0.1, null, null]]);
  const w = r.warnings.join(' | ');
  assert.match(w, /Line 1: estimate "0\.1\*" read as 0\.1\b/);
  assert.match(w, /Line 2: SE "0\.2%" read as 0\.2\b/);
  assert.match(w, /Line 3: estimate "-0\.3\*\*" read as -0\.3\b/);
  assert.equal(r.warnings.filter(x => /^Line 4:/.test(x)).length, 0);
  assert.doesNotMatch(w, /non-numeric/);
  // under a header too
  const h = run('study,est,se,year,group\nA,0.1*,0.2,2001,X\nB,0.3,0.1†,2003,Y');
  assert.deepEqual(compact(h), [['A', 0.1, 0.2, 2001, 'X'], ['B', 0.3, 0.1, 2003, 'Y']]);
  assert.match(h.warnings.join(' | '), /Line 2: estimate "0\.1\*" read as 0\.1\b/);
  assert.match(h.warnings.join(' | '), /Line 3: SE "0\.1†" read as 0\.1\b/);
});
test('"2020a" in the estimate column is read as main read it (est 2020) and the line quotes the cell', () => {
  const r = run('Smith, 2020a, 0.22, 0.11\nJones B, 0.31, 0.14, 2019');
  assert.deepEqual(compact(r), [['Smith', 2020, 0.22, 0.11, null], ['Jones B', 0.31, 0.14, 2019, null]]);
  const w = r.warnings.join(' | ');
  assert.match(w, /Line 1: estimate "2020a" read as 2020\b/);
  assert.match(w, /Line 1:[^|]*the estimate looks like a year/);   // and the split-label repair is still named
});
test('trailing characters: six lines are named, the rest counted; a cell with no leading number still skips its row', () => {
  const r = run(Array.from({ length: 9 }, (_, i) => `S${i},0.${i + 1}*,0.2`).join('\n'));
  assert.equal(r.studies.length, 9);
  assert.equal(r.warnings.filter(w => /^Line \d+: estimate "/.test(w)).length, 6);
  assert.equal(r.warnings.filter(w => /^3 more rows have an estimate or SE with trailing characters/.test(w)).length, 1);
  const s = run('A,x,0.2\nB,NA,0.1\nC,0.1,*\nD,0.2,0.1');
  assert.deepEqual(compact(s), [['D', 0.2, 0.1, null, null]]);
  assert.equal(s.warnings.filter(w => /non-numeric est or SE/.test(w)).length, 3);
});
// A year cell with characters after its number ("3a", "1st", "2005abc"; review of #768 @cbf6798b): main read
// the number the cell starts with, in the year column of a 5-field row and under a header. That reading is
// kept and the line is named with the cell quoted, as for the estimate and SE cells.
test('a year cell with trailing characters on a 5-field row is the number main read, and the line quotes the cell', () => {
  const r = run('Trial A,0.10,0.10,3a,Europe\nTrial B,0.30,0.12,1,Europe\nTrial C,0.55,0.15,2,Asia\nTrial D,-0.20,0.10,3b,Asia');
  assert.deepEqual(compact(r), [['Trial A', 0.1, 0.1, 3, 'Europe'], ['Trial B', 0.3, 0.12, 1, 'Europe'], ['Trial C', 0.55, 0.15, 2, 'Asia'], ['Trial D', -0.2, 0.1, 3, 'Asia']]);
  const w = r.warnings.join(' | ');
  assert.match(w, /Line 1: year "3a" is read as 3\b/);
  assert.match(w, /Line 4: year "3b" is read as 3\b/);
  assert.equal(r.warnings.length, 2);
  const s = run('A,0.1,0.1,2005abc,G1\nB,0.2,0.2,1st,G2\nC,0.2,0.2,2019x2,G2\nD,0.2,0.2,0.5%,G2');
  assert.deepEqual(yearsOf(s), [2005, 1, 2019, 0.5]);
  assert.match(s.warnings.join(' | '), /Line 1: year "2005abc" is read as 2005\b/);
  assert.match(s.warnings.join(' | '), /Line 2: year "1st" is read as 1\b/);
  assert.match(s.warnings.join(' | '), /Line 4: year "0\.5%" is read as 0\.5\b/);
});
test('a year cell with trailing characters under a header is the number main read, and the line quotes the cell', () => {
  const r = run('study,est,se,year,group\nA,0.1,0.1,3rd,X\nB,0.3,0.12,1st,X\nC,0.5,0.15,2nd,Y');
  assert.deepEqual(compact(r), [['A', 0.1, 0.1, 3, 'X'], ['B', 0.3, 0.12, 1, 'X'], ['C', 0.5, 0.15, 2, 'Y']]);
  assert.match(r.warnings.join(' | '), /Line 2: year "3rd" is read as 3\b/);
  assert.match(r.warnings.join(' | '), /Line 4: year "2nd" is read as 2\b/);
  // controls: "1994a" keeps its reading with no note; text with no leading number is no year; on a 4-field row
  // without a header a 4th field that is not a whole number stays the group ("100mg", "2nd line")
  assert.deepEqual(run('A,0.1,0.1,1994a,G\nB,0.1,0.1,1990,G').warnings, []);
  assert.deepEqual(yearsOf(run('A,0.1,0.1,early,G\nB,0.1,0.1,NA,G')), [null, null]);
  assert.deepEqual(compact(run('A,0.1,0.2,100mg\nB,0.1,0.2,2nd line')), [['A', 0.1, 0.2, null, '100mg'], ['B', 0.1, 0.2, null, '2nd line']]);
});
// agy review of #768 @1d03aa27 (13 Dec): a blank 5th header cell before a 6th column (spreadsheet paste)
// lost every group with no note; main reads the 5th column as the group by position.
test('a blank 5th header cell before a 6th column is still the group by position (main: Europe/Asia), with a note', () => {
  const r = run('Study,logOR,SE,Year,,Notes\nA,-0.2,0.1,2001,Europe,ok\nB,-0.4,0.2,2002,Europe,ok\nC,0.3,0.1,2003,Asia,ok');
  assert.deepEqual(compact(r), [['A', -0.2, 0.1, 2001, 'Europe'], ['B', -0.4, 0.2, 2002, 'Europe'], ['C', 0.3, 0.1, 2003, 'Asia']]);
  assert.match(r.warnings.join(' | '), /The unnamed 5th header column is read as the group \(5th column, as before\)/);
  // Blank 4th and 5th cells: the year and the group by position, each with its note.
  const r2 = run('Study,logOR,SE,,,Notes\nA,-0.2,0.1,2003,Europe,ok\nB,-0.4,0.2,2001,Europe,ok\nC,0.3,0.1,2002,Asia,ok');
  assert.deepEqual(compact(r2), [['A', -0.2, 0.1, 2003, 'Europe'], ['B', -0.4, 0.2, 2001, 'Europe'], ['C', 0.3, 0.1, 2002, 'Asia']]);
  assert.match(r2.warnings.join(' | '), /The unnamed 4th header column is read by position as the year/);
  assert.match(r2.warnings.join(' | '), /The unnamed 5th header column is read as the group/);
});
test('a blank 5th header cell beside a column named group is left out, and the note says so', () => {
  const r = run('Study,logOR,SE,Year,,Group\nA,-0.2,0.1,2001,x,Europe\nB,0.3,0.1,2003,y,Asia');
  assert.deepEqual(compact(r), [['A', -0.2, 0.1, 2001, 'Europe'], ['B', 0.3, 0.1, 2003, 'Asia']]);
  assert.match(r.warnings.join(' | '), /The unnamed 5th header column is not used/);
});
