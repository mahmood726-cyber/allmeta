// DTA package audit register (24 Dec 2026), lane A: mada 0.5.12 rows M1-M30.
// Pins for the rows where the Ahmadmeta DTA pages do NOT show the registered fault on the tested inputs.
// Expected values are written here from the formulas (closed forms, table quantiles), never taken from the page.
// mada source read for each row: R/madauni.R, R/reitsma.R, R/phm.R, R/madad.R, R/forest.R, R/basics.R.
// Rows already pinned by the earlier lane (relpkg-dta-mada-pins.test.mjs, branch claude/project-thread-2aebhy-pins-dta):
//   M1-M3 (madauni MH), M12 (AUC.phm limits), M22 (3 studies), M26b (misspelt correction.control).
// Shared rows have their own fix branches: M19 (fixed-effect AIC), M27/M28 (sparse data note), M30 (tau^2 interval),
//   M8 (AUC rule, PR #1635), M14 (modified Jeffreys, PR #1638).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadDtaSroc, examples } from './helpers/dta-sroc-app.mjs';

const require = createRequire(import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');      // Lehmann model, madad, binomCI, forest values
const U = require('../../../../dta-sroc/uni-panel.js');      // madauni
const B = require('../../../../shared/dta-bivariate.js');    // Reitsma (dta-sroc, hsroc, HTA)
const plusCtx = vm.createContext({});
for (const f of ['dta-sroc/plus-bivariate.js', 'dta-sroc/plus.js']) vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), plusCtx);

const EX = examples(), AUDITC = EX.AuditC.rows;
const Z = 1.959963984540054, near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const S7 = [[80, 40, 20, 160], [95, 5, 5, 95], [60, 30, 40, 170], [88, 12, 12, 88], [70, 50, 30, 150], [92, 8, 8, 192], [55, 45, 45, 155]].map((a, i) => ({ label: 'S' + (i + 1), TP: a[0], FP: a[1], FN: a[2], TN: a[3] }));
const S7TEXT = S7.map((s) => [s.label, s.TP, s.FP, s.FN, s.TN].join(', ')).join('\n');
const low = (s) => ({ tp: s.TP, fp: s.FP, fn: s.FN, tn: s.TN });
const sum = (a) => a.reduce((x, y) => x + y, 0);
// upper tail of chi-square with an EVEN number of degrees of freedom: exp(-x/2) * sum_{j < df/2} (x/2)^j / j!
const chisqUpperEven = (x, df) => { let t = 1, s = 1; for (let j = 1; j < df / 2; j++) { t *= (x / 2) / j; s += t; } return Math.exp(-x / 2) * s; };
// AuditC has zero cells (studies 7 and 8), so mada's default rule adds 0.5 to every cell of every study
const AC = AUDITC.map((s) => ({ TP: s.TP + 0.5, FP: s.FP + 0.5, FN: s.FN + 0.5, TN: s.TN + 0.5 }));

test('M4 (madauni DSL: Q and I2 recomputed with random-effects weights): the panel gives Cochran Q with inverse-variance weights', () => {
  const y = AC.map((c) => Math.log(c.TP * c.TN / (c.FP * c.FN))), v = AC.map((c) => 1 / c.TP + 1 / c.TN + 1 / c.FP + 1 / c.FN), w = v.map((x) => 1 / x), k = 14;
  const mu = sum(w.map((wi, i) => wi * y[i])) / sum(w), Q = sum(w.map((wi, i) => wi * (y[i] - mu) ** 2)), I2 = 100 * (Q - (k - 1)) / Q;
  const tau2 = (Q - (k - 1)) / (sum(w) - sum(w.map((x) => x * x)) / sum(w));
  const r = U.pool(AUDITC, { type: 'DOR', method: 'DSL' });
  assert.ok(near(r.Q, Q, 1e-10) && near(r.I2, I2, 1e-10) && near(r.tau2, tau2, 1e-10) && r.Qdf === 13, `Q ${r.Q}, I2 ${r.I2}`);
  assert.equal(Q.toFixed(1), '52.3'); assert.equal(I2.toFixed(0), '75');            // the register's "correct values"
  // what mada prints (random-effects weights): kept apart in result.mada for the note on the page
  const wr = v.map((x) => 1 / (x + tau2)), mr = sum(wr.map((wi, i) => wi * y[i])) / sum(wr), Qm = sum(wr.map((wi, i) => wi * (y[i] - mr) ** 2));
  assert.equal(Qm.toFixed(1), '19.7'); assert.equal((100 * (Qm - 13) / Qm).toFixed(0), '34');
  assert.ok(near(r.mada.Q, Qm, 1e-10) && Math.abs(r.Q - r.mada.Q) > 30);
  assert.ok(near(r.estimate, mr, 1e-12), 'the pooled estimate itself is the DerSimonian-Laird one');
});

test('M5 (madauni: tau2 interval adds tau2 twice, mean not re-estimated): the panel gives the Q-profile interval', () => {
  const y = AC.map((c) => Math.log(c.TP * c.TN / (c.FP * c.FN))), v = AC.map((c) => 1 / c.TP + 1 / c.TN + 1 / c.FP + 1 / c.FN);
  // generalised Q at tau2 = t with the mean re-estimated at t (Viechtbauer 2007)
  const Qgen = (t) => { const w = v.map((x) => 1 / (x + t)), mu = sum(w.map((wi, i) => wi * y[i])) / sum(w); return sum(w.map((wi, i) => wi * (y[i] - mu) ** 2)); };
  const r = U.pool(AUDITC, { type: 'DOR', method: 'DSL' });
  // chi-square quantiles for 13 df from tables: 0.975 -> 24.7356, 0.025 -> 5.00875
  assert.ok(Math.abs(Qgen(r.tau2_lower) - 24.7356) < 2e-3, `Q at the lower limit ${Qgen(r.tau2_lower)}`);
  assert.ok(Math.abs(Qgen(r.tau2_upper) - 5.00875) < 2e-3, `Q at the upper limit ${Qgen(r.tau2_upper)}`);
  assert.equal(r.tau2_lower.toFixed(2), '0.17');                                      // register: metafor gives 0.17, mada 0
  assert.equal(r.mada.tau_sq_lower, 0);                                               // R's value, quoted in the note only
});

test('M6, M7 (Zhou-Dendukuri I2 from squared standard errors; first two coefficient rows in meta-regression): no DTA page prints that I2', () => {
  for (const f of ['dta-sroc/index.html', 'hsroc/index.html', 'dta-sroc/plus-ui.js', 'dta-sroc/plus.js', 'shared/dta-bivariate.js'])
    assert.doesNotMatch(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), /Zhou|Dendukuri|i2_z/i, f);
  const app = loadDtaSroc({ data: EX.AuditC.text });
  assert.doesNotMatch(app.stats() + ' ' + app.notes(), /I²|I2|I\^2/);
  const reg = loadDtaSroc({ data: EX.smoking.text, cov: 'last' });
  assert.ok(reg.metareg() && reg.metareg().coefTable.length === 4);
  assert.doesNotMatch(reg.stats() + ' ' + reg.notes(), /I²|I2|I\^2/);
  // HTA engine: its I2 per outcome is built from the BETWEEN-STUDY variance (not from squared standard errors of the means)
  globalThis.AlmDTABivariate = B;
  const F = require('../../../../HTA/src/engine/frontierMeta.js');
  const r = new F.DTAMetaAnalysis().bivariate(AUDITC.map((s, i) => ({ id: 's' + i, test: 'A', ...low(s) })));
  const fit = B.fit(AUDITC.map(low), { method: 'reml' });
  const wSe = sum(AC.map((c) => 1 / c.TP + 1 / c.FN)) / 14, wSp = sum(AC.map((c) => 1 / c.TN + 1 / c.FP)) / 14;
  assert.ok(near(r.heterogeneity.I2_Se, 100 * fit.Psi[0][0] / (fit.Psi[0][0] + wSe), 1e-9));
  assert.ok(near(r.heterogeneity.I2_Sp, 100 * fit.Psi[1][1] / (fit.Psi[1][1] + wSp), 1e-9));
  assert.equal(r.heterogeneity.I2_Se.toFixed(0), '75'); assert.ok(fit.Psi[0][0] > 1.3 && fit.vcov[0][0] < 0.12, 'between-study variance 1.38, squared standard error 0.11: the two are not interchangeable');
});

test('M9 (confint with a parameter subset returns the lower limits of other rows): each coefficient row carries its own limits', () => {
  const app = loadDtaSroc({ data: EX.smoking.text, cov: 'last' }), m = app.metareg();
  for (const f of [m, plusCtx.AlmDTAPlus.fit(S7.map((s, i) => ({ TP: s.TP, FN: s.FN, FP: s.FP, TN: s.TN, x: i })), 'reml', 'all')]) {
    assert.equal(f.coefTable.length, 4);
    f.coefTable.forEach((c, i) => {
      const se = Math.sqrt(f.vcov[i][i]);
      assert.ok(near(c.estimate, f.coef[i], 1e-12) && near(c.se, se, 1e-12));
      assert.ok(near(c.ci[0], f.coef[i] - Z * se, 1e-12) && near(c.ci[1], f.coef[i] + Z * se, 1e-12) && c.ci[0] < c.estimate && c.estimate < c.ci[1], `row ${i}`);
    });
    // the four rows are four different parameters: sensitivity intercept and slope, then false-positive-rate intercept and slope
    assert.deepEqual(Array.from(f.coefTable, (c) => c.outcome), ['logit sensitivity', 'logit sensitivity', 'logit FPR', 'logit FPR']);
  }
  // the table on the page prints each row's own interval
  const row = m.coefTable[2], txt = app.stats();
  assert.ok(txt.includes(`${row.estimate.toFixed(3)} ${row.se.toFixed(3)} ${row.ci[0].toFixed(3)} to ${row.ci[1].toFixed(3)}`), txt.slice(-400));
});

test('M10 (forest subset keeps the estimates of the subset but the intervals of the first rows): per-study intervals follow the study', () => {
  const wilson = (x, n) => { const c = (x + Z * Z / 2) / (n + Z * Z), h = Z * Math.sqrt(n) / (n + Z * Z) * Math.sqrt(x / n * (1 - x / n) + Z * Z / (4 * n)); return [c - h, c + h]; };
  const sub = [S7[2], S7[4]], d = P.madad(sub, {}), all = P.madad(S7, {}), rev = P.madad(S7.slice().reverse(), {});
  sub.forEach((s, i) => {
    const w = wilson(s.TP, s.TP + s.FN), ws = wilson(s.TN, s.TN + s.FP);
    assert.equal(d.rows[i].label, s.label);
    assert.ok(near(d.rows[i].sens, s.TP / (s.TP + s.FN), 1e-14) && near(d.rows[i].sensCI[0], w[0], 1e-12) && near(d.rows[i].sensCI[1], w[1], 1e-12));
    assert.ok(near(d.rows[i].specCI[0], ws[0], 1e-12) && near(d.rows[i].specCI[1], ws[1], 1e-12));
    assert.ok(d.rows[i].sensCI[0] < d.rows[i].sens && d.rows[i].sens < d.rows[i].sensCI[1], 'the estimate lies inside its own interval');
  });
  // the same study has the same row whatever its position and whatever else is in the table
  assert.deepEqual(d.rows[0].sensCI, all.rows[2].sensCI); assert.deepEqual(all.rows[2].DORCI, rev.rows[4].DORCI); assert.equal(rev.rows[4].label, 'S3');
});

test('M11 (phm goodness of fit prints df = 2 beside a p-value on k - 2 df): df shown is the df used', () => {
  const het = P.phm(AUDITC, { hetero: true });                                        // k = 14, two parameters
  assert.equal(het.chisqDf, 12); assert.ok(near(het.chisqP, chisqUpperEven(het.chisq, 12), 1e-10));
  assert.equal(het.chisqP.toFixed(2), '0.32');                                        // register: p = 0.32 belongs to 12 df
  assert.ok(chisqUpperEven(het.chisq, 2) < 0.002, 'with the df = 2 that R prints, p would be 0.001');
  const hom = P.phm(S7, { hetero: false });                                           // k = 7, one parameter
  assert.equal(hom.chisqDf, 6); assert.ok(near(hom.chisqP, chisqUpperEven(hom.chisq, 6), 1e-10));
  // the statistic itself: sum of squared standardised residuals of log sensitivity around theta * log FPR
  const z = S7.map((s) => Math.log(s.TP / (s.TP + s.FN))), w = S7.map((s) => Math.log(s.FP / (s.FP + s.TN)));
  const s2 = S7.map((s) => 1 / s.TP - 1 / (s.TP + s.FN)), t2 = S7.map((s) => 1 / s.FP - 1 / (s.FP + s.TN));
  assert.ok(near(hom.chisq, sum(z.map((zi, i) => (zi - hom.theta * w[i]) ** 2 / (t2[i] * hom.theta ** 2 + s2[i]))), 1e-10));
  // two studies, one parameter: one degree of freedom; two parameters would leave none and are refused
  assert.equal(P.phm(S7.slice(0, 2), { hetero: false }).chisqDf, 1);
  assert.throws(() => P.phm(S7.slice(0, 2), { hetero: true }), /at least 3 studies/);
});

test('M15 (madad returns NULL for both equality tests when suppress = FALSE): both tests are always given', () => {
  const d = P.madad(S7, {});
  const pearson = (x, n) => { const p = sum(x) / sum(n); return sum(x.map((xi, i) => (xi - n[i] * p) ** 2 / (n[i] * p) + ((n[i] - xi) - n[i] * (1 - p)) ** 2 / (n[i] * (1 - p)))); };
  const qs = pearson(S7.map((s) => s.TP), S7.map((s) => s.TP + s.FN)), qp = pearson(S7.map((s) => s.TN), S7.map((s) => s.TN + s.FP));
  assert.ok(near(d.sensTest.statistic, qs, 1e-10) && d.sensTest.df === 6 && near(d.sensTest.p, chisqUpperEven(qs, 6), 1e-9));
  assert.ok(near(d.specTest.statistic, qp, 1e-10) && d.specTest.df === 6 && near(d.specTest.p, chisqUpperEven(qp, 6), 1e-9));
  // identical sensitivities: statistic 0, p = 1 (not missing)
  const same = S7.map((s) => ({ ...s, TP: 80, FN: 20 })), e = P.madad(same, {});
  assert.ok(Math.abs(e.sensTest.statistic) < 1e-12 && near(e.sensTest.p, 1, 1e-12) && Number.isNaN(e.cor), 'no correlation without variation');
});

test('M18 (HSROC parameters computed but never printed): the page prints them; M19 crash part: a fixed-effect fit gives a summary, no curve', () => {
  const app = loadDtaSroc({ data: EX.AuditC.text }), f = app.fit(), txt = app.stats();
  const s1 = Math.sqrt(f.Psi[0][0]), s2 = Math.sqrt(f.Psi[1][1]), m1 = f.coef[0], m2 = f.coef[1];
  const Lambda = Math.sqrt(s2 / s1) * m1 - Math.sqrt(s1 / s2) * m2, Theta = 0.5 * (Math.sqrt(s2 / s1) * m1 + Math.sqrt(s1 / s2) * m2), beta = Math.log(s2 / s1);
  assert.ok(txt.includes('Λ (accuracy) ' + Lambda.toFixed(4)) && txt.includes('Θ (threshold) ' + Theta.toFixed(4)) && txt.includes('β (shape) ' + beta.toFixed(4)), txt);
  assert.ok(txt.includes('σ²θ / σ²α ' + (0.5 * (s1 * s2 + f.Psi[0][1])).toFixed(4) + ' / ' + (2 * (s1 * s2 - f.Psi[0][1])).toFixed(4)));
  app.run({ method: 'fixed' });
  const fx = app.fit();
  assert.ok(fx && fx.method === 'fixed' && fx.hsroc === null && fx.auc === null && fx.sens > 0.7 && fx.sens < 0.9);
  assert.match(app.stats(), /Summary Se \(fixed effect\) 0\.\d{3}/); assert.match(app.notes(), /Fixed-effect model: no between-study variance, so no SROC curve/);
  assert.doesNotMatch(app.stats(), /Λ \(accuracy\)/);
});

test('M20 (a meta-regression with one covariate is labelled "meta-analysis"): one covariate is labelled meta-regression', () => {
  const app = loadDtaSroc({ data: S7.map((s, i) => [s.label, s.TP, s.FP, s.FN, s.TN, i].join(', ')).join('\n'), cov: 'last' });
  const m = app.metareg();
  assert.equal(m.metaRegression, true); assert.equal(m.p, 2); assert.equal(m.coef.length, 4);
  assert.match(app.stats(), /Bivariate meta-regression \(REML\): coefficients on the logit scale/);
  assert.equal(app.fit().metaRegression, false, 'the summary cards come from the model without the covariate');
  assert.equal(m.hsroc, undefined, 'no SROC parameters for a meta-regression');
});

test('M24 (plot.phm ignores level): the limits of theta that draw the band follow the chosen level', () => {
  const z80 = 1.2815515655446004, a = P.phm(S7, { hetero: false, level: 0.95 }), b = P.phm(S7, { hetero: false, level: 0.8 });
  assert.ok(near(a.theta, b.theta, 1e-14) && near(a.upper, a.theta + Z * a.se, 1e-10) && near(b.upper, b.theta + z80 * b.se, 1e-10) && near(b.lowerCut, b.theta - z80 * b.se, 1e-10));
  assert.ok(b.upper < a.upper);
  // the fitted curve is sensitivity = FPR^theta
  assert.ok(near(P.sroc(a.theta, 0.2), Math.exp(a.theta * Math.log(0.2)), 1e-14));
});

test('M26a (correction.control = "single" stores a vector as the correction), M28 (how many studies were corrected): amount and count are reported', () => {
  const ZC = [{ TP: 0, FN: 10, FP: 3, TN: 20 }, { TP: 8, FN: 2, FP: 0, TN: 25 }, { TP: 12, FN: 3, FP: 4, TN: 30 }, { TP: 20, FN: 6, FP: 5, TN: 41 }, { TP: 30, FN: 6, FP: 5, TN: 41 }];
  for (const control of ['all', 'single']) {
    const n = control === 'all' ? 5 : 2;
    const u = U.pool(ZC, { control }), d = P.madad(ZC, { control }), p = P.phm(ZC, { control, hetero: false }), f = B.fit(ZC.map(low), { correctionControl: control });
    for (const r of [u, d, p, f]) assert.equal(r.correction, 0.5);
    assert.equal(u.correctedStudies, n); assert.equal(d.correctedStudies, n); assert.equal(p.correctedStudies, n);
    assert.ok(near(d.rows[0].sens, 0.5 / 11, 1e-14) && near(d.rows[2].sens, control === 'all' ? 12.5 / 16 : 12 / 15, 1e-14));
  }
  // the main page says which rule was applied and to how many studies
  const text = ZC.map((s, i) => ['Z' + i, s.TP, s.FP, s.FN, s.TN].join(', ')).join('\n'), app = loadDtaSroc({ data: text });
  assert.match(app.notes(), /2 studies have a zero cell, so 0\.5 was added to every cell of every study \(mada's default rule\)/);
  assert.match(app.run({ cc: 'single' }).notes(), /2 studies have a zero cell; 0\.5 was added to the cells of those studies only/);
  app.run({ cc: 'none' }); assert.equal(app.fit(), null); assert.match(app.notes(), /zero cell and the continuity correction is set to none/);
  // the rule is a choice on the page; the default is mada's ("all")
  assert.match(app.html, /<option value="all">All studies, if any cell is zero \(mada default\)<\/option>\s*<option value="single">/);
});

test('M26c (plot.reitsma fails when all false positive rates are equal): the page still gives the summary point and says why there is no Moses line', () => {
  const EQ = ['A, 80, 20, 20, 80', 'B, 95, 20, 5, 80', 'C, 60, 20, 40, 80', 'D, 88, 20, 12, 80', 'E, 70, 20, 30, 80'].join('\n');
  const app = loadDtaSroc({ data: EQ }), f = app.fit();
  assert.ok(f && near(f.spec, 0.8, 1e-6), `specificity ${f && f.spec}`);              // every study has FPR 20/100
  assert.match(app.notes(), /Moses SROC unavailable: not estimable: identical false-positive rates/);
  assert.match(app.svg(), /<svg /);
  assert.ok(f.Psi[1][1] < 1e-8, 'no between-study variance of the false positive rate (the curve then rests on rounding noise: PR #1644)');
});

test('M16, M17, M21 (subset ignored; counts without data; anova on two datasets): the engines take one explicit list of studies per call', () => {
  // no subset argument, no column-name lookup, no stored second fit: a fit of five studies uses exactly those five
  const five = S7.slice(0, 5), f5 = B.fit(five.map(low)), f7 = B.fit(S7.map(low));
  assert.equal(f5.k, 5); assert.equal(f7.k, 7); assert.ok(Math.abs(f5.sens - f7.sens) > 1e-4);
  assert.equal(P.phm(five, { hetero: false }).k, 5); assert.equal(U.pool(five, {}).k, 5); assert.equal(P.madad(five, {}).k, 5);
  for (const f of ['dta-sroc/index.html', 'hsroc/index.html', 'dta-sroc/plus-ui.js', 'dta-sroc/plus.js', 'dta-sroc/phm-panel.js', 'dta-sroc/uni-panel.js'])
    assert.doesNotMatch(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), /anova|likelihood[- ]ratio test/i, f + ': no likelihood-ratio test between fits is offered');
});

test('M1-M3 on the register\'s own input (AuditC): the panel\'s Mantel-Haenszel values are not mada\'s; mada\'s are quoted apart', () => {
  const r = U.pool(AUDITC, { type: 'DOR', method: 'MH' });
  // what mada prints, rebuilt from madauni.R: weights FP*FN/N from the raw counts, ratios from the corrected ones; Q on raw ratios
  const w = AUDITC.map((s) => s.FP * s.FN / (s.TP + s.FN + s.FP + s.TN)), th = AC.map((c) => c.TP * c.TN / (c.FP * c.FN));
  const mixed = sum(w.map((wi, i) => wi * th[i])) / sum(w), Qraw = sum(w.map((wi, i) => wi * (th[i] - mixed) ** 2));
  assert.equal(mixed.toFixed(1), '17.9'); assert.equal(Qraw.toFixed(0), '4177');             // register: DOR 17.9, Q = 4177
  assert.ok(near(Math.exp(r.mada.coef), mixed, 1e-12) && near(r.mada.Q, Qraw, 1e-10) && r.mada.vcov.toFixed(5) === '0.00715');
  // the panel: one set of counts (the corrected tables) in weights and ratios alike, Q on log ratios
  const N = AC.map((c) => c.TP + c.FN + c.FP + c.TN), mh = sum(AC.map((c, i) => c.TP * c.TN / N[i])) / sum(AC.map((c, i) => c.FP * c.FN / N[i]));
  assert.ok(near(r.ratio, mh, 1e-12)); assert.ok(r.ratio > 28 && r.ratio < 29 && r.Q < 100 && r.Q > 50);
});

test('M29 (predictive values drawn from independent betas, prevalence uncertainty understated): the pages give point values by Bayes\' rule only, with no interval', () => {
  const f = plusCtx.AlmDTAPlus.fit(S7.map((s, i) => ({ TP: s.TP, FN: s.FN, FP: s.FP, TN: s.TN, x: i })), 'reml', 'all'), q = plusCtx.AlmDTAPlus.predict(f, 3, 0.1);
  const se = q.sens, sp = q.spec;
  assert.ok(near(q.positive, 0.1 * se / (0.1 * se + 0.9 * (1 - sp)), 1e-12) && near(q.negative, 0.1 * (1 - se) / (0.1 * (1 - se) + 0.9 * sp), 1e-12));
  assert.deepEqual(Object.keys(q).filter((k) => /ci|lower|upper|interval/i.test(k)), [], 'no interval is offered for these probabilities');
  // Fagan nomogram of the main page: post-test probabilities at the fixed pre-test probability 0.2
  const b = B.fit(S7.map(low)), g = B.fagan(b.lrPos, b.lrNeg, 0.2);
  assert.ok(near(g.postPos, 0.2 * b.sens / (0.2 * b.sens + 0.8 * (1 - b.spec)), 1e-12) && near(g.postNeg, 0.2 * (1 - b.sens) / (0.2 * (1 - b.sens) + 0.8 * b.spec), 1e-12));
  assert.deepEqual(Object.keys(g).sort(), ['postNeg', 'postPos', 'preProb']);
});
