// living-meta vs R: the statistics library of living-meta/living-meta-complete.html against the archived reference
// living-meta-r-validation.json, written by living-meta-r-validation.R (metafor 4.8-0, meta 8.3-0, R 4.5.1):
// 160 generated datasets (k 2-60, effect scales 1e-3 to 1e3, tau 0-0.8, small-study effects, equal variances,
// identical effects, tied studies) + dat.bcg, dat.yusuf1985, dat.normand1999, dat.molloy2014, dat.raudenbush1985,
// dat.hackshaw1998; 6 datasets with k > 100; 300 effect-size inputs; distribution-function grids.
//
// What the check found
//  Page faults (fixed with this check; each test below failed before):
//   1. I2 confidence interval (I2_ci / I2_Q_ci): not the Higgins-Thompson interval it was labelled as (wrong SE, applied
//      to H^2 instead of H, [0, 100] whenever Q <= df). Now equal to meta's lower.I2 / upper.I2.
//   2. hedgesG: approximate J and a different variance while labelled "matches escalc(SMD)" (variance up to 67% off for
//      n = 2 + 2). Now escalc's exact J and variance.
//   3. riskDifference: no continuity correction while labelled "matches escalc(RD)" (0/5 vs 6/6: -1, variance 0;
//      escalc -0.845, 0.0221). Now escalc's default (1/2 added when a cell is zero).
//   4. Identical effects: Begg's tau and the trim-and-fill k0 were rounding noise (tau = -1 "significant"; k0 = 4, or
//      "did not converge"). Now: no asymmetry detectable, k0 = 0.
//  Where R is the one that is off (page held to the exact optimum instead):
//   5. rma(method = "REML" / "ML") with its default convergence threshold (absolute 1e-5 on tau2) stops far from the
//      optimum for effects in small units; with a scaled threshold REML agrees with the exact score root to 1e-11.
//      ML with the scaled threshold still ends away from the best root in a few datasets. rma(method = "PM") is off
//      or fails on some small-unit datasets. The page equals the exact root in every case (1e-12).
//   6. trimfill refits the filled data at the default threshold, so its REML estimate carries that error; the page
//      equals the pool of R's filled data at the exact REML tau2.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const J = JSON.parse(readFileSync(new URL('./living-meta-r-validation.json', import.meta.url), 'utf8'));
const L = loadPage('living-meta/living-meta-complete.html', { shared: ['shared/ma-core.js', 'shared/upper-tail.js'] }).ctx.LMA;
const scaleOf = c => Math.sqrt(Math.max(...c.v));
const identical = c => c.y.every(y => y === c.y[0]);

function checker(name) {
  const st = { n: 0, max: 0 };
  const near = (id, label, got, want, scale, tol) => {
    assert.ok(typeof got === 'number' && Number.isFinite(got), `${name} case ${id} ${label}: page gives ${got}, R ${want}`);
    const e = Math.abs(got - want) / scale; st.n++; if (e > st.max) st.max = e;
    assert.ok(e <= tol, `${name} case ${id} ${label}: page ${got} vs R ${want} (scaled difference ${e})`);
  };
  const done = min => { assert.ok(st.n >= min, `${name}: only ${st.n} comparisons`); console.log(`# ${name}: ${st.n} values, max scaled difference ${st.max.toExponential(2)}`); };
  return { near, done };
}

test('fixture', () => {
  assert.equal(J.cases.length, 166); assert.equal(J.large.length, 6); assert.equal(J.es.length, 300);
  assert.match(J.metafor, /^4\.8/); assert.match(J.meta, /^8\.3/);
});

test('FE, DL, HE, SJ: estimate, SE, CI, tau2, I2, Q and its p equal rma()', () => {
  const { near, done } = checker('pooling');
  for (const c of J.cases) for (const m of ['FE', 'DL', 'HE', 'SJ']) {
    const r = c[m], f = L.metaAnalysis(c.y, c.v, { method: m }), s = scaleOf(c), id = c.id + ' ' + m;
    near(id, 'estimate', f.estimate, r.est, s, 1e-9); near(id, 'se', f.se, r.se, s, 1e-9);
    near(id, 'ci_lower', f.ci_lower, r.lo, s, 1e-7); near(id, 'ci_upper', f.ci_upper, r.hi, s, 1e-7);
    near(id, 'tau2', f.tau2, r.tau2, s * s, 1e-9);
    if (r.I2 !== null) near(id, 'I2', f.I2, r.I2, 1, 1e-8);
    near(id, 'Q', f.Q, r.Q, Math.max(1, r.Q), 1e-10); near(id, 'pvalue_Q', f.pvalue_Q, r.Qp, Math.max(r.Qp, 1e-300), 1e-8);
  }
  done(4000);
});

test('REML, ML, PM: tau2 is the exact root; estimate, SE and I2 follow from it', () => {
  const { near, done } = checker('REML/ML/PM vs exact');
  const off = { REML: 0, ML: 0, PM: 0, REMLdefault: 0, MLdefault: 0, PMfail: 0 }; let remlMax = 0;
  for (const c of J.cases) for (const m of ['REML', 'ML', 'PM']) {
    const r = c[m], f = L.metaAnalysis(c.y, c.v, { method: m }), s = scaleOf(c), id = c.id + ' ' + m;
    near(id, 'tau2', f.tau2, r.tau2_exact, s * s, 1e-10);
    near(id, 'estimate', f.estimate, r.est_exact, s, 1e-10); near(id, 'se', f.se, r.se_exact, s, 1e-10);
    if (r.I2_exact !== null) near(id, 'I2', f.I2, r.I2_exact, 1, 1e-7);
    // what the package returned, against the same exact root
    if (r.tau2 === undefined || r.tau2 === null) { if (m === 'PM') off.PMfail++; continue; }
    const d = Math.abs(r.tau2 - r.tau2_exact) / s / s;
    if (m === 'REML') remlMax = Math.max(remlMax, d);
    if (d > 1e-6) off[m]++;
    if (r.tau2_default !== null && r.tau2_default !== undefined && Math.abs(r.tau2_default - r.tau2_exact) / s / s > 1e-6) off[m + 'default']++;
  }
  done(1900);
  console.log(`# rma vs exact root (differences above 1e-6 of the data scale, of 166): REML scaled threshold ${off.REML} (max ${remlMax.toExponential(1)}), REML default ${off.REMLdefault}, ML scaled threshold ${off.ML}, ML default ${off.MLdefault}, PM ${off.PM} (+ ${off.PMfail} not fitted)`);
  assert.ok(remlMax < 1e-9, 'rma REML with a scaled threshold agrees with the exact root');
  assert.ok(off.REMLdefault > 0 && off.PM + off.PMfail > 0, 'the package defaults are off on some small-unit datasets (documented above)');
});

test('I2 confidence interval equals the Higgins-Thompson interval of meta', () => {
  const { near, done } = checker('I2 interval');
  for (const c of J.cases) {
    const f = L.metaAnalysisDL(c.y, c.v), r = c.I2ci;
    if (r.lo === null) { assert.equal(f.I2_ci.lower, null, `case ${c.id}: no interval in R (k = 2, Q <= 2)`); assert.equal(f.I2_ci.upper, null); continue; }
    near(c.id, 'I2 lower', f.I2_ci.lower, r.lo, 1, 1e-6); near(c.id, 'I2 upper', f.I2_ci.upper, r.hi, 1, 1e-6);
    const g = L.metaAnalysis(c.y, c.v, { method: 'REML' });
    near(c.id, 'I2_Q lower (REML result)', g.I2_Q_ci.lower, r.lo, 1, 1e-6); near(c.id, 'I2_Q upper (REML result)', g.I2_Q_ci.upper, r.hi, 1, 1e-6);
  }
  done(600);
});

test('Egger test equals regtest(model = "lm", predictor = "sei")', () => {
  const { near, done } = checker('Egger');
  for (const c of J.cases) {
    if (c.y.length < 3 || identical(c)) continue;                // identical effects: lm() itself warns "essentially perfect fit"
    const e = L.eggerTest(c.y, c.v), r = c.egger;
    if (r === null || r.intercept === null || r.se === null) { assert.equal(e.estimable, false, `case ${c.id}: R has no test (equal variances)`); assert.equal(e.pvalue, null); assert.equal(e.intercept, null); continue; }
    near(c.id, 'intercept', e.intercept, r.intercept, Math.max(1, Math.abs(r.intercept)), 1e-9);
    near(c.id, 'se', e.se_intercept, r.se, r.se, 1e-9); near(c.id, 't', e.t, r.t, Math.max(1, Math.abs(r.t)), 1e-9);
    near(c.id, 'p', e.pvalue, r.p, 1, 1e-9); assert.equal(e.df, r.df);
  }
  done(500);
});

test('Begg test equals ranktest(exact = FALSE); no test where R has none', () => {
  const { near, done } = checker('Begg');
  let none = 0;
  for (const c of J.cases) {
    if (c.y.length < 3) continue;
    const b = L.beggTest(c.y, c.v), r = c.begg;
    // identical effects: every deviation is zero up to rounding, so any tau R reports there is noise
    if (r === null || r.tau === null || identical(c)) { none++; assert.equal(b.tau, 0, `case ${c.id}: R gives no tau`); assert.equal(b.pvalue, 1); assert.match(b.interpretation, /No asymmetry detectable/); continue; }
    near(c.id, 'tau', b.tau, r.tau, 1, 1e-12); near(c.id, 'p', b.pvalue, r.p, 1, 1e-10);
  }
  assert.ok(none >= 5); done(280);
});

test('Trim and fill equals trimfill(): k0, filled estimate and SE (L0/R0, both sides, FE/DL/REML)', () => {
  const { near, done } = checker('trim and fill');
  let n = 0, degenerate = 0;
  for (const c of J.cases) {
    if (c.y.length < 3) continue;
    const s = scaleOf(c);
    for (const t of c.trimfill) {
      const f = L.trimAndFill(c.y, c.v, { method: t.method, side: t.side, estimator: t.estimator }), id = `${c.id} ${t.method} ${t.side} ${t.estimator}`;
      if (identical(c)) { degenerate++; assert.equal(f.k0, 0, `case ${id}: identical effects`); continue; }   // R's k0 there is rounding noise
      if (t.r === null) continue;                                                                            // rma did not converge
      assert.equal(f.k0, t.r.k0, `case ${id}: k0`); n++;
      const exact = t.method === 'REML';
      near(id, 'estimate', f.estimate_adjusted, exact ? t.r.est_exact : t.r.est, s, 1e-9);
      near(id, 'se', f.se_adjusted, exact ? t.r.se_exact : t.r.se, s, 1e-9);
    }
  }
  assert.ok(n > 1700, `${n} k0 comparisons`); assert.ok(degenerate >= 36); done(3400);
});

test('Fail-safe N equals fsn(type = "Rosenthal")', () => {
  let n = 0;
  for (const c of J.cases) { if (c.fsn === null) continue; assert.equal(L.failsafeN(c.y, c.v).failsafeN, c.fsn, `case ${c.id}`); n++; }
  assert.ok(n >= 160, `${n} cases`);
});

test('p-curve right-skew tests equal the R implementation', () => {
  const { near, done } = checker('p-curve');
  for (const c of J.cases) {
    const p = L.pCurveAnalysis(c.y, c.v), r = c.pcurve;
    if (r === null) { assert.ok(p.error, `case ${c.id}: fewer than 3 significant results`); continue; }
    assert.equal(p.n_significant, r.n); assert.equal(Math.round(p.prop_below_50 * r.n), r.nbelow);
    near(c.id, 'mean pp', p.mean_pp, r.mean_pp, 1, 1e-10); near(c.id, 'binomial p', p.binomial_p, r.binom, 1, 1e-9);
    near(c.id, 'Stouffer Z', p.stouffer_z, r.z, Math.max(1, Math.abs(r.z)), 1e-7); near(c.id, 'Stouffer p', p.stouffer_p, r.p, Math.max(r.p, 1e-300), 1e-5);
  }
  done(300);
});

test('k > 100 (metaAnalysisLarge) equals rma(DL) and rma(FE)', () => {
  const { near, done } = checker('large k');
  J.large.forEach((c, i) => {
    assert.ok(c.y.length > 100);
    for (const m of ['DL', 'FE']) {
      const f = L.metaAnalysisLarge(c.y, c.v, { method: m }), r = c[m];
      assert.equal(f.optimized, true);
      near(i, m + ' estimate', f.estimate, r.est, 1, 1e-10); near(i, m + ' se', f.se, r.se, 1, 1e-10);
      near(i, m + ' ci_lower', f.ci_lower, r.lo, 1, 1e-7); near(i, m + ' Q', f.Q, r.Q, r.Q, 1e-10); near(i, m + ' p', f.pvalue_Q, r.Qp, Math.max(r.Qp, 1e-300), 1e-8);
      if (m === 'DL') { near(i, 'tau2', f.tau2, r.tau2, 1, 1e-10); near(i, 'I2', f.I2, r.I2, 1, 1e-8); }
    }
  });
  done(60);
});

test('effect sizes equal escalc(): SMD, OR, RR, RD, ZCOR', () => {
  const { near, done } = checker('effect sizes');
  for (const e of J.es) {
    const a = e.in; let f;
    if (e.type === 'SMD') { const r = L.hedgesG(...a); f = [r.g, r.variance]; }
    else if (e.type === 'OR') { const r = L.logOddsRatio(a[0], a[1] - a[0], a[2], a[3] - a[2]); f = [r.logOR, r.variance]; }
    else if (e.type === 'RR') { const r = L.logRiskRatio(...a); f = [r.logRR, r.variance]; }
    else if (e.type === 'RD') { const r = L.riskDifference(...a); f = [r.rd, r.variance]; }
    else { const r = L.fisherZ(...a); f = [r.z, r.variance]; }
    assert.ok(e.yi !== null && e.vi !== null, `${e.type} ${a}: R gives a value`);
    near(e.type + ' ' + a, 'yi', f[0], e.yi, Math.max(1, Math.abs(e.yi)), 1e-9);
    near(e.type + ' ' + a, 'vi', f[1], e.vi, e.vi, 1e-9);
  }
  done(600);
});

test('distribution functions equal R: upper normal, chi-square and t tails, qnorm, binom.test', () => {
  const { near, done } = checker('distributions');
  J.pnormUpper.x.forEach((x, i) => near(x, 'pnormUpper', L.pnormUpper(x), J.pnormUpper.r[i], J.pnormUpper.r[i], 1e-9));
  J.pchisqUpper.x.forEach((x, i) => near(x + '/' + J.pchisqUpper.df[i], 'pchisqUpper', L.pchisqUpper(x, J.pchisqUpper.df[i]), J.pchisqUpper.r[i], Math.max(J.pchisqUpper.r[i], 1e-300), 1e-8));
  J.pt2.t.forEach((t, i) => near(t + '/' + J.pt2.df[i], 'pt2', L.pt2(t, J.pt2.df[i]), J.pt2.r[i], J.pt2.r[i], 1e-9));
  J.qnorm.p.forEach((p, i) => near(p, 'qnorm', L.qnorm(p), J.qnorm.r[i], 1, 1e-7));
  J.binom.x.forEach((x, i) => near(x + '/' + J.binom.n[i], 'binomialTest', L.binomialTest(x, J.binom.n[i], J.binom.p[i]), J.binom.r[i], 1, 1e-9));
  done(180);
});
