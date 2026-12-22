// HTA Pro survival-curve fitting (Survival Analysis panel) against an independent R reference
// (hta-survival-r-validation.R -> hta-survival-r-validation.json; 36 Kaplan-Meier curves x 6 distributions,
// plus survival and density values at 60 fixed parameter sets).
//
// The reference maximises each likelihood, written with base-R densities, from several starts with
// optim/nlminb. flexsurv itself cannot run in webR (compiled code); the generalised gamma uses its
// parameterisation (mu, sigma, Q).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture, relDiff } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');   // the page loads it before the engines
const { SurvivalAnalysisEngine } = loadHTA([...CORE, 'engine/survival.js'], ['SurvivalAnalysisEngine'], { AlmTail });
const fx = readFixture('hta-survival-r-validation.json');
const eng = new SurvivalAnalysisEngine();
const PAR = { exponential: ['lambda'], weibull: ['lambda', 'gamma'], lognormal: ['mu', 'sigma'], loglogistic: ['lambda', 'gamma'], gompertz: ['a', 'b'], gamma: ['mu', 'sigma', 'Q'] };

const kmOf = c => eng.importKaplanMeier(
  c.time.map((t, i) => ({ time: t, survival: c.survival[i], ...(c.atrisk ? { atRisk: c.atrisk[i] } : {}) })),
  c.N === null ? {} : c.atrisk ? { totalPatients: c.N, atRiskProvided: true } : { totalPatients: c.N });
const fitted = fx.cases.map(c => { const km = kmOf(c); return { c, km, fits: eng.fitAllDistributions(km).fits }; });

test('the patient-level rows rebuilt from each curve are the reference rows (patients alive at the end are censored there)', () => {
  for (const { c, km } of fitted) {
    assert.deepEqual(Array.from(km.events, e => [e.time, e.events, e.censored]), c.rows.t.map((t, i) => [t, c.rows.d[i], c.rows.c[i]]), c.id);
    const n = km.events.reduce((s, e) => s + e.events + e.censored, 0);
    assert.equal(n, c.N === null ? 100 : c.N, `${c.id}: every patient is in the likelihood`);
  }
});

test('exponential and Weibull fits are the maximum-likelihood estimates', () => {
  for (const { c, fits } of fitted) for (const n of ['exponential', 'weibull']) {
    const f = fits[n], R = c[n];
    assert.ok(!f.error && f.convergence, `${c.id} ${n} converged`);
    assert.ok(Math.abs(f.logLikelihood - R.ll) <= 1e-9 * Math.max(1, Math.abs(R.ll)), `${c.id} ${n} logLik page ${f.logLikelihood} R ${R.ll}`);
    PAR[n].forEach((k, j) => assert.ok(relDiff(f.parameters[k], R.par[j]) <= 1e-6, `${c.id} ${n} ${k}: page ${f.parameters[k]} R ${R.par[j]}`));
    c.time.forEach((t, i) => assert.ok(Math.abs(f.fitted.survival(t) - R.S[i]) <= 1e-7, `${c.id} ${n} S(${t})`));
  }
});

test('log-normal, log-logistic and Gompertz fits reach the reference optimum', () => {
  for (const { c, fits } of fitted) for (const n of ['lognormal', 'loglogistic', 'gompertz']) {
    const f = fits[n], R = c[n];
    assert.ok(!f.error, `${c.id} ${n} fitted`);
    assert.ok(R.ll - f.logLikelihood <= 1e-7, `${c.id} ${n}: page logLik ${f.logLikelihood} is below R ${R.ll}`);
    assert.ok(f.logLikelihood - R.ll <= 1e-7, `${c.id} ${n}: page logLik ${f.logLikelihood} is above R ${R.ll} (reference not at its optimum)`);
    PAR[n].forEach((k, j) => assert.ok(relDiff(f.parameters[k], R.par[j]) <= 1e-4, `${c.id} ${n} ${k}: page ${f.parameters[k]} R ${R.par[j]}`));
    c.time.forEach((t, i) => assert.ok(Math.abs(f.fitted.survival(t) - R.S[i]) <= 1e-5, `${c.id} ${n} S(${t})`));
  }
});

test('generalised gamma fit is never materially below the reference optimum', () => {
  let ridge = 0;
  for (const { c, fits } of fitted) {
    const f = fits.gamma, R = c.gamma;
    assert.ok(!f.error, `${c.id} fitted`);
    // The fit nests the Weibull (Q = 1) and the log-normal (Q = 0): it can never be worse than either.
    assert.ok(f.logLikelihood >= fits.weibull.logLikelihood - 1e-7, `${c.id}: below its Weibull special case`);
    assert.ok(f.logLikelihood >= fits.lognormal.logLikelihood - 1e-7, `${c.id}: below its log-normal special case`);
    if (Math.abs(R.par[2]) > 10) {
      // Degenerate optimum far out on the ridge sigma * |Q| = constant (four curves). The likelihood is
      // nearly flat along it and neither optimiser pins the point, so only the height is compared.
      ridge++;
      assert.ok(R.ll - f.logLikelihood <= 0.02, `${c.id}: page logLik ${f.logLikelihood} vs R ${R.ll}`);
      assert.ok(Math.abs(f.parameters.Q) > 10, `${c.id}: page found the same far mode (Q ${f.parameters.Q})`);
      continue;
    }
    assert.ok(R.ll - f.logLikelihood <= 1e-6, `${c.id}: page logLik ${f.logLikelihood} is below R ${R.ll}`);
    assert.ok(f.logLikelihood - R.ll <= 1e-6, `${c.id}: page logLik ${f.logLikelihood} is above R ${R.ll}`);
    c.time.forEach((t, i) => assert.ok(Math.abs(f.fitted.survival(t) - R.S[i]) <= 2e-3, `${c.id} S(${t}): page ${f.fitted.survival(t)} R ${R.S[i]}`));
  }
  assert.equal(ridge, 4);
});

test('AIC and BIC use the number of patients, as R AIC() and BIC()', () => {
  for (const { c, fits } of fitted) for (const n of Object.keys(PAR)) {
    const f = fits[n], R = c[n], k = PAR[n].length, N = c.N === null ? 100 : c.N;
    assert.ok(Math.abs(f.aic - (-2 * f.logLikelihood + 2 * k)) <= 1e-9, `${c.id} ${n} AIC`);
    assert.ok(Math.abs(f.bic - (-2 * f.logLikelihood + k * Math.log(N))) <= 1e-9, `${c.id} ${n} BIC`);
    if (n !== 'gamma' || Math.abs(R.par[2]) <= 10) {
      assert.ok(Math.abs(f.aic - R.aic) <= 2e-6, `${c.id} ${n} AIC page ${f.aic} R ${R.aic}`);
      assert.ok(Math.abs(f.bic - R.bic) <= 2e-6, `${c.id} ${n} BIC page ${f.bic} R ${R.bic}`);
    }
  }
});

test('survival and density functions equal R at fixed parameters (all six distributions)', () => {
  for (const g of fx.functions) {
    const d = new eng.distributions[g.dist](...g.par);
    g.t.forEach((t, i) => {
      assert.ok(Math.abs(d.survival(t) - g.S[i]) <= 1e-13, `${g.dist} ${JSON.stringify(g.par)} S(${t}): ${d.survival(t)} vs ${g.S[i]}`);
      assert.ok(relDiff(d.density(t), g.f[i]) <= 1e-11, `${g.dist} ${JSON.stringify(g.par)} f(${t}): ${d.density(t)} vs ${g.f[i]}`);
    });
  }
});
