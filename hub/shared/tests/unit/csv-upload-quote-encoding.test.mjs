// Input sweep, round 5. Two silent faults in the shared CSV reader, found by reading it and then running the tables:
// (1) a quoted cell that is never closed swallowed every later row into one cell, with no warning (one study read, the rest gone);
// (2) a file saved by Excel as ANSI (Windows-1252) had every accented study name turned into U+FFFD, with no warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = { console, document: {}, FileReader: function () {}, TextDecoder };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
const { parse, decode } = ctx.alm.csvUpload;
const cols = [{ name: 'study' }, { name: 'yi', type: 'float' }, { name: 'sei', type: 'float' }, { name: 'notes' }];

test('a quote that is never closed refuses the file, names the line, and loads nothing', () => {
  for (const t of [
    'study,yi,sei,notes\nA,0.2,0.1,"first note\nB,0.3,0.2,second note',
    'study,yi,sei,notes\nA,0.2,0.1,ok\nB,0.3,0.2,"draft\nC,0.4,0.3,final',
  ]) {
    const r = parse(t, cols);
    assert.equal(r.rows.length, 0, 'rows after an open quote must not be loaded as a partial table');
    assert.match(r.warnings.join(' '), /CSV rejected: the quoted cell that opens on line [23] is never closed/);
  }
});
test('closed quotes, quoted commas, doubled quotes and a quoted line break still load', () => {
  const r = parse('study,yi,sei,notes\n"A, 1",0.2,0.1,"said ""yes"""\nB,0.3,0.2,"two\nlines"\nC,0.4,0.3,', cols);
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].study, 'A, 1'); assert.equal(r.rows[0].notes, 'said "yes"'); assert.equal(r.rows[1].notes, 'two\nlines');
  assert.equal(r.warnings.length, 0);
});
test('decode: UTF-8 (with or without BOM) and UTF-16 are read as before, with no note', () => {
  const utf8 = new TextEncoder().encode('Müller,0.2');
  assert.deepEqual({ ...decode(utf8.buffer) }, { text: 'Müller,0.2', note: null });
  const withBom = new Uint8Array([0xEF, 0xBB, 0xBF, ...utf8]);
  assert.deepEqual({ ...decode(withBom.buffer) }, { text: 'Müller,0.2', note: null });
  const u16 = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from('Müller,0.2', 'utf16le')]);
  assert.equal(decode(u16.buffer.slice(u16.byteOffset, u16.byteOffset + u16.length)).text, 'Müller,0.2');
});
test('decode: a Windows-1252 file is read correctly and the page is told which encoding was assumed', () => {
  const b = Buffer.from('André,Müller,Muñoz', 'latin1');
  const d = decode(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  assert.equal(d.text, 'André,Müller,Muñoz');
  assert.match(d.note, /Windows-1252/);
});
