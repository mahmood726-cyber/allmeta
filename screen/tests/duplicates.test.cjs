// Duplicate review rules (screen/duplicates.js): the page suggests, only a stored decision sets a record aside.
const test = require('node:test'), assert = require('node:assert/strict');
const D = require('../duplicates.js');
const rec = (id, more) => Object.assign({ id, title: 'T ' + id, doi: '', pmid: '', year: '', dup: false, dupManual: false, dupOf: null }, more);
const pair = (a, b, exact, score) => ({ a, b, exact: !!exact, reason: 'same title', score: score === undefined ? 1 : score });
const AT = '2026-12-26T12:00:00.000Z';
const aside = (records) => records.filter((r) => r.dup).map((r) => r.id + '>' + r.dupOf);

test('no decision: nothing is set aside, and an old automatic mark is cleared', () => {
  const rs = [rec('a'), rec('b', { dup: true, dupOf: 'a' }), rec('m', { dupManual: true })];
  D.apply(rs, []);
  assert.deepEqual(aside(rs), ['m>(manual)']);
});
test('exact pairs come first and three copies make two questions', () => {
  const rs = ['a', 'b', 'c', 'x', 'y'].map((i) => rec(i)), ps = [pair('a', 'b'), pair('a', 'c'), pair('b', 'c'), pair('x', 'y', true, 0)];
  assert.deepEqual(D.pending(rs, ps, []).map((p) => p.a + p.b), ['xy', 'ab', 'ac']);
  // "a and b differ" brings the b-c question back
  assert.deepEqual(D.pending(rs, ps, D.reject([ps[0]], 'r1', AT)).map((p) => p.a + p.b), ['xy', 'ac', 'bc']);
});
test('copies of a copy all point at the record that is kept', () => {
  const rs = ['a', 'b', 'c'].map((i) => rec(i));
  let ds = D.confirm([], [{ pair: pair('a', 'b'), setAside: 'b' }, { pair: pair('b', 'c'), setAside: 'c' }], 'r1', AT).added;
  D.apply(rs, ds); assert.deepEqual(aside(rs), ['b>a', 'c>a']);
  ds = D.confirm([], [{ pair: pair('a', 'b'), setAside: 'a' }], 'r1', AT).added;
  D.apply(rs, ds); assert.deepEqual(aside(rs), ['a>b']);
  D.apply(rs, []); assert.deepEqual(aside(rs), []);
});
test('confirming in bulk never joins two records that the reviewer called different papers', () => {
  const apart = D.reject([pair('b', 'c')], 'r1', AT);
  const res = D.confirm(apart, [{ pair: pair('a', 'b'), setAside: 'b' }, { pair: pair('a', 'c'), setAside: 'c' }], 'r1', AT);
  assert.equal(res.added.length, 1); assert.equal(res.refused.length, 1);
  assert.deepEqual([res.refused[0].clash.a, res.refused[0].clash.b], ['b', 'c']);
});
test('facts against a pair are named', () => {
  const d = (a, b) => D.differences(rec('a', a), rec('b', b));
  assert.deepEqual(d({ title: 'Consensus (Part 1 of 4)' }, { title: 'Consensus (Part 2 of 4)' }), ['the numbers in the titles differ']);
  assert.deepEqual(d({ title: 'Sixteenth review' }, { title: 'THIRTEENTH REVIEW' }), ['the numbers in the titles differ']);
  assert.deepEqual(d({ title: 'Erratum to: X' }, { title: 'X' }), ['only one is a correction, retraction, reply or comment']);
  assert.deepEqual(d({ title: 'X', doi: '10.1/A', pmid: '1', year: '2001' }, { title: 'X.', doi: '10.1/b', pmid: '2', year: '2002' }), ['the DOIs differ', 'the PubMed IDs differ', 'the years differ']);
  assert.deepEqual(d({ title: 'X', doi: 'https://doi.org/10.1/A' }, { title: 'X', doi: '10.1/a' }), []);
});
test('saved decisions are read back, and unreadable ones are refused', () => {
  const rs = [rec('a'), rec('b')], good = D.confirm([], [{ pair: pair('a', 'b'), setAside: 'b' }], 'r1', AT).added;
  assert.deepEqual(D.validate(JSON.parse(JSON.stringify(good)), rs), good);
  for (const bad of [{ b: 'zz' }, { setAside: null }, { verdict: 'maybe' }, { at: 'x' }, { b: 'a' }])
    assert.throws(() => D.validate([Object.assign({}, good[0], bad)], rs), /Invalid duplicate decisions/);
  assert.throws(() => D.validate([good[0], good[0]], rs), /Invalid duplicate decisions/);
});
test('the export notes state decisions and open questions', () => {
  const rs = ['a', 'b', 'c'].map((i) => rec(i)), ps = [pair('a', 'b'), pair('a', 'c')];
  const n = D.notes(rs, ps, D.confirm([], [{ pair: ps[0], setAside: 'b' }], 'r2', AT).added);
  assert.deepEqual(n.get('b'), ['set aside as a copy of a (same title; r2, ' + AT + ')']);
  assert.equal(n.get('a').length, 2);
  assert.deepEqual(n.get('c'), ['not reviewed: possible copy of a (same title)']);
});

test('numbers in titles are read by value: words, Roman numerals and notation agree, different values do not', () => {
  const warn = (a, b) => D.differences({ title: a }, { title: b }).filter((x) => /number/.test(x));
  for (const [a, b] of [['Part Two of the review', 'Part 2 of the review'], ['Part II of the review', 'part 2 of the review'],
    ['Vitamin D 1,000 IU', 'Vitamin D 1000 IU'], ['the "Sepsis Six" bundle', 'the \u00e2\u20ac\u0153Sepsis Six\u00e2\u20ac bundle'], ['Drug X in asthma', 'Drug X in asthma.']])
    assert.deepEqual(warn(a, b), [], a);
  for (const [a, b] of [['Part I of the review', 'Part II of the review'], ['Thirteenth review', 'Sixteenth review'], ['Haloperidol 0.5 mg', 'Haloperidol 5 mg']])
    assert.deepEqual(warn(a, b), ['the numbers in the titles differ'], a);
  assert.deepEqual(warn('A guideline (Part 2)', 'A guideline'), ['only one title has a number']);
});
