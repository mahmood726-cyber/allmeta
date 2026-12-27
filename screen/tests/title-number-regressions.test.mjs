// Run from the repository root: node --test screen/tests/title-number-regressions.test.mjs
// Duplicates that main merges must still merge: the same number written as "0,125"/"0.125",
// "½"/"1/2"/"0.5", "D-3 800"/"D-3 (800)" or "≤−20"/"≤ −20". A minus after "≤" is a sign.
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
  test('a three-place decimal comma is a decimal, not thousands' + path, () => {
    const t = 'Efficacy and safety of digoxin %s mg in patients with chronic heart failure: a randomized controlled trial';
    assert.equal(dups(sub(t, '0,125'), sub(t, '0.125'), filler), '- a');
    assert.equal(dups(sub(t, '0,125'), sub(t, '125'), filler), '- -');
  });
  test('fractions read as their value' + path, () => {
    const t = 'Efficacy and safety of haloperidol %s mg for delirium: a randomized controlled trial';
    assert.equal(dups(sub(t, '½'), sub(t, '0.5'), filler), '- a');
    assert.equal(dups(sub(t, '1/2'), sub(t, '0.5'), filler), '- a');
    assert.equal(dups(sub(t, '1½'), sub(t, '1.5'), filler), '- a');
    assert.equal(dups(sub(t, '½'), sub(t, '2'), filler), '- -');
  });
  test('a hyphenated name is not joined to the next number as thousands' + path, () => {
    assert.equal(dups('Vitamin D-3 800 IU daily in older adults with low bone density: a randomized controlled trial',
      'Vitamin D-3 (800 IU) daily in older adults with low bone density: a randomized controlled trial', filler), '- a');
  });
  test('a minus after an inequality sign is a sign' + path, () => {
    const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
    assert.equal(dups(sub(t, '≤−20'), sub(t, '≤ −20'), filler), '- a');
    assert.equal(dups(sub(t, '≤−20'), sub(t, '≤20'), filler), '- -');
  });
  // Final-round review: readings that main merges must still merge; only numbers that differ
  // under every reading block a merge.
  test('a slash between numbers may separate them, not divide' + path, () => {
    assert.equal(dups('Efficacy and safety of interleukin 12/23 blockade in adults with psoriasis: a randomized controlled trial',
      'Efficacy and safety of interleukin 12 and 23 blockade in adults with psoriasis: a randomized controlled trial', filler), '- a');
  });
  test('spaced mixed numbers and spaced fractions read as their value' + path, () => {
    const t = 'Efficacy and safety of haloperidol %s mg for delirium: a randomized controlled trial';
    assert.equal(dups(sub(t, '1 1/2'), sub(t, '1.5'), filler), '- a');
    assert.equal(dups(sub(t, '1 ½'), sub(t, '1½'), filler), '- a');
    assert.equal(dups(sub(t, '1/2'), sub(t, '1 / 2'), filler), '- a');
    assert.equal(dups(sub(t, '1 1/2'), sub(t, '2.5'), filler), '- -');
  });
  test('a minus after "≈" is a sign' + path, () => {
    const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
    assert.equal(dups(sub(t, '≈−20'), sub(t, '≈ −20'), filler), '- a');
    assert.equal(dups(sub(t, '≈−20'), sub(t, '≈20'), filler), '- -');
  });
}
