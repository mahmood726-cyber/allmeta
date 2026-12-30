// transitivity: cells and rows the page cannot read are refused by row and value. parseFloat used to read "45-60" as 45,
// "12 years" as 12 and the decimal comma "5,7" as two modifiers (5 and 7), and dropped "<8" and short rows without a
// word; the page then gave its verdict on what was left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const page = () => loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'], pick: s => /assessTransitivity/.test(s) });
function screen(transit, rep = '') {
  const p = page();
  p.el('f-transit').value = transit; p.el('f-rep').value = rep; p.fire('btn-run');
  return { t: text(p.el('transit-out').innerHTML), r: text(p.el('rep-out').innerHTML), last: p.ctx.__lastTransit, lastRep: p.ctx.__lastRep };
}
const H = 'trial, node, HbA1c, age\n';

for (const [name, rows, want] of [
  ['decimal comma', 'A1, sema, 5,7, 46\nA2, tirz, 5,8, 45', /Line 2 \(A1\) has 5 values, the header has 4.*decimal comma/],
  ['range', 'A1, sema, 45-60, 46\nA2, tirz, 7.9, 45', /Line 2 \(A1\), HbA1c: “45-60” is not a number/],
  ['unit in the cell', 'A1, sema, 5.7, 12 years\nA2, tirz, 7.9, 45', /Line 2 \(A1\), age: “12 years” is not a number/],
  ['limit', 'A1, sema, 5.7, 46\nA2, tirz, <8, 45', /Line 3 \(A2\), HbA1c: “<8” is not a number/],
  ['short row', 'A1, sema, 5.7, 46\nA2, tirz', /Line 3 \(A2\) needs a trial, a node and at least one modifier value/],
]) test(`transitivity table, ${name}: refused with the line, no verdict`, () => {
  const { t, last } = screen(H + rows);
  assert.match(t, /^Not screened\./);
  assert.match(t, want);
  assert.doesNotMatch(t, /plausible|questionable/);
  assert.equal(last, null);
});

test('blank and "not reported" cells are missing, as before; signs, exponents and % are numbers', () => {
  const { last } = screen('# note\n' + H + 'A1, sema, 5.7,\nA2, sema, NR, 46\nB1, tirz, +5.9, n/a\nB2, tirz, 5.8e0, 48%\nB3, tirz, .5e1');
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ${b}`);
  near(last.modifiers[0].nodeMeans.sema, 5.7); near(last.modifiers[0].nodeMeans.tirz, (5.9 + 5.8 + 5) / 3);
  near(last.modifiers[1].nodeMeans.sema, 46); near(last.modifiers[1].nodeMeans.tirz, 48);
});

test('representativeness: unreadable values are refused, a missing one is shown as missing', () => {
  assert.match(screen('', 'HbA1c, 5,7, 5,9').r, /^Not screened\. Line 1 \(HbA1c\) has 5 values.*decimal comma/);
  assert.match(screen('', 'age, 45-60, 50, 10').r, /Line 1 \(age\), trial mean: “45-60” is not a number/);
  assert.match(screen('', 'age, 50, 50, ten').r, /target SD: “ten” is not a number/);
  assert.equal(screen('', 'age, 50, 50, ten').lastRep, null);
  assert.match(screen('', 'modifier, trial mean, target mean, target SD\nage, 50, 51, 10\nBMI, NR, 30, 5').r, /age 50 51 -1\.00 .* ok BMI missing$/);
});

test('the example is read as before', () => {
  const p = page(); p.fire('btn-example');
  assert.equal(p.ctx.__lastTransit.flags, 1);
  assert.equal(p.ctx.__lastRep.modifiers.length, 4);
});
