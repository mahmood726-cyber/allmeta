// DTA package register (24 Dec 2026), lane B: bamdit 3.6.0 rows B1-B21.
// No Ahmadmeta page ports bamdit (a Bayesian bivariate model fitted by JAGS). These pins cover the ANALOGUES on the
// pages that do the same job by maximum likelihood: the summary ROC curves, their AUC, and the confidence and
// prediction regions of shared/dta-bivariate.js (dta-sroc, hsroc, HTA), dta-sroc/plus.js and shared/dta-glmm.js.
// Expected values are formulas written here; nothing is taken from the page's own output as truth.
//   B1  a summary ROC curve that misses the summary point (wrong intercept)
//   B2  two different curve definitions under one AUC label
//   B3  a region fitted to the observed study points instead of the model
//   B4/B8/B20  what a prediction region is made of
//   B9  the range the AUC is taken over, against what the label says
//   B19 the AUC table and the drawn curve coming from different sets of values
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const G = require('../../../../shared/dta-glmm.js');
const plusCtx = vm.createContext({});
for (const f of ['dta-sroc/plus-bivariate.js', 'dta-sroc/plus.js']) vm.runInContext(readFileSync(new URL(f, root), 'utf8'), plusCtx);
const exCtx = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('dta-sroc/example-datasets.js', root), 'utf8'), exCtx);
const EX = exCtx.window.DTA_EXAMPLES;
const sets = Object.keys(EX).map((id) => ({ id, rows: EX[id].data.split('\n').map((l) => { const c = l.split(',').map((s) => s.trim()); return { tp: +c[1], fp: +c[2], fn: +c[3], tn: +c[4] }; }) }));
const logit = (p) => Math.log(p / (1 - p)), expit = (x) => 1 / (1 + Math.exp(-x));
const CHI2_95_2 = -2 * Math.log(0.05);   // the 0.95 quantile of chi-square with 2 df is exactly -2 ln(0.05)
const quad = (C, d) => { const det = C[0][0] * C[1][1] - C[0][1] * C[1][0]; return (C[1][1] * d[0] * d[0] - 2 * C[0][1] * d[0] * d[1] + C[0][0] * d[1] * d[1]) / det; };

test('the six mada example data sets are loaded', () => {
  assert.deepEqual(sets.map((s) => s.id).sort(), ['AuditC', 'Dementia', 'IAQ', 'SAQ', 'skin_tests', 'smoking']);
  for (const s of sets) assert.ok(s.rows.length >= 6 && s.rows.every((r) => [r.tp, r.fp, r.fn, r.tn].every(Number.isFinite)), s.id);
});

test('B1: every summary ROC curve of the bivariate engine passes through the summary point (6 data sets, 3 estimators, both curve types)', () => {
  let n = 0;
  for (const s of sets) for (const method of ['reml', 'ml', 'mm']) {
    const f = B.fit(s.rows, { method });
    if (f.srocSlope == null) continue;
    for (const type of ['ruttergatsonis', 'naive']) {
      const at = B.srocAt(f, f.fpr, type);
      assert.ok(Math.abs(logit(at) - logit(f.sens)) < 1e-9, `${s.id} ${method} ${type}: curve ${at} at FPR ${f.fpr}, pooled sensitivity ${f.sens}`);
      n++;
    }
    // the curve the pages draw (srocCurve) is the Rutter-Gatsonis line: logit Se = mu_Se + sqrt(Psi11/Psi22) (logit FPR - mu_FPR)
    const slope = Math.sqrt(f.Psi[0][0] / f.Psi[1][1]);
    for (const pt of B.srocCurve(f, 40)) assert.ok(Math.abs(pt.tpr - expit(f.muLogitSe + slope * (logit(pt.fpr) - f.muLogitFPR))) < 1e-12, s.id + ' drawn curve');
    // the "naive" curve is the regression of logit Se on logit FPR: slope Psi12/Psi22
    const th = f.Psi[0][1] / f.Psi[1][1];
    for (const x of [0.05, 0.3, 0.8]) assert.ok(Math.abs(logit(B.srocAt(f, x, 'naive')) - (f.muLogitSe + th * (logit(x) - f.muLogitFPR))) < 1e-9);
  }
  assert.ok(n >= 30, 'curves checked: ' + n);
});

test('B1: the copy of the engine used by the meta-regression panel and the dta-glmm curve also pass through their summary points', () => {
  const P = plusCtx.AlmDTAPlusBivariate; assert.ok(P && P.fit && P.srocAt);
  for (const s of sets) {
    if (P && P.fit) { const f = P.fit(s.rows, { method: 'reml' }); if (f.srocSlope != null) for (const type of ['ruttergatsonis', 'naive']) assert.ok(Math.abs(logit(P.srocAt(f, f.fpr, type)) - logit(f.sens)) < 1e-9, s.id + ' plus ' + type); }
    const g = G.fit(s.rows.map((r) => ({ tp: r.tp, fp: r.fp, fn: r.fn, tn: r.tn })), {});
    if (!g.sroc) continue;
    // the curve is given as points over the observed range; it is a straight line on the logit scale, so two points fix it
    const a = g.sroc.points[0], b = g.sroc.points[g.sroc.points.length - 1];
    const sl = (logit(b.sens) - logit(a.sens)) / (logit(b.fpr) - logit(a.fpr));
    const atSummary = logit(a.sens) + sl * (logit(1 - g.spec.estimate) - logit(a.fpr));
    assert.ok(Math.abs(atSummary - logit(g.sens.estimate)) < 1e-8, `${s.id} dta-glmm: line gives ${expit(atSummary)}, pooled sensitivity ${g.sens.estimate}`);
    assert.ok(Math.abs(sl - g.between.sdSens / g.between.sdSpec) < 1e-8, s.id + ' dta-glmm slope');
  }
});

test('B1: the Moses-Littenberg line (a different model, labelled as such) passes through the mean of the study points it is fitted to', () => {
  for (const s of sets) {
    const m = B.mosesLittenberg(s.rows, {});
    // D = logit Se - logit FPR regressed on S = logit Se + logit FPR by least squares: the line contains (mean S, mean D)
    const c = s.rows.some((r) => r.tp === 0 || r.fp === 0 || r.fn === 0 || r.tn === 0) ? 0.5 : 0;
    const y = s.rows.map((r) => [logit((r.tp + c) / (r.tp + r.fn + 2 * c)), logit((r.fp + c) / (r.fp + r.tn + 2 * c))]);
    const mS = y.reduce((t, v) => t + v[0] + v[1], 0) / y.length, mD = y.reduce((t, v) => t + v[0] - v[1], 0) / y.length;
    assert.ok(Math.abs(m.A1 + m.B1 * mS - mD) < 1e-9, `${s.id}: ${m.A1} + ${m.B1} * ${mS} against ${mD}`);
  }
});

test('B2, B9, B19: one AUC is shown per page, it belongs to the curve that is drawn, and its range is the one the label states', () => {
  for (const s of sets) {
    const f = B.fit(s.rows, { method: 'reml' });
    // the rule (mada's, kept on purpose: see PR #1635): 99 values of the drawn curve at FPR 0.01 ... 0.99, ends halved, divided by 99
    let sum = 0; for (let i = 1; i <= 99; i++) sum += (i === 1 || i === 99 ? 0.5 : 1) * B.srocAt(f, i / 100, 'ruttergatsonis');
    assert.ok(Math.abs(f.auc.rg[0] - sum / 99) < 1e-12, s.id);
    // no draws are filtered out: the AUC is a function of the same five fitted numbers as the curve
    const lo = Math.max(0.01, Math.min(...f.rawFpr)), hi = Math.min(0.99, Math.max(...f.rawFpr)); let part = 0;
    for (let i = 0; i < 99; i++) part += (i === 0 || i === 98 ? 0.5 : 1) * B.srocAt(f, lo + (hi - lo) * i / 98, 'ruttergatsonis');
    assert.ok(Math.abs(f.auc.rg[1] - part / 99) < 1e-12, s.id + ' partial');
    // the other curve definition has another AUC; it is kept under its own name
    assert.ok(Math.abs(f.auc.naive[0] - f.auc.rg[0]) > 1e-6, s.id + ': naive and Rutter-Gatsonis AUC are different numbers');
  }
  // the pages print the Rutter-Gatsonis value only, and hsroc states the range
  const hs = readFileSync(new URL('hsroc/index.html', root), 'utf8'), ds = readFileSync(new URL('dta-sroc/index.html', root), 'utf8');
  for (const [name, src] of [['hsroc', hs], ['dta-sroc', ds]]) assert.ok(!/auc\.naive/.test(src), name + ' does not print the naive-curve AUC');
  assert.match(hs, /Rutter-Gatsonis SROC, FPR 0\.01–0\.99/);
  assert.match(ds, /b\.auc\.rg\[0\]/);
});

test('B4, B8, B20: the 95% prediction region is the bivariate normal region on the logit scale with between-study covariance plus the covariance of the mean', () => {
  for (const s of sets) {
    const f = B.fit(s.rows, { method: 'reml' });
    const mu = [f.muLogitSe, f.muLogitFPR];
    const both = f.Psi.map((r, i) => r.map((v, j) => v + f.covMu[i][j]));
    for (const [kind, C] of [['prediction', both], ['confidence', f.covMu]]) {
      const pts = B.regionEllipse(f, kind, 60);
      for (const p of pts) { const q = quad(C, [logit(p.tpr) - mu[0], logit(p.fpr) - mu[1]]); assert.ok(Math.abs(q - CHI2_95_2) < 1e-8, `${s.id} ${kind}: ${q}`); }
    }
    // leaving out the uncertainty of the mean, or the between-study part, gives a different (smaller) region
    const p0 = B.regionEllipse(f, 'prediction', 60)[7];
    assert.ok(quad(f.Psi, [logit(p0.tpr) - mu[0], logit(p0.fpr) - mu[1]]) > CHI2_95_2 + 1e-6, s.id);
  }
});

test('B4, B20: dta-glmm and the meta-regression panel build their prediction regions the same way', () => {
  for (const s of sets.slice(0, 3)) {
    const g = G.fit(s.rows, {});
    if (!g.predictionRegion) continue;
    const mu = [g.logitSens.estimate, g.logitSpec.estimate], cov = g.covariance, bt = g.between;
    const C = [[cov[0][0] + bt.varSens, cov[0][1] + bt.cov], [cov[0][1] + bt.cov, cov[1][1] + bt.varSpec]];
    for (const p of g.predictionRegion) assert.ok(Math.abs(quad(C, [logit(p.sens) - mu[0], logit(1 - p.fpr) - mu[1]]) - CHI2_95_2) < 1e-6, s.id + ' glmm prediction');
    for (const p of g.confidenceRegion) assert.ok(Math.abs(quad(cov, [logit(p.sens) - mu[0], logit(1 - p.fpr) - mu[1]]) - CHI2_95_2) < 1e-6, s.id + ' glmm confidence');
  }
  // meta-regression panel: region at a covariate value x0, covariance L V L' (+ Psi)
  const rows = sets.find((s) => s.id === 'smoking').rows.map((r, i) => ({ TP: r.tp, FP: r.fp, FN: r.fn, TN: r.tn, x: i % 2 }));
  const f = plusCtx.AlmDTAPlus.fit(rows, 'reml', 'all'), q = plusCtx.AlmDTAPlus.predict(f, 1, 0.2);
  const L = [[1, 1, 0, 0], [0, 0, 1, 1]], V = L.map((a) => L.map((b) => a.reduce((t, v, i) => t + v * b.reduce((u, w, j) => u + w * f.vcov[i][j], 0), 0)));
  const mu = L.map((l) => l.reduce((t, v, i) => t + v * f.coef[i], 0));
  for (const [kind, C] of [['confidence', V], ['prediction', V.map((r, i) => r.map((v, j) => v + f.Psi[i][j]))]])
    for (const p of q.regions[kind]) assert.ok(Math.abs(quad(C, [logit(p[0]) - mu[0], logit(p[1]) - mu[1]]) - CHI2_95_2) < 1e-7, 'plus ' + kind);
});

test('B3: the regions come from the fitted model, not from the cloud of observed points', () => {
  // the same proportions in every study, with all counts multiplied by 10: the observed points do not move,
  // the confidence region must shrink, and it is centred at the pooled point, not at the mean of the points
  const rows = sets.find((s) => s.id === 'Dementia').rows.filter((r) => r.tp && r.fp && r.fn && r.tn);
  const big = rows.map((r) => ({ tp: 10 * r.tp, fp: 10 * r.fp, fn: 10 * r.fn, tn: 10 * r.tn }));
  const f1 = B.fit(rows, { method: 'reml' }), f2 = B.fit(big, { method: 'reml' });
  const area = (pts) => { let a = 0; for (let i = 0; i < pts.length - 1; i++) a += logit(pts[i].fpr) * logit(pts[i + 1].tpr) - logit(pts[i + 1].fpr) * logit(pts[i].tpr); return Math.abs(a) / 2; };
  const a1 = area(B.regionEllipse(f1, 'confidence', 200)), a2 = area(B.regionEllipse(f2, 'confidence', 200));
  // area of the ellipse on the logit scale: pi * chi2 * sqrt(det covMu)
  for (const [f, a] of [[f1, a1], [f2, a2]]) { const det = f.covMu[0][0] * f.covMu[1][1] - f.covMu[0][1] ** 2; assert.ok(Math.abs(a / (Math.PI * CHI2_95_2 * Math.sqrt(det)) - 1) < 2e-3); }
  assert.ok(Math.abs(a1 - a2) > 1e-4 * a1, `confidence region did not change: ${a1} and ${a2}`);
  const pts = B.regionEllipse(f1, 'confidence', 200).slice(0, 200);
  const cx = pts.reduce((t, p) => t + logit(p.tpr), 0) / 200, cy = pts.reduce((t, p) => t + logit(p.fpr), 0) / 200;
  assert.ok(Math.abs(cx - f1.muLogitSe) < 1e-9 && Math.abs(cy - f1.muLogitFPR) < 1e-9);
  const y = rows.map((r) => [logit(r.tp / (r.tp + r.fn)), logit(r.fp / (r.fp + r.tn))]);
  const mx = y.reduce((t, v) => t + v[0], 0) / y.length;
  assert.ok(Math.abs(mx - f1.muLogitSe) > 1e-3, 'the pooled point is not the plain mean of the points in this example');
  // a zero cell does not make a region NaN (register B3, second half)
  const z = B.fit(sets.find((s) => s.id === 'AuditC').rows, { method: 'reml' });
  for (const kind of ['confidence', 'prediction']) for (const p of B.regionEllipse(z, kind, 40)) assert.ok(Number.isFinite(p.fpr) && Number.isFinite(p.tpr));
});
