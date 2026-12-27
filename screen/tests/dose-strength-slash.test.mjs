// Run from the repository root: node --test screen/tests/dose-strength-slash.test.mjs
// A slash between two numbers is a division only for a small proper fraction ("1/2", "3/4"). Combination
// strengths and paired durations keep both numbers: "5/160 mg" and "10/320 mg" are different trials, although
// 5/160 and 10/320 are the same quotient, and so are "100/25" and "200/50", "40/5" and "80/10", "6/12" and "12/24".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title) => ({ id, title, authors: ['Smith J'], year: '2020', doi: '' });
const dups = (a, b, filler) => {
  const recs = [R('a', a), R('b', b)];
  if (filler) for (let i = 0; i < 70; i++) recs.push({ id: 'z' + i, title: 'Unrelated filler record number ' + 'abcdefghij'[i % 10] + ' about topic ' + 'klmnopqrst'[(i / 10) | 0], authors: ['Filler F'], year: '1999', doi: '' });
  ctx.dedupCore(recs, {});
  return recs.slice(0, 2).map(r => r.dup ? r.dupOf : '-').join(' ');
};
const sub = (t, s) => t.replace('%s', s);


for (const filler of [false, true]) {
  const path = filler ? ' (blocked path)' : '';
  test('combination strengths with the same quotient are different numbers' + path, () => {
    const t = 'Efficacy and safety of amlodipine/valsartan %s mg in adults with stage 2 hypertension: a randomized controlled trial';
    assert.equal(dups(sub(t, '5/160'), sub(t, '10/320'), filler), '- -');
    assert.equal(dups(sub(t, '100/25'), sub(t, '200/50'), filler), '- -');
    assert.equal(dups(sub(t, '40/5'), sub(t, '80/10'), filler), '- -');
    assert.equal(dups('Outcomes of dapagliflozin in heart failure with reduced ejection fraction: 6/12-month follow-up of a randomized trial',
      'Outcomes of dapagliflozin in heart failure with reduced ejection fraction: 12/24-month follow-up of a randomized trial', filler), '- -');
    assert.equal(dups(sub(t, '2 5/160'), sub(t, '2 10/320'), filler), '- -');
  });
  test('control: the same strength still merges, and a small fraction still reads as its value' + path, () => {
    const t = 'Efficacy and safety of amlodipine/valsartan %s mg in adults with stage 2 hypertension: a randomized controlled trial';
    assert.equal(dups(sub(t, '5/160'), sub(t, '5/160'), filler), '- a');
    assert.equal(dups(sub(t, '5/160'), sub(t, '5 / 160'), filler), '- a');
    assert.equal(dups(sub(t, '1/2'), sub(t, '0.5'), filler), '- a');
    assert.equal(dups(sub(t, '3/4'), sub(t, '0.75'), filler), '- a');
    assert.equal(dups(sub(t, '1 1/2'), sub(t, '1.5'), filler), '- a');
    assert.equal(dups(sub(t, '1/2'), sub(t, '1/4'), filler), '- -');
  });
}

// A fraction is divided only in lowest terms: "4/5 mg" and "8/10 mg" (perindopril/amlodipine) are the same quotient
// with a denominator of 16 or less, and so are "3/6-month" and "6/12-month". A reduced fraction has one spelling.
for (const filler of [false, true]) {
  const path = filler ? ' (blocked path)' : '';
  test('strengths with the same quotient and a small denominator are different numbers' + path, () => {
    const t = 'Efficacy and safety of perindopril/amlodipine %s mg in adults with stage 2 hypertension: a randomized controlled trial';
    assert.equal(dups(sub(t, '4/5'), sub(t, '8/10'), filler), '- -');
    assert.equal(dups(sub(t, '5/10'), sub(t, '10/20'), filler), '- -');
    assert.equal(dups(sub(t, '2 4/5'), sub(t, '2 8/10'), filler), '- -');
    const f = 'Outcomes of dapagliflozin in heart failure with reduced ejection fraction: %s follow-up of a randomized trial';
    assert.equal(dups(sub(f, '3/6-month'), sub(f, '6/12-month'), filler), '- -');
    assert.equal(dups(sub(f, '4/8-week'), sub(f, '8/16-week'), filler), '- -');
  });
  test('control: the same small strength merges, and a fraction in lowest terms still reads as its value' + path, () => {
    const t = 'Efficacy and safety of perindopril/amlodipine %s mg in adults with stage 2 hypertension: a randomized controlled trial';
    assert.equal(dups(sub(t, '4/5'), sub(t, '4/5'), filler), '- a');
    assert.equal(dups(sub(t, '8/10'), sub(t, '8 / 10'), filler), '- a');
    assert.equal(dups(sub(t, '1/2'), sub(t, '0.5'), filler), '- a');
    assert.equal(dups(sub(t, '3/16'), sub(t, '0.1875'), filler), '- a');
    assert.equal(dups(sub(t, '1 1/2'), sub(t, '1.5'), filler), '- a');
    assert.equal(dups(sub(t, '1 ½'), sub(t, '1 1/2'), filler), '- a');
  });
}
