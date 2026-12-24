// Related-package register, lane dta. mada rows 178 and 180: AUC.default() returns
//   (s[1]/2 + sum(s[2..n-1]) + s[n]/2) / n
// i.e. a trapezoid sum divided by the number of grid POINTS (99), with nothing for FPR below 0.01 or above 0.99.
// A perfect test scores 98/99 = 0.990 and the chance line 49/99 = 0.495. allmeta's shared DTA engine copies the
// rule on purpose (fit.auc.rg, checked against mada to 1e-6), and dta-sroc, hsroc and HTA show that number.
// Standing rule: keep R's number, and state the exact one beside it. This file checks the exact one:
//   fit.auc.exact.rg = [area under the fitted SROC over FPR 0..1, mean sensitivity over the observed FPR range].
// Expected values are derived here: closed forms for a line of slope 1, and an independent midpoint rule
// (4 million points in t = logit FPR) on the Rutter-Gatsonis line written out from mu and Psi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const expit = (x) => 1 / (1 + Math.exp(-x)), logit = (p) => Math.log(p / (1 - p));

// the six mada example data sets as the dta-sroc page ships them (label, TP, FP, FN, TN)
const exCtx = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../../../../dta-sroc/example-datasets.js', import.meta.url), 'utf8'), exCtx);
const EX = exCtx.window.DTA_EXAMPLES;
const rowsOf = (name) => EX[name].data.split('\n').map((l) => { const p = l.split(',').map((v) => v.trim()); return { tp: +p[1], fp: +p[2], fn: +p[3], tn: +p[4] }; });

// independent reference: midpoint rule in t = logit FPR for the full area, in FPR for the partial mean
function reference(f) {
  const s1 = Math.sqrt(f.Psi[0][0]), s2 = Math.sqrt(f.Psi[1][1]);
  const se = (t) => expit(f.muLogitSe + (s1 / s2) * (t - f.muLogitFPR));   // Rutter-Gatsonis line through the summary point
  let full = 0; const N = 4e6, T = 45, h = 2 * T / N;
  for (let i = 0; i < N; i++) { const t = -T + (i + 0.5) * h, e = expit(t); full += se(t) * e * (1 - e); }
  full *= h;
  const lo = Math.max(0.01, Math.min(...f.rawFpr)), hi = Math.min(0.99, Math.max(...f.rawFpr));
  let part = 0; const M = 2e5, hx = (hi - lo) / M;
  for (let i = 0; i < M; i++) part += se(logit(lo + (i + 0.5) * hx));
  return { full, part: part / M, lo, hi, se };
}
// mada's rule, written from AUC.R: (s[1]/2 + sum(s[2:(n-1)]) + s[n]/2) / n
const madaRule = (fn, grid) => { const s = grid.map(fn), n = s.length; let sum = s[0] / 2 + s[n - 1] / 2; for (let i = 1; i < n - 1; i++) sum += s[i]; return sum / n; };
const GRID = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);

test('row 180: what mada\'s rule gives for a perfect test and for the chance line (the arithmetic of the fault)', () => {
  assert.ok(Math.abs(madaRule(() => 1, GRID) - 98 / 99) < 1e-15);          // 0.98990, register: "0.990"
  assert.ok(Math.abs(madaRule((x) => x, GRID) - 49 / 99) < 1e-15);         // 0.49495, exact 0.5
});

test('exact area of a line with slope 1: chance line 0.5, and D/(D-1)^2 * (D - 1 - ln D) for a constant odds ratio D', () => {
  const L = B._internal.aucExactLine;
  assert.equal(typeof L, 'function', 'shared/dta-bivariate.js must expose _internal.aucExactLine');
  const chance = L(0, 1, 0.1, 0.6);
  assert.ok(Math.abs(chance[0] - 0.5) < 1e-10, `chance line full area ${chance[0]}`);
  assert.ok(Math.abs(chance[1] - 0.35) < 1e-10, `chance line mean over 0.1..0.6 is (0.1 + 0.6)/2, got ${chance[1]}`);
  for (const D of [2, 9, 33.96]) {
    const want = D / ((D - 1) * (D - 1)) * (D - 1 - Math.log(D));           // integral of D x / (1 - x + D x) over 0..1
    const got = L(Math.log(D), 1, 0.2, 0.2);
    assert.ok(Math.abs(got[0] - want) < 1e-10, `D = ${D}: ${got[0]} vs ${want}`);
    assert.ok(Math.abs(got[1] - D * 0.2 / (0.8 + D * 0.2)) < 1e-12, 'zero-width range: the sensitivity at that FPR');
  }
});

for (const name of ['AuditC', 'Dementia', 'IAQ', 'SAQ', 'skin_tests', 'smoking']) {
  test(`${name}: fit.auc.exact is the area under the fitted curve; fit.auc.rg stays mada's number`, () => {
    const f = B.fit(rowsOf(name), { method: 'reml' });
    assert.ok(f.auc && f.auc.exact, 'fit.auc.exact missing');
    const ref = reference(f);
    assert.ok(Math.abs(f.auc.exact.rg[0] - ref.full) < 1e-8, `full: ${f.auc.exact.rg[0]} vs ${ref.full}`);
    assert.ok(Math.abs(f.auc.exact.rg[1] - ref.part) < 1e-8, `partial: ${f.auc.exact.rg[1]} vs ${ref.part}`);
    // the number shown as "AUC" is unchanged: mada's rule on 0.01..0.99, and on 99 points over the observed range
    const partGrid = Array.from({ length: 99 }, (_, i) => ref.lo + (ref.hi - ref.lo) * i / 98);
    assert.ok(Math.abs(f.auc.rg[0] - madaRule((x) => ref.se(logit(x)), GRID)) < 1e-12);
    assert.ok(Math.abs(f.auc.rg[1] - madaRule((x) => ref.se(logit(x)), partGrid)) < 1e-12);
    // size of the fault: the partial value is 98/99 of the mean (plus trapezoid error); the full value is low
    assert.ok(Math.abs(f.auc.rg[1] - ref.part * 98 / 99) < 2e-4);
    assert.ok(f.auc.exact.rg[0] - f.auc.rg[0] > 0.0005 && f.auc.exact.rg[1] - f.auc.rg[1] > 0.006,
      `mada's rule is low by ${(f.auc.exact.rg[0] - f.auc.rg[0]).toFixed(4)} (AUC) and ${(f.auc.exact.rg[1] - f.auc.rg[1]).toFixed(4)} (partial)`);
    assert.ok(Number.isFinite(f.auc.exact.naive[0]) && Number.isFinite(f.auc.exact.naive[1]));
  });
}

test('fixed-effect fit: no SROC curve, so no exact area either (null, never 0)', () => {
  assert.equal(B.fit(rowsOf('AuditC'), { method: 'fixed' }).auc, null);
});

test('hsroc page: the AUC row keeps mada\'s number and states the exact area in words; export carries auc_exact', () => {
  const data = 'Smith 2018, 80, 40, 20, 160\nJones 2019, 95, 5, 5, 95\nKhan 2020, 60, 30, 40, 170\nLee 2021, 88, 12, 12, 88\nPark 2022, 70, 50, 30, 150\nGarcia 2022, 92, 8, 8, 192\nAhmed 2023, 55, 45, 45, 155';
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  const summary = text(p.el('summary-wrap').innerHTML), r = p.ctx.__almResults();
  assert.match(summary, /area under curve \(AUC\) 0\.909/);                 // mada 0.5.12: 0.9088861674 (hsroc-display-audit4)
  assert.ok(Math.abs(r.auc - 0.9088861674) < 1e-6);
  assert.ok(Number.isFinite(r.auc_exact) && r.auc_exact > r.auc + 0.001, `auc_exact ${r.auc_exact}`);
  assert.match(summary, new RegExp('exact area under the same curve over FPR 0 to 1 is ' + r.auc_exact.toFixed(3).replace('.', '\\.')));
});

test('dta-sroc page and HTA: the exact areas are in the results JSON, the card tooltip and the HTA result', () => {
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /auc_exact: b\.auc && b\.auc\.exact \? r6\(b\.auc\.exact\.rg\[0\]\)/);
  assert.match(html, /pauc_exact: b\.auc && b\.auc\.exact \? r6\(b\.auc\.exact\.rg\[1\]\)/);
  assert.match(html, /Exact area under the fitted curve over FPR 0 to 1: /);
  globalThis.AlmDTABivariate = B;
  const F = require('../../../../HTA/src/engine/frontierMeta.js');
  const rows = rowsOf('AuditC').map((r, i) => ({ id: 's' + i, test: 'A', ...r }));
  const f = B.fit(rowsOf('AuditC'), { method: 'reml' }), biv = new F.DTAMetaAnalysis().bivariate(rows), hs = new F.DTAMetaAnalysis().hsroc(rows);
  assert.equal(biv.sroc.auc, f.auc.rg[0]); assert.equal(biv.sroc.aucExact, f.auc.exact.rg[0]); assert.equal(biv.sroc.partialAucExact, f.auc.exact.rg[1]);
  assert.equal(hs.srocCurve.auc, f.auc.rg[0]); assert.equal(hs.srocCurve.aucExact, f.auc.exact.rg[0]);
});
