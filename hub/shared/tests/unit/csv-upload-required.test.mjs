import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = { console, document: {}, FileReader: function () {} };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
const parseRaw = ctx.alm.csvUpload.parse;
const parse = (t, c) => parseRaw(t, c, { requireHeaders: true }); // opt-in: several pages give their own reason from the rows (semicolon, tab) and rely on rows being present
const cols = [
  { name: 'label', required: false, type: 'string' },
  { name: 'yi', required: true, type: 'float' },
  { name: 'sei', required: true, type: 'float' },
];

test('a required numeric column that is not in the header refuses the file and loads nothing', () => {
  // lower and upper limits instead of an SE: the rows used to load with no sei and no message
  const r = parse('label,yi,lower,upper\nA,0.3,0.1,0.5\nB,0.2,0.0,0.4', cols);
  assert.equal(r.rows.length, 0);
  assert.match(r.warnings.join(' '), /no column is headed sei/);
  assert.match(r.warnings.join(' '), /Nothing was loaded/);
});
test('all required columns present still loads', () => {
  const r = parse('label,yi,sei\nA,0.3,0.1\nB,0.2,0.12', cols);
  assert.equal(r.rows.length, 2);
});
test('a required numeric column named by a synonym still loads (mapped, with its warning)', () => {
  const r = parse('label,yi,se\nA,0.3,0.1', cols);
  assert.equal(r.rows.length, 1);
});
test('a missing label column is left to the page', () => {
  const r = parse('yi,sei\n0.3,0.1', cols);
  assert.equal(r.rows.length, 1);
});

test('by default nothing changes: without the option the file still loads as before, so a page that explains a missing column itself is not pre-empted', () => {
  const r = parseRaw('label,yi,lower,upper\nA,0.3,0.1,0.5', cols);
  assert.equal(r.rows.length, 1);
  assert.doesNotMatch(r.warnings.join(' '), /no column is headed/);
});
