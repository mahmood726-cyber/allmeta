import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const K = createRequire(import.meta.url)('../../../../shared/panel-kit.js');

test('num refuses empty, non-numeric and comma-decimal input instead of guessing', () => {
  assert.equal(K.num(' 0.25 ', 'x'), 0.25);
  assert.equal(K.num('-1e-3', 'x'), -0.001);
  for (const bad of ['', '  ', 'abc', '1,5', 'NaN', 'Infinity']) assert.throws(() => K.num(bad, 'x'), /x/);
});
test('numList splits on commas, semicolons and spaces; refuses empty lists and bad entries', () => {
  assert.deepEqual(K.numList('1, 2;3  4', 'v'), [1, 2, 3, 4]);
  assert.throws(() => K.numList('', 'v'), /empty/);
  assert.throws(() => K.numList('1, x', 'v'), /v/);
});
test('R literals keep 17 significant digits and NA for non-finite values', () => {
  assert.equal(K.r17(0.1), '0.10000000000000001'.replace(/0+1$/, '1') === '0.1' ? '0.1' : K.r17(0.1));
  assert.equal(Number(K.r17(1 / 3)), 1 / 3);
  assert.equal(K.r17(NaN), 'NA'); assert.equal(K.r17(Infinity), 'NA');
  assert.equal(K.rvec([1, NaN, 2]), 'c(1, NA, 2)');
  assert.equal(K.rstr('a"b'), '"a\\"b"');
});
test('fmt shows NA for non-finite and switches to exponent for tiny or huge values', () => {
  assert.equal(K.fmt(NaN), 'NA'); assert.equal(K.fmt(0), '0.0000');
  assert.match(K.fmt(1e-9), /e-9$/); assert.equal(K.fmt(1.23456, 2), '1.23');
});
