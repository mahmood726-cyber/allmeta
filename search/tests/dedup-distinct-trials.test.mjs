// Run from the repository root: node --test search/tests/dedup-distinct-trials.test.mjs
// The title-similarity step of search's dedup must not fold two different
// studies into one record (the folded one is dropped from Screen, RIS and JSON).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function clean(s, cap)');
const end = html.indexOf('    // ======== query expansion');
assert.ok(start > 0 && end > start, 'dedup code markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup;', ctx);

// Shared author is synthetic metadata for exact-title merge controls, not a source claim.
const rec = (source, title, extra = {}) => ({ source, title, doi: '', pmid: '', abstract: '', authors: ['Synthetic fixture author'], ...extra });
const kept = recs => ctx.dedup(recs).filter(r => !r.dup).map(r => r.title);

test('different trials with near-identical titles are both kept', () => {
  for (const [a, b] of [
    ['Intensive versus standard blood-pressure control in type 2 diabetes', 'Intensive versus standard blood-pressure control in type 1 diabetes'],
    ['Tranexamic acid in trauma patients (CRASH-2)', 'Tranexamic acid in trauma patients (CRASH-3)'],
  ]) assert.equal(kept([rec('EuropePMC', a), rec('CT.gov', b)]).length, 2, `${a} | ${b}`);
});

test('records with two different DOIs are never merged on title alone', () => {
  const r = kept([rec('EuropePMC', 'Low-dose versus high-dose aspirin', { doi: '10.1000/a1' }),
    rec('Crossref', 'High-dose versus low-dose aspirin', { doi: '10.1000/b2' })]);
  assert.equal(r.length, 2);
});

test('control: the same trial from two sources is still merged', () => {
  const t = 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction';
  assert.deepEqual(kept([rec('EuropePMC', t, { doi: '10.1056/nejmoa1911303' }), rec('CT.gov', t.toUpperCase() + '.')]), [t]);
  assert.equal(kept([rec('EuropePMC', t, { doi: '10.1056/nejmoa1911303' }), rec('OpenAlex', t, { doi: '10.1056/nejmoa1911303' })]).length, 1);
  assert.equal(kept([rec('EuropePMC', 'Effect of X in type 2 diabetes (TRIAL-2)'), rec('Crossref', 'Effect of X in type 2 diabetes: (TRIAL-2)', { doi: '10.1/x' })]).length, 1);
});

test('different decimal doses in the title are different trials', () => {
  const a = 'Melatonin 0.5 mg for sleep disorders in children: a randomized controlled trial';
  const b = 'Melatonin 5.0 mg for sleep disorders in children: a randomized controlled trial';
  assert.equal(kept([rec('CT.gov', a, { nct: 'NCT00000001' }), rec('CT.gov', b, { nct: 'NCT00000002' })]).length, 2);
  // Equal numeric doses alone do not meet the exact-normalized-title rule.
  assert.equal(kept([rec('EuropePMC', 'Melatonin 5.0 mg for sleep disorders in children'), rec('CT.gov', 'Melatonin 5 mg for sleep disorders in children')]).length, 2);
});

test('two registrations (NCT ids) are two trials, even under one title', () => {
  const t = 'Dapagliflozin in Patients with Heart Failure and Reduced Ejection Fraction';
  assert.equal(kept([rec('CT.gov', t, { nct: 'NCT00000001' }), rec('CT.gov', t, { nct: 'NCT00000002' })]).length, 2);
  // the published record without an NCT id still merges with its registration
  assert.equal(kept([rec('EuropePMC', t, { doi: '10.1/x' }), rec('CT.gov', t, { nct: 'NCT00000001' })]).length, 1);
});

test('Roman numerals after type / phase count as numbers', () => {
  const ins = n => `Insulin glargine versus placebo in adults with type ${n} diabetes mellitus: a randomised trial`;
  const ph = n => `Pembrolizumab in advanced gastric cancer: a phase ${n} randomised open label trial`;
  assert.equal(kept([rec('EuropePMC', ins('I')), rec('CT.gov', ins('II'))]).length, 2);
  assert.equal(kept([rec('EuropePMC', ph('II')), rec('CT.gov', ph('III'))]).length, 2);
  assert.equal(kept([rec('EuropePMC', ph('III')), rec('CT.gov', ph('III'))]).length, 1);
  assert.equal(kept([rec('EuropePMC', ins('II')), rec('CT.gov', ins('2'))]).length, 2);
});
