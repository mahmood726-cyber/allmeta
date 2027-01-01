// Input sweep r7: a workbook written by a program has formulas with no stored result; they were read as empty cells with no word.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const X = createRequire(import.meta.url)(resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)), 'xlsx-read.js'));
const book = async (f) => X.open(new Uint8Array(readFileSync(fileURLToPath(new URL('../fixtures/' + f, import.meta.url)))));
test('formula cells without a stored result are counted and named in the table notes', async () => {
  const w = await book('r7-formula.xlsx'), t = X.table(w.sheets[0], () => true);
  assert.equal(w.sheets[0].uncalculated, 6);
  assert.match(t.notes.join(' '), /6 cells hold formulas that have no stored result/);
});
test('a workbook with no such formulas has no note (xlsx and the macro-enabled .xlsm alike)', async () => {
  for (const f of ['r7-base.xlsx', 'r7-base.xlsm', 'r7-comma.xlsx']) {
    const w = await book(f); assert.equal(w.sheets[0].uncalculated, 0, f);
    assert.ok(!X.table(w.sheets[0], () => true).notes.some(n => /formula/.test(n)), f);
  }
  const m = await book('r7-base.xlsm'), b = await book('r7-base.xlsx');
  assert.equal(X.table(m.sheets[0], () => true).text, X.table(b.sheets[0], () => true).text);
});
test('a multi-sheet workbook lists every sheet', async () => {
  const w = await book('r7-multi.xlsx'); assert.deepEqual(w.sheets.map(s => s.name), ['Notes', 'Primary', 'Sensitivity']);
});
