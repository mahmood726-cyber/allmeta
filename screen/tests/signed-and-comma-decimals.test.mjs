// Run from the repository root: node --test screen/tests/signed-and-comma-decimals.test.mjs
// Title numbers keep a minus sign ("-20 degrees C" is not "20 degrees C") and read a decimal comma as a point
// ("0,5 mg" is "0.5 mg"): different reports stay in the screening queue and true duplicates still leave it.
// Hyphens inside names ("CRASH-2", "COVID-19") are not signs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title) => ({ id, title, authors: ['Smith J'], year: '2020', doi: '' });
const dups = (a, b) => { const recs = [R('a', a), R('b', b)]; ctx.dedupCore(recs, {}); return recs.map(r => r.dup ? r.dupOf : '-').join(' '); };

test('a negative number in a title is a different number; a hyphen inside a name is not a sign', () => {
  const t = 'Effects of storage at %s degrees C on vaccine potency and stability in clinical practice';
  assert.equal(dups(t.replace('%s', '-20'), t.replace('%s', '20')), '- -');
  assert.equal(dups(t.replace('%s', '−20'), t.replace('%s', '-20')), '- a');
  assert.equal(dups('Tranexamic acid in bleeding trauma patients: the CRASH-2 randomised trial', 'Tranexamic acid in bleeding trauma patients: the CRASH 2 randomised trial'), '- a');
});

test('a decimal comma reads as a decimal point', () => {
  const t = 'Effects of melatonin %s mg on sleep quality in adults with insomnia';
  assert.equal(dups(t.replace('%s', '0,5'), t.replace('%s', '0.5')), '- a');
  assert.equal(dups(t.replace('%s', '0,5'), t.replace('%s', '5')), '- -');
});
