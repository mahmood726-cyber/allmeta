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
