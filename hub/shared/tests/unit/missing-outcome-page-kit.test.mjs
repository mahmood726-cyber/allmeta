// missing-outcome-ma/page-kit.js: reading a pasted table. No row is dropped silently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const K = createRequire(import.meta.url)('../../../../missing-outcome-ma/page-kit.js');
const spec = { columns: [{ key: 'study', names: ['label'], type: 'label' }, { key: 'a', names: ['events'], type: 'number' }, { key: 'b', type: 'number' }] };

test('comma, semicolon and tab separated rows; quoted labels keep their commas', () => {
  assert.deepEqual(K.parseTable('"Smith, 2020",1,2\nB,3,4', spec).rows.map(r => r.values), [{ study: 'Smith, 2020', a: 1, b: 2 }, { study: 'B', a: 3, b: 4 }]);
  assert.deepEqual(K.parseTable('A;1;2', spec).rows[0].values, { study: 'A', a: 1, b: 2 });
  assert.deepEqual(K.parseTable('A\t1\t2', spec).rows[0].values, { study: 'A', a: 1, b: 2 });
  assert.deepEqual(K.parseTable('"say ""hi""",1,2', spec).rows[0].values.study, 'say "hi"');
});

test('a header row names the columns in any order, by synonym', () => {
  const t = K.parseTable('b,label,events\n2,A,1', spec);
  assert.deepEqual(t.rows[0].values, { b: 2, study: 'A', a: 1 });
  assert.match(K.parseTable('study,events\nA,1', spec).issues[0], /header has no "b" column/);
  assert.match(K.parseTable('study,a,a,b\nA,1,1,2', spec).issues[0], /two columns are both read as "a"/);
});

test('decimal commas are read when columns are separated by semicolons or tabs, and reported', () => {
  const t = K.parseTable('A;1,5;-2,25e1', spec);
  assert.deepEqual(t.rows[0].values, { study: 'A', a: 1.5, b: -22.5 });
  assert.equal(t.decimalComma, true);
  assert.match(t.notes[0], /2 values were read with a decimal comma/);
  // in a comma-separated table a decimal comma looks like an extra column: refused with advice
  assert.match(K.parseTable('A,1,5,2', spec).issues[0], /line 1: 4 fields, expected 3\. If the numbers use a decimal comma/);
});

test('rows that cannot be read are reported with their line, never skipped', () => {
  const t = K.parseTable('A,1,2\n\n# note\nB,x,2\nC,1\n"D,1,2\nE,1kg,2\nF,,2', spec);
  assert.equal(t.rows.length, 1);
  assert.deepEqual(t.issues, ['line 3: 1 fields, expected 3', 'line 4: "x" is not a number (a)', 'line 5: 2 fields, expected 3', 'line 6: unterminated quote', 'line 7: "1kg" is not a number (a)', 'line 8: "a" is empty']);
  assert.deepEqual(K.parseTable('  \n', spec).issues, ['No data rows.']);
});

test('number formatting, CSV quoting and R literals', () => {
  assert.equal(K.fmt(1.23456, 4), '1.235'); assert.equal(K.fmt(0.000123456, 3), '0.000123'); assert.equal(K.fmt(NaN), 'not available');
  assert.equal(K.fmtP(0.00001), '< 0.0001');
  assert.equal(K.toCSV([['a', 'b,c', 'd"e']]), 'a,"b,c","d""e"\r\n');
  assert.equal(K.rVec([1, NaN, Infinity]), 'c(1, NA, Inf)');
  assert.equal(K.rStr('a"b\\c'), '"a\\"b\\\\c"');
});
