// Run from the repo root: node --test hub/shared/tests/rve-meta-parser.node.cjs
// DOM checks need linkedom (via node_modules or NODE_PATH). They execute the
// real fit/export handlers; they do not provide browser/layout evidence.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const root = path.resolve(__dirname, '../../..');
require(path.join(root, 'shared/stats-qt.js'));
const RVE = require(path.join(root, 'shared/rve.js'));
const E = require(path.join(root, 'shared/rve-extras.js'));

// Deliberately artificial parser fixtures, not research observations.
const QUOTED = '"A",0.2,0.03\n"A" ,0.4,0.04\nB,0.1,0.02';
const MALFORMED = 'a,oops,bad\nb,0.4,0.04\nc,0.1,0.02\nd,0.6,0.05';

// Owner decision (B2): cluster labels are read as R's read.csv reads them.
// read.csv (strip.white = FALSE) keeps whitespace outside the closing quote, so
// '"A" ' is the label "A ", a cluster of its own, as in robumeta/clubSandwich.
// Earlier this test required the whitespace to be trimmed (one cluster "A").
test('P0: whitespace outside closing quotes is kept, as read.csv keeps it, and the labels are named', () => {
  const parsed = E.parseStudies(QUOTED);
  assert.deepEqual(parsed.rows.map(r => r.cluster), ['A', 'A ', 'B']);
  const fit = RVE.fitCORR(parsed.rows, { rho: 0.8 });
  const canonical = RVE.fitCORR(E.parseStudies('A,0.2,0.03\n"A ",0.4,0.04\nB,0.1,0.02').rows, { rho: 0.8 });
  assert.equal(fit.m_clusters, 3);
  assert.equal(fit.k_total, 3);
  assert.deepEqual(fit, canonical);
  assert.equal(parsed.clusterLabelNotes.length, 1);
  assert.match(parsed.clusterLabelNotes[0], /"A", "A "/);
  assert.match(parsed.clusterLabelNotes[0], /differ only by surrounding whitespace/);
});

for (const [name, delim] of [['comma', ','], ['semicolon', ';'], ['tab', '\t']]) {
  test(`P0: ${name} input preserves internal quoted whitespace and escaped quotes`, () => {
    const input = ['  " A "  ', '.2', '.03'].join(delim) + '\n' +
      ['" A "', '.4', '.04'].join(delim) + '\n' +
      ['"A"', '.1', '.02'].join(delim) + '\n' +
      ['"B""C"  ', '.3', '.05'].join(delim);
    // read.table(sep = delim, quote = '"') keeps the whitespace outside the
    // quotes too: R reads '   A   ', ' A ', 'A', 'B"C  ' (owner decision, B2).
    assert.deepEqual(E.parseStudies(input).rows.map(r => r.cluster), ['   A   ', ' A ', 'A', 'B"C  ']);
    // Non-cluster fields (numbers, header names) are still read trimmed.
    assert.deepEqual(E.splitLine('"A"  ', delim, 1), ['A']);
  });
}

test('P0: closing quotes cannot be followed by text or reopened', () => {
  for (const label of ['"A" x', '"" ""', '" " "A"']) {
    assert.throws(() => E.parseStudies(`${label},.2,.03`),
      e => e.userFacing === true && /Line 1: text after a closing quote/.test(e.message), label);
  }
});

test('P1: malformed first observation is refused rather than dropped as a header', () => {
  assert.throws(() => E.parseStudies(MALFORMED),
    e => e.userFacing === true && /Line 1: effect size yi 'oops' is not a number/.test(e.message));
});

test('P1: partially recognized headers and missing first values are refused', () => {
  for (const first of ['study,oops,vi', 'a,yi,bad', 'a,oops,se', 'NA,NA,NA', 'a,,']) {
    assert.throws(() => E.parseStudies(`${first}\nb,.4,.04\nc,.1,.02\nd,.6,.05`),
      e => e.userFacing === true && /Line 1: effect size yi .*is not a number/.test(e.message), first);
  }
  assert.throws(() => E.parseStudies(`# comment\n\n${MALFORMED}`), /Line 3: effect size yi 'oops'/);
});

test('P1: recognized headers keep aliases, reordered columns, predictors and SE conversion', () => {
  const parsed = E.parseStudies('dose;standard_error;study_id;effect_size\n1;.2;A;.1\n2;.5;B;.3');
  assert.equal(parsed.header, true);
  assert.equal(parsed.seColumn, true);
  assert.deepEqual(parsed.predictorNames, ['dose']);
  assert.deepEqual(parsed.rows, [
    { cluster: 'A', yi: .1, vi: .2 * .2, X: [1, 1] },
    { cluster: 'B', yi: .3, vi: .5 * .5, X: [1, 2] },
  ]);
  const headerless = E.parseStudies('study,.1,.04\na,.2,.05');
  assert.equal(headerless.header, false);
  assert.equal(headerless.rows.length, 2);
  assert.throws(() => E.parseStudies('cluster,yi,vi'), /Only a header row/);
});

async function app() {
  const html = fs.readFileSync(path.join(root, 'rve-meta/index.html'), 'utf8');
  const { document, window } = parseHTML(html);
  const downloads = [];
  const c = { document, console, Blob, atob, setTimeout: () => 0,
    URL: { createObjectURL: blob => { downloads.push(blob); return 'blob:node'; }, revokeObjectURL() {} } };
  c.window = c;
  vm.createContext(c);
  // Scope to the app's real parser/engine/export dependencies and main UI script.
  // Autosave, hub navigation and accessibility decoration are outside this check.
  // rve-eigen compiles asynchronously outside Node, as on the page; wait for it.
  for (const src of ['stats-qt', 'rve-eigen', 'rve', 'rve-extras', 'build-info']) {
    vm.runInContext(fs.readFileSync(path.join(root, `shared/${src}.js`), 'utf8'), c,
      { filename: `${src}.js`, timeout: 10000 });
  }
  await c.AlmRVEEigen.ready;
  const scripts = [...document.querySelectorAll('script:not([src])')]
    .filter(s => s.textContent.includes('function run()'));
  assert.equal(scripts.length, 1, 'one real app fit handler');
  vm.runInContext(scripts[0].textContent, c, { filename: 'rve-meta/index.html:inline', timeout: 10000 });
  const el = id => document.getElementById(id);
  function fit(text, rho = 0.8) {
    el('src').value = text;
    el('f-rho').value = String(rho);
    el('f-names').value = '';
    el('f-centre').checked = false;
    el('fit-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
  }
  return { c, document, downloads, el, fit };
}

test('P0 DOM: displayed and exported cluster counts agree after quoted input', async () => {
  const h = await app();
  h.fit(QUOTED);
  // Owner decision (B2): '"A" ' is read.csv's "A ", a third cluster, and the
  // page names the two labels in a visible warning that is also exported.
  assert.match(h.el('meta-row').textContent, /m = 3 clusters/);
  assert.equal(h.c.__almLastRVE().model.m_clusters, 3);
  assert.equal(h.document.querySelectorAll('#coef-body tr').length, 1);
  const note = h.el('cluster-label-note');
  assert.ok(note, 'visible cluster-label warning');
  assert.match(note.textContent, /"A", "A "/);
  h.document.querySelector('[data-action="json"]').click();
  assert.equal(h.downloads.length, 1);
  const exported = JSON.parse(await h.downloads[0].text());
  assert.equal(exported.model.m_clusters, 3);
  assert.deepEqual(exported.inputs.rows.map(r => r.cluster), ['A', 'A ', 'B']);
  assert.ok(exported.warnings.some(w => /"A", "A "/.test(w) && /separate clusters/.test(w)), exported.warnings.join('\n'));

  // 16-digit numeric IDs (review N1): R 4.6.0 keeps these six as six levels.
  // The rows are rve-meta/tests/fixtures/p15/as-character.R's robumeta fit.
  const six = require(path.join(root, 'rve-meta/tests/fixtures/p15/as-character.json')).fits[0];
  assert.equal(six.R.m, 6);
  h.fit(six.rows.map(r => `${r.cluster},${r.yi},${r.vi}`).join('\n'));
  assert.match(h.el('meta-row').textContent, /m = 6 clusters/);
  assert.equal(h.c.__almLastRVE().model.m_clusters, 6);
  h.document.querySelector('[data-action="json"]').click();
  const exportedSix = JSON.parse(await h.downloads[1].text());
  assert.equal(exportedSix.model.m_clusters, 6);
  assert.deepEqual(exportedSix.inputs.rows.map(r => r.cluster), six.rows.map(r => r.cluster));
  // as.character(1e15 + 4) and (1e15 + 5) are both "1e+15": one level, so the
  // refusal names the fitted m = 1, not the two distinct numbers typed.
  h.fit('1000000000000004,0.2,0.03\n1000000000000005,0.4,0.04');
  assert.match(h.document.querySelector('#meta-row [role="alert"]')?.textContent || '',
    /Fit failed: 1 cluster cannot support 1 coefficient/);
});

// Owner decision (B2): the page's fit of labels that differ only by edge
// whitespace or case equals robu()/coef_test after read.csv of the same text.
test('P0 DOM: "A " and "A" fit as robumeta fits them after read.csv; report carries the warning', async () => {
  const ref = require(path.join(root, 'hub/shared/tests/fixtures/b2-rve-meta-cluster-labels-reference.json'));
  const c = ref.cases.find(x => x.id === 'dose');
  const h = await app();
  h.fit(c.text, c.rho);
  assert.match(h.el('meta-row').textContent, new RegExp(`m = ${c.m} clusters`));
  const res = h.c.__almLastRVE();
  assert.equal(res.model.m_clusters, c.m);
  assert.deepEqual(Array.from(res.inputs.rows, r => r.cluster), c.clusters);
  for (let j = 0; j < c.beta.length; j++) {
    assert.ok(Math.abs(res.coefficients[j].estimate - c.beta[j]) <= 1e-9 * Math.max(1, Math.abs(c.beta[j])), `beta[${j}]`);
    assert.ok(Math.abs(res.coefficients[j].se - c.se[j]) <= 1e-9 * Math.max(1, Math.abs(c.se[j])), `CR2 SE[${j}]`);
  }
  assert.match(h.el('cluster-label-note').textContent, /"B", "b"/);
  h.document.querySelector('[data-action="report-md"]').click();
  const md = await h.downloads[h.downloads.length - 1].text();
  assert.match(md, /"A", "A "/);
  assert.match(md, /"B", "b"/);
});

test('P1 DOM: malformed refit clears prior sensitivity, results and all exports', async () => {
  const h = await app();
  h.fit('a,.2,.03\nb,.4,.04\nc,.1,.02\nd,.6,.05');
  assert.equal(typeof h.c.__almLastRVE, 'function');
  h.el('btn-rho-sens').click();
  assert.equal(h.document.querySelectorAll('#rho-sens-table tbody tr').length, 6);
  const oldSensitivityExport = h.el('btn-rho-csv');
  const exports = [...h.document.querySelectorAll('#alm-export-mount button')];
  assert.equal(exports.length, 5);
  assert.ok(exports.every(b => b.disabled === false));
  h.fit(MALFORMED);
  assert.match(h.document.querySelector('#meta-row [role="alert"]')?.textContent || '',
    /Line 1: effect size yi 'oops' is not a number/);
  assert.equal(h.c.__almLastRVE, null);
  assert.equal(h.document.querySelectorAll('#coef-body tr').length, 0);
  assert.equal(h.el('rho-sens').hidden, true);
  assert.equal(h.el('rho-sens').innerHTML, '');
  assert.equal(h.el('btn-rho-sens').disabled, true);
  assert.ok(exports.every(b => b.disabled === true));
  // Even stale/detached or programmatically clicked buttons cannot export.
  for (const b of [...exports, oldSensitivityExport]) b.click();
  assert.equal(h.downloads.length, 0);
  h.fit('a,.2,.03\nb,.4,.04\nc,.1,.02\nd,.6,.05');
  assert.equal(typeof h.c.__almLastRVE, 'function');
  assert.ok(exports.every(b => b.disabled === false));
});

test('Header roles DOM: a second cluster-like column is named on the page and in the exports', async () => {
  const h = await app();
  h.fit('id,study,yi,vi\n1,A,.2,.03\n2,A,.4,.04\n3,B,.1,.02\n4,C,.6,.05\n5,D,.3,.04');
  assert.match(h.el('meta-row').textContent, /m = 4 clusters/);
  const note = h.el('role-note');
  assert.ok(note, 'role note shown');
  assert.match(note.textContent, /'study' \(column 2\) is the cluster.*'id' \(column 1\)/);
  assert.ok(h.c.__almLastRVE().warnings.some(w => /'id' \(column 1\)/.test(w)));
  h.fit('study,yi,vi\nA,.2,.03\nA,.4,.04\nB,.1,.02\nC,.6,.05');
  assert.equal(h.el('role-note'), null);
  assert.ok(!h.c.__almLastRVE().warnings.some(w => /^Header:/.test(w)));
});

// R 4.6.0 read.csv: a column of numbers is numeric (also hex and "+5"), so
// "007" and "7" are one study and as.factor() orders levels numerically.
test('M2: an all-numeric cluster column is typed as R read.csv would', () => {
  const parsed = E.parseStudies('7,.1,.04\n007,.2,.05\n10,.3,.04\n2,.4,.05\n0x1A,.5,.04\n+5,.6,.05');
  assert.equal(parsed.clusterNumeric, true);
  assert.deepEqual(parsed.rows.map(r => r.cluster), [7, 7, 10, 2, 26, 5]);
  const text = E.parseStudies('s7,.1,.04\n7,.2,.05\n10,.3,.04');
  assert.equal(text.clusterNumeric, false);
  assert.deepEqual(text.rows.map(r => r.cluster), ['s7', '7', '10']);
  for (const bad of ['Inf', 'NaN', 'NA'])
    assert.throws(() => E.parseStudies(`1,.1,.04\n${bad},.2,.05\n3,.3,.04`),
      e => e.userFacing === true && new RegExp(`Line 2: cluster label '${bad}' is not a finite number`).test(e.message), bad);
});

// read-csv-logical.R: read.csv types an all-T/F/TRUE/FALSE column as logical,
// so "T" and "TRUE" are one study and the levels are "FALSE" < "TRUE".
test('N2: a T/F/TRUE/FALSE cluster column is typed as R read.csv would', () => {
  const { cases } = require(path.join(root, 'rve-meta/tests/fixtures/p15/read-csv-logical.json'));
  assert.ok(cases.some(c => c.class === 'logical') && cases.some(c => c.class === 'character'));
  for (const c of cases) {
    const parsed = E.parseStudies(c.input.map((s, i) => `${s},${i / 10},0.04`).join('\n'));
    assert.equal(parsed.clusterNumeric, false, c.input.join());
    const lv = RVE._reductions.rFactorLevels(parsed.rows.map(r => r.cluster));
    const levels = [...new Set(lv.map((l, i) => i).sort((a, b) =>
      lv[a].key < lv[b].key ? -1 : lv[a].key > lv[b].key ? 1 : a - b).map(i => lv[i].group))];
    assert.deepEqual(levels, c.levels, `levels of ${c.input.join()}`);
    assert.deepEqual(lv.map(l => levels.indexOf(l.group) + 1), c.codes, `codes of ${c.input.join()}`);
  }
  assert.throws(() => E.parseStudies('T,.1,.04\nNA,.2,.05\nF,.3,.04'),
    e => e.userFacing === true && /Line 2: cluster label 'NA' is missing/.test(e.message));
});

test('M2: the exported R script keeps a numeric cluster column numeric', () => {
  const rows = E.parseStudies('2,.1,.04\n10,.2,.05\n1,.3,.04').rows;
  const script = E.toRScript({ rows, names: [], rho: 0.8, centred: false, version: 'test', generated: 'fixed' });
  assert.match(script, /^ {2}cluster = c\(2, 10, 1\),$/m);
  const labels = E.toRScript({ rows: E.parseStudies('b,.1,.04\na,.2,.05').rows, names: [], rho: 0.8, centred: false, generated: 'fixed' });
  assert.match(labels, /^ {2}cluster = c\("b", "a"\),$/m);
});
