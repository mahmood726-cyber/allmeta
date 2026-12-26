// nma-pro-v2: "Export CSV" must write the data the page holds, so that its own "Import CSV" (and R) read it back.
//
// Class: an export that does not agree with what was analysed, and a lost effect direction (sign) on the way. Probed
// while testing the page against the classes in the 23 Dec 2026 audit of NMA packages (BUGSnet row B01: direction of
// an effect; multinma row 13: values changed silently on the way through labels and files).
// Until this test, exportCSV():
//   1. wrote every blank cell as 0 (Number('') is 0): a TE / SE data set went out with N1 = N2 = 0 and came back with
//      every row refused ("a sample size must be a whole number > 0"); a continuous data set went out with
//      Events = 0 in both arms, which an odds-ratio run reads as double-zero trials;
//   2. wrote every negative number with a leading apostrophe ('-0.5), the guard meant for spreadsheet formulas, so a
//      negative effect or mean was text to the importer and to read.csv().
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const F = get('FrequentistNMA'), importCSV = get('importCSV'), AppState = get('AppState'), exportCSV = get('exportCSV');
const g = get('globalThis');
// capture the file exportCSV() hands to the browser
g.Blob = function (parts) { g.__csv = parts.join(''); };
g.document.createElement = () => ({ click() {}, set href(v) {}, set download(v) {} });
g.URL.revokeObjectURL = () => {};
const exported = (studies) => { AppState.studies = studies; g.__csv = null; exportCSV(); return g.__csv; };
const effects = (studies, o) => { const r = F.analyze(studies, { estimator: 'DL', smallStudyCorrection: 'none', ...o }); return Object.fromEntries(Object.entries(r.effects.effects).map(([k, v]) => [k, [v.estimate, v.se]])); };
const same = (a, b) => { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort()); for (const k of Object.keys(a)) for (const i of [0, 1]) assert.ok(Math.abs(a[k][i] - b[k][i]) < 1e-12, `${k}: ${a[k]} before export, ${b[k]} after re-import`); };

const CASES = {
  'TE / SE with a negative effect': ['study,treat1,treat2,yi,se\ns1,A,B,0.5,0.2\ns2,A,C,1.0,0.2\ns3,C,B,-0.5,0.2\ns4,A,B,0.6,0.2\n', { reference: 'A', effectMeasure: 'SMD' }],
  'means with negative values': ['study,treat1,mean1,sd1,n1,treat2,mean2,sd2,n2\ns1,A,-1.5,2,50,B,-2.5,2,50\ns2,A,-1,2,50,C,-3,2,50\ns3,C,-3,2,50,B,-2.4,2,50\n', { reference: 'A', effectMeasure: 'SMD' }],
  'event counts': ['study,treatment1,events1,n1,treatment2,events2,n2\ns1,A,10,100,B,20,100\ns2,A,12,100,C,22,100\ns3,C,11,100,B,21,100\ns4,A,0,100,B,5,100\n', { reference: 'A', effectMeasure: 'OR' }],
  'small negative effect in e-notation': ['study,treat1,treat2,yi,se\ns1,A,B,-1e-7,2e-7\ns2,A,C,-3e-7,2e-7\ns3,C,B,2e-7,2e-7\n', { reference: 'A', effectMeasure: 'SMD' }],
};

for (const [name, [csv, o]] of Object.entries(CASES)) {
  test(`nma-pro-v2 Export CSV then Import CSV gives the same analysis: ${name}`, () => {
    const first = importCSV(csv);
    assert.equal(first.errors.length, 0);
    const before = effects(first.studies, o);
    const out = exported(first.studies);
    const back = importCSV(out);
    assert.equal(back.errors.length, 0, 'the page refuses its own export: ' + back.errors.join('; '));
    assert.equal((back.dropped || []).length, 0, 'rows of the page\'s own export are not used: ' + (back.warnings || []).join('; '));
    assert.equal(back.studies.length, first.studies.length);
    same(before, effects(back.studies, o));
  });
}

test('nma-pro-v2 Export CSV: a blank cell stays blank and a negative number is a number', () => {
  const out = exported(importCSV(CASES['TE / SE with a negative effect'][0]).studies);
  const [head, ...lines] = out.trim().split('\n');
  const col = n => head.split(',').indexOf(n);
  const s3 = lines[2].split(',');
  assert.equal(s3[col('yi')], '"-0.5"', 'negative TE written as ' + s3[col('yi')]);
  for (const n of ['Events1', 'N1', 'Mean1', 'SD1', 'Events2', 'N2', 'Mean2', 'SD2']) assert.equal(s3[col(n)], '""', `${n} was blank on the page and is written as ${s3[col(n)]}`);
  assert.ok(!/"'-?\d/.test(out), 'a number is written with a leading apostrophe');
});

test('nma-pro-v2 Export CSV: an entered 0 is still written as 0', () => {
  const out = exported(importCSV(CASES['event counts'][0]).studies);
  const [head, ...lines] = out.trim().split('\n');
  assert.equal(lines[3].split(',')[head.split(',').indexOf('Events1')], '"0"');
});

test('nma-pro-v2 Export CSV: text that a spreadsheet would run as a formula is still guarded', () => {
  const S = get('Security');
  for (const t of ['=1+1', '+cmd', '@SUM(A1)', '-drug', '-1+2', '=-3']) assert.equal(S.csvCell(t), `"'${t}"`, t);
  for (const [v, want] of [[-0.5, '"-0.5"'], ['-0.5', '"-0.5"'], [-1e-7, '"-1e-7"'], ['+3', '"+3"'], [12, '"12"'], ['', '""'], [null, '""']]) assert.equal(S.csvCell(v), want, String(v));
});
