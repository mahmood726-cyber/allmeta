// benford-screen: digits inside a study name were screened as values. Pasting two columns
// ("S1 120") doubled N and filled the leading digits with the study numbers; "10-20" and
// "2020-01-15" were counted by their first number. They are now left out and named.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function screen(v) {
  const p = loadPage('benford-screen/index.html', { shared: ['shared/benford-v1.js'], pick: s => /AlmBenford\.analyze/.test(s) });
  p.el('f-data').value = v;
  p.fire('btn-run');
  return { r: p.ctx.__lastBenford, out: text(p.el('result').innerHTML) };
}
const counts = v => Array.from(screen(v).r.counts);

test('study names beside the values are not counted', () => {
  const { r, out } = screen('S1 120\nS2 340\nNCT03456789 560\nCOVID-19 780');
  assert.equal(r.n, 4);
  assert.deepEqual(Array.from(r.counts), [1, 0, 1, 0, 1, 0, 1, 0, 0]);
  assert.match(out, /Not counted, because they are not plain numbers: “S1”, “S2”, “NCT03456789”, “COVID-19”/);
});

test('ranges, dates and dotted codes are named, not cut to their first number', () => {
  const { r, out } = screen('10-20 2020-01-15 12.5.3 700');
  assert.deepEqual(Array.from(r.counts), [0, 0, 0, 0, 0, 0, 1, 0, 0]);
  for (const t of ['10-20', '2020-01-15', '12.5.3']) assert.ok(out.includes(t), t);
});

test('plain numbers read as before, without a note', () => {
  assert.deepEqual(counts('120;340;560'), [1, 0, 1, 0, 1, 0, 0, 0, 0]);
  assert.deepEqual(counts('n=12, -35 4e5 2.5e-3 6E+2 12/340'), [2, 1, 2, 1, 0, 1, 0, 0, 0]);
  assert.doesNotMatch(screen('120 340 0.5').out, /Not counted/);
});

test('a range with an en dash and a date with slashes are left out too', () => {
  const { r, out } = screen('10\u201320 15/01/2020 700 12/340');
  assert.deepEqual(Array.from(r.counts), [1, 0, 1, 0, 0, 0, 1, 0, 0]);
  for (const t of ['10\u201320', '15/01/2020']) assert.ok(out.includes(t), t);
});
