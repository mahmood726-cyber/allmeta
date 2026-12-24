// living-meta vs R on REAL data: the checks of living-meta-r-validation.test.mjs, run over 46 published data sets of the
// metadat package (binary, continuous, correlation, proportion, given yi/vi; k = 6 to 186) against metafor 4.8 / meta 8.3
// (living-meta-real-corpus-r-validation.R). The seeded corpus is the stress test; this is the check on data as people have it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const J = JSON.parse(readFileSync(new URL('./living-meta-real-corpus-r-validation.json', import.meta.url), 'utf8'));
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
  assert.equal(J.cases.length, 46); assert.equal(J.datasets.length, 46);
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
  done(886);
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
  done(421);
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
  done(133);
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
  done(110);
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
  done(62);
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
  assert.ok(n > 300, `${n} k0 comparisons`); assert.ok(degenerate >= 0); done(753);
});

test('Fail-safe N equals fsn(type = "Rosenthal")', () => {
  let n = 0;
  for (const c of J.cases) { if (c.fsn === null) continue; assert.equal(L.failsafeN(c.y, c.v).failsafeN, c.fsn, `case ${c.id}`); n++; }
  assert.ok(n >= 40, `${n} cases`);
});

test('p-curve right-skew tests equal the R implementation', () => {
  const { near, done } = checker('p-curve'); let infZ = 0;
  for (const c of J.cases) {
    const p = L.pCurveAnalysis(c.y, c.v), r = c.pcurve;
    if (r === null) { assert.ok(p.error, `case ${c.id}: fewer than 3 significant results`); continue; }
    assert.equal(p.n_significant, r.n); assert.equal(Math.round(p.prop_below_50 * r.n), r.nbelow);
    near(c.id, 'mean pp', p.mean_pp, r.mean_pp, 1, 1e-10); near(c.id, 'binomial p', p.binomial_p, r.binom, 1, 1e-9);
    // |z| > 38: the p-value is 0 in double precision in R too, so every pp is 0 and R's Z is -Inf (written as null in the fixture)
    if (r.z === null) { assert.equal(p.stouffer_z, -Infinity, `case ${c.id}: R's Stouffer Z is -Inf`); assert.equal(p.stouffer_p, 0); infZ++; continue; }
    near(c.id, 'Stouffer Z', p.stouffer_z, r.z, Math.max(1, Math.abs(r.z)), 1e-7); near(c.id, 'Stouffer p', p.stouffer_p, r.p, Math.max(r.p, 1e-300), 1e-5);
  }
  done(66); assert.ok(infZ >= 1, 'the data include a set whose p-values underflow (crede2010)');
});

