// WebR Studio dropped input lines it could not read without a word, read numbers from the leading
// digits of a field ("0.2x" -> 0.2, count "3.7" -> 3), read "0,25, 0,08" as effect 0 with SE 25, and
// cut labels at their first comma. R then analysed other data than the user had pasted.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const page = loadPage('webr-studio/index.html', { shared: ['hub/shared/tests/unit/helpers/webr-studio-preload.js'], pick: s => /const TEMPLATES/.test(s) });
const run = expr => JSON.parse(vm.runInContext(`JSON.stringify(${expr})`, page.ctx));
const parse = (tpl, text) => run(`TEMPLATES[${JSON.stringify(tpl)}].parse(${JSON.stringify(text)})`);
const note = (tpl, text) => run(`describeLines(TEMPLATES[${JSON.stringify(tpl)}], ${JSON.stringify(text)})`);

test('a field is a number only if all of it is', () => {
  assert.deepEqual(parse('rma', '0.2x, 0.1, A\n0.3, 0.1, B').map(r => r.te), [0.3]);
  assert.deepEqual(parse('rma-mh', '3.7, 50, 8, 50, A\n4, 50, 9, 50, B').map(r => r.e1), [4]);
  assert.deepEqual(parse('rma', '\u22120.30, 1e-1, A').map(r => [r.te, r.se]), [[-0.3, 0.1]]);
});

test('lines left out are named', () => {
  const n = note('rma', '0.25, 0.08, Smith\nNA, 0.10, Jones\n0.40, 0.15, Khan');
  assert.match(n, /Not used.*line 2 \(NA, 0\.10, Jones\)/);
  assert.doesNotMatch(n, /line [13]/);
});

test('decimal commas are pointed out', () => {
  assert.match(note('rma', '0,25, 0,08'), /decimal commas/);
  assert.match(note('netmeta', 'A, B, -0,30, 0,10, S1'), /decimal commas/);
});

test('a label keeps its commas', () => {
  assert.equal(parse('rma', '0.25, 0.08, Smith, 2010')[0].label, 'Smith, 2010');
  assert.equal(parse('netmeta', 'A, B, 0.1, 0.2, Lee, 2011')[0].study, 'Lee, 2011');
});

test('the examples of all templates read in full, without a note', () => {
  for (const k of run('Object.keys(TEMPLATES)')) {
    const text = run(`TEMPLATES[${JSON.stringify(k)}].data`);
    assert.equal(parse(k, text).length, text.split('\n').length, k);
    assert.equal(note(k, text), '', k);
  }
});

test('an effect of 0 written without a space is not taken for a decimal comma', () => {
  assert.equal(note('rma', '0,0.1,Smith\n0.2,0.1,Jones\n0,2e-1,Khan'), '');
  assert.equal(note('netmeta', 'A,B,0,0.12,S1'), '');
  assert.match(note('rma', '0,25,0,08'), /decimal commas/);
});

test('the netmeta recipe says which direction the P-scores assume', () => {
  const code = run(`TEMPLATES["netmeta"].code()`);
  assert.match(code, /Direction used: small\.values = \\"good\\"/);
  assert.match(code, /small\.values = \\"bad\\"/);
});
