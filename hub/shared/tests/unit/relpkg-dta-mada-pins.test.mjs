// Related-package register (24 Dec 2026), lane dta: mada rows 178-189 and altmeta row 221.
// Pins for the rows where the allmeta DTA pages do NOT show the registered fault on the tested inputs.
// Expected values are derived here from the formulas (or closed forms), never taken from the page.
// mada 0.5.12 source read for each row: R/AUC.R, R/basics.R (binomCI, checkdata), R/madad.R, R/madauni.R.
// Rows 178/180 (AUC rule), 179/185/186 (binomCI special cases) are shared on purpose: see the fix branches
// claude/project-thread-2aebhy-fix-dta-auc-exact and ...-fix-dta-madad-interval-notes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');      // Lehmann model, madad, binomCI
const U = require('../../../../dta-sroc/uni-panel.js');      // madauni
const C = require('../../../../dta-sroc/cutoffs.js');        // multiple cutoffs (diagmeta)
const B = require('../../../../shared/dta-bivariate.js');    // Reitsma (dta-sroc, hsroc, HTA)
const G = require('../../../../shared/dta-glmm.js');         // dta-glmm
const plusCtx = vm.createContext({});
for (const f of ['dta-sroc/plus-bivariate.js', 'dta-sroc/plus.js']) vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), plusCtx);

const Z = 1.959963984540054, near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const refusal = (fn, re) => { let msg = null; try { fn(); } catch (e) { msg = e.message; } assert.ok(msg !== null, 'expected a refusal'); if (re) assert.match(msg, re); };
const S7 = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192], [55, 45, 45, 155]].map((a) => ({ TP: a[0], FP: a[1], FN: a[2], TN: a[3] }));
const low = (s) => ({ tp: s.TP, fp: s.FP, fn: s.FN, tn: s.TN });
// three studies, two with a zero cell (register evidence for rows 182-184 uses zero cells)
const ZC = [{ TP: 0, FN: 10, FP: 3, TN: 20 }, { TP: 8, FN: 2, FP: 0, TN: 25 }, { TP: 12, FN: 3, FP: 4, TN: 30 }];

test('row 181 (AUC.phm limits swapped): Lehmann panel gives lower < AUC < upper, each from the right end of theta', () => {
  for (const hetero of [false, true]) {
    const f = P.phm(S7, { hetero, level: 0.95 });
    assert.ok(near(f.AUC, 1 / (f.theta + 1), 1e-14));                       // area under x^theta over 0..1
    assert.ok(near(f.AUClower, 1 / (f.theta + Z * f.se + 1), 1e-9));        // large theta = small AUC
    assert.ok(near(f.AUCupper, 1 / (Math.max(0, f.theta - Z * f.se) + 1), 1e-9));
    assert.ok(f.AUClower < f.AUC && f.AUC < f.AUCupper && f.pAUClower < f.pAUC && f.pAUC < f.pAUCupper);
    // what R prints, kept for the note only: first element (labelled 2.5%) is the larger one
    assert.ok(f.madaAUCci[0] > f.madaAUCci[1]);
  }
});

test('rows 178/180 on the Lehmann panel: AUC and partial AUC are areas (uneven grid of 3 million midpoints), not a point-count rule', () => {
  const f = P.phm(S7, { hetero: false }), [a, b] = f.fprRange, th = f.theta;
  assert.ok(near(a, 8 / 200) && near(b, 50 / 200), `observed FPR range ${a}..${b}`);
  // independent integral of x^theta on a grid that is geometric (uneven) in x
  const N = 3e6, q = Math.pow(b / a, 1 / N); let s = 0, x0 = a;
  for (let i = 0; i < N; i++) { const x1 = x0 * q; s += Math.pow(Math.sqrt(x0 * x1), th) * (x1 - x0); x0 = x1; }
  assert.ok(near(f.pAUC, s / (b - a), 1e-9), `partial AUC ${f.pAUC} vs mean of the curve ${s / (b - a)}`);
});

test('row 182 (madauni MH with zero cells): pooled DOR, LR+ and LR- use the corrected counts in weights and ratios alike', () => {
  const c = ZC.map((s) => ({ a: s.TP + 0.5, b: s.FN + 0.5, c: s.FP + 0.5, d: s.TN + 0.5 }));   // "all": 0.5 to every cell
  const N = c.map((t) => t.a + t.b + t.c + t.d);
  const sum = (f) => c.reduce((acc, t, i) => acc + f(t, N[i]), 0);
  const dor = sum((t, n) => t.a * t.d / n) / sum((t, n) => t.b * t.c / n);                     // Mantel-Haenszel 1959
  const plr = sum((t, n) => t.a * (t.c + t.d) / n) / sum((t, n) => t.c * (t.a + t.b) / n);     // MH risk ratio
  const nlr = sum((t, n) => t.b * (t.c + t.d) / n) / sum((t, n) => t.d * (t.a + t.b) / n);
  const r = { DOR: U.pool(ZC, { type: 'DOR', method: 'MH' }), posLR: U.pool(ZC, { type: 'posLR', method: 'MH' }), negLR: U.pool(ZC, { type: 'negLR', method: 'MH' }) };
  assert.ok(near(r.DOR.ratio, dor, 1e-12), `DOR ${r.DOR.ratio} vs ${dor}`);
  assert.ok(near(r.posLR.ratio, plr, 1e-12)); assert.ok(near(r.negLR.ratio, nlr, 1e-12));
  // mada's mixture, written from madauni.R: weights FP*FN/total from the raw counts, ratios from the corrected ones
  const w = ZC.map((s) => s.FP * s.FN / (s.TP + s.FN + s.FP + s.TN)), th = c.map((t) => t.a * t.d / (t.b * t.c));
  const mixed = w.reduce((acc, wi, i) => acc + wi * th[i], 0) / w.reduce((x, y) => x + y, 0);
  assert.ok(near(Math.exp(r.DOR.mada.coef), mixed, 1e-12), 'result.mada quotes what R prints');
  assert.ok(Math.abs(mixed - dor) / dor > 0.1, `the two differ: mada ${mixed.toFixed(3)}, Mantel-Haenszel ${dor.toFixed(3)}`);
});

test('row 183 (Q on raw ratios with MH weights): Q is on log ratios with inverse-variance weights', () => {
  for (const type of ['DOR', 'posLR', 'negLR']) {
    const r = U.pool(S7, { type, method: 'MH' });
    const y = S7.map((s) => { const se = s.TP / (s.TP + s.FN), fpr = s.FP / (s.FP + s.TN); return Math.log(type === 'DOR' ? se / fpr / ((1 - se) / (1 - fpr)) : type === 'posLR' ? se / fpr : (1 - se) / (1 - fpr)); });
    const v = S7.map((s) => (type === 'DOR' ? 1 / s.TP + 1 / s.FN + 1 / s.FP + 1 / s.TN : type === 'posLR' ? 1 / s.TP + 1 / s.FP - 1 / (s.TP + s.FN) - 1 / (s.FP + s.TN) : 1 / s.TN + 1 / s.FN - 1 / (s.TP + s.FN) - 1 / (s.FP + s.TN)));
    const Q = y.reduce((acc, yi, i) => acc + (yi - r.estimate) * (yi - r.estimate) / v[i], 0);
    assert.ok(near(r.Q, Q, 1e-10), `${type}: Q ${r.Q} vs ${Q}`);
    assert.equal(r.Qdf, 6);
    assert.ok(r.mada.Q !== r.Q, 'R\'s Q is quoted separately');
  }
  // DSL: Cochran's Q with fixed-effect weights and I2 = (Q - df)/Q
  const d = U.pool(S7, { type: 'DOR', method: 'DSL' });
  const y = S7.map((s) => Math.log(s.TP * s.TN / (s.FP * s.FN))), w = S7.map((s) => 1 / (1 / s.TP + 1 / s.FN + 1 / s.FP + 1 / s.TN));
  const mu = y.reduce((a, yi, i) => a + w[i] * yi, 0) / w.reduce((a, b) => a + b, 0), Q = y.reduce((a, yi, i) => a + w[i] * (yi - mu) * (yi - mu), 0);
  assert.ok(near(d.Q, Q, 1e-10)); assert.ok(near(d.I2, 100 * (Q - 6) / Q, 1e-10));
});

test('row 184 (misspelt correction.control switches the correction off): every DTA engine refuses the misspelt option', () => {
  refusal(() => P.madad(ZC, { control: 'sinlge' }), /Unknown continuity-correction rule/);
  refusal(() => P.phm(S7, { control: 'sinlge', hetero: false }), /Unknown continuity-correction rule/);
  refusal(() => U.pool(ZC, { control: 'sinlge' }), /Unknown continuity-correction rule/);
  refusal(() => B.fit(S7.map(low), { correctionControl: 'sinlge' }), /correctionControl must be/);
  refusal(() => plusCtx.AlmDTAPlus.fit(S7.map((s, i) => ({ ...s, x: i })), 'reml', 'sinlge'), /Invalid method or correction/);
  refusal(() => B.fit(S7.map(low), { method: 'remll' }), /unknown method/);
  refusal(() => P.madad(ZC, { method: 'wilsonn' }), /Unknown interval method/);
  // and the right spelling does correct: 0 TP of 10 becomes 0.5 of 11
  assert.ok(near(P.madad(ZC, { control: 'single' }).rows[0].sens, 0.5 / 11, 1e-14));
  assert.ok(near(P.madad(ZC, { control: 'single' }).rows[2].sens, 12 / 15, 1e-14));
});

test('row 189 (print(madad) stops with 3 studies): three studies give the table and the correlation, no interval for it', () => {
  const d = P.madad(S7.slice(0, 3), {});
  assert.equal(d.rows.length, 3);
  const se = [0.8, 0.95, 0.6], fp = [0.2, 0.05, 0.15], m = (a) => a.reduce((x, y) => x + y, 0) / 3;
  const cov = (a, b) => a.reduce((acc, x, i) => acc + (x - m(a)) * (b[i] - m(b)), 0);
  assert.ok(near(d.cor, cov(se, fp) / Math.sqrt(cov(se, se) * cov(fp, fp)), 1e-12));
  assert.equal(d.corCI, null);                                              // Fisher z needs k > 3
  assert.ok(P.madad(S7.slice(0, 4), {}).corCI.every(Number.isFinite));
  assert.equal(P.madad(S7.slice(0, 2), {}).rows.length, 2);
});

test('row 221 (altmeta: AUC = 0 when integration fails): no AUC of 0 where there is none', () => {
  assert.equal(B.fit(S7.map(low), { method: 'fixed' }).auc, null);          // no curve without random effects
  const same = Array.from({ length: 5 }, () => ({ TP: 80, FP: 40, FN: 20, TN: 160 }));
  assert.ok(Number.isNaN(P.phm(same, { hetero: false }).pAUC));              // observed FPR range has width 0
  // the multiple-cutoffs panel integrates P(diseased value > non-diseased value); closed forms:
  const eq = { alpha0: 0, beta0: 1, alpha1: 0, beta1: 1 }, shift = { alpha0: 0, beta0: 1, alpha1: -1, beta1: 1 };   // means 0 and 1, sd 1
  assert.ok(near(C.aucExact(eq, 'normal'), 0.5, 1e-12) && near(C.aucExact(eq, 'logistic'), 0.5, 1e-9));
  assert.ok(near(C.aucExact(shift, 'normal'), 0.7602499389065233, 1e-9));    // pnorm(1/sqrt(2))
  const e = Math.E; assert.ok(near(C.aucExact(shift, 'logistic'), e * (e - 2) / ((e - 1) * (e - 1)), 1e-8));   // e^d (e^d - 1 - d)/(e^d - 1)^2, d = 1
  const far = { alpha0: 0, beta0: 1, alpha1: -60, beta1: 1 };
  assert.ok(near(C.aucExact(far, 'logistic'), 1, 1e-9) && near(C.aucExact(far, 'normal'), 1, 1e-12), 'a perfect test scores 1, not 0.990 and not 0');
});

test('neighbours, 0/n and n/n: Wilson and Clopper-Pearson limits (phm panel, hsroc page, dta-glmm)', () => {
  const wU = Z * Z / (10 + Z * Z), cpU = 1 - Math.pow(0.025, 1 / 10);       // 0.277533, 0.308497
  const w0 = P.binomCI(0, 10, 0.95, 'wilson'), w10 = P.binomCI(10, 10, 0.95, 'wilson');
  assert.ok(w0[0] === 0 && near(w0[1], wU, 1e-12) && near(w10[0], 1 - wU, 1e-12) && w10[1] === 1);
  const c0 = P.binomCI(0, 10, 0.95, 'clopper-pearson'), c10 = P.binomCI(10, 10, 0.95, 'clopper-pearson');
  assert.ok(c0[0] === 0 && near(c0[1], cpU, 1e-10) && near(c10[0], 1 - cpU, 1e-10) && c10[1] === 1);
  const j0 = P.binomCI(0, 10, 0.95, 'jeffreys'); assert.ok(j0[0] === 0 && j0[1] > 0.2 && j0[1] < cpU);
  // hsroc page: per-study Clopper-Pearson limits use the observed counts, also when a cell is zero
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data: 'Z, 0, 3, 10, 20\nY, 10, 3, 0, 20\nA, 80, 40, 20, 160\nB, 95, 5, 5, 95\nC, 60, 30, 40, 170\nD, 88, 12, 12, 88', title: 't' });
  const rows = p.ctx.__almResults().rows;
  assert.ok(rows[0].Se_lo === 0 && near(rows[0].Se_hi, cpU, 1e-10) && near(rows[1].Se_lo, 1 - cpU, 1e-10) && rows[1].Se_hi === 1);
  // dta-glmm: Wilson
  const g = G.fit([{ tp: 0, fn: 10, fp: 3, tn: 20 }, { tp: 10, fn: 0, fp: 4, tn: 30 }, { tp: 12, fn: 3, fp: 4, tn: 30 }, { tp: 20, fn: 6, fp: 5, tn: 41 }, { tp: 30, fn: 6, fp: 5, tn: 41 }], {});
  assert.ok(Math.abs(g.studies[0].sens.lower) < 1e-15 && near(g.studies[0].sens.upper, wU, 1e-12) && near(g.studies[1].sens.lower, 1 - wU, 1e-12) && g.studies[1].sens.upper === 1);
});

test('neighbours, level 95 instead of 0.95 and too few studies: refused, not guessed', () => {
  refusal(() => P.madad(S7, { level: 95 })); refusal(() => U.pool(S7, { level: 95 })); refusal(() => P.phm(S7, { level: 95, hetero: false }));
  refusal(() => U.pool(S7.slice(0, 1), {}), /at least 2 studies/);
  refusal(() => P.phm(S7.slice(0, 2), { hetero: true }), /at least 3 studies/);
  refusal(() => B.fit(S7.slice(0, 3).map(low)), /k >= 4/);
  refusal(() => B.fit(S7.map((s, i) => (i ? low(s) : { ...low(s), tp: -1 }))), /non-negative/);
});

test('neighbours, zero cells without correction: refused by the bivariate engine and the Lehmann model for each of the four cells', () => {
  for (const cell of ['TP', 'FP', 'FN', 'TN']) {
    const d = S7.map((s, i) => (i === 1 ? { ...s, [cell]: 0 } : s));
    refusal(() => B.fit(d.map(low), { correctionControl: 'none' }), /zero cell/);
    refusal(() => P.phm(d, { control: 'none', hetero: false }));
    refusal(() => U.pool(d, { control: 'none', type: 'DOR' }), /not finite/);
    // with the default rule 0.5 goes to every cell of every study
    const f = B.fit(d.map(low)), m = P.madad(d, {});
    assert.ok(f.sens > 0 && f.sens < 1 && m.correctedStudies === 7 && near(m.rows[0].sens, 80.5 / 101, 1e-14));
  }
});
