import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Readings that main gives and the header rules must keep (Codex review of #832 @3819e6f3 and of #768 @236000f1).
// Run from the repository root: node --test cumulative-subgroup/tests/header-main-reading.test.mjs
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const parse = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
const run = t => JSON.parse(JSON.stringify(parse(t)));
const yg = r => r.studies.map(s => [s.label, s.year, s.group]);

test('a 6th column named like a group does not replace the 5th column named group (main: Europe/Asia)', () => {
  const r = run('study,est,se,year,group,arm\nA,0.1,0.1,2001,Europe,Treatment\nB,0.2,0.1,2002,Europe,Control\nC,0.8,0.1,2003,Asia,Treatment\nD,0.9,0.1,2004,Asia,Control');
  assert.deepEqual(yg(r), [['A', 2001, 'Europe'], ['B', 2002, 'Europe'], ['C', 2003, 'Asia'], ['D', 2004, 'Asia']]);
  assert.match(r.warnings.join(' | '), /Header column "arm" is not used: "group" \(column 5\) is already the group/);
});
test('a second column named like a year does not replace the 4th column named year (main: 2005/2001)', () => {
  const r = run('study,est,se,year,order,group\nA,0.1,0.2,2005,2,X\nB,0.3,0.25,2001,1,Y');
  assert.deepEqual(yg(r), [['A', 2005, 'X'], ['B', 2001, 'Y']]);
  assert.match(r.warnings.join(' | '), /Header column "order" is not used: "year" \(column 4\) is already the year/);
});
test('control: a single named group or year column is read wherever it stands, with no note', () => {
  const r = run('study,est,se,group,year\nA,0.1,0.2,X,2005\nB,0.3,0.25,Y,2001');
  assert.deepEqual(yg(r), [['A', 2005, 'X'], ['B', 2001, 'Y']]);
  assert.deepEqual(r.warnings, []);
  const r2 = run('study,est,se,year,region,group\nA,0.1,0.2,2005,E,X\nB,0.3,0.25,2001,F,Y');
  assert.deepEqual(yg(r2), [['A', 2005, 'X'], ['B', 2001, 'Y']]);
});
test('text in the year column before an empty group field is not made a subgroup (main: no year, no group), and the line is named', () => {
  const rows = 'A,-0.2,0.1,Unknown,\nB,-0.4,0.2,2001,\nC,0.3,0.1,2002,Asia';
  const want = [['A', null, null], ['B', 2001, null], ['C', 2002, 'Asia']];
  for (const head of ['# label,logOR,SE,year,group\n', 'label,logOR,SE,year,group\n', 'label,logOR,SE,published,region\n', '']) {
    const r = run(head + rows);
    assert.deepEqual(yg(r), want, JSON.stringify(head));
    assert.equal(r.warnings.filter(w => /^Line \d+: .*"Unknown" is not a number/.test(w)).length, 1, JSON.stringify(head));
  }
  // A missing-value token stays silent.
  assert.deepEqual(run('A,-0.2,0.1,NA,\nB,-0.4,0.2,2001,\nC,0.3,0.1,2002,Asia').warnings, []);
});
test('control: a 4-field row that leaves out its year keeps its group, as on main', () => {
  const r = run('label,est,se,year,group\nA,0.10,0.10,2015,G1\nB,0.20,0.12,G1');
  assert.deepEqual(yg(r), [['A', 2015, 'G1'], ['B', null, 'G1']]);
});
// agy review of #832 @dac9981f: a second column named like the year, with no group column named, is still the
// group by position (as on main), so the note must not say it "is not used". The same for a second group name
// in the 4th column when no year column is named.
test('a second year-like or group-like name that is read by position is reported as read, not as "not used"', () => {
  const r = run('study,est,se,year,order\nA,0.1,0.2,2005,2\nB,0.3,0.25,2001,1');
  assert.deepEqual(yg(r), [['A', 2005, '2'], ['B', 2001, '1']]);
  assert.equal(r.warnings.length, 1);
  assert.doesNotMatch(r.warnings[0], /is not used/);
  assert.match(r.warnings[0], /Header column "order".*"year" \(column 4\) is already the year.*read by its position \(5th field\) as the group/);
  const r2 = run('study,est,se,arm,group\nA,0.1,0.2,2,Europe\nB,0.3,0.25,1,Asia');
  assert.deepEqual(yg(r2), [['A', 2, 'Europe'], ['B', 1, 'Asia']]);
  assert.equal(r2.warnings.length, 1);
  assert.doesNotMatch(r2.warnings[0], /is not used/);
  assert.match(r2.warnings[0], /Header column "arm".*"group" \(column 5\) is already the group.*read by its position \(4th field\)/);
});
