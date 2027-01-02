'use strict';
// (1) sequentialMetaAnalysis uses the same calibrated Lan-DeMets O'Brien-Fleming boundary as the trial sequential analysis
//     (it used z(1 - alpha/2) / sqrt(information fraction)).
// (2) The TSA and model-averaging fixes of the bundle are also in the shipped page variants that carry those functions
//     (dist, min, app.min.js); this loads EVERY copy and checks it. The variants "fast" and "optimized" have neither function.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const P = require('./page_closure.cjs');
const G = require('../../shared/gsdesign.js');
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'bic_tsa_cases.json'), 'utf8'));
const DIR = path.join(__dirname, '..');
const COPIES = {
  bundle: 'TruthCert-PairwisePro-v1.0-bundle.html', app: 'app.js', dist: 'TruthCert-PairwisePro-v1.0-dist.html',
  min: 'TruthCert-PairwisePro-v1.0-min.html', 'app.min': 'app.min.js'
};
const ROOTS = ['robustBayesianMA', 'trialSequentialAnalysis', 'sequentialMetaAnalysis', 'fitSelectionModelRoBMA'];
const load = (f) => P.loadFrom(path.join(DIR, f), ROOTS, ROOTS);
const Z975 = 1.959963984540054;
const s = cases.tsa.studies, studies = s.yi.map((yi, i) => ({ yi, vi: s.vi[i], year: s.year[i], n: s.n[i] }));

// independent reference (no page code): exact probability that a two-sided sequence of 2 looks ever crosses
function pcross2(t1, b1, b2) {
  const phi = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  let tot = 2 * G.pnormUpper(b1); const n = 20000, h = 2 * b1 / n; let acc = 0;
  for (let i = 0; i <= n; i++) {
    const z = -b1 + i * h, wq = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2), m = z * Math.sqrt(t1), sd = Math.sqrt(1 - t1);
    acc += wq * phi(z) * (G.pnormUpper((b2 - m) / sd) + G.pnormLower((-b2 - m) / sd));
  }
  return tot + acc * h / 3;
}

for (const [label, file] of Object.entries(COPIES)) {
  const page = load(file);
  test(`${label}: sequentialMetaAnalysis boundary is the calibrated Lan-DeMets O'Brien-Fleming boundary`, () => {
    // two studies of equal variance, information size = 2 studies' worth: fractions 0.5 and 1
    const r = page.sequentialMetaAnalysis([0.3, 0.2], [0.02, 0.02], null, { expectedEffect: 0.2805, alpha: 0.05, beta: 0.2 });
    const c = r.cumulative;
    assert.ok(Math.abs(c[0].infoFraction - 0.5) < 1e-12 && Math.abs(c[1].infoFraction - 1) < 1e-12, JSON.stringify(c.map((x) => x.infoFraction)));
    const ref = G.efficacyBounds({ timing: [0.5, 1], alpha: 0.025 }).bound;
    assert.ok(Math.abs(c[0].upperBoundary - ref[0]) < 1e-9 && Math.abs(c[1].upperBoundary - ref[1]) < 1e-9, JSON.stringify(c.map((x) => x.upperBoundary)));
    assert.ok(Math.abs(pcross2(0.5, c[0].upperBoundary, c[1].upperBoundary) - 0.05) < 1e-7, 'chance of ever crossing is alpha (exact integration)');
    assert.ok(Math.abs(pcross2(0.5, Z975 / Math.sqrt(0.5), Z975) - 0.05) > 0.001, 'the old boundary is not calibrated');
    assert.ok(c[1].upperBoundary > Z975 + 0.005, 'final boundary above the fixed-sample 1.96');
    c.forEach((x) => assert.equal(x.lowerBoundary, -x.upperBoundary));
  });
  test(`${label}: sequentialMetaAnalysis beyond the information size reuses the fraction-1 boundary (old: below 1.96)`, () => {
    const c = cases.seq.info_passed, r = page.sequentialMetaAnalysis(c.yi, c.vi, null, { alpha: c.alpha, beta: c.beta, expectedEffect: c.expectedEffect });
    const last = r.cumulative.at(-1);
    assert.ok(last.infoFraction > 1 && last.upperBoundary > Z975 + 0.01, `${last.infoFraction} ${last.upperBoundary}`);
    const at1 = r.cumulative.filter((x) => x.infoFraction >= 1);
    at1.forEach((x) => assert.equal(x.upperBoundary, at1[0].upperBoundary));
    assert.ok(r.boundaryGridR >= 18);
  });
  test(`${label}: trial sequential analysis and the seven-model comparison carry the fixes`, () => {
    const t = page.trialSequentialAnalysis(studies, 0.05, 0.2, null).cumulative, grid = [...new Set(t.map((x) => x.informationFraction))];
    const ref = G.efficacyBounds({ timing: grid, alpha: 0.025 }).bound;
    t.forEach((x) => assert.ok(Math.abs(x.upperBoundary - ref[grid.indexOf(x.informationFraction)]) < 1e-9));
    assert.ok(t.at(-1).upperBoundary > Z975 + 0.01);
    for (const [name, d] of Object.entries(cases.bic)) {
      const r = page.robustBayesianMA(d.yi, d.vi), sel = r.models.find((m) => m.name === 'Selection');
      assert.ok(!sel.excluded && sel.bic !== 2000, `${name}: selection BIC ${sel.bic}`);
      assert.ok(Math.abs(sel.bic - (-2 * sel.ll + 2 * Math.log(d.yi.length))) < 1e-9, name);
      assert.ok(Math.abs(r.models.reduce((a, m) => a + m.weight, 0) - 1) < 1e-12, name);
    }
    const h = cases.bic.heterogeneous, r = page.robustBayesianMA(h.yi, h.vi);   // value checked against live R in CI (pairwise-bic-tsa-r.yml)
    assert.ok(Math.abs(r.theta - 0.21108) < 5e-5 && Math.abs(r.pBias - 0.41366) < 5e-5, `${r.theta} ${r.pBias}`);
  });
  test(`${label}: same numbers as the bundle (1e-7)`, () => {
    const b = load(COPIES.bundle);
    for (const d of Object.values(cases.bic)) {
      const x = b.robustBayesianMA(d.yi, d.vi), y = page.robustBayesianMA(d.yi, d.vi);
      for (const f of ['theta', 'se', 'pEffect', 'pBias', 'bf10']) assert.ok(Math.abs(x[f] - y[f]) < 1e-7 * Math.max(1, Math.abs(x[f])), f);
    }
    for (const c of Object.values(cases.seq)) {
      const o = { alpha: c.alpha, beta: c.beta, expectedEffect: c.expectedEffect };
      assert.deepEqual(page.sequentialMetaAnalysis(c.yi, c.vi, null, o).cumulative.map((q) => q.upperBoundary), b.sequentialMetaAnalysis(c.yi, c.vi, null, o).cumulative.map((q) => q.upperBoundary));
    }
  });
  test(`${label}: the page copy is well formed and carries the engine and no RoBMA web worker`, () => {
    const src = fs.readFileSync(path.join(DIR, file), 'utf8');
    assert.equal(P.embeddedEngine(path.join(DIR, file)).trimEnd(), fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'gsdesign.js'), 'utf8').trimEnd());
    const run = src.slice(src.indexOf('function runRoBMA('), src.indexOf('function renderRoBMAResults('));
    assert.ok(run.length > 100 && !/new Worker|new Blob|createObjectURL/.test(run), 'runRoBMA calls robustBayesianMA on the main thread');
    // every inline script (or the whole file for .js) compiles
    const scripts = file.endsWith('.html') ? [...src.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]) : [src];
    assert.ok(scripts.length > 0);
    scripts.forEach((code, i) => assert.doesNotThrow(() => new vm.Script(code, { filename: `${file}#${i}` })));
  });
}

test('fast and optimized builds carry neither function (nothing to port)', () => {
  for (const f of ['TruthCert-PairwisePro-v1.0-fast.html', 'TruthCert-PairwisePro-v1.0-optimized.html'])
    assert.ok(!/sequentialMetaAnalysis|trialSequentialAnalysis|fitSelectionModelRoBMA/.test(fs.readFileSync(path.join(DIR, f), 'utf8')), f);
});
