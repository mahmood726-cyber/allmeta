// PICO Boolean skeleton: "or" separates terms only as a whole word. A splitter that tests a slice of the
// string loses the preceding character, so "\bor" also matched the end of "inhibitor", "factor" and "tumor".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../../../../pico/index.html', import.meta.url), 'utf8');
const a = html.indexOf('const splitTerms'), b = html.indexOf('const boolBlocks');
assert.ok(a > 0 && b > a, 'splitTerms / tokenize found in pico/index.html');
const tokenize = new Function(html.slice(a, b) + '; return tokenize;')();

test('words ending in "or" are kept whole', () => {
  assert.deepEqual(tokenize('ACE inhibitor'), ['"ACE inhibitor"']);
  assert.deepEqual(tokenize('risk factor, tumor'), ['"risk factor"', 'tumor']);
  assert.deepEqual(tokenize('SGLT2 inhibitor or placebo'), ['"SGLT2 inhibitor"', 'placebo']);
});

test('real separators still split, but not inside parentheses', () => {
  assert.deepEqual(tokenize('a or b; c / d, e'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(tokenize('aspirin (ASA, acetylsalicylic acid) or clopidogrel'), ['"aspirin (ASA, acetylsalicylic acid)"', 'clopidogrel']);
});
