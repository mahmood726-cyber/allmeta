// Every CSV export in the collection: text that Excel / Sheets / LibreOffice would run as a formula gets a leading
// apostrophe; numbers (also negative ones) are written unchanged. Text = "=", "+", "@", TAB or CR first, or "-" first
// when the cell is not a number ("-2+3+cmd|..." is a formula, "-0.41" is a number). Same rule as #1905.
// Part 1 runs the cell writer of each file; part 2 runs the exports that build their lines inline; part 3 is a
// ratchet: a file that writes a CSV must carry the guard, or be listed below with the reason it needs none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (f) => readFileSync(ROOT + f, 'utf8');

// Source text from `marker` to the first "}" at which it is a complete function, method or arrow function.
function block(file, marker) {
  const src = read(file), at = src.indexOf(marker);
  assert.ok(at >= 0, `${file}: "${marker}" not found`);
  for (let i = src.indexOf('}', at); i >= 0 && i - at < 20000; i = src.indexOf('}', i + 1)) {
    const code = src.slice(at, i + 1);
    for (const wrap of [code, `(${code})`, `({ ${code} })`]) {
      try { new vm.Script(wrap); return code; } catch { /* not complete yet */ }
    }
  }
  throw new Error(`${file}: no complete block after "${marker}"`);
}
const plain = (cell) => (cell[0] === '"' ? cell.slice(1, -1).replace(/""/g, '"') : cell);

const FORMULAS = ['=HYPERLINK("http://x","click")', '+1+1', '@SUM(A1)', "-2+3+cmd|' /C calc'!A0", '-A1', '\tx'];
const KEPT = ['Smith 2020', '-0.41', '-1.5e-7', '0.25', 'a,b', 'A "q" B', "O'Brien"];

// file, start of the cell writer
const WRITERS = [
  ['bayesian-nma/mcmc-panel.js', 'function q(v)'],
  ['cinema/index.html', 'function csvCell(v)'],
  ['citation-chaser/index.html', 'const esc = s => {\n        if (s == null) return "";\n        let str'],
  ['citation-dedup/index.html', 'function csvEscape(s)'],
  ['component-nma/cnma-contributions.js', 'const q = (s) =>'],
  ['component-nma/cnma-interactions.js', 'const q = (s) =>'],
  ['component-nma/cnma-multiarm.js', 'const q = (s) =>'],
  ['cumulative-subgroup/cumulative-estimators.js', 'var cell = function (x) { var t'],
  ['cumulative-subgroup/index.html', 'const cell = v => {\n      let t'],
  ['cumulative-subgroup/subgroup-tests.js', 'var cell = function (x) { var t'],
  ['dta-sroc/phm-panel.js', 'q = (s) => { s = String(s)', 'q = (s) =>'],
  ['extract/index.html', 'function csvCell(v)'],
  ['forest-plot/drapery.js', 'var cell = function (x) { var t'],
  ['forest-plot/pooling-options.js', 'var cell = function (x) { var t'],
  ['influence/estimator-panel.js', 'const cell = (v) =>'],
  ['influence/index.html', 'function csvCell(v)'],
  ['influence/radial-re.js', 'const cell = (v) =>'],
  ['meta-regression/estimator-panel.js', 'function csvCell(v)'],
  ['meta-regression/factor-panel.js', 'function csvCell(v)'],
  ['meta-regression/multimodel.js', 'q = (s) => { s = String(s)', 'q = (s) =>'],
  ['nma-dose-response-app/app.js', 'function csvEscape(value)'],
  ['nma-inconsistency/net-impact.js', 'const q = (s) =>'],
  ['nma/displays-panel.js', 'var cell = function (x) { var t'],
  ['nma/index.html', 'function csvCell(v)'],
  ['p-curve/hybrid-ui.js', 'const q = (v) => { let t'],
  ['shared/plan-package.js', 'function csvCell(x)'],
  ['p-curve/puni-star-ui.js', 'const q = (v) => { let t'],
  ['prisma-screen/index.html', 'v => { let s = String(v||"")'],
  ['quantile-ma/pool-medians.js', 'q = function (s) { s = String(s)'],
  ['rct-extractor/index.html', 'const q = s => { if (s == null)'],
  ['registry-survival/index.html', 'function csv(v)'],
  ['rob/index.html', 'function csvCell(c)'],
  ['screen/index.html', 'function csvCell(v)'],
  ['search/index.html', 'function csvCell(v)'],
  ['transitivity/index.html', 'function csvCell(v)'],
  ['vibration-of-effects/index.html', 'function csvCell(v)'],
  ['HTA/src/ui/app.js', 'const csvCell = (v) =>'],
  ['HTA/src/ui/advancedSynthesis.js', 'value => { const s = String(value)'],
  ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'function csvTextCell(v)'],
  ['Truthcert1/TruthCert-PairwisePro-v1.0-production.html', 'function csvTextCell(v)'],
  // already right, kept as a control
  ['HTA/src/engine/nmaThreshold.js', 'function csvCell(x)'],
];

for (const [file, marker] of WRITERS) {
  test(`${file}: CSV cells that a spreadsheet would run are neutralised, everything else is unchanged`, () => {
    const cell = vm.runInNewContext('(' + block(file, marker).replace(/^(const|let|var)\s+\w+\s*=\s*/, '').replace(/^q = /, '') + ')');
    for (const f of FORMULAS) assert.equal(plain(cell(f)), "'" + f, JSON.stringify(f));
    for (const k of KEPT) if (!(file === 'HTA/src/engine/nmaThreshold.js' && k[0] === '-')) assert.equal(plain(cell(k)), k);
    assert.equal(plain(String(cell(-0.41))), '-0.41', 'a negative number stays a number');
  });
}

test('nma league table: interval cells and the "-" diagonal keep their text', () => {
  const cell = vm.runInNewContext('(' + block('nma/index.html', 'function csvCell(v)') + ')');
  assert.equal(cell('-'), '-');
  assert.equal(cell('-0.4100 [-0.9000, 0.0800]'), '"-0.4100 [-0.9000, 0.0800]"');
});

test('results-export and rve-extras: a "-" formula is neutralised, a negative number is not', () => {
  const line = read('hub/shared/results-export.js').match(/const _dangerous = .*;/)[0];
  const danger = vm.runInNewContext(line + '; _dangerous');
  const rve = vm.runInNewContext('(' + block('shared/rve-extras.js', 'function csvDangerous(s)') + ')');
  for (const d of [danger, rve]) {
    for (const f of FORMULAS) assert.equal(d(f), true, f);
    for (const k of KEPT) assert.equal(d(k), false, k);
  }
});

// Runs `code` with a Blob that records the CSV text, and returns that text.
function csvOf(code, ctx) {
  let text = null;
  const a = { click() {}, remove() {}, appendChild() {} };
  vm.runInNewContext(code, {
    Blob: function (parts) { text = parts.join(''); }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    document: { createElement: () => a, body: { appendChild() {}, removeChild() {} }, getElementById: () => null },
    setTimeout() {}, showToast() {}, Toast: { show() {} }, recordAudit() {}, console, ...ctx,
  });
  assert.ok(text, 'no CSV written');
  return text;
}
const EVIL = '=HYPERLINK("http://x","click")', DASH = '-2+3+cmd|x';
const EVIL_CELL = `"'=HYPERLINK(""http://x"",""click"")"`;

test('simulated-patient CSV (Pairwise Pro, both apps): the study name is quoted and neutralised', () => {
  for (const f of ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Truthcert1/TruthCert-PairwisePro-v1.0-production.html']) {
    const p = (studyName) => ({ patientId: 1, studyId: 1, studyName, treatment: 1, outcome: -0.5 });
    const lines = csvOf(`${read(f).includes('function csvTextCell(v)') ? block(f, 'function csvTextCell(v)') : ''}\n${block(f, 'function downloadIPD()')}\ndownloadIPD();`,
      { AppState: { simulatedIPD: [p(EVIL), p(DASH), p('Smith')] } }).split('\n');
    assert.deepEqual(lines.slice(1), [`1,1,${EVIL_CELL},1,-0.5000`, `1,1,'${DASH},1,-0.5000`, '1,1,Smith,1,-0.5000'], f);
  }
});

test('Pairwise Pro data CSV: names and subgroups are neutralised for every data type', () => {
  const f = 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
  for (const dataType of ['binary', 'continuous', 'hr', 'generic']) {
    const csv = csvOf(`${read(f).includes('function csvTextCell(v)') ? block(f, 'function csvTextCell(v)') : ''}\n${block(f, '  function exportCSV()')}\nexportCSV();`,
      { AppState: { settings: { dataType }, studies: [{ name: EVIL, subgroup: '@g', yi: -0.4 }] } });
    const row = csv.split('\n')[1];
    assert.ok(row.startsWith(EVIL_CELL + ','), row); assert.ok(row.endsWith(",'@g"), row);
  }
});

test('mapriors report CSV: a trial name is neutralised', () => {
  const r = Object.fromEntries('mu se_mu tau2 tau I2 map_mu map_se robust_mu robust_se w ess_map ess_robust'.split(' ').map((k) => [k, 0.1]));
  const csv = csvOf(block('mapriors/index.html', 'function exportReport()') + '\nexportReport();',
    { mapResult: { ...r, type: 'binary', k: 2, yi: [-0.5, 0.1], vi: [0.1, 0.1] }, studies: [{ trial: EVIL }, { trial: 'Smith' }] });
  assert.ok(csv.includes(`\n${EVIL_CELL},-0.500000,0.100000\n"Smith",0.100000,0.100000\n`), csv);
});

test('HTA beginner-mode and interoperability CSVs: a study name is neutralised', () => {
  const body = block('HTA/src/ui/beginnerMode.js', "exportToCSV(data, filename = 'meta_analysis_results.csv')");
  let out;
  vm.runInNewContext(`({ ${body} }).exportToCSV.call(self, data)`, { window: {},
    self: { downloadFile: (t) => { out = t; }, showToast() {} }, data: { studies: [{ study: EVIL, effect: -0.5, se: 0.1 }] } });
  assert.equal(out.split('\n')[1], EVIL_CELL + ',-0.5,0.1,100.00%');
  const esc = vm.runInNewContext(`({ ${block('HTA/src/utils/interoperability.js', '_escapeCSV(value, delimiter)')} })`);
  assert.equal(esc._escapeCSV(EVIL, ','), EVIL_CELL);
  assert.equal(esc._escapeCSV(DASH, ','), "'" + DASH);
  assert.equal(esc._escapeCSV(-0.5, ','), '-0.5');
  assert.equal(esc._escapeCSV('-0.5', ','), '-0.5');
});

test('IPD-Meta-Pro: risk-of-bias CSV quotes and neutralises the study name; the data export neutralises column names', () => {
  for (const f of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_02_advanced-features.js']) {
    assert.match(read(f), /var row = \[escapeCSV\(s\.study \|\| 'Study ' \+ \(i\+1\)\)\];/, f);
  }
  const f = 'IPD-Meta-Pro/ipd-meta-pro.html';
  const csv = csvOf([block(f, 'function escapeCSV(value, options = {})').replace('options = {}', 'options = OPT'), block(f, 'function buildCSVRow(values, options = {})'), block(f, 'function exportIPDData()')].join('\n')
    + '\nexportIPDData();', { OPT: {}, APP: { data: [{ [EVIL]: DASH, x: -0.5 }] }, showNotification() {} });
  assert.deepEqual(csv.split('\n'), [EVIL_CELL + ',x', `'${DASH},-0.5`]);
});

test('IPD-Meta-Pro league-table CSV: negative estimates and interval cells keep their text, formulas do not run', () => {
  for (const f of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_23_truthcert.js']) {
    const cell = vm.runInNewContext('(' + block(f, 'const escCsv = function(v)').replace('const escCsv = ', '') + ')');
    for (const x of FORMULAS) assert.equal(plain(cell(x)), "'" + x, f);
    for (const x of [-0.41, '-0.41', '-1.5e-7', '-']) assert.equal(cell(x), String(x), f);
    assert.equal(cell('-0.41 (-0.90, 0.08)'), '"-0.41 (-0.90, 0.08)"', f);
  }
});

test('NMA Pro v8: rapid-review, evidence and table CSVs go through the guarded cell writer', () => {
  const f = 'nma-pro-v2/nma-pro-v8.0.html', src = read(f);
  const cell = vm.runInNewContext(`({ ${block(f, 'csvCell(value)')} }).csvCell`);
  assert.equal(cell(EVIL), EVIL_CELL); assert.equal(cell(-0.4), '"-0.4"');
  assert.equal(cell('\t=1+1'), '"\'\t=1+1"'); assert.equal(cell('\r=1+1'), '"\'\r=1+1"');
  assert.equal(src.split(".map(value=>Security.csvCell(value))").length - 1, 3);
  const td = (innerText) => ({ innerText });
  const table = { querySelectorAll: () => [{ querySelectorAll: () => [td(EVIL), td(DASH), td('-'), td('-0.41 (-0.90, 0.08)')] }] };
  const csv = csvOf(`({ ${block(f, 'downloadTableCSV(tableId,filename)')} }).downloadTableCSV('t', 'x')`,
    { Security: { csvCell: cell }, document: { getElementById: () => table, querySelector: () => table, createElement: () => ({ click() {} }) } });
  assert.equal(csv, `${EVIL_CELL},"'${DASH}","-","-0.41 (-0.90, 0.08)"\n`);
});

test('nma-dose-response-app: the outlier table writes the study name through csvEscape, in app.js and in the built page', () => {
  assert.match(read('nma-dose-response-app/app.js'), /csv \+= csvEscape\(d\.study\) \+ ","/);
  for (const f of ['app.min.js', 'nma-studio-standalone.html']) assert.match(read('nma-dose-response-app/' + f), /isNaN\(Number\((\w)\)\)\)&&\(\1="'"\+\1\)/, f);
});

test('annualised-plot (R Shiny): the aggregated CSV passes outcome and group names through the guard', () => {
  // The app is R code inside app.json; the guard was run in the bundled webR, here only its place is checked.
  const r = JSON.parse(read('r-shiny/annualised-plot/app.json')).find((x) => x.name === 'app.R').content;
  assert.match(r, /grepl\("\^\[=\+@\\t\\r\]", x\)/);
  assert.match(r, /agg\[\] <- lapply\(agg, guard\)\s+write\.csv\(agg, file/);
});

test('Analyse my data: the prepared effects CSV neutralises study names, effect names and source cells, and keeps negative numbers', async () => {
  const { default: A } = await import(new URL('../../../../shared/analyse-my-data.js', import.meta.url));
  const text = 'study,effect,post,pre,sd,n,note\n=1+1,@a,2,5,4,20,-cmd\n-Lee,+b,3,4,4,30,-2.5\nOk,c,6,4,4,25,\"=2,3\"';
  const t = A.parseTable(A.withReading(text, { columns: { kind: 'smcr', label: 'study', effectid: 'effect', post: 'post', pre: 'pre', sd: 'sd', n: 'n', rho: '0.5' }, rows: [] })); A.detect(t);
  assert.equal(t.prepared.studies.length, 3, t.problems.join(' '));
  const lines = t.prepared.csv.split('\n').slice(1);
  assert.match(lines[0], /^'=1\+1,'@a,-0\.\d+,.*,'-cmd$/);
  assert.match(lines[1], /^'-Lee,'\+b,-0\.\d+,.*,-2\.5$/);
  assert.match(lines[2], /^Ok,c,0\.\d+,.*,"'=2,3"$/);
});

// ---- part 3: the ratchet --------------------------------------------------------------------------------------------
// Files that write a CSV holding no text a person or an imported file supplies.
const NO_FREE_TEXT = {
  'analyse-my-data/columns.js': 'saves the text built and guarded by prepareInput() of shared/analyse-my-data.js (tested above)',
  'analyse-my-data/plan.js': 'saves the text built by csv() of shared/plan-package.js',
  'IPD-Meta-Pro/dev/modules/02_01_math-utils.js': 'uses escapeCSV of export_schema_module.js',
  'IPD-Meta-Pro/dev/modules/02_02_advanced-features.js': 'uses escapeCSV of export_schema_module.js',
  'copas/copas-orbbound.js': 'numbers and fixed setting names',
  'copas/copas-worstcase-ui.js': 'numbers only',
  'dose-response-ma/fracpol-panel.js': 'saves the text built by fracpol.js',
  'dta-sroc/cutoffs-panel.js': 'numbers and fixed row names',
  'dta-sroc/uni-panel.js': 'numbers and fixed method names',
  'forest-plot/henmi-copas.js': 'numbers only',
  'forest-plot/index.html': 'saves the text built by pooling-options.js',
  'gosh/estimators-ui.js': 'numbers only',
  'gosh/summary.js': 'numbers only',
  'gsdesign/workflow.js': 'values are JSON strings, so text starts with a double quote',
  'heterogeneity/tau2-ci-panel.js': 'numbers and fixed method names',
  'heterogeneity/tau2-more-panel.js': 'numbers, fixed notes and "study 1", "study 2", ...',
  'km-reconstructor/index.html': 'numbers only',
  'limit-ma/limit-adjust.js': 'numbers and fixed method names',
  'median-to-mean/workflow.js': 'validated numbers, fixed text and JSON',
  'meta-regression/multimodel-panel.js': 'saves the text built by multimodel.js',
  'mh-peto/random-effects.js': 'numbers and fixed method names',
  'multilevel-ma/che-panel.js': 'numbers and fixed notes',
  'multilevel-ma/likelihood-panel.js': 'fixed row names and numbers',
  'multiplicative-ma/user-weights-ui.js': 'saves the text built by user-weights.js',
  'p-curve/snapshot-ui.js': 'numbers and fixed hypothesis names',
  'powerma/metapower-ui.js': 'numbers and fixed row names',
  'proportion-ma/glmm-browser-ui.js': 'numbers and fixed names',
  'pubbias-tests/fixed-weights-ui.js': 'numbers and fixed scenario names',
  'pubbias-tests/fsn-ui.js': 'numbers and fixed names',
  'pubbias-tests/plus-ui.js': 'numbers and fixed names',
  'pubbias-tests/regtest-variants-ui.js': 'numbers and fixed names',
  'pubbias-tests/sensitivity-ui.js': 'numbers, fixed names and warning text the page writes itself; a study cell starts with a number, so user text never leads a cell',
  'pubbias-tests/selmodel-panel.js': 'numbers and fixed names',
  'pubbias-tests/tes-ui.js': 'numbers and fixed names',
  'pubbias-tests/trimfill-options-ui.js': 'numbers and fixed names',
  'reverse-bayes/io.js': 'validated numbers and fixed text',
  'rve-meta/index.html': 'saves the text built by shared/rve-extras.js',
  'hub/shared/csv-upload.js': 'the fixed sample file',
  'shared/editorial-report.js': 'the guard is in the script the report file carries (run in tests/editorial_report.test.cjs)',
  'shared/editorial-report-page.js': 'the guard is in the script the report file carries (run in tests/editorial_report.test.cjs)',
};
// Pages that save the text built by their page-kit.js, or whose guard is in an open pull request.
const VIA_KIT = /^(crossed-ma\/(index\.html|struct-panel\.js)|(dta-glmm|exact-rare-events|missing-outcome-ma|prediction-interval-ma|prediction-model-ma|rate-glmm)\/index\.html)$/;
const PENDING = { 'mh-peto/index.html': '#1915', 'median-to-mean/fivenum-batch.js': '#1915' };
// Applications kept as they were published, and switched-off copies. TruthCert's live page is the bundle.
const ARCHIVED = /(^|\/)(archive|_archive|backup_[^/]*|assets|Submission|tests?|validate|validation|benchmark|bench|vendor|node_modules|scripts|build-scripts|legacy)\/|^dosehtml\/|^Pairwiseai\/(?!TruthCert-PairwisePro-v1\.0-bundle)|\.min\.js$|\.(test|spec)\./;

test('every file that writes a CSV carries the formula guard, or is listed with the reason it needs none', () => {
  const files = execFileSync('git', ['grep', '-lIE', 'new (global\\.)?Blob|K\\.download\\(|downloadFile\\(', '--', '*.js', '*.html', '*.mjs', ':(exclude)r-shiny'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).trim().split('\n').concat('search/index.html').filter((f) => !ARCHIVED.test(f));
  const guard = /\[=\+(\\-)?@/;
  const bad = [], seen = new Set();
  for (const f of files) {
    const src = read(f);
    if (!/["'`]text\/csv/.test(src)) continue;
    seen.add(f);
    // The CSV text may be built beside the panel: accept the guard in the file, or a listed reason.
    if (guard.test(src) || NO_FREE_TEXT[f] || VIA_KIT.test(f) || PENDING[f]) continue;
    bad.push(f);
  }
  assert.ok(seen.size > 60, `only ${seen.size} CSV writers found: the search is broken`);
  assert.deepEqual(bad, [], 'these files write a CSV without a formula guard (add it, or list the file with a reason)');
  const gone = Object.keys(NO_FREE_TEXT).filter((f) => !seen.has(f));
  assert.deepEqual(gone, [], 'listed files that no longer write a CSV');
  const weak = files.filter((f) => seen.has(f) && /\/\^\[=\+@\\t\\r\]\/\.test\((\w+)\)\) (\1|if)?/.test(read(f)) && !/isNaN\(Number\(|"-" && !|\/\^-\/\.test/.test(read(f)));
  assert.deepEqual(weak, [], 'these guards let text that starts with "-" through');
});
