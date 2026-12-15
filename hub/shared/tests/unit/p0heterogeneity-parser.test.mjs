import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html = readFileSync(new URL('../../../../heterogeneity/index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    function weightedSums(', start);
assert.ok(start >= 0 && end > start, 'locate production parser');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end), ctx);
const parse = text => JSON.parse(JSON.stringify(ctx.parseStudies(text)));
const valid = 'Smith 2019,-0.31,0.21\nLee 2021,0.05,0.30';

// Parser rule (owner, 9 Dec): keep main's reading of a suspect row and warn naming
// the row; refuse only rows that cannot be read at all. Main read surplus leading
// fields as part of the label (e.g. "Aronson, 1948, -0.2, 0.1"), which the BCG,
// Colditz and Molloy corpus inputs rely on.
for (const [row, label, est, se] of [
  ['Jones 2020,-0.12,0,15', 'Jones 2020, -0.12', 0, 15],
  ['Jones 2020,-0,12,0.15', 'Jones 2020, -0', 12, 0.15],
  ['Jones 2020,extra,-0.12,0.15', 'Jones 2020, extra', -0.12, 0.15],
  ['Jones 2020\textra\t-0.12\t0.15', 'Jones 2020, extra', -0.12, 0.15],
  ['Jones 2020\t-0.12\t0,15', 'Jones 2020, -0.12', 0, 15],
]) {
  test('surplus fields keep main\'s reading and warn naming the row: ' + JSON.stringify(row), () => {
    const result = parse(valid + '\n' + row);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.studies.map(({label, est, se}) => ({label, est, se}))[2], {label, est, se});
    assert.equal(result.studies.length, 3);
    const notes = result.notes.join(' ');
    assert.match(notes, /Line 3/);
    assert.match(notes, /more than 3 fields/i);
    assert.match(notes, /decimal comma/i);
  });
}

test('surplus fields that leave no readable SE still block the dataset', () => {
  const result = parse(valid + '\nJones 2020,-0.12,0.15,');
  assert.deepEqual(result.studies, []);
  assert.match(result.warnings[0], /Analysis blocked/);
  assert.match(result.warnings.join(' '), /Line 3/);
});

test('unquoted author/year labels are analysed as on main (BCG-style rows)', () => {
  const result = parse('Aronson, 1948, -0.2, 0.1\nSmith, 1950, 0.2, 0.1');
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(result.studies.map(({label, est, se}) => ({label, est, se})), [
    {label: 'Aronson, 1948', est: -0.2, se: 0.1},
    {label: 'Smith, 1950', est: 0.2, se: 0.1},
  ]);
  assert.match(result.notes.join(' '), /Line 1 \(Aronson, 1948\)/);
  assert.match(result.notes.join(' '), /Line 2 \(Smith, 1950\)/);
});

test('surplus header fields are skipped as a header, as on main', () => {
  const result = parse('study,extra,estimate,se\n' + valid);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.studies.length, 2);
});

for (const delimiter of [',', '\t']) {
  test('control: three fields, optional header, comments, scientific notation: ' + JSON.stringify(delimiter), () => {
    const text = '# comment\n\n' + ['study', 'estimate', 'se'].join(delimiter) + '\n'
      + ['Jones 2020', '-0.12', '0.15'].join(delimiter) + '\n'
      + ['Trial B', '+5e-2', '3e-1'].join(delimiter);
    const result = parse(text);
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.studies.map(({label, est, se}) => ({label, est, se})), [
      {label: 'Jones 2020', est: -0.12, se: 0.15},
      {label: 'Trial B', est: 0.05, se: 0.3},
    ]);
  });
}

test('control: ordinary rows and missing-field refusal are retained', () => {
  assert.equal(parse(valid).studies.length, 2);
  assert.deepEqual(parse(valid).warnings, []);
  const result = parse(valid + '\nJones,-0.12');
  assert.deepEqual(result.studies, []);
  assert.match(result.warnings.join(' '), /need label, estimate and SE fields/);
});
