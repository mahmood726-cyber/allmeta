// Pins from the bench of allmeta against the mixmeta 1.2.2 fault register (lane dta): behaviour of
// dta-sroc (Reitsma engine, "plus" meta-regression panel, multiple-cutoffs panel) that did not show
// the register's faults on the tested inputs. Each block names the fault class and register rows.
// References: R 4.5.1 in webR; mada 0.5.12, mixmeta 1.2.2, lme4 2.0. Rows are TP, FP, FN, TN.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const B = require(path.join(ROOT, 'shared/dta-bivariate.js'));
const C = require(path.join(ROOT, 'dta-sroc/cutoffs.js'));
const plusCtx = (() => { const c = { console }; c.globalThis = c; c.window = c; vm.createContext(c);
  for (const f of ['dta-sroc/plus-bivariate.js', 'dta-sroc/plus.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c); return c; })();
const rows = a => a.map(([tp, fp, fn, tn]) => ({ tp, fp, fn, tn }));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

const K4A = [[20, 2, 1, 52], [34, 2, 12, 50], [37, 3, 0, 75], [74, 25, 17, 43]];
const CAMP73 = [[23, 7, 9, 61], [27, 4, 7, 23], [54, 11, 14, 74], [62, 0, 0, 82]];
const HSROC = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192], [55, 45, 45, 155]];
const AUDITC = [[47, 101, 9, 738], [126, 272, 51, 1543], [19, 12, 10, 192], [36, 78, 3, 276], [130, 211, 19, 959], [84, 68, 2, 89], [68, 112, 0, 423], [752, 3226, 0, 2977], [59, 55, 5, 136], [142, 571, 50, 2788], [137, 107, 24, 358], [57, 103, 3, 437], [34, 21, 1, 56], [152, 88, 51, 264]];

// ---- class A (row 1): ML fits are at the maximum of the likelihood --------------------------------
// maximum = highest of mixmeta(bscov = "unstr", method = "ml") from 27 starting values, plus mada's Jacobian
test('A: the ML fit equals the 27-start maximum on four data sets, two of which trap the REML fit', () => {
  for (const [id, d, max] of [['K4A', K4A, 9.9904717], ['CAMP73', CAMP73, 13.03970806], ['HSROC example', HSROC, 16.30850894], ['AuditC', AUDITC, 33.07323852]]) {
    const f = B.fit(rows(d), { method: 'ml' });
    near(f.logLik, max, 2e-7, id + ' ML logLik'); assert.equal(f.converged, true);
  }
});

// The plus panel (bivariate meta-regression on a covariate, tighter optimiser settings): 6 studies with a
// two-level covariate on which mada::reitsma stops at 22.097363 (converged); mixmeta from 27 starts: 22.252810.
test('A: the plus panel reaches the REML maximum where mada stops 0.155 below it (X157)', () => {
  const d = [[33, 8, 19, 129], [59, 2, 22, 60], [43, 6, 5, 96], [151, 2, 58, 45], [38, 11, 9, 220], [174, 7, 62, 91]], x = [0, 1, 0, 1, 0, 1];
  const f = plusCtx.AlmDTAPlus.fit(d.map(([TP, FP, FN, TN], i) => ({ TP, FP, FN, TN, x: x[i] })), 'reml', 'all');
  near(f.logLik, 22.252810, 2e-6, 'plus REML logLik');
});

// The multiple-cutoffs panel fits a mixed model with up to a 4 x 4 unstructured covariance. Reference: the
// REML criterion of the same lme4 model minimised by nlminb from 12 starting values (rel.tol 1e-14).
const CUT = { 'schneider.log': [572.00620645, 340.45365223, 558.84490675, 382.04457612, 549.66219595, 289.44654988, 287.44073136, 283.02070097],
  simA: [133.13869383, 114.82198577, 169.31081728, 152.55065229, 125.58391643, 110.66127584, 115.00463841, 106.97579725],
  simD: [111.44260443, 93.01690320, 142.30371143, 117.15732686, 97.39525434, 76.68052251, 74.76436190, 63.87569859] };
const NPAR = [6, 8, 6, 8, 8, 11, 11, 15];
for (const [id, crit] of Object.entries(CUT)) {
  test(`A, G: cutoffs panel, ${id}: all 8 covariance structures at the lme4 12-start optimum; AIC and BIC count every parameter`, () => {
    const ex = C.EXAMPLES[id], data = ex.rows.map(r => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
    C.MODELS.forEach((model, i) => {
      const F = C.fit(data, { model, logCutoff: !!ex.log });
      near(F.remlCrit, crit[i], 2e-6, `${id} ${model} REML criterion`);
      assert.equal(F.npar, NPAR[i], model + ' parameters (4 fixed + covariance + residual)');
      near(F.AIC, F.remlCrit + 2 * NPAR[i], 1e-9, 'AIC'); near(F.BIC, F.remlCrit + Math.log(F.nobs) * NPAR[i], 1e-9, 'BIC uses log(n)');
    });
  });
}

// ---- class G (rows 11, 13, 19): AIC / BIC of the Reitsma fit --------------------------------------
test('G: AIC and BIC equal mada (5 parameters, BIC with log(2k)) for ML and REML', () => {
  for (const [d, method, ll, aic, bic] of [[AUDITC, 'ml', 33.07323852, -56.14647703, -49.48545448], [AUDITC, 'reml', 31.56396067, -53.12792135, -46.4668988],
    [HSROC, 'ml', 16.30850894, -22.61701788, -19.42173123], [HSROC, 'reml', 15.40648821, -20.81297642, -17.61768977]]) {
    const f = B.fit(rows(d), { method });
    near(f.logLik, ll, 2e-7, 'logLik'); near(f.AIC, aic, 4e-7, 'AIC'); near(f.BIC, bic, 4e-7, 'BIC');
    assert.equal(f.df, 5); near(f.BIC - f.AIC, 5 * (Math.log(2 * d.length) - 2), 1e-12, 'BIC - AIC');
  }
});

// ---- class H (rows 14, 15): degenerate input is refused, no start value is shown -------------------
test('H: fewer than 4 studies are refused by both engines; a study without one group is refused by the page', () => {
  for (const k of [1, 2, 3]) {
    assert.throws(() => B.fit(rows(HSROC.slice(0, k)), { method: 'reml' }), /needs k >= 4 studies/);
    assert.throws(() => plusCtx.AlmDTAPlus.fit(HSROC.slice(0, k).map(([TP, FP, FN, TN], i) => ({ TP, FP, FN, TN, x: i })), 'reml', 'all'), /At least four complete rows/);
  }
  assert.throws(() => plusCtx.AlmDTAPlus.fit(HSROC.slice(0, 5).map(([TP, FP, FN, TN]) => ({ TP, FP, FN, TN, x: 1 })), 'reml', 'all'), /Covariate must vary/);
  assert.throws(() => plusCtx.AlmDTAPlus.fit([[0, 12, 0, 88]].concat(HSROC).map(([TP, FP, FN, TN], i) => ({ TP, FP, FN, TN, x: i })), 'reml', 'all'), /needs diseased and non-diseased/);
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: s => s.includes('"dta-sroc-v1"') });
  const run = data => { p.el('f-data').value = data; p.el('f-method').value = 'reml'; p.el('f-cc').value = 'all'; p.el('f-cov').value = ''; return p.ctx.__almResults(); };
  const lines = HSROC.map((r, i) => `S${i + 1}, ${r.join(', ')}`);
  for (const bad of ['Z, 0, 12, 0, 88', 'Z, 45, 0, 5, 0', 'Z, 0, 0, 0, 0']) {
    const r = run(lines.concat([bad]).join('\n'));
    assert.equal(r.bivariate, null, bad); assert.equal(r.k, 0);
  }
  const three = run(lines.slice(0, 3).join('\n'));
  assert.equal(three.bivariate, null); assert.equal(three.k, 3);
  // a saturated meta-regression (as many coefficients per outcome as the data can carry) is refused
  assert.throws(() => B.fit(rows(HSROC.slice(0, 4)), { method: 'reml', X: [[1, 0, 0], [1, 1, 0], [1, 0, 1], [1, 1, 1]] }), /too few studies/);
  assert.throws(() => B.fit(rows(HSROC), { method: 'reml', X: HSROC.map(() => [1, 1]) }), /rank-deficient/);
});

// ---- class I (row 16) and row 68: study labels in the cutoffs panel ---------------------------------
test('I: cutoffs panel keeps studies "a", "a-b", "b" and "NA" apart', () => {
  const data = [['a', 10, 30, 5, 10, 45], ['a', 20, 22, 2, 18, 48], ['a-b', 10, 28, 8, 12, 42], ['a-b', 20, 20, 3, 20, 47], ['NA', 10, 33, 6, 7, 44], ['NA', 20, 25, 2, 15, 48], ['b', 10, 31, 9, 9, 41], ['b', 25, 18, 1, 22, 49]]
    .map(r => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
  const F = C.fit(data, { model: 'CI' });
  assert.equal(F.k, 4); assert.deepEqual(Array.from(F.labels), ['a', 'a-b', 'NA', 'b']);
  const parsed = C.parse('study,cutoff,TP,FP,FN,TN\n' + data.map(r => [r.study, r.cutoff, r.TP, r.FP, r.FN, r.TN].join(',')).join('\n'));
  assert.equal(new Set(parsed.map(r => r.study)).size, 4);
});

// ---- class J (row 24): very small p-values are not 0 ------------------------------------------------
test('J: coefficient p-values keep their size (z = 30 and z = 37 are not 0) and print as "< 0.0001"', () => {
  const pU = B._internal.pnormUpper;
  assert.ok(2 * pU(30) > 0 && 2 * pU(30) < 1e-190); near(Math.log10(2 * pU(30)), -197.0088, 1e-3, 'log10 p at z = 30');   // R: 2 * pnorm(-30) = 9.813e-198
  assert.ok(2 * pU(37) > 0, 'z = 37');
});

// The page renders the table: its own parser, analysis and render functions run in a small DOM (as p03-deeks does).
function renderPage(data, cov) {
  const els = new Map(), get = id => { if (!els.has(id)) els.set(id, { value: '', innerHTML: '', textContent: '', classList: { add() {}, remove() {} } }); return els.get(id); };
  const ctx = vm.createContext({ document: { getElementById: get }, localStorage: { setItem() {} }, matchMedia: () => ({ matches: false }), AlmDTABivariate: B,
    window: { AlmDTABivariate: B, alm: { analysisLifecycle: render => render } } });
  const html = fs.readFileSync(path.join(ROOT, 'dta-sroc/index.html'), 'utf8'), start = html.indexOf('(function () {'), end = html.indexOf('    // Initial load', start);
  assert.ok(start >= 0 && end > start, 'page script boundaries');
  vm.runInContext(html.slice(start, end) + '\n})();', ctx, { filename: 'dta-sroc/index.html' });
  ctx.window.__almRestore({ data, method: 'reml', cc: 'all', cov, title: 't' });
  return get('stats-wrap').innerHTML;
}

test('J: a coefficient p-value below 0.0001 is shown in the meta-regression table as "< 0.0001", never as 0', () => {
  // two groups of studies with very different sensitivity (about 0.6 and 0.95) and specificity
  const data = [0, 1, 2, 3, 4, 5].map(i => `a${i}, ${600 + 3 * i}, ${100 + 2 * i}, ${400 - 3 * i}, ${900 - 2 * i}, A`)
    .concat([0, 1, 2, 3, 4, 5].map(i => `b${i}, ${950 + i}, ${300 + 3 * i}, ${50 - i}, ${700 - 3 * i}, B`)).join('\n');
  const out = renderPage(data, 'last');
  const table = out.slice(out.indexOf('Bivariate meta-regression'));
  assert.ok(table.length > 100, 'the meta-regression table is rendered');
  const body = table.slice(table.indexOf('<tbody>'), table.indexOf('</tbody>'));
  const ps = [...body.matchAll(/<tr>.*?<\/tr>/g)].map(m => [...m[0].matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]).at(-1));
  assert.equal(ps.length, 4, 'two outcomes x (intercept, group): ' + ps);
  for (const v of ps) assert.ok(v === '< 0.0001' || (/^\d\.\d{4}$/.test(v) && Number(v) >= 0.0001), 'p cell: ' + v);
  assert.ok(ps.filter(v => v === '< 0.0001').length >= 3, 'very small p-values are present: ' + ps);
});
