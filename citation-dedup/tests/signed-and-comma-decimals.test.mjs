// Run from the repository root: node --test citation-dedup/tests/signed-and-comma-decimals.test.mjs
// Title numbers keep a minus sign ("-20 degrees C" is not "20 degrees C") and read a decimal comma as a point
// ("0,5 mg" is "0.5 mg"), so different reports stay apart and true duplicates still merge. Hyphens inside names
// ("CRASH-2", "COVID-19") are not signs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    const STOPWORDS'), end = html.indexOf('    // --- render ---');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup; this.titleNumbers = titleNumbers;', ctx);
// main lists the record it keeps first in each cluster; these tests are about membership, so sort within clusters
const page = ctx.dedup; ctx.dedup = (...a) => page(...a).map(g => [...g].sort((x, y) => x - y));
const plain = x => JSON.parse(JSON.stringify(x));
const R = (id, title) => ({ id, title, authors: 'Smith J', year: '2020', journal: '', doi: '' });

test('a negative number in a title is a different number', () => {
  const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
  assert.deepEqual(plain(ctx.dedup([R('1', t.replace('%s', '-20')), R('2', t.replace('%s', '20'))], 0.85, 1, 'yes')), [[0], [1]]);
  assert.deepEqual(plain(ctx.dedup([R('1', t.replace('%s', '−20')), R('2', t.replace('%s', '-20'))], 0.85, 1, 'yes')), [[0, 1]]);
  assert.equal(ctx.titleNumbers('The CRASH-2 trial'), ctx.titleNumbers('The CRASH 2 trial'));
  assert.equal(ctx.titleNumbers('COVID-19 outcomes'), '19');
});

test('a decimal comma reads as a decimal point', () => {
  const t = 'Effects of melatonin %s mg on sleep quality in adults with insomnia';
  assert.deepEqual(plain(ctx.dedup([R('1', t.replace('%s', '0,5')), R('2', t.replace('%s', '0.5'))], 0.85, 1, 'yes')), [[0, 1]]);
  assert.deepEqual(plain(ctx.dedup([R('1', t.replace('%s', '0,5')), R('2', t.replace('%s', '5'))], 0.85, 1, 'yes')), [[0], [1]]);
  assert.equal(ctx.titleNumbers('A trial of 1,000 adults'), '1000');
});
