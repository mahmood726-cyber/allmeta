import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
function load(text) {
  const rows = [], notices = [];
  const c = vm.createContext({ e: {target: {result: text}}, t: {name: 'input.tsv'},
    document: {getElementById: () => ({innerHTML: ''})}, addStudyRow: r => rows.push(r),
    updateDataSummary() {}, alert: s => notices.push(s), log: {error() {}} });
  const helper = source.indexOf('function parsePairwiseImport(');
  if (helper >= 0) vm.runInContext(source.slice(helper, source.indexOf('// End import parser', helper)), c);
  const start = source.indexOf('n.onload = e => {', source.indexOf('"importCsvBtn"'));
  const end = source.indexOf('}, n.readAsText(t)', start);
  vm.runInContext('(' + source.slice(start + 'n.onload = '.length, end) + '})(e)', c);
  return {rows, notice: notices.join(' ')};
}
for (const value of ['NA', '', '-', '−1', '10%', '0.5 %', '1junk', '0.5']) {
  test(`refuses invalid event count ${JSON.stringify(value)}`, () => {
    const r = load(`Study\tai\tn1\tbi\tn2\nA\t${value}\t100\t20\t100`);
    assert.equal(r.rows.length, 0);
    assert.match(r.notice, /(?:rejected|left out) 1 row/i);
    assert.match(r.notice, /count|percent|integer/i);
  });
}
test('ambiguous thousands cell is refused', () => {
  const r = load('Study\tai\tn1\tbi\tn2\nA\t1\t1,000\t2\t2000');
  assert.equal(r.rows.length, 0);
  assert.match(r.notice, /ambiguous|comma/i);
});
test('quoted multiline labels and zero events survive import', () => {
  const r = load('Study,ai,n1,bi,n2\n"Trial\nA",0,100,2,100');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].name, 'Trial\nA');
  assert.equal(r.rows[0].events_t, 0);
});

test('analysis retains an imported label after single-line input sanitization', () => {
  const label = ' Trial\nA ';
  const inputs = [{value: ' TrialA ', dataset: {importedName: label}},
    ...[0,100,2,100].map(value => ({value: String(value), dataset: {}}))];
  const keys = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
  const c = vm.createContext({AppState: {settings: {dataType: 'binary'}},
    getTableColumns: () => keys.map((key,i) => ({key, type: i ? 'number' : 'text'})),
    document: {getElementById: () => ({children: [{querySelectorAll: () => inputs}]})}});
  const start = source.indexOf('function getStudyData()');
  vm.runInContext(source.slice(start, source.indexOf('\nfunction ', start + 1)), c);
  assert.equal(c.getStudyData()[0].name, label);
});
test('the KM import labels the landmark in the unit the file states', async () => {
  const fs2 = await import('node:fs'), vm2 = await import('node:vm');
  const src = fs2.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const i = src.indexOf('function importFromKMExtractor('); let d = 0, j = src.indexOf('{', i), end;
  for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) { end = k + 1; break; } }
  const ctx = vm2.createContext({}); vm2.runInContext(src.slice(i, end) + ';this.f=importFromKMExtractor;', ctx);
  const doc = (u) => ({ meta: u ? { time_unit: u } : {}, landmark: 12, studies: [{ name: 'T', events_t: 10, n_t: 100, events_c: 20, n_c: 100 }] });
  assert.equal(ctx.f(doc('years')).studies[0].name, 'T (12 years)');
  assert.equal(ctx.f(doc('days')).studies[0].name, 'T (12 days)');
  assert.equal(ctx.f(doc('months')).studies[0].name, 'T (12mo)');
  assert.equal(ctx.f(doc('')).studies[0].name, 'T (12mo)');
});
