// rve-meta page against the fault classes of the robumeta 2.1 issue register (24 Dec 2026).
// These are pins: behaviour the page already has on main, kept from regressing. They say that the
// page does not show these specific faults on the tested inputs, nothing wider.
// R reference: rbug-robu-rve-pins.R -> rbug-robu-rve-pins.json (robumeta 2.1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const RVE = require('../../../../shared/rve.js');
const E = require('../../../../shared/rve-extras.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-robu-rve-pins.json', import.meta.url), 'utf8'));
const PIN = JSON.parse(readFileSync(new URL('./rve-hier-r-validation.json', import.meta.url), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const scaled = (rows, s) => rows.map(r => ({ cluster: r.cluster, yi: r.yi * s, vi: r.vi * s * s, X: r.X.slice() }));
const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 0.1, 10, 100, 1e3, 1e6];
const corr = REF.row16.text.split('\n').slice(1).map(l => l.split(','));
const base = 'study,yi,vi\n' + corr.map(r => r.slice(0, 3).join(',')).join('\n');
const withRow = (i, col, value) => 'study,yi,vi\n' + corr.map((r, j) => { const c = r.slice(0, 3); if (j === i) c[col] = value; return c.join(','); }).join('\n');
function sameAsR(fit, ref, label) {
  assert.equal(fit.m_clusters, ref.clusters, `${label}: clusters`);
  assert.equal(fit.k_total, ref.effects, `${label}: effects`);
  ref.b.forEach((b, j) => {
    assert.ok(rel(fit.beta[j], b) < 1e-9, `${label} b${j}: ${fit.beta[j]} vs ${b}`);
    assert.ok(rel(fit.se_robust[j], ref.se[j]) < 1e-9, `${label} se${j}: ${fit.se_robust[j]} vs ${ref.se[j]}`);
    assert.ok(rel(fit.df[j], ref.df[j]) < 1e-9, `${label} df${j}: ${fit.df[j]} vs ${ref.df[j]}`);
  });
}

test('row 1 class, CORR: estimate, SE, df and tau2 do not depend on the unit (1e-6 to 1e6, 43 designs)', () => {
  for (const c of PIN.cases) {
    const b = RVE.fitCORR(scaled(c.rows, 1), { rho: 0.8 });
    for (const s of SCALES) {
      const f = RVE.fitCORR(scaled(c.rows, s), { rho: 0.8 });
      b.se_robust.forEach((se, j) => {
        assert.ok(rel(f.beta[j] / s, b.beta[j]) < 1e-9, `${c.name} x${s} b${j}`);
        assert.ok(rel(f.se_robust[j] / s, se) < 1e-9, `${c.name} x${s} se${j}`);
        assert.ok(rel(f.df[j], b.df[j]) < 1e-9, `${c.name} x${s} df${j}`);
      });
      assert.ok(b.tau2 === 0 ? f.tau2 === 0 : rel(f.tau2 / (s * s), b.tau2) < 1e-8, `${c.name} x${s} tau2`);
    }
  }
});

test('row 1 class, HIER: a rescaled data set never gets a different standard error or df (it fits alike, or is refused)', () => {
  let fitted = 0;
  for (const c of PIN.cases) {
    const b = RVE.fitHIER(scaled(c.rows, 1));
    for (const s of SCALES) {
      let f;
      try { f = RVE.fitHIER(scaled(c.rows, s)); } catch (e) { assert.match(e.message, /^RVE: HIER/); continue; }
      fitted++;
      b.se_robust.forEach((se, j) => {
        assert.ok(rel(f.se_robust[j] / s, se) < 1e-9, `${c.name} x${s} se${j}: ${f.se_robust[j] / s} vs ${se}`);
        assert.ok(rel(f.df[j], b.df[j]) < 1e-9, `${c.name} x${s} df${j}`);
      });
    }
  }
  assert.ok(fitted >= 43 * 5, `fits compared: ${fitted}`);
});

test('row 6: a predictor called studynum (or study, k, weights) does not replace the clustering column', () => {
  const p = E.parseStudies(REF.row6.text);
  assert.deepEqual(p.predictorNames, ['studynum']);
  const f = RVE.fitCORR(p.rows, { rho: 0.8 });
  sameAsR(f, REF.row6.robumeta_same_covariate_renamed, 'page vs robumeta with the covariate renamed');
  // what robumeta 2.1 returns when the covariate keeps the name studynum: 31 clusters, another answer
  assert.equal(REF.row6.robumeta_covariate_named_studynum.clusters, 31);
  assert.ok(rel(f.se_robust[1], REF.row6.robumeta_covariate_named_studynum.se[1]) > 0.2);
  for (const name of ['study2', 'k', 'weights', 'userweights', 'effect.size', 'var.eff.size', 'avg.var.eff.size', 'sd.eff.size']) {
    const q = E.parseStudies(REF.row6.text.replace('study,yi,vi,studynum', 'study,yi,vi,' + name));
    assert.deepEqual(q.predictorNames, [name]);
    sameAsR(RVE.fitCORR(q.rows, { rho: 0.8 }), REF.row6.robumeta_same_covariate_renamed, `predictor named ${name}`);
  }
});

test('rows 6, 34, 88: the exported R script never names a column like one of robu()\'s own', () => {
  const names = ['studynum', 'study', 'k', 'weights', 'userweights', 'pred', 'e', 'cluster', 'yi', 'vi', 'effect.size', 'var.eff.size', 'avg.var.eff.size', 'sd.eff.size'];
  const cols = E.rColumnNames(names);
  const internal = ['studynum', 'study', 'k', 'weights', 'userweights', 'pred', 'e', 'cluster', 'yi', 'vi', 'effect.size', 'var.eff.size', 'avg.var.eff.size', 'sd.eff.size', 'r.weights', 'e.r', 'pred.r'];
  cols.forEach(c => { assert.ok(!internal.includes(c), `column ${c}`); assert.match(c, /^[A-Za-z][A-Za-z0-9_]*$/); });
  assert.equal(new Set(cols).size, cols.length);
  const p = E.parseStudies(REF.row6.text);
  const script = E.toRScript({ rows: p.rows, names: p.predictorNames, rho: 0.8, centred: false, generated: 'test' });
  assert.match(script, /robu\(yi ~ studynum_2, data = d, studynum = cluster, var\.eff\.size = vi,/);
});

test('rows 16, 17, 56: one study alone identifying a coefficient fits as in robumeta, and the rho table still works', () => {
  const p = E.parseStudies(REF.row16.text);
  sameAsR(RVE.fitCORR(p.rows, { rho: 0.8 }), REF.row16.robumeta, 'one-study dummy');
  const table = E.rhoSensitivity(p.rows).fits;
  assert.equal(table.length, 6);
  table.forEach(t => { assert.equal(t.error, undefined, `rho ${t.rho}`); t.summary.forEach(s => assert.ok(Number.isFinite(s.se) && s.se > 0 && Number.isFinite(s.df))); });
});

test('rows 18, 46, 47, 48: negative, zero, infinite and non-numeric variances are refused with the line number', () => {
  assert.equal(E.parseStudies(base).rows.length, 172);
  assert.throws(() => E.parseStudies(withRow(2, 2, '-0.03')), /Line 4: vi must be a positive sampling variance \(got -0\.03\)/);
  assert.throws(() => E.parseStudies(withRow(4, 2, '0')), /Line 6: vi must be a positive sampling variance \(got 0\)/);
  assert.throws(() => E.parseStudies(withRow(4, 2, 'Inf')), /Line 6: sampling variance vi 'Inf' is not a number/);
  assert.throws(() => E.parseStudies(withRow(4, 2, 'abc')), /Line 6: sampling variance vi 'abc' is not a number/);
  // robumeta 2.1 returns a full table for the negative variance (recorded in the reference)
  assert.ok(Number.isFinite(REF.row18.robumeta_with_one_negative_variance.se[0]));
  // and the engine itself refuses such rows when called without the parser
  const rows = E.parseStudies(base).rows;
  for (const bad of [-0.03, 0, Infinity, NaN]) {
    const r = rows.map((x, i) => (i === 3 ? { ...x, vi: bad } : x));
    assert.throws(() => RVE.fitCORR(r, { rho: 0.8 }), /invalid row/);
    assert.throws(() => RVE.fitHIER(r), /invalid row/);
  }
});

test('rows 32, 33: a row with a missing effect or predictor is refused by line, not dropped silently', () => {
  assert.throws(() => E.parseStudies(withRow(4, 1, '')), /Line 6: effect size/);
  assert.throws(() => E.parseStudies(withRow(4, 1, 'NA')), /Line 6: effect size/);
  const t = 'study,yi,vi,males\n' + corr.map((r, j) => [r[0], r[1], r[2], j === 4 ? 'NA' : j % 3].join(',')).join('\n');
  assert.throws(() => E.parseStudies(t), /Line 6: predictor 'males' \(column 4\) value 'NA' is not a number\. Missing values are not imputed/);
});

test('rows 42 to 45: one study, too few studies, single-effect HIER and collinear predictors are refused with a reason', () => {
  const rows = E.parseStudies(base).rows;
  const first = rows.filter(r => r.cluster === rows[0].cluster);
  assert.throws(() => RVE.fitCORR(first, { rho: 0.8 }), /^Error: RVE: /);
  const seen = new Set(), singles = rows.filter(r => !seen.has(r.cluster) && seen.add(r.cluster));
  assert.throws(() => RVE.fitHIER(singles), /HIER variance components are not estimable/);
  const ids = [...new Set(rows.map(r => r.cluster))].slice(0, 3);
  const three = rows.filter(r => ids.includes(r.cluster)).map((r, i) => ({ ...r, X: [1, i % 2, (i * 7) % 5] }));
  assert.throws(() => RVE.fitCORR(three, { rho: 0.8 }), /m<=p; insufficient clusters/);
  const col = rows.map((r, i) => ({ ...r, X: [1, i % 4, 2 * (i % 4)] }));
  assert.throws(() => RVE.fitCORR(col, { rho: 0.8 }), /singular/);
});

test('rows 54, 66 and 3 class: a very large t gives a positive p, limits are ordered and SE is positive for negative estimates', () => {
  const rows = E.parseStudies(base).rows;
  for (const shift of [20, -20, -0.2323]) {
    const s = RVE.summary(RVE.fitCORR(rows.map(r => ({ ...r, yi: r.yi + shift })), { rho: 0.8 }))[0];
    assert.ok(s.p > 0 && s.p <= 1, `p ${s.p}`);
    assert.ok(s.se > 0 && s.ci_lo < s.estimate && s.estimate < s.ci_hi, `ordered limits at shift ${shift}`);
    assert.equal(Math.sign(s.t), Math.sign(s.estimate));
  }
  const big = RVE.summary(RVE.fitCORR(rows.map(r => ({ ...r, yi: r.yi + 20 })), { rho: 0.8 }))[0];
  assert.ok(big.p < 1e-40 && big.p > 0, `p for t = ${big.t}: ${big.p}`);
});
