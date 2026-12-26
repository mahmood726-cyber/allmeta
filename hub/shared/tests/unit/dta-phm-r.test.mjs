// dta-sroc "Lehmann model, crosshair and forest plots" panel (dta-sroc/phm-panel.js) against R, mada 0.5.12:
// phm() as shipped, phm() with a tight stopping rule, the log-likelihood mada reports maximised directly in R (nlminb),
// and madad() (the values behind crosshair() and forest()).
// Fixture: dta-sroc/validate/phm-reference.json, written by phm-reference.R + phm-reference-build.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const P = require('../../../../dta-sroc/phm-panel.js');
const fx = JSON.parse(readFileSync(new URL('dta-sroc/validate/phm-reference.json', root), 'utf8'));
const num = (v) => (v === 'NaN' ? NaN : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v === null ? NaN : v);
const rel = (a, b) => ((Number.isNaN(a) && Number.isNaN(b)) || a === b || Math.abs(a - b) < 1e-15 ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-8));   // R leaves 7e-18 where a limit is 0
const studiesOf = (id) => { const d = fx.data[id]; return d.TP.map((_, i) => ({ TP: d.TP[i], FN: d.FN[i], FP: d.FP[i], TN: d.TN[i] })); };
const key = (r) => r.set + '|' + r.control + '|' + r.hetero;
const X = new Map(fx.phmx.map((r) => [key(r), r])), O = new Map(fx.opt.map((r) => [key(r), r]));
const fit = (r, level) => { try { return P.phm(studiesOf(r.set), { hetero: r.hetero, control: r.control, correction: 0.5, level: level || 0.95 }); } catch (e) { if (!e.refusal) throw e; return { refused: e.message }; } };

test('fixture: mada 0.5.12, 57 data sets, every rule and both models', () => {
  assert.equal(fx.provenance.versions.mada, '0.5.12');
  assert.equal(Object.keys(fx.data).length, 57);
  assert.equal(fx.phm.length, 342); assert.equal(fx.phmx.length, 342); assert.ok(fx.opt.length >= 280); assert.ok(fx.madad.length >= 790);
  for (const ctl of P.CONTROLS) for (const het of [true, false]) assert.ok(fx.phm.some((r) => r.control === ctl && r.hetero === het && !r.error));
  for (const me of P.CI_METHODS) assert.ok(fx.madad.some((r) => r.method === me));
});

test('madad: sensitivity, specificity, false positive rate with all nine interval methods, likelihood ratios, DOR, equality tests and correlation equal R (1e-10)', () => {
  let n = 0, values = 0, nan = 0, worst = 0;
  const chk = (a, b, tag) => { const d = rel(a, num(b)); assert.ok(d < 1e-10, `${tag}: page ${a} vs R ${b}`); worst = Math.max(worst, d); values++; if (Number.isNaN(a)) nan++; };
  for (const r of fx.madad) {
    assert.ok(!r.error, `${r.set}: R error ${r.error}`);
    const d = P.madad(studiesOf(r.set), { level: r.level, control: r.control, correction: 0.5, method: r.method }), tag = `${r.set} ${r.control} ${r.level} ${r.method}`;
    d.rows.forEach((row, i) => {
      for (const k of ['sens', 'spec', 'fpr']) { chk(row[k], r[k][i], `${tag} ${k} ${i}`); chk(row[k + 'CI'][0], r[k + 'ci'][2 * i], `${tag} ${k} lower ${i}`); chk(row[k + 'CI'][1], r[k + 'ci'][2 * i + 1], `${tag} ${k} upper ${i}`); }
      if (r.posLR) for (const k of ['posLR', 'negLR', 'DOR']) { chk(row[k], r[k][i], `${tag} ${k} ${i}`); chk(row[k + 'CI'][0], r[k + 'ci'][2 * i], `${tag} ${k} lower ${i}`); chk(row[k + 'CI'][1], r[k + 'ci'][2 * i + 1], `${tag} ${k} upper ${i}`); }
    });
    if (r.posLR) {
      for (const [mine, theirs] of [[d.sensTest, r.sensTest], [d.specTest, r.specTest]]) { chk(mine.statistic, theirs[0], tag + ' test statistic'); assert.equal(mine.df, theirs[1]); chk(mine.p, theirs[2], tag + ' test p'); }
      chk(d.cor, r.cor, tag + ' correlation');
      assert.equal(!!d.corCI, !!r.corci, tag + ': correlation interval only with more than 3 studies');
      if (r.corci) { chk(d.corCI[0], r.corci[0], tag + ' cor lower'); chk(d.corCI[1], r.corci[1], tag + ' cor upper'); }
    }
    n++;
  }
  assert.ok(n >= 790 && values > 60000 && nan > 0, `calls ${n}, values ${values}, NaN as R ${nan}`);
  console.log(`    madad: ${n} calls, ${values} values, largest relative difference ${worst.toExponential(1)}; ${nan} values are NaN in R and here (logit interval at 0 or n)`);
});

test('homogeneity model: theta, variance, log-likelihood, chi-square, interval, AUC, partial AUC, AIC and BIC equal R at its solution (1e-9)', () => {
  let n = 0, worst = 0;
  for (const r of fx.phmx.filter((x) => !x.hetero)) {
    const m = fit(r);
    if (r.error) { assert.ok(m.refused, key(r)); continue; }
    if (m.refused) { assert.match(m.refused, /no false negatives/, key(r)); continue; }
    const s = r['sum0.95'], c = (a, b, what) => { const d = rel(a, num(b)); assert.ok(d < 1e-9, `${key(r)} ${what}: ${a} vs ${b}`); worst = Math.max(worst, d); };
    c(m.theta, r.coef[0], 'theta'); c(m.varTheta, r.vcov[0], 'variance'); c(m.chisq, r.chisq, 'chi-square');
    assert.ok(Math.abs(m.logLik - r.logLik) < 1e-9); assert.ok(Math.abs(m.AIC - s.AIC) < 1e-9); assert.ok(Math.abs(m.BIC - s.BIC) < 1e-9);
    c(m.lower, s.ci[0], 'lower'); c(m.upper, s.ci[1], 'upper'); c(m.AUC, s.AUC, 'AUC'); c(m.pAUC, s.pAUC, 'pAUC');
    c(m.madaAUCci[0], s.AUCci[0], 'AUC limit as R'); c(m.madaAUCci[1], s.AUCci[1], 'AUC limit as R'); c(m.madaPAUCci[0], s.pci[0], 'pAUC limit as R'); c(m.madaPAUCci[1], s.pci[1], 'pAUC limit as R');
    const s9 = r['sum0.9'], m9 = fit(r, 0.9); c(m9.lower, s9.ci[0], '90% lower'); c(m9.upper, s9.ci[1], '90% upper');
    assert.equal(m.logLikZ, m.logLik);
    n++;
  }
  assert.ok(n >= 140, 'fits ' + n);
  console.log(`    homogeneity: ${n} fits, largest relative difference ${worst.toExponential(1)}`);
});

test('heterogeneity model: equals R wherever R\'s iteration settles on tau^2 > 0 (1e-8)', () => {
  let n = 0, worst = 0;
  for (const r of fx.phmx.filter((x) => x.hetero && !x.error && !/Reached/.test(x.warn) && x.coef[1] > 0 && fx.data[x.set].TP.length >= 3)) {
    const m = fit(r); if (m.refused) { assert.match(m.refused, /no false negatives/, key(r)); continue; }
    const s = r['sum0.95'], c = (a, b, what) => { const d = rel(a, num(b)); assert.ok(d < 1e-8, `${key(r)} ${what}: ${a} vs ${b}`); worst = Math.max(worst, d); };
    c(m.theta, r.coef[0], 'theta'); c(m.tau2, r.coef[1], 'tau2'); c(m.varTheta, r.vcov[0], 'var theta'); c(m.varTau2, r.vcov[1], 'var tau2'); c(m.chisq, r.chisq, 'chi-square');
    assert.ok(Math.abs(m.logLik - r.logLik) < 1e-9); assert.ok(Math.abs(m.AIC - s.AIC) < 1e-8); assert.ok(Math.abs(m.BIC - s.BIC) < 1e-8);
    c(m.lower, s.ci[0], 'lower'); c(m.upper, s.ci[1], 'upper'); c(m.tau2Lower, s.ci[2], 'tau2 lower'); c(m.tau2Upper, s.ci[3], 'tau2 upper'); c(m.AUC, s.AUC, 'AUC'); c(m.pAUC, s.pAUC, 'pAUC');
    assert.equal(m.boundary, false);
    n++;
  }
  assert.ok(n >= 90, 'fits ' + n);
  console.log(`    heterogeneity, R settled on tau^2 > 0: ${n} fits, largest relative difference ${worst.toExponential(1)}`);
});

test('heterogeneity model: the estimate is the maximum of the likelihood mada reports (direct maximisation in R), and never below what mada::phm returns', () => {
  let n = 0, worstLL = 0, worstTheta = 0, boundary = 0;
  for (const r of fx.opt) {
    const m = fit(r); if (m.refused) { assert.match(m.refused, /no false negatives|at least 3 studies/, key(r)); continue; }
    const d = m.logLik - r.logLik; assert.ok(Math.abs(d) < 1e-9, `${key(r)}: page log-likelihood ${m.logLik} vs R's maximum ${r.logLik}`);
    worstLL = Math.max(worstLL, Math.abs(d)); assert.ok(Math.abs(m.theta - r.par[0]) < 1e-6, key(r) + ' theta'); worstTheta = Math.max(worstTheta, Math.abs(m.theta - r.par[0]));
    if (r.hetero) { assert.ok(Math.abs(m.tau2 - r.par[1]) < 1e-6, key(r) + ' tau2'); if (m.boundary) { boundary++; assert.equal(m.tau2, 0); assert.ok(m.tauScoreAtZero <= 0 || m.logLik >= fit(Object.assign({}, r, { hetero: false })).logLikZ + m.logLik - m.logLikZ - 1e-9); } }
    n++;
  }
  let notSettled = 0, truncated = 0, same = 0, gain = 0, thetaOff = 0, replica = 0;
  for (const r of fx.phm.filter((x) => x.hetero && !x.error)) {
    const m = fit(r); if (m.refused) continue;
    assert.ok(m.logLik >= r.logLik - 1e-9, `${key(r)}: page ${m.logLik} below mada ${r.logLik}`);
    const d = Math.abs(m.theta - r.coef[0]) / r.coef[0];
    if (/Reached/.test(r.warn)) { notSettled++; assert.ok(m.mada.reachedMax, key(r)); assert.ok(m.warnings.some((w) => /does not settle/.test(w)), key(r)); gain = Math.max(gain, m.logLik - r.logLik); thetaOff = Math.max(thetaOff, d); }
    else {
      // where R's iteration settles, the page's replay of it lands on the same numbers and the same number of steps
      assert.equal(m.mada.iterations, r.iterations, key(r)); assert.ok(rel(m.mada.theta, r.coef[0]) < 1e-11 && Math.abs(m.mada.tau2 - r.coef[1]) < 1e-13, key(r)); replica++;
      if (m.mada.truncated) { truncated++; assert.equal(r.coef[1], 0); assert.equal(m.tau2, 0); assert.ok(m.warnings.some((w) => /negative tau\^2/.test(w)), key(r));
        const h = fit(Object.assign({}, r, { hetero: false })); assert.ok(rel(m.theta, h.theta) < 1e-9, key(r) + ': theta at tau2 = 0 is the homogeneity estimate'); gain = Math.max(gain, m.logLik - r.logLik); thetaOff = Math.max(thetaOff, d); }
      else { same++; assert.ok(d < 1e-6, key(r)); }
    }
  }
  assert.ok(n >= 240 && boundary >= 30, `direct maximisations compared ${n}, on the boundary ${boundary}`);
  assert.ok(notSettled >= 30 && truncated >= 5 && same >= 90, `not settled ${notSettled}, truncated ${truncated}, same ${same}`);
  assert.ok(gain > 1 && thetaOff > 0.5);
  console.log(`    direct maximisation in R: ${n} fits, log-likelihood within ${worstLL.toExponential(1)}, theta within ${worstTheta.toExponential(1)}; ${boundary} with tau^2 = 0`);
  console.log(`    mada::phm with heterogeneity: same as the page in ${same}; iteration never settles in ${notSettled}; settles on a negative tau^2 in ${truncated}; there the page's log-likelihood is higher by up to ${gain.toFixed(2)} and theta differs by up to ${(100 * thetaOff).toFixed(0)}%`);
});

test('what R prints where it is weak: df label of the fit test, two studies, zero cells without correction, AUC limits above 1', () => {
  let label = 0, k2 = 0, k2noise = 0, crash = 0, above1 = 0, cut = 0, negVar = 0, tail = 0;
  for (const r of fx.phm) {
    const k = fx.data[r.set].TP.length, npar = r.hetero ? 2 : 1, m = fit(r);
    if (r.error) { assert.equal(r.error, 'missing value where TRUE/FALSE needed'); assert.match(m.refused, /Use a continuity correction/); crash++; continue; }
    // R's htest carries "df" = number of parameters, while its p-value is 1 - pchisq(statistic, k - npar)
    assert.equal(r.chisq_par, npar); label++;
    if (r.hetero && k === 2) { k2++; assert.equal(r.chisq_p, 0); if (!(num(r.vcov[0]) > 0) || num(r.vcov[0]) > 1e3) k2noise++; assert.match(m.refused, /at least 3 studies|no false negatives/); continue; }
    if (num(r.vcov[0]) < 0) { negVar++; assert.match(m.refused, /no false negatives/); }
    const s = r['sum0.95'];
    if (s && !s.error && num(s.AUCci[0]) > 1) above1++;
    if (m.refused) continue;
    assert.ok(m.AUCupper <= 1 && m.AUClower > 0 && m.AUClower <= m.AUC && m.AUC <= m.AUCupper, key(r));
    if (m.cut) { cut++; assert.equal(m.AUCupper, 1); assert.ok(m.madaAUCci[0] > 1 || m.madaAUCci[0] < 0); }
    assert.equal(m.chisqDf, k - npar);
    if (m.chisqDf > 0) { assert.ok(m.chisqP >= 0 && m.chisqP <= 1); const x = X.get(key(r)); if (!r.hetero && x.chisq_p > 1e-6) assert.ok(rel(m.chisqP, x.chisq_p) < 1e-9, key(r)); if (!r.hetero && x.chisq_p < 1e-9 && x.chisq_p > 0) tail++; }
    else assert.equal(m.chisqP, null);
  }
  assert.equal(crash, 20); assert.equal(label, 322); assert.equal(k2, 14); assert.ok(k2noise >= 6); assert.ok(above1 >= 40 && cut >= 30 && negVar >= 1 && tail >= 1, `above1 ${above1} cut ${cut} negVar ${negVar} tail ${tail}`);
  console.log(`    R: ${crash} crashes on a zero cell without correction ("missing value where TRUE/FALSE needed"); ${k2} two-study heterogeneity fits print p = 0 (${k2noise} with a variance above 1000 or not positive); AUC limit above 1 in ${above1} summaries (the page cuts ${cut})`);
});

test('engine details: log-likelihood on a common scale, curve, intervals, equality test, refusals', () => {
  const st = studiesOf('Dementia'), het = P.phm(st, { hetero: true }), hom = P.phm(st, { hetero: false });
  // on the scale of z the two models are nested: the heterogeneity fit cannot have the lower likelihood
  assert.ok(het.logLikZ >= hom.logLikZ - 1e-9); assert.notEqual(het.logLik, het.logLikZ);
  const b = P.phm(studiesOf('near_chance'), { hetero: true });
  assert.equal(b.tau2, 0); assert.ok(Math.abs(b.logLikZ - P.phm(studiesOf('near_chance'), { hetero: false }).logLikZ) < 1e-9);
  assert.equal(P.sroc(0.5, 0.25), 0.5); assert.equal(P.sroc(1, 0.3), 0.3);
  assert.ok(Math.abs(het.AUC - 1 / (1 + het.theta)) < 1e-15);
  // Wilson and Clopper-Pearson for 8 of 10 at 95% (textbook values)
  const w = P.binomCI(8, 10, 0.95, 'wilson'), cp = P.binomCI(8, 10, 0.95, 'clopper-pearson');
  assert.ok(Math.abs(w[0] - 0.4901625) < 1e-6 && Math.abs(w[1] - 0.9433178) < 1e-6); assert.ok(Math.abs(cp[0] - 0.4439045) < 1e-6 && Math.abs(cp[1] - 0.9747893) < 1e-6);
  assert.deepEqual(P.binomCI(0, 10, 0.95, 'clopper-pearson')[0], 0); assert.deepEqual(P.binomCI(10, 10, 0.95, 'clopper-pearson')[1], 1);
  // prop.test(c(15, 25), c(50, 50)): Yates' correction for two groups
  const t = P.propTest([15, 25], [50, 50]); assert.ok(Math.abs(t.statistic - 3.375) < 1e-12 && t.df === 1);
  const ref = (f, re) => assert.throws(f, (e) => e.refusal && re.test(e.message));
  ref(() => P.phm([{ TP: 5, FN: 0, FP: 0, TN: 0 }, { TP: 5, FN: 1, FP: 1, TN: 9 }], {}), /three or more empty cells/);
  ref(() => P.phm([{ TP: 5, FN: 2, FP: 1, TN: 9 }], { hetero: false }), /at least 2 studies/);
  ref(() => P.phm(st, { level: 1.2 }), /confidence level/);
  ref(() => P.phm(st, { correction: -1 }), /continuity correction/);
  ref(() => P.madad(st, { method: 'witting' }), /Unknown interval method/);
  ref(() => P.phm([{ TP: 5, FN: 2, FP: 0, TN: 9 }, { TP: 5, FN: 1, FP: 1, TN: 9 }, { TP: 7, FN: 1, FP: 2, TN: 9 }], { control: 'none' }), /no false positives/);
  const csv = P.toCSV({ model: het, descr: P.madad(st, {}) }); assert.match(csv.split('\n')[0], /^section,item,estimate/); assert.match(csv, /model,theta,/);
  assert.match(P.rScript(st, { hetero: true, correction: 0.5, control: 'all', level: 0.95, method: 'wilson', forest: 'paired', extrapolate: false }), /fit <- phm\(d, correction = 0\.5, correction\.control = "all", hetero = TRUE\)/);
});
