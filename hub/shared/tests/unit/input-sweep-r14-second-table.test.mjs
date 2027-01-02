// A second table pasted below a blank line, with its own heading row in another column order,
// was read under the first table's headings (values in the wrong columns). The shared reader now refuses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = { console, document: {}, FileReader: function () {}, TextDecoder };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
const { parse } = ctx.alm.csvUpload;
const cols = [{ name: 'study' }, { name: 'yi', type: 'float' }, { name: 'sei', type: 'float' }];

test('a second heading row after a blank line refuses the file and names the line', () => {
  const r = parse('study,yi,sei\nA,0.2,0.1\nB,0.3,0.2\n\nsei,study,yi\n0.1,C,0.4', cols);
  assert.equal(r.rows.length, 0);
  assert.match(r.warnings.join(' '), /second table starts on line 5/);
});

test('a single table, with or without a trailing blank line, still loads', () => {
  assert.equal(parse('study,yi,sei\nA,0.2,0.1\nB,0.3,0.2\n', cols).rows.length, 2);
  assert.doesNotMatch(parse('study,yi,sei\nA,0.2,0.1\n\nB,0.3,0.2', cols).warnings.join(' '), /second table/);
});
