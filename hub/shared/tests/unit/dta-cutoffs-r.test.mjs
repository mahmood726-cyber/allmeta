// dta-sroc/cutoffs.js (several cutoffs per study) against R: diagmeta 0.5-1 with lme4, the minimum of lme4's own REML
// criterion, and quantities computed in R without diagmeta's formulas (dta-sroc/validate/cutoffs-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const C = require(join(root, 'dta-sroc', 'cutoffs.js'));
require(join(root, 'dta-sroc', 'cutoffs-panel.js'));
const ref = JSON.parse(readFileSync(join(root, 'dta-sroc', 'validate', 'cutoffs-reference.json'), 'utf8'));
const nn = (x) => (x === null || x === undefined ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b) => { a = nn(a); b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const rowsOf = (id) => ref.sets[id].rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
const optsOf = (o) => ({ distr: o.distr, model: o.model, equalvar: o.equalvar, logCutoff: o['log.cutoff'], weights: o.weights, lambda: o.lambda, level: o.level, incr: o.incr });
const MAP = { alpha0: 'alpha0', alpha1: 'alpha1', beta0: 'beta0', beta1: 'beta1', varAlpha0: 'var.alpha0', varAlpha1: 'var.alpha1', varBeta0: 'var.beta0', varBeta1: 'var.beta1', covAlpha0Beta0: 'cov.alpha0.beta0',
  covAlpha1Beta1: 'cov.alpha1.beta1', covAlpha0Alpha1: 'cov.alpha0.alpha1', covAlpha0Beta1: 'cov.alpha0.beta1', covAlpha1Beta0: 'cov.alpha1.beta0', covBeta0Beta1: 'cov.beta0.beta1' };
// R's converged coefficients in the page's layout, so that everything after the fit can be compared digit for digit
const fromR = (o) => { const c = o.converged, regr = {}; for (const k in MAP) regr[k] = c.regr[MAP[k]];
  return { regr, distr: o.distr, lambda: o.lambda, level: o.level, logCutoff: o['log.cutoff'], varNondiseased: c['var.nondiseased'], varDiseased: c['var.diseased'] }; };
const fits = new Map();
const pageFit = (o) => { const key = JSON.stringify([o.set, optsOf(o)]); if (!fits.has(key)) { let v; try { v = C.fit(rowsOf(o.set), optsOf(o)); } catch (e) { if (!e.refusal) throw e; v = { refusal: e.message }; } fits.set(key, v); } return fits.get(key); };
const main = ref.fits.filter((o) => !ref.sets[o.set].scaleOf);

test('reference: diagmeta 0.5-1 from its CRAN source with lme4; data sets and settings', () => {
  assert.match(ref.provenance.versions.diagmeta, /^0\.5-1/); assert.ok(ref.provenance.versions.lme4);
  assert.equal(Object.keys(ref.sets).length, 13); assert.equal(ref.fits.length, 768);
  assert.equal(ref.sets['schneider.log'].rows.length, 150); assert.equal(new Set(ref.sets['schneider.log'].rows.map((r) => r[0])).size, 29);
});

test('mixed model: the page reaches the minimum of lme4\'s REML criterion in every setting R could fit, and never a higher one', () => {
  let n = 0; const w = { crit: 0, coef: 0, vcov: 0 };
  for (const o of ref.fits) { if (!o.polish) continue; const F = pageFit(o); assert.ok(!F.refusal, o.set + ' ' + o.model + ': ' + F.refusal); n++;
    const d = F.remlCrit - o.polish.value; assert.ok(d < 1e-7 * (1 + Math.abs(o.polish.value)), `${o.set} ${o.model} ${o.distr} ${o.equalvar} ${o.weights}: page ${F.remlCrit} R ${o.polish.value}`);
    assert.ok(d > -1e-7 * (1 + Math.abs(o.polish.value)), `${o.set} ${o.model} ${o.distr} ${o.equalvar}: page lower than R by ${-d}`);
    w.crit = Math.max(w.crit, Math.abs(d));
    // coefficients in units of their standard errors; covariance in units of the two standard errors
    F.coef.forEach((v, i) => { w.coef = Math.max(w.coef, Math.abs(v - o.polish.fixef[i]) / Math.sqrt(o.polish.vcov[i][i])); });
    for (let i = 0; i < F.coef.length; i++) for (let j = 0; j <= i; j++) w.vcov = Math.max(w.vcov, Math.abs(F.vcov[i][j] - o.polish.vcov[i][j]) / Math.sqrt(o.polish.vcov[i][i] * o.polish.vcov[j][j])); }
  assert.equal(n, 764);
  assert.ok(w.crit < 1e-7, 'criterion ' + w.crit); assert.ok(w.coef < 5e-5, 'coefficients ' + w.coef); assert.ok(w.vcov < 1e-5, 'covariance ' + w.vcov);
});

test('AIC, BIC, residual SD and the covariance of the study effects equal lme4 at the minimum', () => {
  let n = 0; const w = { ic: 0, sigma: 0, re: 0 };
  for (const o of ref.fits) { const c = o.converged; if (!c || Math.abs(c.gap) > 1e-8) continue; const F = pageFit(o); n++;
    w.ic = Math.max(w.ic, Math.abs(c.AIC - F.AIC), Math.abs(c.BIC - F.BIC)); w.sigma = Math.max(w.sigma, rel(c.sigma, F.sigma));
    assert.deepEqual(c['re.names'], F.reNames, o.model);
    const scale = 1e4 * c.sigma * c.sigma;   // variances of the study effects can be exactly 0; differences are then measured against the residual variance
    c.varcor.forEach((r, i) => r.forEach((v, j) => { w.re = Math.max(w.re, Math.abs(v - F.Sigma[i][j]) / Math.sqrt(Math.max(c.varcor[i][i], 1e-12 * scale) * Math.max(c.varcor[j][j], 1e-12 * scale))); })); }
  assert.ok(n >= 720, 'n ' + n);
  assert.ok(w.ic < 1e-7, 'AIC/BIC ' + w.ic); assert.ok(w.sigma < 1e-6, 'sigma ' + w.sigma); assert.ok(w.re < 1e-4, 'study effects ' + w.re);
});

test('everything after the fit, from R\'s coefficients: distributions, R\'s optimal cutoff and interval, sensitivity and specificity there, the six AUC values', () => {
  let n = 0; const w = { dist: 0, optcut: 0, ci: 0, seSp: 0, auc: 0 };
  for (const o of ref.fits) { const c = o.converged; if (!c) continue; n++; const F = fromR(o), S = C.summarise(F); assert.ok(!S.refused, o.set + ' ' + o.model);
    for (const [a, b] of [['mean0', 'mean0'], ['mean1', 'mean1'], ['sd0', 'sd0'], ['sd1', 'sd1'], ['var.mean0', 'varMean0'], ['var.mean1', 'varMean1'], ['var.sd0', 'varSd0'], ['var.sd1', 'varSd1']]) w.dist = Math.max(w.dist, rel(c.dist[a], S.dist[b]));
    w.optcut = Math.max(w.optcut, rel(c.optcut, S.optcutR.optcut)); assert.equal(c.iter, S.optcutR.iter);
    if (o.distr === 'normal') w.ci = Math.max(w.ci, rel(c['lower.optcut'], S.optcutR.lower), rel(c['upper.optcut'], S.optcutR.upper));
    else { assert.ok(Number.isNaN(nn(c['lower.optcut'])) && Number.isNaN(nn(c['upper.optcut']))); }   // R gives no interval with the logistic distribution
    if (Number.isFinite(S.optcutR.internal)) { const st = C.statsAt(F, [S.optcutR.internal], NaN, true)[0];
      w.seSp = Math.max(w.seSp, rel(c['Sens.optcut'], st.Sens), rel(c['lower.Sens.optcut'], st.lowerSens), rel(c['upper.Sens.optcut'], st.upperSens), rel(c['Spec.optcut'], st.Spec), rel(c['lower.Spec.optcut'], st.lowerSpec), rel(c['upper.Spec.optcut'], st.upperSpec)); }
    w.auc = Math.max(w.auc, rel(c.AUCSens, S.auc.AUCSens), rel(c['AUCSens.lower'], S.auc.AUCSensLower), rel(c['AUCSens.upper'], S.auc.AUCSensUpper), rel(c.AUCSpec, S.auc.AUCSpec), rel(c['AUCSpec.lower'], S.auc.AUCSpecLower), rel(c['AUCSpec.upper'], S.auc.AUCSpecUpper)); }
  assert.equal(n, 726);
  for (const k of Object.keys(w)) assert.ok(w[k] < 1e-11, k + ' ' + w[k]);
});

test('optimal cutoff: the page\'s maximiser, its delta-method variance and the exact AUC equal R\'s direct computation', () => {
  let n = 0; const w = { optcut: 0, variance: 0, auc: 0, youden: 0, closed: 0 };
  let none = 0;
  for (const o of ref.fits) { const c = o.converged, ex = o.exact; if (!c || !ex) continue; const F = fromR(o), S = C.summarise(F);
    if (ex.optcut === null || ex.optcut === undefined) { none++;   // no maximum at a finite cutoff (lambda 0.9): R prints NA, the page says so
      assert.ok(Number.isNaN(S.optcut.value) && S.nMaxima === 0 && Number.isNaN(nn(c.optcut)) && Number.isNaN(S.optcutR.optcut), o.set + ' ' + o.model); assert.equal(o.lambda, 0.9); continue; }
    n++;
    if (o.distr === 'normal' && !o.equalvar) w.closed = Math.max(w.closed, rel(C.optcutVarR(F.regr, o.lambda), S.optcut.se * S.optcut.se));
    w.optcut = Math.max(w.optcut, Math.abs(ex.optcut - S.optcut.internal) * Math.max(F.regr.beta0, F.regr.beta1));   // in standard deviations of the marker
    w.variance = Math.max(w.variance, rel(ex['var.optcut'], S.optcut.se * S.optcut.se)); w.auc = Math.max(w.auc, rel(ex.auc, S.aucExact)); w.youden = Math.max(w.youden, Math.abs(ex.youden - S.optcut.youden));
    assert.equal(ex['n.maxima'], S.nMaxima, o.set + ' ' + o.model); }
  assert.equal(n, 707); assert.equal(none, 19);
  // R's variance here comes from a numerical derivative (good to about 1e-5); against R's closed form (normal, unequal variances) the page agrees to 1e-9
  assert.ok(w.closed < 1e-9, 'closed form ' + w.closed);
  assert.ok(w.optcut < 1e-10, 'optcut ' + w.optcut); assert.ok(w.variance < 2e-5, 'variance ' + w.variance); assert.ok(w.auc < 1e-11, 'auc ' + w.auc); assert.ok(w.youden < 1e-12, 'youden ' + w.youden);
});

test('R weakness: the standard error of the optimal cutoff for the normal distribution with equal variances does not match the derivative (unequal variances: it does)', () => {
  let eq = 0, eqOff = 0, uneq = 0; const ratio = [1, 1]; let worstUneq = 0;
  for (const o of ref.fits) { const c = o.converged, ex = o.exact; if (!c || !ex || o.distr !== 'normal' || !(ex['var.optcut'] > 0)) continue;
    const vR = C.optcutVarR(fromR(o).regr, o.lambda), r = vR / ex['var.optcut'];
    if (o.equalvar) { eq++; if (Math.abs(r - 1) > 0.01) eqOff++; ratio[0] = Math.min(ratio[0], r); ratio[1] = Math.max(ratio[1], r); } else { uneq++; worstUneq = Math.max(worstUneq, Math.abs(r - 1)); } }
  assert.ok(worstUneq < 2e-5, 'unequal variances ' + worstUneq);
  assert.equal(eq, 180); assert.equal(eqOff, 176); assert.ok(ratio[0] < 0.2 && ratio[1] > 100, 'ratios ' + ratio);
  // the plainest case: lambda = 0.5, where the optimal cutoff is the midpoint -(alpha0 + alpha1) / (2 beta)
  const r = { alpha0: -3, alpha1: -5, beta0: 0.2, beta1: 0.2, varAlpha0: 0.04, varAlpha1: 0.05, varBeta0: 1e-4, varBeta1: 1e-4, covAlpha0Alpha1: 0.01, covAlpha0Beta0: -1e-3, covAlpha0Beta1: -1e-3, covAlpha1Beta0: -1.2e-3, covAlpha1Beta1: -1.2e-3, covBeta0Beta1: 1e-4 };
  const g = [-1 / 0.4, -1 / 0.4, (-3 - 5) / (2 * 0.04)], Cv = [[0.04, 0.01, -1e-3], [0.01, 0.05, -1.2e-3], [-1e-3, -1.2e-3, 1e-4]];
  let v = 0; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) v += g[i] * Cv[i][j] * g[j];
  const D = C._dist('normal'), oc = C.optimalCutoff(r, D, 0.5);
  assert.ok(Math.abs(oc.x - 20) < 1e-12); assert.ok(rel(C.optcutVar(oc.x, r, D, 0.5).variance, v) < 1e-12); assert.ok(Math.abs(C.optcutVarR(r, 0.5) / v - 1) > 0.05);
});

test('R weakness: the fixed-point iteration for the logistic optimal cutoff stops at 1e-8 in the unit of the cutoff', () => {
  let n = 0, worstMain = 0, worstTiny = 0;
  for (const o of ref.fits) { const c = o.converged, ex = o.exact; if (!c || !ex || o.distr !== 'logistic' || !Number.isFinite(nn(c.optcut)) || ex.optcut == null) continue; n++;
    const F = fromR(o), e = Math.abs((o['log.cutoff'] ? Math.log(c.optcut) : c.optcut) - ex.optcut) * Math.max(F.regr.beta0, F.regr.beta1);
    if (o.set === 'simA.x1e-4') worstTiny = Math.max(worstTiny, e); else worstMain = Math.max(worstMain, e); }
  assert.ok(n > 100); assert.ok(worstMain < 1e-6, 'ordinary units ' + worstMain); assert.ok(worstTiny > 5e-6 && worstTiny < 1e-3, 'tiny units ' + worstTiny);
});

test('diagstats and ciYouden: values at chosen cutoffs, at a sensitivity, at a specificity, with prevalences', () => {
  let n = 0; let w = 0, wy = 0;
  const chk = (R, P) => { assert.ok(!R.error, String(R.error)); assert.equal(R.cutoff.length, P.length);
    R.cutoff.forEach((cu, i) => { const p = P[i]; w = Math.max(w, rel(cu, p.cutoff), rel(R.Sens[i], p.Sens), rel(R.seSens[i], p.seSens), rel(R['lower.Sens'][i], p.lowerSens), rel(R['upper.Sens'][i], p.upperSens), rel(R.Spec[i], p.Spec), rel(R.seSpec[i], p.seSpec),
      rel(R['lower.Spec'][i], p.lowerSpec), rel(R['upper.Spec'][i], p.upperSpec), rel(R.PPV[i], p.PPV), rel(R.NPV[i], p.NPV), rel(R.PD[i], p.PD), rel(R['dens.nondiseased'][i], p.densNondiseased), rel(R['dens.diseased'][i], p.densDiseased)); }); };
  // diagstats() has its own level argument (default 0.95) and does not take the level of the fit, so R's values here are 95% intervals
  for (const o of ref.fits) { const q = o.stats; if (!q) continue; n++; const F = Object.assign(fromR(o), { level: 0.95 }), Fy = fromR(o);
    chk(q.at, C.diagstats(F, { cutoffs: q.cutoffs, prevalence: 0.1 })); chk(q.sens, C.diagstats(F, { sens: 0.9 })); chk(q.spec, C.diagstats(F, { spec: 0.95 }));
    chk(q.both, C.diagstats(F, { cutoffs: [q.cutoffs[1]], sens: 0.8, spec: 0.7, prevalence: [0.05, 0.2, 0.5] }));
    const S = C.summarise(F); if (Number.isFinite(S.optcutR.internal)) chk(q.default, C.statsAt(F, [S.optcutR.internal], NaN, true)); else assert.ok(q.default.error || Number.isNaN(nn(q.default.cutoff[0])));
    C.diagstats(Fy, { cutoffs: q.cutoffs }).forEach((p, i) => { wy = Math.max(wy, rel(q.youden.TE[i], p.youden), rel(q.youden.seTE[i], p.seYouden), rel(q.youden.lower[i], p.lowerYouden), rel(q.youden.upper[i], p.upperYouden)); }); }
  assert.equal(n, 268); assert.ok(w < 1e-11, 'diagstats ' + w); assert.ok(wy < 1e-11, 'youden ' + wy);
});

test('R weakness: lmer with its default settings stops short of the minimum, or in another local minimum', () => {
  let n = 0; const over = { 1e-6: 0, 1e-2: 0, 1: 0 }; let local = 0, worst = 0, optShift = 0, warned = 0;
  for (const o of main) { if (!o.polish || !o.shipped) continue; n++; const g = o.polish['shipped.gap']; worst = Math.max(worst, g); for (const t of Object.keys(over)) if (g > Number(t)) over[t]++;
    if (o.polish.localMinima > 1) local++;
    if (o.msgs.some((m) => /failed to converge|unable to evaluate|nearly unidentifiable|Hessian is numerically singular/.test(m))) warned++;
    if (o.converged && Number.isFinite(nn(o.shipped.optcut)) && Number.isFinite(nn(o.converged.optcut))) optShift = Math.max(optShift, rel(o.shipped.optcut, o.converged.optcut)); }
  assert.equal(n, 662); assert.equal(over[1e-6], 248); assert.equal(over[1e-2], 60); assert.equal(over[1], 8); assert.equal(local, 151); assert.equal(warned, 69);
  assert.ok(worst > 5 && worst < 10, 'worst gap ' + worst); assert.ok(optShift > 0.1, 'optimal cutoff shift ' + optShift);
});

test('unit of the cutoff: the page gives the same model after multiplying the cutoff by 1000 or 0.0001; R\'s default fit does not', () => {
  let n = 0, wPage = 0, wR = 0, rWarn = 0;
  for (const o of ref.fits) { const s = ref.sets[o.set]; if (!s.scaleOf || !o.polish) continue; const base = ref.fits.find((b) => b.set === s.scaleOf && b.model === o.model && b.distr === o.distr && b.equalvar === o.equalvar && b.weights === o.weights && b.lambda === o.lambda && b.incr === o.incr && b.level === o.level);
    assert.ok(base && base.polish, o.set + ' ' + o.model); n++; const F = pageFit(o), B = pageFit(base), f = s.factor;
    wPage = Math.max(wPage, Math.abs(F.remlCrit - 2 * (F.coef.length - 2) * Math.log(f) - B.remlCrit) / (1 + Math.abs(B.remlCrit)), rel(F.regr.alpha0, B.regr.alpha0), rel(F.regr.beta0 * f, B.regr.beta0), rel(F.regr.beta1 * f, B.regr.beta1), rel(F.regr.varBeta0 * f * f, B.regr.varBeta0));
    if (o.shipped && base.shipped) wR = Math.max(wR, rel(o.shipped.regr.beta0 * f, base.shipped.regr.beta0), rel(o.shipped.regr.alpha0, base.shipped.regr.alpha0));
    if (o.msgs.some((m) => /very different scales|failed to converge|unable to evaluate/.test(m))) rWarn++; }
  assert.equal(n, 64); assert.ok(wPage < 1e-6, 'page ' + wPage); assert.ok(wR > 0.1, 'R ' + wR); assert.equal(rWarn, 64);
});

test('where R stops, the page refuses with a reason, and nowhere else', () => {
  const kinds = {}; let agree = 0;
  for (const o of ref.fits) { if (!o.error) continue; const k = o.error.slice(0, 44); kinds[k] = (kinds[k] || 0) + 1; const F = pageFit(o);
    if (F.refusal) { agree++; continue; } const S = C.summarise(F);
    if (o['converged.error'] || !o.converged) { assert.ok(S.refused, `${o.set} ${o.model} ${o.distr} ${o.equalvar}: R stops (${o.error.slice(0, 40)}), page runs`); agree++; } }
  assert.deepEqual(kinds, { 'Estimated distribution of diseased patients ': 6, 'Regression yields a negative correlation bet': 32, "NA/NaN/Inf in 'y'": 2, '0 (non-NA) cases': 1, 'Model cannot be use with a single cutoff. Co': 1 }); assert.equal(agree, 42);
  for (const o of ref.fits) { if (o.error || !o.converged) continue; const F = pageFit(o); assert.ok(!F.refusal && !C.summarise(F).refused, `${o.set} ${o.model} ${o.distr}: R runs, page refuses`); }
  // reversed marker: the reason names the remedy
  const rev = C.analyse(rowsOf('simA.reversed'), { model: 'CICS' }); assert.match(rev.refused, /multiply the values by -1/);
  assert.throws(() => C.fit(rowsOf('simA').map((r) => Object.assign({}, r, { cutoff: 20 })), {}), /same cutoff/);
  assert.throws(() => C.fit(rowsOf('simF'), { incr: 0 }), /increment/);
  assert.throws(() => C.fit(rowsOf('simA'), { logCutoff: true, model: 'XX' }), /model must be/);
  assert.throws(() => C.fit(rowsOf('simA.reversed'), { logCutoff: true }), /no logarithm/);
  assert.throws(() => C.fit(rowsOf('simA'), { lambda: 1 }), /lambda/);
});

test('data box: column order from a heading line, diagmeta\'s column names, decimal commas, refusals', () => {
  const a = C.parse('study, cutoff, TP, FP, FN, TN\nA, 10, 5, 3, 2, 20\nA, 12.5, 4, 2, 3, 21');
  assert.deepEqual(a, [{ study: 'A', cutoff: 10, TP: 5, FP: 3, FN: 2, TN: 20 }, { study: 'A', cutoff: 12.5, TP: 4, FP: 2, FN: 3, TN: 21 }]);
  assert.deepEqual(C.parse('A, 10, 5, 3, 2, 20\nA, 12.5, 4, 2, 3, 21'), a);
  assert.deepEqual(C.parse('cutpoint;tpos;fneg;fpos;tneg;studlab\n10;5;2;3;20;A\n12,5;4;3;2;21;A'), a);
  assert.deepEqual(C.parse('study\tcutoff\tTP\tFP\tFN\tTN\nA\t10\t5\t3\t2\t20\nA\t12,5\t4\t2\t3\t21'), a);
  assert.throws(() => C.parse('A, 12,5, 4, 2, 3, 21\nA, 10, 5, 3, 2, 20'), /7 values|decimal comma/);
  assert.throws(() => C.parse('A, 10, 5, x, 2, 20'), /not a number \(FP\)/);
  assert.throws(() => C.parse('A, 10, 5.5, 3, 2, 20'), /whole number/);
  assert.throws(() => C.parse('study, cutoff, TP, FP, FN\nA, 10, 5, 3, 2'), /no column for TN/);
  assert.throws(() => C.parse('   '), /No data/);
});

test('examples of the panel are the data R was run on; R code and CSV carry the analysis', () => {
  for (const id of ['schneider.log', 'simA', 'simD']) { assert.deepEqual(C.EXAMPLES[id].rows, ref.sets[id].rows); assert.equal(C.EXAMPLES[id].log, ref.sets[id].logCutoff); }
  const rows = rowsOf('schneider.log'), opts = { distr: 'logistic', model: 'CICS', equalvar: false, logCutoff: true, weights: 'invvar', lambda: 0.5, level: 0.95, incr: 0.5 }, q = { cutoffs: [25, 50], prevalence: 0.1, sens: 0.9 };
  const code = C.rCode(rows, opts, q);
  assert.match(code, /diagmeta\(TP, FP, TN, FN, cutoff, studlab = study, data = dat,/); assert.match(code, /distr = "logistic", model = "CICS", equalvar = FALSE, lambda = 0.5,/);
  assert.match(code, /log.cutoff = TRUE, method.weights = "invvar", level = 0.95, incr = 0.5\)/); assert.match(code, /diagstats\(fit, c\(25, 50\), prevalence = 0.1\)/); assert.match(code, /diagstats\(fit, sens = 0.9, prevalence = 0.1\)/);
  const res = C.analyse(rows, opts), csv = C.toCSV({ res, stats: C.diagstats(res.fit, q) });
  assert.match(csv, /^section,quantity,value,lower,upper\n/); assert.ok(csv.includes('optimal cutoff,"cutoff",' + res.optcut.value + ',' + res.optcut.lower + ',' + res.optcut.upper));
  assert.ok(csv.includes('cutoff 25,"sensitivity",')); assert.ok(csv.includes('AUC,"AUC (exact area)",' + res.aucExact));
  // the help-page example of diagmeta
  const o = ref.fits.find((f) => f.set === 'schneider.log' && f.model === 'CICS' && f.distr === 'logistic' && !f.equalvar && f.weights === 'invvar' && f.lambda === 0.5 && f.level === 0.95 && f.incr === 0.5);
  assert.ok(rel(o.converged.optcut, res.optcutR.optcut) < 1e-6); assert.ok(rel(o.converged.AUCSens, res.auc.AUC) < 1e-6); assert.ok(Math.abs(o.converged.AIC - res.fit.AIC) < 1e-6);
});
