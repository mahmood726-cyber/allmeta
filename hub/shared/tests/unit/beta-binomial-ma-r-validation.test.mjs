// beta-binomial-ma: the engine (shared/beta-binomial-ma.js) against an exact-derivative R reference.
//
// beta-binomial-ma-r-validation.R writes the log-likelihood, gradient and Hessian out exactly, refines the maximum by
// Newton until the gradient is ~1e-12, decides the rho = 0 boundary by the exact Kuhn-Tucker condition, takes the SE
// from the exact Hessian and finds the profile-likelihood limits as exact roots. Its output is the fixture
// beta-binomial-ma-r-validation.json (R 4.5.1; self-checked there against numDeriv, the lbeta form and stats::glm).
// The app's own oracle (beta-binomial-ma/tests/oracle.R) uses a rho grid, BFGS and a numerical Hessian, and is scored
// at 1e-5 (estimates), 1e-3 (SE) and 1e-4 (profile limits); this check is scored at the tolerances below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const E = require(path.join(here, '..', '..', '..', '..', 'shared', 'beta-binomial-ma.js'));
const FX = JSON.parse(readFileSync(path.join(here, 'beta-binomial-ma-r-validation.json'), 'utf8'));

const TOL = { est: 2e-8, ll: 1e-9, seRel: 1e-6, prof: 2e-7, lr: 1e-7, pRel: 1e-6 };
const inf = (v) => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
// A dataset with no event in any arm has no maximum-likelihood estimate (the likelihood rises to 1 as the baseline
// risk goes to 0; the R "fit" stops at log-likelihood ~ -1e-13 with SEs in the millions). The app must refuse it.
const noEvents = (c) => c.rows.every((r) => r[0] === 0 && r[2] === 0);
const rowsOf = (c) => c.rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));

export function compare(engine) {
  const out = { n: 0, fail: [], max: {} };
  const chk = (c, q, a, r, tol, rel) => {
    out.n++;
    const d = (a === r) ? 0 : rel ? Math.abs(a - r) / Math.max(Math.abs(r), 1e-300) : Math.abs(a - r);
    if (Number.isFinite(d)) out.max[q] = Math.max(out.max[q] || 0, d);
    if (!(d <= tol)) out.fail.push(`${c.name} ${q}: app ${a} R ${r} (diff ${d})`);
  };
  for (const c of FX.cases) {
    const R = c.ref, A = engine.fit(rowsOf(c));
    if (noEvents(c)) { out.n++; if (A.ok) out.fail.push(`${c.name}: app fitted data with no events`); continue; }
    if (!A.ok) { out.n++; out.fail.push(`${c.name}: app refused (${A.error})`); continue; }
    chk(c, 'boundary', A.boundary ? 1 : 0, R.boundary ? 1 : 0, 0);
    chk(c, 'loglik', A.loglik, R.ll, TOL.ll * Math.max(1, Math.abs(R.ll)));
    chk(c, 'b1', A.theta, R.b1, TOL.est); chk(c, 'b0', A.b0, R.b0, TOL.est); chk(c, 'rho', A.rho, R.rho, TOL.est);
    chk(c, 'se_b1', A.se_theta, R.se_b1, TOL.seRel, true); chk(c, 'se_b0', A.se_b0, R.se_b0, TOL.seRel, true);
    if (!R.boundary) chk(c, 'se_rho', A.se_rho, R.se_rho, 1e-5, true);
    chk(c, 'z', A.z, R.z, 1e-6, true);
    chk(c, 'p_wald', A.p_wald, R.p_wald, TOL.pRel, true);
    chk(c, 'profile_lo', A.profile.lo, inf(R.prof_lo), TOL.prof); chk(c, 'profile_hi', A.profile.hi, inf(R.prof_hi), TOL.prof);
    chk(c, 'lr0', A.profile.lr0, R.lr0, TOL.lr * Math.max(1, R.lr0)); chk(c, 'p_lr', A.profile.p_lr, R.p_lr, 1e-5, true);
    chk(c, 'binomial b1', A.binomial.theta, R.bin_b1, TOL.est); chk(c, 'binomial se', A.binomial.se_theta, R.bin_se, TOL.seRel, true);
    chk(c, 'binomial loglik', A.binomial.loglik, R.bin_ll, TOL.ll * Math.max(1, Math.abs(R.bin_ll)));
  }
  return out;
}

test('the R reference is at an exact stationary point and passes its own cross-checks', () => {
  assert.ok(FX.cases.length >= 69, `cases: ${FX.cases.length}`);
  for (const c of FX.cases) {
    const R = c.ref;
    if (noEvents(c)) { assert.ok(R.ll > -1e-9 && R.se_b1 > 1e3, `${c.name}: expected a divergent R fit`); continue; }
    assert.ok(R.gradmax < 1e-6, `${c.name}: gradient ${R.gradmax}`);
    // Kuhn-Tucker at the binomial fit: the score in gamma is <= 0 exactly when rho = 0 is the maximum
    if (R.boundary) assert.ok(R.kkt_gamma0 <= 1e-9, `${c.name}: boundary but score ${R.kkt_gamma0}`);
    // binomial contrast against stats::glm
    assert.ok(Math.abs(R.bin_b1 - R.glm_b1) < 1e-8 && Math.abs(R.bin_se - R.glm_se) < 1e-7 * R.glm_se && Math.abs(R.bin_ll - R.glm_ll) < 1e-8 * Math.max(1, Math.abs(R.glm_ll)), `${c.name}: glm`);
    // product form against the lbeta form (loses digits as rho -> 0, hence the loose bound)
    assert.ok(Math.abs(R.ll - R.ll_lbeta) < 1e-5 * Math.max(1, Math.abs(R.ll)), `${c.name}: lbeta form ${R.ll_lbeta} vs ${R.ll}`);
    if (R.nd_hess != null) assert.ok(R.nd_hess < 1e-4, `${c.name}: Hessian vs numDeriv ${R.nd_hess}`);
  }
});

test('the app never has a lower log-likelihood than the exact R optimum, and no higher one beyond rounding', () => {
  for (const c of FX.cases) {
    const A = E.fit(rowsOf(c), { profile: false });
    if (noEvents(c)) { assert.equal(A.ok, false, `${c.name}: app fitted data with no events`); continue; }
    assert.ok(A.ok, `${c.name}: ${A.error}`);
    assert.ok(Math.abs(A.loglik - c.ref.ll) <= 1e-9 * Math.max(1, Math.abs(c.ref.ll)), `${c.name}: app ${A.loglik} R ${c.ref.ll}`);
  }
});

test('estimates, SEs, Wald and LR tests, profile limits and the binomial contrast match R', () => {
  const r = compare(E);
  console.log(`beta-binomial-ma vs exact R: ${r.n - r.fail.length}/${r.n} checks on ${FX.cases.length} datasets; max differences ${JSON.stringify(r.max)}`);
  assert.deepEqual(r.fail, []);
});
