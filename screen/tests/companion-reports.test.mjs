// Run from the repository root: node --test screen/tests/companion-reports.test.mjs
// A record Screen marks as a duplicate leaves the screening queue. Reports whose titles differ
// only in their numbers are different papers or different trials ("CRASH-2" vs "CRASH-3",
// "type 1" vs "type 2", "12-month" vs "24-month" follow-up), and the same first author in the
// same year is common for them, so the relaxed author+year threshold must not merge them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math');
const end = html.indexOf('    function runDedup()');
assert.ok(start > 0 && end > start, 'dedup markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title, author, year, doi) => ({ id, title, authors: [author], year, doi: doi || '' });
const dupMap = recs => recs.map(r => r.id + ':' + (r.dup ? r.dupOf : '-')).join(' ');

const companions = () => [
  R('a', 'Dapagliflozin in heart failure with reduced ejection fraction: 12-month outcomes', 'McMurray JJ', '2020', '10.1000/a'),
  R('b', 'Dapagliflozin in heart failure with reduced ejection fraction: 24-month outcomes', 'McMurray JJ', '2020', '10.1000/b'),
  R('c', 'Insulin degludec versus glargine in type 1 diabetes', 'Heller S', '2012'),
  R('d', 'Insulin degludec versus glargine in type 2 diabetes', 'Heller S', '2012'),
  R('e', 'Tranexamic acid in trauma: CRASH-2 results', 'Shakur H', '2010'),
  R('f', 'Tranexamic acid in trauma: CRASH-3 results', 'Shakur H', '2010'),
];

test('reports differing only in title numbers stay in the screening set', () => {
  const recs = companions();
  ctx.dedupCore(recs, {});
  assert.equal(dupMap(recs), 'a:- b:- c:- d:- e:- f:-');
});

test('the same holds on the blocked path used for more than 60 records', () => {
  const recs = companions();
  for (let i = 0; i < 70; i++) recs.push(R('z' + i, 'Unrelated filler record number ' + 'abcdefghij'[i % 10] + ' about topic ' + 'klmnopqrst'[(i / 10) | 0], 'Filler F', '1999'));
  ctx.dedupCore(recs, {});
  assert.equal(dupMap(recs.slice(0, 6)), 'a:- b:- c:- d:- e:- f:-');
});

test('control: a reformatted duplicate and a same-DOI duplicate still merge, as does a title that lost its numbers', () => {
  const recs = [
    R('p', 'Empagliflozin in heart failure with a preserved ejection fraction', 'Anker SD', '2021', '10.1056/NEJMoa2107038'),
    R('q', 'Empagliflozin in Heart Failure with a Preserved Ejection Fraction.', 'Anker SD', '2021', ''),
    R('r', 'Effects of CRASH-2 tranexamic acid on death', 'Shakur H', '2010', ''),
    R('s', 'EFFECTS OF CRASH 2 TRANEXAMIC ACID ON DEATH.', 'Shakur H', '2010', ''),
    R('t', 'Some other title', 'X Y', '2001', '10.1000/same'),
    R('u', 'A different title entirely', 'X Y', '2001', '10.1000/same'),
    R('v', 'Sotagliflozin in heart failure after worsening: the SOLOIST-WHF trial 2021', 'Bhatt DL', '2021', '10.1000/v1'),
    R('w', 'Sotagliflozin in heart failure after worsening: the SOLOIST-WHF trial', 'Bhatt DL', '2021', '10.1000/v2'),
  ];
  ctx.dedupCore(recs, {});
  assert.equal(dupMap(recs), 'p:- q:p r:- s:r t:- u:t v:- w:v');
});

// Follow-up (review findings): numbers are read whole, in order. "0.5 mg" and "5.0 mg" are different
// doses; "2 mg"/"2.0 mg", "0.5"/"0.50" and "1,000 IU"/"1000 IU" are the same number written differently.
test('decimal doses stay apart; number formatting alone does not block a merge', () => {
  const pair = (x, y) => { const recs = [R('a', x, 'Smith J', '2020'), R('b', y, 'Smith J', '2020')]; ctx.dedupCore(recs, {}); return dupMap(recs); };
  const t = d => 'Efficacy and safety of haloperidol ' + d + ' for delirium: a randomized controlled trial';
  assert.equal(pair(t('0.5 mg'), t('5.0 mg')), 'a:- b:-');
  const s = d => 'Efficacy and safety of semaglutide ' + d + ' in adults with obesity: a randomized controlled trial';
  assert.equal(pair(s('2 mg'), s('2.0 mg')), 'a:- b:a');
  assert.equal(pair(t('0.5 mg'), t('0.50 mg')), 'a:- b:a');
  const v = d => 'Vitamin D ' + d + ' daily in older adults with low bone density: a randomized controlled trial';
  assert.equal(pair(v('1,000 IU'), v('1000 IU')), 'a:- b:a');
  const y = (a, b) => 'Exercise in type ' + a + ' diabetes: ' + b + '-year outcomes of a randomized controlled trial';
  assert.equal(pair(y(1, 2), y(2, 1)), 'a:- b:-');
});

// Third round: Unicode superscript/subscript digits are the same numbers (NFKC), so these still merge.
test('superscript and subscript digits match plain digits', () => {
  const pair = (x, y) => { const recs = [R('a', x, 'Smith J', '2020', '10.1/x'), R('b', y, 'Smith J', '2020')]; ctx.dedupCore(recs, {}); return dupMap(recs); };
  assert.equal(pair('Vitamin D\u2083 supplementation and 25-hydroxyvitamin D in 2000 older adults',
    'Vitamin D3 supplementation and 25-hydroxyvitamin D in 2000 older adults'), 'a:- b:a');
  assert.equal(pair('Effect of SGLT2 inhibitors in patients with BMI \u226530 kg/m\u00b2',
    'Effect of SGLT2 inhibitors in patients with BMI \u226530 kg/m2'), 'a:- b:a');
});

// Fourth round added a join of space-separated thousands ("1 000 IU"); the fifth round removed it again
// (it read "D3 800 IU" as 3800, see below). Two separate numbers stay two numbers.
test('two separate numbers stay two numbers', () => {
  const pair = (x, y) => { const recs = [R('a', x, 'Smith J', '2020'), R('b', y, 'Smith J', '2020')]; ctx.dedupCore(recs, {}); return dupMap(recs); };
  const t = (a, b) => 'Insulin in type ' + a + ' diabetes: ' + b + ' patients in a randomized controlled trial';
  assert.equal(pair(t(1, 200), t(2, 200)), 'a:- b:-');
});

// Fifth round. Joining space-separated digits read "D3 800 IU" as 3800, so it no longer matched
// "D3 (800 IU)" and a true duplicate stayed in. Only comma thousands are joined now (simpler; a missed
// "1 000" vs "1000" duplicate is recoverable). ".5 mg" is 0.5, not 5.
test('numbers next to each other stay separate numbers', () => {
  const pair = (x, y) => { const recs = [R('a', x, 'Smith J', '2020'), R('b', y, 'Smith J', '2020')]; ctx.dedupCore(recs, {}); return dupMap(recs); };
  const v = d => 'Vitamin D3 ' + d + ' daily in older adults with low bone density: a randomized controlled trial';
  assert.equal(pair(v('800 IU'), v('(800 IU)')), 'a:- b:a');
  assert.equal(pair(v('800 IU'), v(', 800 IU')), 'a:- b:a');
});

test('a dose written ".5 mg" is 0.5 mg', () => {
  const pair = (x, y) => { const recs = [R('a', x, 'Smith J', '2020'), R('b', y, 'Smith J', '2020')]; ctx.dedupCore(recs, {}); return dupMap(recs); };
  const t = d => 'Efficacy and safety of haloperidol ' + d + ' mg for delirium: a randomized controlled trial';
  assert.equal(pair(t('.5'), t('5')), 'a:- b:-');
  assert.equal(pair(t('.5'), t('0.5')), 'a:- b:a');
});

// Sixth round. "1 000 IU" (space or thin-space thousands) is 1000 again, as main merged it; a space joins
// digit groups only when the first group stands alone, so "D3 800 IU" is still 3 and 800 (test above).
test('"1 000 IU" is 1000 IU, on both dedup paths', () => {
  const v = d => 'Vitamin D ' + d + ' IU daily in older adults with low bone density: a randomized controlled trial';
  for (const sp of ['1 000', '1\u2009000', '1\u00a0000']) {
    const recs = [R('a', v(sp), 'Smith J', '2020'), R('b', v('1000'), 'Smith J', '2020')];
    ctx.dedupCore(recs, {});
    assert.equal(dupMap(recs), 'a:- b:a');
    const big = [R('a', v(sp), 'Smith J', '2020'), R('b', v('1000'), 'Smith J', '2020')];
    for (let i = 0; i < 70; i++) big.push(R('z' + i, 'Unrelated filler record number ' + 'abcdefghij'[i % 10] + ' about topic ' + 'klmnopqrst'[(i / 10) | 0], 'Filler F', '1999'));
    ctx.dedupCore(big, {});
    assert.equal(dupMap(big.slice(0, 2)), 'a:- b:a');
  }
});
