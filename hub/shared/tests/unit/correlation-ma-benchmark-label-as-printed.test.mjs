// correlation-ma/plus-core.js: the benchmark label in the plain-language sentence must agree with the number
// printed beside it, and a value that is not a correlation must get no label.
// Before this fix category() compared the UNROUNDED |r| with the cut-offs, while the sentence prints r to 3
// decimals and the cut-offs to 2: r = 0.2996 read "r = 0.300 ... a small positive correlation by Cohen's
// conventional benchmarks (Cohen 1988; |r| 0.10 / 0.30 / 0.50)". And a non-finite r or |r| > 1 fell through
// every `<` comparison and was called "large".
// Found while checking the page against a register of faults reported in the R package effectsize (classes:
// interpretation label that disagrees with the printed value; label returned for a missing value).
// Reference: the cut-offs themselves (Cohen 1988: 0.10 / 0.30 / 0.50; Gignac & Szodorai 2016: 0.10 / 0.20 / 0.30),
// lower bound inclusive, applied to the value as printed.
import test from 'node:test';
import assert from 'node:assert/strict';
import P from '../../../../correlation-ma/plus-core.js';

const cell = (r, lo, hi) => ({ applicable: true, ci_excludes_0: true, r, r_lo: lo ?? r, r_hi: hi ?? r, k: 5, method: 'REML', test: 'z', p: 0.01, tau2: 0, i2: 0 });
const summary = (r, bench) => P.plainLanguage(cell(r), { benchmark: bench }).summary;

test('a value that prints as the cut-off gets the label of the cut-off (Cohen)', () => {
  for (const [r, label] of [[0.2996, 'medium'], [-0.2996, 'medium'], [0.0996, 'small'], [0.4996, 'large']]) {
    assert.equal(P.category(r, 'cohen'), label, 'r = ' + r);
  }
  const s = summary(0.2996, 'cohen');
  assert.match(s, /r = 0\.300 /);
  assert.match(s, /a medium positive correlation/);
  assert.doesNotMatch(s, /a small positive/);
});

test('a value that prints as the cut-off gets the label of the cut-off (Gignac and Szodorai)', () => {
  assert.equal(P.category(0.1996, 'gignac'), 'typical');
  assert.equal(P.category(0.2996, 'gignac'), 'large');
  assert.match(summary(0.1996, 'gignac'), /r = 0\.200 .*a typical positive correlation/);
});

test('values that print below the cut-off keep the lower label', () => {
  for (const [r, bench, label] of [[0.2994, 'cohen', 'small'], [0.0994, 'cohen', 'very small'], [0.4994, 'cohen', 'medium'], [0.1994, 'gignac', 'small']]) {
    assert.equal(P.category(r, bench), label, bench + ' ' + r);
  }
});

test('boundaries are unchanged: lower bound inclusive, sign ignored', () => {
  const want = { cohen: [[0, 'very small'], [0.099, 'very small'], [0.1, 'small'], [0.299, 'small'], [0.3, 'medium'], [0.499, 'medium'], [0.5, 'large'], [1, 'large'], [-0.3, 'medium'], [-1, 'large']],
    gignac: [[0.099, 'very small'], [0.1, 'small'], [0.199, 'small'], [0.2, 'typical'], [0.299, 'typical'], [0.3, 'large'], [-0.2, 'typical']] };
  for (const bench of Object.keys(want)) for (const [r, label] of want[bench]) assert.equal(P.category(r, bench), label, bench + ' ' + r);
  assert.equal(P.category(0.1 + 0.2, 'cohen'), 'medium'); // 0.30000000000000004
  assert.equal(P.category(0.29999999999999993, 'cohen'), 'medium'); // prints 0.300
});

test('no label for a value that is not a correlation', () => {
  for (const r of [NaN, Infinity, -Infinity, 1.2, -2, null, undefined, '0.4']) assert.equal(P.category(r, 'cohen'), null, String(r));
  const s = P.plainLanguage(cell(NaN), { benchmark: 'cohen' }).summary;
  assert.doesNotMatch(s, /large|medium|small/);
  assert.match(s, /no benchmark label is given/);
});
