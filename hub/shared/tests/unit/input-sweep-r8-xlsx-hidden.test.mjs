// Input sweep r8: hidden columns in a workbook are named, merged and multi-row headings keep reading correctly.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
const require = createRequire(import.meta.url), S = resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)));
for (const f of ['input-guard', 'ma-studies-v1']) try { require(resolve(S, f + '.js')); } catch (e) { /* optional */ }
const X = require(resolve(S, 'xlsx-read.js')), A = require(resolve(S, 'analyse-my-data.js'));
const Xl = X.AlmXlsx || globalThis.AlmXlsx || X;
const fx = (n) => new Uint8Array(readFileSync(fileURLToPath(new URL('../fixtures/' + n, import.meta.url)))).buffer;
const read = async (n) => { const wb = await Xl.open(fx(n)); return Xl.table(wb.sheets[0], (s) => { try { return !!A.detect(A.parseTable(s)).type; } catch (e) { return false; } }); };
test('a hidden column is named with its heading, and the note says it is included', async () => {
  const t = await read('r8-hidden-col.xlsx');
  assert.ok(t.notes.some((x) => /hidden in the sheet but included here: 'SE \(old, wrong\)' \(C\)/.test(x)), t.notes.join(' | '));
});
test('a visible table has no hidden-column note', async () => {
  const t = await read('r8-plain.xlsx'); assert.ok(!t.notes.some((x) => /hidden/.test(x)));
});
test('two SE columns, one hidden, are still refused (not guessed), and the hidden one is named', async () => {
  const t = await read('r8-hidden-dup-se.xlsx'), p = A.parseTable(t.text);
  assert.equal(A.detect(p).type, null); assert.ok(t.notes.some((x) => /hidden/.test(x)));
});
test('a merged title above the header and a merged group heading over Effect/SE read the same table as the plain sheet', async () => {
  const plain = (await read('r8-plain.xlsx')).text;
  assert.equal((await read('r8-merged-title.xlsx')).text, plain); assert.equal((await read('r8-multirow-header.xlsx')).text, plain);
});
