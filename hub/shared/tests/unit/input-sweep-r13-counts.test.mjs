// A count is a whole number, and a closing quote ends a field: three pages that read "0.45" where a count goes, "1,234" as
// a label and a count, and '"4"5' as 45.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';
const read = (f) => readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8');

function cut(src, name) {
  const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name);
  let d = 0, k = src.indexOf('{', i);
  for (let n = k; n < src.length; n++) { if (src[n] === '{') d++; else if (src[n] === '}' && --d === 0) return src.slice(i, n + 1); }
  throw new Error('unbalanced ' + name);
}
function hsroc() {
  const ctx = { window: {}, console, clopperPearson: () => [0, 1] }; ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(read('shared/dta-columns.js'), ctx);
  const html = read('hsroc/index.html');
  vm.runInContext(cut(html, 'parseStudies') + ';this.parseStudies=parseStudies;', ctx);
  return ctx;
}
test('hsroc: a fractional count is refused with the line named, not analysed', () => {
  const r = hsroc().parseStudies('study,TP,FP,FN,TN\nA,0.45,5,6,7\nB,20,5,6,70\nC,30,4,8,80');
  assert.equal(r.studies.length, 0, 'the page analyses nothing when a row is unreadable');
  assert.ok(r.warnings.some((w) => /Line 2/.test(w) && /whole numbers/.test(w)), JSON.stringify(r.warnings));
});
test('hsroc: whole counts, zero cells and a quoted-comma label still load', () => {
  const r = hsroc().parseStudies('study,TP,FP,FN,TN\nA,0,5,6,7\n"Smith, 2020",20,5,6,70\nC,30,4,8,80');
  assert.equal(r.studies.length, 3); assert.equal(r.warnings.filter((w) => /whole numbers|thousands|blocked/.test(w)).length, 0);
});
test('hsroc: "A,1,234,5,6,7" is not read as label "A, 1" with TP 234', () => {
  for (const head of ['study,TP,FP,FN,TN\n', '']) {   // with a heading the shared reader refuses it; without one the page does
    const r = hsroc().parseStudies(head + 'A,1,234,5,6,7\nB,20,5,6,70\nC,30,4,8,80');
    assert.equal(r.studies.length, 0);
    assert.ok(r.warnings.some((w) => /thousands separator|extra number/.test(w)), JSON.stringify(r.warnings));
  }
});
test('hsroc: a year in a label ("Smith, 2020") is not taken for a thousands group', () => {
  const r = hsroc().parseStudies('study,TP,FP,FN,TN\nSmith, 2020,20,5,6,70\nB,20,5,6,70\nC,30,4,8,80');
  assert.equal(r.studies.length, 3);
});

function surrogateFields() {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(cut(read('surrogate-validation/index.html'), 'csvFields') + ';this.f=csvFields;', ctx); return ctx.f;
}
test('surrogate-validation: digits after a closing quote are refused, not joined ("0.4"5 is not 0.45)', () => {
  const f = surrogateFields();
  assert.equal(f('A,"0.4"5,-0.2,0.1'), false);
  assert.equal(f('A,"0.4" ,-0.2,0.1').length, 4);
});
test('surrogate-validation: quoted labels and numbers, doubled quotes and an unterminated quote behave as before', () => {
  const f = surrogateFields();
  assert.deepEqual(Array.from(f('"Smith, 2020","0.4",-0.2,0.1')), ['Smith, 2020', '0.4', '-0.2', '0.1']);
  assert.deepEqual(Array.from(f('"a ""b""",1')), ['a "b"', '1']);
  assert.equal(f('"open,1'), null);
});
test('surrogate-validation: the page turns that into a named issue', () => {
  assert.match(read('surrogate-validation/index.html'), /if \(c === false\) return bad\("text after a closing quote/);
});

function kit() {
  const c = { console }; c.window = c; c.global = c; vm.createContext(c);
  vm.runInContext(read('dta-glmm/page-kit.js'), c); return c.AlmPageKit;
}
const SPEC = { columns: [{ key: 'study', names: ['label'], type: 'label' }, { key: 'TP', names: ['tp'], type: 'number' }, { key: 'FN', names: ['fn'], type: 'number' },
  { key: 'FP', names: ['fp'], type: 'number' }, { key: 'TN', names: ['tn'], type: 'number' }] };
test('dta-glmm: the page kit refuses digits after a closing quote and names the line', () => {
  const t = kit().parseTable('study,TP,FN,FP,TN\nA,"4"5,6,5,7\nB,20,5,6,70', SPEC);
  assert.equal(t.rows.length, 1, 'the malformed row is not read');
  assert.ok(t.issues.some((x) => /line 2/.test(x) && /closing quote/.test(x)), JSON.stringify(t.issues));
});
test('dta-glmm: quoted numbers and labels still load', () => {
  const t = kit().parseTable('study,TP,FN,FP,TN\n"Smith, 2020","4",6,5,7\nB,20,5,6,70', SPEC);
  assert.equal(t.rows.length, 2); assert.equal(t.issues.length, 0, JSON.stringify(t.issues));
});

// shared/dta-columns.js: an extra numeric cell under a heading row is a misplaced count, not part of the label.
import { createRequire } from 'node:module';
const dtaCols = createRequire(import.meta.url)('../../../../shared/dta-columns.js');
test('dta-columns: "A,80,20,5,95,999" under a five-column heading is refused, naming the line', () => {
  const r = dtaCols.normalise('study,TP,FN,FP,TN\nA,80,20,5,95,999\nB,60,10,4,90');
  assert.ok(r.problems.some((p) => /Line 2/.test(p) && /999|80/.test(p)), JSON.stringify(r.problems));
});
test('dta-columns: a label with a comma or a year is still folded; the rest load', () => {
  for (const row of ['Smith, 2020,80,20,5,95', 'Smith, J,80,20,5,95', 'Smith; Jones, 2019,80,20,5,95']) {
    const r = dtaCols.normalise('study,TP,FN,FP,TN\n' + row + '\nB,60,10,4,90');
    assert.equal(r.problems.length, 0, row + ' ' + JSON.stringify(r.problems));
  }
});

test('hsroc: studies numbered 1, 2, 3 with 100 or more true positives are ordinary rows, with or without a heading', () => {
  for (const head of ['study,TP,FP,FN,TN\n', '']) {
    const r = hsroc().parseStudies(head + '1,120,5,6,70\n2,130,4,8,80\n3,30,4,8,80');
    assert.equal(r.studies.length, 3, JSON.stringify(r.warnings)); assert.equal(r.studies[0].tp, 120);
  }
});
