// pubbias-tests fail-safe N panel: the alpha guidance. metafor's Rosenthal fsn() uses a one-tailed alpha, so a
// two-sided 5% test is alpha = 0.025 (the panel note said 0.10, which is one-sided 5%, i.e. two-sided 10%).
// R 4.6.0, metafor 5.2-1: yi = c(0.3, 0.2, 0.4), vi = c(0.04, 0.01, 0.02)
//   fsn(yi, vi, alpha = 0.05)$fsnum  12
//   fsn(yi, vi, alpha = 0.10)$fsnum  22
//   fsn(yi, vi, alpha = 0.025)$fsnum  8
// The General replay comment must not say only "the last digits" differ: N itself can differ by one or more
// (corpus dat.hart1999::002, General/ML: page 19, stock fsn() 21, fsn() with a tight rma() 19).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const F = require('../../../../pubbias-tests/fsn.js');

test('Rosenthal N at alpha 0.05, 0.10 and 0.025 equals metafor fsn()', () => {
  const yi = [0.3, 0.2, 0.4], vi = [0.04, 0.01, 0.02];
  assert.equal(F.fsn(yi, vi, { type: 'Rosenthal', alpha: 0.05 }).fsnum, 12);
  assert.equal(F.fsn(yi, vi, { type: 'Rosenthal', alpha: 0.10 }).fsnum, 22);
  assert.equal(F.fsn(yi, vi, { type: 'Rosenthal', alpha: 0.025 }).fsnum, 8);
});

test('panel note: a two-sided 5% Rosenthal test is alpha = 0.025, not 0.10', () => {
  const html = read('pubbias-tests/index.html'), note = html.slice(html.indexOf('<p id="fsn-note">'), html.indexOf('</p>', html.indexOf('<p id="fsn-note">')));
  assert.ok(note.length > 100);
  assert.doesNotMatch(note, /0\.10 for a two-sided 5%/);
  assert.match(note, /&alpha; = 0\.025 for a two-sided 5% test/);
});

test('General R replay comment says N can differ, not only the last digits', () => {
  const ui = read('pubbias-tests/fsn-ui.js');
  assert.doesNotMatch(ui, /can differ in the last digits/);
  assert.match(ui, /N can differ/);
});
