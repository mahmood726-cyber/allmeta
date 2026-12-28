// Synthetic inputs from the #926 adversarial review; execute the exported Python and CSV import handler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const app = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
const html = fs.readFileSync(path.join(ROOT, 'TruthCert-PairwisePro-v1.0-production.html'), 'utf8');
function fn(source, name) {
  const at = source.indexOf(`function ${name}(`);
  assert.ok(at >= 0, name);
  for (let depth = 0, i = source.indexOf('{', source.indexOf(')', at)); i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(at, i + 1);
  }
  throw new Error(`Unclosed function ${name}`);
}
function element() {
  return { children: [], style: {}, textContent: '', listeners: {},
    appendChild(child) { this.children.push(child); },
    append(...children) { this.children.push(...children); },
    addEventListener(event, callback) { this.listeners[event] = callback; }, click() {} };
}
function exportedPython(method, hksj) {
  const body = element();
  const c = vm.createContext({
    AppState: { settings: { tau2Method: method }, results: {
      measure: 'GEN', hksj: hksj ? {} : null, tau2Result: { method },
      studies: [-1, 0, 1].map((yi, i) => ({ name: `Synthetic ${i + 1}`, yi, vi: [0.01, 0.1, 1][i] })),
    } },
    pwIsRatio: () => false, pwStudyN: () => NaN,
    document: { getElementById: () => ({ querySelector: () => body }), createElement: element },
  });
  // Load the code panel's completed-run helpers from production, just as the page does.
  for (const name of ['pwRunMethod', 'pwHKSJDescription']) vm.runInContext(fn(app, name), c);
  vm.runInContext(fn(html, 'updateCodePanel'), c);
  c.updateCodePanel();
  const panel = body.children[1];
  return { title: panel.children[0].textContent, code: panel.children[1].children[0].textContent };
}

for (const hksj of [true, false]) test(`Python identifies its separate DL analysis when REML is selected (HKSJ=${hksj})`, () => {
  const exported = exportedPython('REML', hksj);
  const run = spawnSync('python', ['-B', '-'], { input: exported.code, encoding: 'utf8', timeout: 30000 });
  assert.equal(run.status, 0, run.stderr);
  // Reproduce the actual DL calculation, rather than allowing a label to conceal changed or broken mathematics.
  assert.match(run.stdout, /Pooled effect: -0\.2914/);
  if (hksj) assert.match(run.stdout, /95% CI: \[-2\.5007, 1\.9180\]/);
  assert.match(exported.title, /DL.*separate analysis/i);
  assert.match(exported.code, /separate DL analysis; the page used REML/);
  assert.match(exported.code, /Use the R export to reproduce the page/);
  assert.match(run.stdout, /Estimator: DL/);
  assert.doesNotMatch(exported.code, /CI as on the page|pooled GEN as the page shows it/);
  const dl = exportedPython('DL', hksj);
  assert.match(dl.title, /DL/);
  assert.doesNotMatch(dl.title + dl.code, /separate analysis|separate DL analysis/);
});

function csvContext(extra = {}) {
  const c = vm.createContext(extra);
  vm.runInContext(['schemaFromHeader', 'pairwiseCsvCount', 'pairwiseCsvRow', 'pairwiseCsvRows']
    .map(name => fn(app, name)).join('\n'), c);
  return c;
}
const header = 'study,events_t,n_t,events_c,n_c\n';
const good = 'Good,15,100,25,100\nGood2,10,100,20,100';
test('CSV names every zero-total row it excludes, including unnamed and all-zero cell rows', () => {
  const c = csvContext();
  const mixed = c.pairwiseCsvRows(header + 'Bad,1,0,2,0\n' + good);
  assert.deepEqual(Array.from(mixed.rows, r => r.name), ['Good', 'Good2']);
  assert.deepEqual(Array.from(mixed.skipped), ['Bad']);
  const empty = c.pairwiseCsvRows(header + 'Empty,0,0,0,0\n,0,0,0,0');
  assert.equal(empty.rows.length, 0);
  assert.deepEqual(Array.from(empty.skipped), ['Empty', 'row 3']);
  assert.deepEqual(Array.from(c.pairwiseCsvRows('study,ai,bi,ci,di\nEmpty,0,0,0,0').skipped), ['Empty']);
});

test('CSV import warning names the zero-total row and explains its exclusion', () => {
  const els = {}, alerts = [], rows = [];
  const c = csvContext({
    document: { getElementById: id => els[id] ??= element(), createElement: () => {
      const input = element();
      input.click = () => input.onchange({ target: { files: [{ name: 'review.csv' }] } });
      return input;
    } },
    FileReader: class { readAsText() { this.onload({ target: { result: header + 'Bad,1,0,2,0\n' + good } }); } },
    AppState: { settings: { dataType: 'binary' } }, alert: msg => alerts.push(msg),
    addStudyRow: row => rows.push(row), updateTableHeaders() {}, updateDataSummary() {},
    log: { error: (...args) => assert.fail(args.join(' ')) },
  });
  const start = app.indexOf('document.getElementById("importCsvBtn").addEventListener');
  const end = app.indexOf('document.getElementById("exportCsvBtn").addEventListener', start);
  vm.runInContext(app.slice(start, end).replace(/,\s*$/, ';'), c);
  els.importCsvBtn.listeners.click();
  assert.equal(rows.length, 2);
  assert.equal(alerts.length, 1);
  assert.match(alerts[0], /Left out 1 row\(s\).*both totals are zero.*Bad/);
});
