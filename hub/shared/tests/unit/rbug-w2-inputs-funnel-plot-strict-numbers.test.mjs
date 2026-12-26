// funnel-plot row reader: a cell must be a complete number, and an unreadable row is always reported.
// Before: parseFloat read "0.5abc" as 0.5, "1e" as 1, "1_000" as 1, "0.5.1" as 0.5, "1/2" as 1 and the
// semicolon/decimal-comma row "S1; -0,50; 0,30" as effect 50, SE 30, all with no message; and an unreadable
// row among the first three lines (a typo in a real study row) was dropped as if it were a header, so K fell
// with no note. Same class as R input-handling faults (metafor M32-M34, netmeta 82, 103): a value the user did
// not type is analysed, or a row vanishes, silently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../../../../funnel-plot/index.html', import.meta.url), 'utf8');
const start = html.indexOf('function parseStudies(text)');
const end = html.indexOf('function poolFE(studies)');
const parseStudies = new Function(html.slice(start, end) + '; return parseStudies;')();
const good = 'S2, -0.40, 0.25\nS3, -0.10, 0.10\nS4, -0.20, 0.15';

test('a cell that is not a complete number is never read as its leading digits', () => {
  for (const bad of ['0.5abc', '1e', '1_000', '0.5.1', '1/2', '0x10', '0b11', '-0.5%', '\u22120.5']) {
    const r = parseStudies(good + '\nS5, ' + bad + ', 0.22');
    assert.equal(r.studies.length, 3, `"${bad}" must not become a study`);
    assert.equal(r.warnings.length, 1, `"${bad}" must be reported`);
    assert.match(r.warnings[0], /Line 4/);
    const s = parseStudies(good + '\nS5, 0.3, ' + bad);
    assert.equal(s.studies.length, 3, `SE "${bad}" must not become a study`);
    assert.match(s.warnings[0], /Line 4/);
  }
});

test('semicolon-separated rows with decimal commas are reported, not read as effect 50, SE 30', () => {
  const r = parseStudies('S1; -0,50; 0,30\nS2; -0,40; 0,25\nS3; -0,10; 0,10');
  assert.equal(r.studies.length, 0);
  assert.equal(r.warnings.length, 3);
});

test('an unreadable study row in the first three lines is reported, not dropped as a header', () => {
  for (const bad of ['Infinity', '--0.5', 'NA', '0,5x']) {
    const r = parseStudies('S1, ' + bad + ', 0.30\n' + good);
    assert.equal(r.studies.length, 3);
    assert.equal(r.warnings.length, 1, `"${bad}" in line 1 must be reported`);
    assert.match(r.warnings[0], /Line 1/);
  }
  const r2 = parseStudies('S1, -0.5, 0.3\nS2, oops, 0.25\nS3, -0.10, 0.10');
  assert.equal(r2.studies.length, 2); assert.match(r2.warnings[0], /Line 2/);
});

test('a heading line is still skipped without a note; complete numbers are still read', () => {
  for (const head of ['label, estimate, SE', 'study,yi,sei', 'Study\tEffect\tStandard error', '# note\nlabel, est, se']) {
    const r = parseStudies(head + '\n' + good);
    assert.deepEqual(r.warnings, [], head); assert.equal(r.studies.length, 3);
  }
  const r = parseStudies('A, +.5, 1e-1\nB, -2E-1, .25\nC, 5., 0.3');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.studies.map(s => [s.est, s.se]), [[0.5, 0.1], [-0.2, 0.25], [5, 0.3]]);
});
