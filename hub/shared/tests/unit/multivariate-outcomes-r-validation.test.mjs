// multivariate-outcomes: the REML / ML fit of shared/multivariate-outcomes.js against the exact optimum computed in R.
//
// multivariate-outcomes-r-validation.R writes the criterion and its exact matrix gradient, minimises over
// Sigma = L L' from many starts (BFGS on the exact gradient, then Newton) and certifies the optimum in Sigma-space by
// the Kuhn-Tucker conditions of the positive-semi-definite cone (G Sigma = 0, G positive semi-definite). metafor
// rma.mv(struct = "UN") and mvmeta are run on the same data and their log-likelihoods recorded beside it.
// Corpus: mvmeta hsls, berkey98, fibrinogen, hyp, p53; metadat dat.ishak2007 (two within-study correlation models);
// 24 simulated datasets with 2 to 5 outcomes, 4 to 35 studies, missing outcomes, rank-1 and zero-variance truths, and
// outcomes on scales from 1e-3 to 1e2. The app's own fixture is scored at 1e-3 x SE and 1e-4 on the log-likelihood;
// this one at the tolerances in TOL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.join(here, '..', '..', '..', '..', 'shared', 'multivariate-outcomes.js'));
const FX = JSON.parse(readFileSync(path.join(here, 'multivariate-outcomes-r-validation.json'), 'utf8'));

// logLik absolute; mu, CI and PI bounds in units of the R standard error; se relative; tau in units of
// max(tau, se); Sigma entries in units of se_j se_l; BoS in percentage points.
const TOL = { logLik: 1e-8, mu: 1e-6, se: 1e-6, tau: 1e-5, sigma: 1e-4, pi: 1e-5, bos: 1e-4 };

test('the R reference satisfies the exact optimality conditions on every dataset', () => {
  const names = Object.keys(FX.cases);
  assert.ok(names.length >= 31, `datasets: ${names.length}`);
  for (const nm of names) for (const m of ['REML', 'ML']) {
    const R = FX.cases[nm].fits[m].exact;
    assert.ok(R.grad_theta < 1e-8, `${nm} ${m}: gradient ${R.grad_theta}`);
    assert.ok(R.kkt_GS < 1e-7 * Math.max(1, R.kkt_maxEigG), `${nm} ${m}: G Sigma ${R.kkt_GS}`);
    assert.ok(R.kkt_minEigG > -1e-7 * Math.max(1, R.kkt_maxEigG), `${nm} ${m}: min eigenvalue of G ${R.kkt_minEigG}`);
    assert.ok(Math.min(...R.eigSigma) > -1e-10 * Math.max(...R.eigSigma, 1e-300), `${nm} ${m}: Sigma not PSD`);
  }
});

test('neither R package reaches a higher log-likelihood than the exact optimum', () => {
  let nMf = 0, nMv = 0; const below = [];
  for (const [nm, c] of Object.entries(FX.cases)) for (const m of ['REML', 'ML']) {
    const f = c.fits[m], ll = f.exact.logLik;
    if (f.metafor.ok && f.metafor.minEigSigma > -1e-8) { nMf++; assert.ok(f.metafor.logLik <= ll + 1e-7, `${nm} ${m}: metafor ${f.metafor.logLik} > ${ll}`); if (f.metafor.logLik < ll - 1e-4) below.push(`${nm} ${m} metafor ${(f.metafor.logLik - ll).toExponential(2)}`); }
    if (f.mvmeta.ok && f.mvmeta.logLik_exactform != null) { nMv++; assert.ok(f.mvmeta.logLik_exactform <= ll + 1e-7, `${nm} ${m}: mvmeta ${f.mvmeta.logLik_exactform} > ${ll}`); if (f.mvmeta.logLik_exactform < ll - 1e-4) below.push(`${nm} ${m} mvmeta ${(f.mvmeta.logLik_exactform - ll).toExponential(2)}`); }
  }
  console.log(`metafor fits compared: ${nMf}; mvmeta fits compared: ${nMv}; package fits more than 1e-4 below the exact optimum: ${below.length ? below.join('; ') : 'none'}`);
  assert.ok(nMf >= 50 && nMv >= 50);
});

test('the app reaches the exact optimum and reports the same estimates, SEs, tau, Sigma, CIs, prediction intervals and BoS', () => {
  let n = 0; const fail = [], max = {};
  const chk = (id, q, d, tol) => { n++; if (Number.isFinite(d)) max[q] = Math.max(max[q] || 0, d); if (!(d <= tol)) fail.push(`${id} ${q}: ${d}`); };
  for (const [nm, c] of Object.entries(FX.cases)) for (const m of ['REML', 'ML']) {
    const R = c.fits[m].exact, A = E.fit(c, { method: m }), id = `${nm}/${m}`, p = c.outcomes.length;
    if (!A.ok) { n++; fail.push(`${id}: app refused (${A.error})`); continue; }
    chk(id, 'logLik', Math.abs(A.logLik - R.logLik), TOL.logLik);
    for (let j = 0; j < p; j++) {
      const o = A.outcomes[j], se = R.se[j];
      chk(id, 'mu', Math.abs(o.mu - R.mu[j]) / se, TOL.mu);
      chk(id, 'se', Math.abs(o.se / se - 1), TOL.se);
      chk(id, 'tau', Math.abs(o.tau - R.tau[j]) / Math.max(R.tau[j], se), TOL.tau);
      chk(id, 'ci', Math.max(Math.abs(o.ci_lb - R.ci_lb[j]), Math.abs(o.ci_ub - R.ci_ub[j])) / se, TOL.mu);
      chk(id, 'pi', Math.max(Math.abs(o.pi_lb - R.pi_lb[j]), Math.abs(o.pi_ub - R.pi_ub[j])) / se, TOL.pi);
      chk(id, 'bos', Math.abs(o.bos - R.bos[j]), TOL.bos);
      assert.equal(o.k, c.kj[j]);
      for (let l = 0; l < p; l++) chk(id, 'Sigma', Math.abs(A.Sigma[j][l] - R.Sigma[j][l]) / (se * R.se[l]), TOL.sigma);
      for (let l = 0; l < p; l++) chk(id, 'vcov', Math.abs(A.vcov[j][l] - R.vcov[j][l]) / (se * R.se[l]), TOL.se);
    }
  }
  console.log(`multivariate-outcomes vs exact R optimum: ${n - fail.length}/${n} checks on ${Object.keys(FX.cases).length} datasets x 2 methods; max differences ${JSON.stringify(max)}`);
  assert.deepEqual(fail.slice(0, 40), []);
});
