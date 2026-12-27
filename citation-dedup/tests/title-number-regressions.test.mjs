// Run from the repository root: node --test citation-dedup/tests/title-number-regressions.test.mjs
// Duplicates that main merges must still merge: the same number written as "0,125"/"0.125",
// "½"/"1/2"/"0.5", "D-3 800"/"D-3 (800)", "≤−20"/"≤ −20" or "~20"/"20". "~" means about, not minus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    const STOPWORDS'), end = html.indexOf('    // --- render ---');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup;', ctx);
// main lists the record it keeps first in each cluster; these tests are about membership, so sort within clusters
const page = ctx.dedup; ctx.dedup = (...a) => page(...a).map(g => [...g].sort((x, y) => x - y));
const R = (id, title) => ({ id, title, authors: 'Smith J', year: '2020', journal: '', doi: '' });
const clusters = (a, b) => JSON.stringify(ctx.dedup([R('1', a), R('2', b)], 0.85, 1, 'yes'));
const ONE = '[[0,1]]', TWO = '[[0],[1]]';
const sub = (t, s) => t.replace('%s', s);

test('a three-place decimal comma is a decimal, not thousands', () => {
  const t = 'Effects of digoxin %s mg on cardiac function in patients with heart failure';
  assert.equal(clusters(sub(t, '0,125'), sub(t, '0.125')), ONE);
  assert.equal(clusters(sub(t, '0,125'), sub(t, '125')), TWO);
});
test('fractions read as their value', () => {
  const t = 'Efficacy and safety of haloperidol %s mg for delirium: a randomized controlled trial';
  assert.equal(clusters(sub(t, '½'), sub(t, '0.5')), ONE);
  assert.equal(clusters(sub(t, '1/2'), sub(t, '0.5')), ONE);
  assert.equal(clusters(sub(t, '1½'), sub(t, '1.5')), ONE);
  assert.equal(clusters(sub(t, '½'), sub(t, '2')), TWO);
});
test('a hyphenated name is not joined to the next number as thousands', () => {
  assert.equal(clusters('Vitamin D-3 800 IU daily in older adults with low bone density: a randomized controlled trial',
    'Vitamin D-3 (800 IU) daily in older adults with low bone density: a randomized controlled trial'), ONE);
});
test('a minus after an inequality sign is a sign', () => {
  const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
  assert.equal(clusters(sub(t, '≤−20'), sub(t, '≤ −20')), ONE);
  assert.equal(clusters(sub(t, '≤−20'), sub(t, '≤20')), TWO);
});
test('a tilde means about, not minus', () => {
  const t = 'Storage of human serum samples at %s degrees C for clinical biomarker analysis';
  assert.equal(clusters(sub(t, '~20'), sub(t, '-20')), TWO);
  assert.equal(clusters(sub(t, '~20'), sub(t, '20')), ONE);
});
// Final-round review: readings that main merges must still merge; only numbers that differ
// under every reading keep two records apart (shared with screen, #964).
test('spaced mixed numbers and spaced fractions read as their value', () => {
  const t = 'Effects of melatonin %s mg on sleep quality in adults with insomnia';
  assert.equal(clusters(sub(t, '1 1/2'), sub(t, '1.5')), ONE);
  assert.equal(clusters(sub(t, '1 ½'), sub(t, '1½')), ONE);
  assert.equal(clusters(sub(t, '1/2'), sub(t, '1 / 2')), ONE);
  assert.equal(clusters(sub(t, '1 1/2'), sub(t, '2.5')), TWO);
});
test('a slash between numbers may separate them, not divide', () => {
  assert.equal(clusters('Efficacy and safety of interleukin 12/23 blockade in adults with psoriasis: a randomized controlled trial',
    'Efficacy and safety of interleukin 12 and 23 blockade in adults with psoriasis: a randomized controlled trial'), ONE);
});
test('a minus after "≈" is a sign', () => {
  const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
  assert.equal(clusters(sub(t, '≈−20'), sub(t, '≈ −20')), ONE);
  assert.equal(clusters(sub(t, '≈−20'), sub(t, '≈20')), TWO);
});
test('a fraction with spaces around its slash is that fraction, and "6 -12" is a range', () => {
  const t = 'Once-weekly dulaglutide %s mg in adults with type 2 diabetes: a randomized controlled trial';
  assert.equal(clusters(sub(t, '1 / 2'), sub(t, '0.5')), ONE);
  assert.equal(clusters(sub(t, '1 / 4'), sub(t, '0.5')), TWO);
  const f = 'Weight regain at %s months after stopping semaglutide in adults with obesity: a cohort study';
  for (const w of ['6 -12', '6 \u221212', '6 - 12', '6 \u201312']) assert.equal(clusters(sub(f, w), sub(f, '6-12')), ONE, w);
  assert.equal(clusters(sub(f, '6 -12'), sub(f, '6-24')), TWO);
  assert.equal(clusters(sub(f, 'minus 6 -12'), sub(f, 'minus 6 to 12')), ONE);
  const c = 'Storage of human serum samples at %s degrees C for clinical biomarker analysis';
  assert.equal(clusters(sub(c, '-20'), sub(c, '20')), TWO);   // no number before the minus: still a sign
});
test('"0.5 mg", "1/2 mg" and "1 and 2 mg" are two reports, in every input order', () => {
  const t = 'Once-weekly dulaglutide %s mg in adults with type 2 diabetes: a randomized controlled trial';
  const all = ['0.5', '1/2', '1 and 2'];
  for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    const g = ctx.dedup(p.map((k, n) => R(String(n), sub(t, all[k]))), 0.8, 1, 'yes');
    assert.equal(g.length, 2, p.join());
    assert.ok(!g.some(c => c.map(i => p[i]).includes(0) && c.map(i => p[i]).includes(2)), 'half a milligram is not 1 and 2 mg');
  }
});
test('"6/12" and "12/24" months are different time points although both fractions are 0.5', () => {
  const f = 'Weight regain at months %s after stopping semaglutide in adults with obesity: a cohort study';
  assert.equal(clusters(sub(f, '6/12'), sub(f, '12/24')), TWO);
  assert.equal(clusters(sub(f, '6/12'), sub(f, '6 and 12')), ONE);
  assert.equal(clusters(sub(f, '6/12'), sub(f, '6 / 12')), ONE);
});
