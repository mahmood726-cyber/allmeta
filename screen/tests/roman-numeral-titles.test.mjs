// Run from the repository root: node --test screen/tests/roman-numeral-titles.test.mjs
// A Roman numeral after "phase", "stage", "type", "grade" or "class" is a number of the title: "type I" and "type II",
// "phase II" and "phase III", "stage III" and "stage IV" name different papers, as "type 1" and "type 2" do.
// The same numeral written another way ("phase 3", "type-II", "Ⅲ") is still the same number.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title) => ({ id, title, authors: ['Smith J'], year: '2020', doi: '' });
const dups = (a, b, filler) => {
  const recs = [R('a', a), R('b', b)];
  if (filler) for (let i = 0; i < 70; i++) recs.push({ id: 'z' + i, title: 'Unrelated filler record number ' + 'abcdefghij'[i % 10] + ' about topic ' + 'klmnopqrst'[(i / 10) | 0], authors: ['Filler F'], year: '1999', doi: '' });
  ctx.dedupCore(recs, {});
  return recs.slice(0, 2).map(r => r.dup ? r.dupOf : '-').join(' ');
};
const sub = (t, s) => t.replace('%s', s);

for (const filler of [false, true]) {
  const path = filler ? ' (blocked path)' : '';
  test('different Roman numerals after phase, type, stage or class are different numbers' + path, () => {
    const p = 'Drug X in rheumatoid arthritis: results of a phase %s randomized trial';
    assert.equal(dups(sub(p, 'II'), sub(p, 'III'), filler), '- -');
    const d = 'Insulin degludec versus glargine in type %s diabetes: 52-week results';
    assert.equal(dups(sub(d, 'I'), sub(d, 'II'), filler), '- -');
    const s = 'Pembrolizumab plus chemotherapy in stage %s non-small-cell lung cancer: a randomized trial';
    assert.equal(dups(sub(s, 'III'), sub(s, 'IV'), filler), '- -');
    assert.equal(dups(sub(s, 'IIIB'), sub(s, 'IV'), filler), '- -');
    const c = 'Expression of MHC class %s molecules on tumour cells and response to checkpoint inhibition';
    assert.equal(dups(sub(c, 'I'), sub(c, 'II'), filler), '- -');
    assert.equal(dups(sub(p, 'I/II'), sub(p, 'II/III'), filler), '- -');
    assert.equal(dups(sub(d, '1'), sub(d, 'II'), filler), '- -');
  });
  test('control: the same Roman numeral merges, however it is written' + path, () => {
    const p = 'Drug X in rheumatoid arthritis: results of a phase %s randomized trial';
    assert.equal(dups(sub(p, 'III'), sub(p, 'III'), filler), '- a');
    assert.equal(dups(sub(p, 'III'), sub(p, 'iii'), filler), '- a');
    assert.equal(dups(sub(p, 'III'), sub(p, '3'), filler), '- a');
    assert.equal(dups(sub(p, 'II/III'), sub(p, '2/3'), filler), '- a');
    assert.equal(dups(sub(p, 'I-II'), sub(p, '1-2'), filler), '- a');
    assert.equal(dups(sub(p, 'III'), sub(p, 'Ⅲ'), filler), '- a');
    const d = 'Insulin degludec versus glargine in type %s diabetes: 52-week results';
    assert.equal(dups(sub(d, 'II'), sub(d, 'II'), filler), '- a');
    assert.equal(dups(sub(d, 'II'), sub(d, '2'), filler), '- a');
    assert.equal(dups(sub(d, 'II').replace('type ', 'type-'), sub(d, 'II'), filler), '- a');
    assert.equal(dups(sub(d, 'II').replace('type ', 'type-'), sub(d, '2'), filler), '- a');
    assert.equal(dups(sub(d, 'Ⅱ'), sub(d, 'II'), filler), '- a');
    // a title cut before its numeral still matches on the other fields
    assert.equal(dups(sub(p, 'III'), 'Drug X in rheumatoid arthritis: results of a phase', filler), '- a');
  });
}
