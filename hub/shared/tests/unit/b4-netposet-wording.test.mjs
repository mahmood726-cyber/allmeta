// netposet panel wording and CSV export (pc2 round 13): missing-value treatments are not "not beaten"; the no-pairs note is true; CSV names starting with = + - @ are guarded.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const N = require(join(root, 'nma', 'netposet-panel.js'));
const P = (rows, names) => N.poset(rows, { treatments: names, outcomes: ['x', 'y'] });

test('a treatment with a missing value is listed as not comparable, not as "not beaten"', () => {
  const r = P([[NaN, 0.9], [0.8, 0.8], [0.7, 0.7]], ['Incomplete', 'B', 'C']);
  assert.deepEqual(r.top, [1]);
  assert.deepEqual(r.missing, [0]);
  assert.equal(typeof N.summaryText, 'function');
  const t = N.summaryText(r);
  assert.match(t, /treatments with a missing value are not compared/);
  assert.match(t, /Not comparable \(missing value\): Incomplete\./);
});

test('the no-pairs note does not claim "better on one outcome and worse on another" for treatments with missing values', () => {
  const r = P([[NaN, NaN], [0.8, 0.8]], ['A', 'B']);
  assert.equal(r.comparable, 0);
  const note = r.notes.join(' ');
  assert.doesNotMatch(note, /each is better on one outcome and worse on another/);
  assert.match(note, /fewer than two treatments have a value on every outcome/);
  const r2 = P([[NaN, NaN], [0.9, 0.1], [0.1, 0.9]], ['A', 'B', 'C']);
  assert.match(r2.notes.join(' '), /treatments with a missing value are not compared with any other, and each pair of the others is better on one outcome and worse on another/);
  const r3 = P([[0.9, 0.1], [0.1, 0.9]], ['A', 'B']);
  assert.match(r3.notes.join(' '), /each is better on one outcome and worse on another/);
});

test('CSV: treatment names that start with = + - @ tab or CR are guarded against formulas; plain numbers and names are not changed', () => {
  const r = P([[0.9, 0.9], [0.5, 0.5], [0.1, 0.1], [0.2, 0.2]], ['=HYPERLINK("x")', '+cmd', '@sum', 'Plain']);
  const csv = N.csv(r);
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'), csv);
  assert.ok(csv.includes('"\'+cmd"') && csv.includes('"\'@sum"'));
  assert.ok(!/,=HYPERLINK|,\+cmd|,@sum/.test(csv));
  assert.ok(/,Plain,/.test(csv));
  const n = P([[0.9, 0.9], [0.5, 0.5]], ['-1', 'B']);
  assert.ok(N.csv(n).includes(',-1,'));
});
