// nma-dose-response-app, "Free baseline (E0)" on, Reference "None" (the page default).
// Fault class: a result that depends on the order of the rows / an implicit reference taken from row position
// (dosresmeta 2.2.0 register rows I007, I017, I021: reference = "the first row"). Here it was "the treatment typed last".
//
// The model is effect = study offset + level(treatment) + curve(treatment, dose). With a free offset for every study
// the levels are identified only up to a common constant. Until this fix the solve set to 0 the level it met last,
// which was the treatment that came last in the data. The level set to 0 is now the treatment with the lowest dose
// (Placebo here). Current main centers the log term at dose zero, unlike the older draft, but still had this ambiguity.
//
// Reference values are computed here by hand: weighted least squares on the full-rank design
// [study dummies | level + log(dose + shift) for DrugA, DrugB, DrugC], Placebo level 0, solved by Gauss-Jordan.
// The page is run with its own scripts in a Node vm (nma-dose-response-app/tests/p61_page.cjs); app.js is the source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const PAGE = fileURLToPath(new URL('../', import.meta.url));
const { loadPage } = require(PAGE + 'tests/p61_page.cjs');

const SAMPLE = [['S1', 'Placebo', 0, 0, 0.12], ['S1', 'DrugA', 5, 0.28, 0.15], ['S1', 'DrugB', 10, 0.42, 0.14], ['S2', 'Placebo', 0, 0, 0.11],
  ['S2', 'DrugA', 10, 0.56, 0.13], ['S2', 'DrugC', 15, 0.64, 0.15], ['S3', 'Placebo', 0, 0, 0.1], ['S3', 'DrugB', 20, 0.72, 0.13],
  ['S3', 'DrugC', 25, 0.83, 0.14], ['S4', 'Placebo', 0, 0, 0.12], ['S4', 'DrugA', 20, 0.82, 0.16], ['S4', 'DrugB', 30, 0.92, 0.15], ['S4', 'DrugC', 35, 1.02, 0.16]];
const ORDERS = {
  'as typed': SAMPLE,
  reversed: SAMPLE.slice().reverse(),
  'placebo rows last': SAMPLE.filter(r => r[1] !== 'Placebo').concat(SAMPLE.filter(r => r[1] === 'Placebo')),
  interleaved: [5, 0, 12, 7, 2, 9, 4, 11, 1, 6, 3, 10, 8].map(i => SAMPLE[i]),
  'DrugA rows first': SAMPLE.filter(r => r[1] === 'DrugA').concat(SAMPLE.filter(r => r[1] !== 'DrugA'))
};

async function run(rows, model, reference = '', k = 1, freeBaseline = true, loader = loadPage) {
  const p = await loader(PAGE);
  const d = p.document;
  d.getElementById('csvInput').value = 'study,treatment,dose,effect,se\n' + rows.map(r => [r[0], r[1], r[2] * k, r[3], r[4]].join(',')).join('\n');
  d.getElementById('modelSelect').value = model;
  d.getElementById('baselineToggle').checked = freeBaseline;
  d.getElementById('randomEffectsToggle').checked = false;
  d.getElementById('multiArmToggle').checked = false;
  d.getElementById('referenceSelect').value = reference;
  d.getElementById('targetDose').value = String(20 * k);
  d.getElementById('parseCsv').click();
  const s = p.ctx._nmaState;
  return { q: s.globalQ, df: s.residualDf, warnings: s.validation.warnings, fits: s.fits,
    target: Object.fromEntries(s.lastStats.map(x => [x.treatment, x.target])), auc: Object.fromEntries(s.lastStats.map(x => [x.treatment, x.auc])) };
}

// by hand: Placebo level 0; log-linear curves with the page's shift (half the lowest positive dose of the treatment)
function byHand(rows, at) {
  const studies = [...new Set(rows.map(r => r[0]))], trts = ['DrugA', 'DrugB', 'DrugC'];
  const shift = Object.fromEntries(trts.map(t => [t, Math.min(...rows.filter(r => r[1] === t && r[2] > 0).map(r => r[2])) / 2]));
  const X = rows.map(r => [...studies.map(s => +(r[0] === s)), ...trts.flatMap(t => (r[1] === t ? [1, Math.log(r[2] + shift[t])] : [0, 0]))]);
  const p = X[0].length, A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
  rows.forEach((r, i) => { const w = 1 / (r[4] * r[4]); for (let a = 0; a < p; a++) { A[a][p] += w * X[i][a] * r[3]; for (let b = 0; b < p; b++) A[a][b] += w * X[i][a] * X[i][b]; } });
  for (let i = 0; i < p; i++) {
    let piv = i; for (let r = i + 1; r < p; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    for (let r = 0; r < p; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= p; c++) A[r][c] -= f * A[i][c]; }
  }
  const beta = A.map((r, i) => r[p] / r[i]);
  return Object.fromEntries(trts.map((t, j) => [t, beta[studies.length + 2 * j] + beta[studies.length + 2 * j + 1] * Math.log(at + shift[t])]));
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test('log-linear, free baseline, Reference "None": target effects equal the by-hand fit with the Placebo level at 0, in every row order', async () => {
  const want = byHand(SAMPLE, 20);
  close(want.DrugA, 0.826224, 1e-5, 'by-hand DrugA at dose 20'); // recorded value of the by-hand solve
  for (const [name, rows] of Object.entries(ORDERS)) {
    const got = await run(rows, 'log_linear');
    assert.equal(got.df, 3, `${name}: residual df = 13 rows - 4 study offsets - 6 curve parameters`);
    close(got.target.Placebo, 0, 1e-12, `${name}: Placebo`);
    for (const t of ['DrugA', 'DrugB', 'DrugC']) close(got.target[t], want[t], 1e-9, `${name}: ${t} at dose 20`);
  }
});

for (const model of ['log_linear', 'fp', 'emax']) {
  test(`${model}, free baseline: Reference "None" gives the same targets and AUCs as Reference = Placebo, in every row order`, async () => {
    const tol = model === 'emax' ? 1e-6 : 1e-9;
    const ref = await run(SAMPLE, model, 'Placebo');
    for (const name of ['reversed', 'interleaved']) {
      const rows = ORDERS[name];
      const got = await run(rows, model);
      close(got.q, ref.q, 1e-9, `${model} ${name}: Q`);
      for (const t of Object.keys(ref.target)) {
        close(got.target[t], ref.target[t], tol, `${model} ${name}: target ${t}`);
        close(got.auc[t], ref.auc[t], tol, `${model} ${name}: AUC ${t}`);
      }
    }
  });
}

test('log-linear, free baseline: the same doses in g, mg and micrograms give the same target effects (the Placebo level absorbs the unit)', async () => {
  const base = await run(SAMPLE, 'log_linear');
  for (const k of [1000, 1e-6]) {
    const got = await run(SAMPLE, 'log_linear', '', k);
    close(got.q, base.q, 1e-6, `dose x${k}: Q`);
    for (const t of Object.keys(base.target)) close(got.target[t], base.target[t], 1e-6, `dose x${k}: ${t}`);
  }
});

test('the page names the treatment whose level is set to 0', async () => {
  const got = await run(ORDERS.reversed, 'log_linear');
  assert.ok(got.warnings.some(w => /measured from Placebo \(the treatment with the lowest dose\)/.test(w)), got.warnings.join(' | '));
  const withRef = await run(SAMPLE, 'log_linear', 'Placebo');
  assert.ok(!withRef.warnings.some(w => /measured from/.test(w)), 'no note when a reference is chosen');
});

test('levels, slopes, targets, AUCs, Q and df match independent R 4.6.0 weighted least squares', async () => {
  const csv = readFileSync(new URL('./fixtures/free-baseline-sample.csv', import.meta.url), 'utf8');
  const rows = csv.trim().split(/\r?\n/).slice(1).map(line => line.split(',').map((x, i) => i < 2 ? x : Number(x)));
  assert.deepEqual(rows, SAMPLE, 'R and the page use the same synthetic data');
  const reference = readFileSync(new URL('./fixtures/free-baseline-r.csv', import.meta.url), 'utf8');
  const got = await run(rows, 'log_linear');
  for (const line of reference.trim().split(/\r?\n/).slice(1)) {
    const [t, ...values] = line.replaceAll('"', '').split(',');
    const [level, slope, target, auc, q, df] = values.map(Number);
    close(got.fits[t].e0, level, 1e-9, `${t}: R level`);
    close(got.fits[t].slope, slope, 1e-9, `${t}: R slope`);
    close(got.target[t], target, 1e-9, `${t}: R target`);
    close(got.auc[t], auc, 1e-9, `${t}: R trapezoidal AUC`);
    close(got.q, q, 1e-9, 'R Q');
    assert.equal(got.df, df, 'R residual df');
  }
});

test('equal lowest doses choose the alphabetically first treatment in either row order', async () => {
  const rows = SAMPLE.map(r => r[1] === 'Placebo' ? [r[0], r[0] === 'S1' ? 'APlacebo' : 'ZPlacebo', ...r.slice(2)] : r);
  const a = await run(rows, 'log_linear');
  const b = await run(rows.slice().reverse(), 'log_linear');
  for (const result of [a, b]) {
    close(result.fits.APlacebo.e0, 0, 1e-12, 'APlacebo level');
    assert.ok(result.warnings.some(w => /measured from APlacebo/.test(w)));
  }
  for (const t of Object.keys(a.target)) {
    close(a.target[t], b.target[t], 1e-9, `${t}: target`);
    close(a.auc[t], b.auc[t], 1e-9, `${t}: AUC`);
  }
});

test('fixed baseline has no anchor note and preserves results across row order', async () => {
  const a = await run(SAMPLE, 'log_linear', '', 1, false);
  const b = await run(ORDERS.reversed, 'log_linear', '', 1, false);
  assert.ok(!a.warnings.some(w => /measured from/.test(w)));
  for (const t of Object.keys(a.target)) close(a.target[t], b.target[t], 1e-9, `${t}: fixed baseline target`);
});

for (const entry of ['index.prod.html', 'nma-studio-standalone.html']) {
  test(`${entry}: the shipped engine has the same anchored results`, async () => {
    // Reuse the DOM stubs, loading the real entry and its scripts without exposing minified internals.
    const filename = fileURLToPath(new URL('./p61_page.cjs', import.meta.url));
    const source = readFileSync(filename, 'utf8')
      .replace("'index.html'", JSON.stringify(entry))
      .replaceAll('sandbox.__p61.state', 'sandbox._nmaState')
      .replaceAll('sandbox.__p61', 'sandbox._nmaState');
    const harness = new Module(filename);
    harness.filename = filename;
    harness.paths = Module._nodeModulePaths(PAGE);
    harness._compile(source, filename);
    const want = await run(SAMPLE, 'log_linear');
    for (const rows of [SAMPLE, ORDERS.reversed]) {
      const got = await run(rows, 'log_linear', '', 1, true, harness.exports.loadPage);
      for (const t of Object.keys(want.target)) {
        close(got.target[t], want.target[t], 1e-9, `${t}: shipped target`);
        close(got.auc[t], want.auc[t], 1e-9, `${t}: shipped AUC`);
      }
      assert.ok(got.warnings.some(w => /measured from Placebo/.test(w)));
    }
  });
}

test('production build stamp and standalone scripts match the current sources', () => {
  const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const hash = createHash('sha256').update(read('app.js')).digest('hex');
  assert.ok(read('app.min.js').startsWith(`/*! nma-dose-response-app build: app.js sha256=${hash} */`));
  assert.equal(read('index.prod.html'), read('index.html').replace('src="app.js"', 'src="app.min.js"'));
  for (const rel of ['../shared/upper-tail.js', '../shared/ma-core.js', 'app.min.js']) {
    assert.ok(read('nma-studio-standalone.html').includes(read(rel)), `standalone includes current ${rel}`);
  }
});
