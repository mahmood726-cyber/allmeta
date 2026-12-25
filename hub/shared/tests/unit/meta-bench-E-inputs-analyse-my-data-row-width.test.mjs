// Analyse my data: a row whose number of fields differs from the header must not be read with shifted columns.
// Found while running the bug classes of the audit of R package meta through the page (register rows 21, 41, 62:
// values assigned to the wrong studies; rows 70-72, 106: selection vectors of the wrong length silently recycled).
// Before the fix: "Smith, 2020,0.3,0.2" under the header study,est,se was read as est = 2020, se = 0.3 and pooled
// (673.53 instead of 0.3204 from metafor::rma(c(.3,.5,.1), sei = c(.2,.1,.15), method = "REML")), with no finding;
// a comma-separated table with decimal commas ("A,0,3,0,2") was read as est = 0, se = 3.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const A = require('../../../../shared/analyse-my-data.js');
const run = (text, opts) => { const t = A.parseTable(text), d = A.detect(t), f = A.validate(t, d); return { t, d, f, fx: A.toEffects(t, d, opts || {}) }; };
const codes = (f, sev) => f.filter((x) => x.severity === sev).map((x) => x.code);

test('an unquoted comma in a study label is reported and the row left out, not analysed with shifted numbers', () => {
  const { f, fx } = run('study,est,se\nSmith, 2020,0.3,0.2\nB,0.5,0.1\nC,0.1,0.15');
  const w = f.find((x) => x.code === 'ROW_WIDTH');
  assert.ok(w, 'no ROW_WIDTH finding: ' + JSON.stringify(f));
  assert.equal(w.severity, 'error'); assert.deepEqual(w.rows, [1]);
  assert.match(w.msg, /row 1/i); assert.match(w.msg, /4 fields.*3/); assert.match(w.msg, /double quotes/);
  assert.deepEqual(fx.studies.map((s) => s.label), ['B', 'C']);
  assert.deepEqual(fx.dropped.map((d) => d.row), [1]);
  assert.ok(fx.studies.every((s) => Math.abs(s.yi) < 1));
});

test('with the label quoted the three studies pool to the metafor value', () => {
  const { f, fx } = run('study,est,se\n"Smith, 2020",0.3,0.2\nB,0.5,0.1\nC,0.1,0.15');
  assert.deepEqual(codes(f, 'error'), []);
  assert.equal(fx.studies[0].label, 'Smith, 2020');
  const an = A.analyse(fx, { knha: false });
  assert.ok(Math.abs(an.mu - 0.3204) < 5e-4, 'mu ' + an.mu);   // rma(yi = c(.3,.5,.1), sei = c(.2,.1,.15), method = "REML")
});

test('decimal commas in a comma-separated table: every row is refused with the reason, nothing is pooled', () => {
  const { f, fx } = run('study,est,se\nA,0,3,0,2\nB,0,5,0,1\nC,0,1,0,15');
  const w = f.find((x) => x.code === 'ROW_WIDTH');
  assert.ok(w); assert.deepEqual(w.rows, [1, 2, 3]); assert.match(w.msg, /decimal comma/i);
  assert.equal(fx.studies.length, 0); assert.equal(fx.dropped.length, 3);
  assert.throws(() => A.analyse(fx, {}), /at least 2 usable studies/);
});

test('a short row is not read with its numbers one column to the left', () => {
  // the label is missing in row 2: before the fix est = 0.2 and se = 1999 were taken from the next columns
  const { f, fx } = run('study,est,se,year\nA,0.3,0.2,1998\n0.5,0.1,1999\nC,0.1,0.15,2001\nD,0.2,0.2,2003');
  const w = f.find((x) => x.code === 'ROW_WIDTH');
  assert.ok(w); assert.deepEqual(w.rows, [2]);
  assert.deepEqual(fx.studies.map((s) => s.label), ['A', 'C', 'D']);
});

test('unchanged: clean tables, a trailing delimiter, quoted cells, semicolon tables with decimal commas', () => {
  for (const text of ['study,est,se\nA,0.3,0.2\nB,0.5,0.1\nC,0.1,0.15', 'study,est,se\nA,0.3,0.2,\nB,0.5,0.1,\nC,0.1,0.15,',
    'study,est,se\n"A, x",0.3,0.2\nB,0.5,0.1\nC,"0.1",0.15', 'study;est;se\nA;0,3;0,2\nB;0,5;0,1\nC;0,1;0,15', 'study\test\tse\nA\t0.3\t0.2\nB\t0.5\t0.1\nC\t0.1\t0.15']) {
    const { f, fx } = run(text);
    assert.deepEqual(codes(f, 'error'), [], text);
    assert.equal(fx.studies.length, 3, text); assert.equal(fx.dropped.length, 0, text);
    const an = A.analyse(fx, { knha: false });
    assert.ok(Math.abs(an.mu - 0.3204) < 5e-4, text + ' mu ' + an.mu);
  }
});

test('a column named exclude or include is not silently ignored: the page says it analyses every row', () => {
  for (const h of ['exclude', 'include', 'Excluded', 'subset']) {
    const { f, fx } = run('study,est,se,' + h + '\nA,0.3,0.2,1\nB,0.5,0.1,0\nC,0.1,0.15,1');
    const n = f.find((x) => x.code === 'SELECTION_COLUMN_NOT_USED');
    assert.ok(n, h + ': ' + JSON.stringify(f)); assert.equal(n.severity, 'warn');
    assert.match(n.msg, new RegExp("'" + h + "'")); assert.match(n.msg, /every row is analysed/);
    assert.equal(fx.studies.length, 3);
  }
  assert.equal(run('study,est,se\nA,0.3,0.2\nB,0.5,0.1').f.some((x) => x.code === 'SELECTION_COLUMN_NOT_USED'), false);
});
