// mixmeta 1.2.2 register row 1 (fault class A): a fit that stopped short of the optimum is reported as the estimate.
//
// shared/multi-outcome-ma.js (page multi-outcome-ma/) did this when the between-study SDs are hundreds of times the
// within-study SEs and the between-study correlation is at or near +/-1: the REML likelihood is then a long narrow
// ridge, and the coordinate search (K = 2) and the finite-difference Newton search (K >= 3) stopped part-way along
// it. On origin/main 4a5d07e, for the three simulated sets in the fixture:
//   K = 2, tau ~ 200 x SE, rho = -1 : -2logL_R 0.746 above the optimum, tau (31.2, 47.0) where the optimum is (35.7, 53.7)
//   K = 2, tau ~ 200 x SE, rho = +1 : 0.089 above, tau (58.0, 86.8) vs (65.3, 97.6)
//   K = 3, tau ~ 1000 x SE, rank 1  : 50.6 above, tau (170, 251, 214) vs (243, 365, 304)
// The reference optimum is an independent multistart Nelder-Mead search of the exact REML likelihood (two seeds agree);
// mixmeta 1.2.2 with bscov = "unstr" reaches the same log-likelihood in webR (see the fixture's R_check).
// The likelihood below is written out again here, so the test does not rest on the engine's own evaluator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MO = require('../../../../shared/multi-outcome-ma.js');
const fixture = JSON.parse(readFileSync(new URL('./rbug-mixmeta-multi-outcome-ma-reml-ridge.json', import.meta.url), 'utf8'));

function chol(M) {
  const n = M.length, L = M.map(r => r.map(() => 0));
  for (let j = 0; j < n; j++) {
    let s = M[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] ** 2;
    if (!(s > 0)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < n; i++) { let t = M[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  return L;
}
function solve(L, b) {          // (L L')^-1 b
  const n = L.length, z = new Array(n), x = new Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}
// -2 log restricted likelihood without the 2*pi constant, mu profiled out (complete data).
function neg2LogLikR(studies, Sigma) {
  const K = Sigma.length, M = Sigma.map(r => r.map(() => 0)), b = new Array(K).fill(0), fac = [];
  let F = 0;
  for (const s of studies) {
    const L = chol(s.V.map((r, a) => r.map((v, c) => v + Sigma[a][c])));
    assert.ok(L, 'V_i + Sigma must be positive definite');
    for (let a = 0; a < K; a++) F += 2 * Math.log(L[a][a]);
    for (let a = 0; a < K; a++) { const e = new Array(K).fill(0); e[a] = 1; const col = solve(L, e); for (let c = 0; c < K; c++) M[c][a] += col[c]; }
    const wy = solve(L, s.y); for (let a = 0; a < K; a++) b[a] += wy[a];
    fac.push(L);
  }
  const LM = chol(M), mu = solve(LM, b);
  for (let a = 0; a < K; a++) F += 2 * Math.log(LM[a][a]);
  studies.forEach((s, i) => { const r = s.y.map((v, a) => v - mu[a]), u = solve(fac[i], r); for (let a = 0; a < K; a++) F += r[a] * u[a]; });
  return F;
}

for (const c of fixture.cases) {
  test(`REML optimum is reached on a narrow ridge: ${c.id}`, () => {
    // the reference really is at least as good as what main reported (so the fixture cannot rot unnoticed)
    const fRef = neg2LogLikR(c.studies, c.reference.Sigma);
    assert.ok(Math.abs(fRef - c.reference.neg2LogLikR_noConst) < 1e-6, 'fixture reference reproduces');
    assert.ok(c.main_4a5d07e.neg2LogLikR_noConst - fRef > 0.05, 'main stopped short of the reference');
    const studies = c.studies.map(s => ({ label: s.label, y: s.y.slice(), V: s.V }));
    const fit = c.K === 2 ? MO.fitBivariate(studies, {}) : MO.fitKvariate(studies, c.K);
    const gap = neg2LogLikR(c.studies, fit.Sigma_RE) - fRef;
    assert.ok(gap < 1e-6, `-2logL_R at the reported Sigma_RE is ${gap.toExponential(2)} above the optimum`);
    (fit.tau || fit.taus).forEach((t, k) => assert.ok(Math.abs(t / c.reference.tau[k] - 1) < 2e-3, `tau ${k + 1}: ${t} vs ${c.reference.tau[k]}`));
    fit.mu.forEach((m, k) => assert.ok(Math.abs(m - c.reference.mu[k]) < 1e-3 * fit.se[k], `mu ${k + 1}`));
  });
}

test('a fit that was already at its optimum keeps its numbers (Berkey 1998, PD and AL, full within-study covariance)', () => {
  const B = [[0.47, -0.32, 0.0075, 0.003, 0.0077], [0.2, -0.6, 0.0057, 9e-04, 8e-04], [0.4, -0.12, 0.0021, 7e-04, 0.0014], [0.26, -0.31, 0.0029, 9e-04, 0.0015], [0.56, -0.39, 0.0148, 0.0072, 0.0304]];
  const fit = MO.fitBivariate(B.map(b => ({ y: [b[0], b[1]], V: [[b[2], b[3]], [b[3], b[4]]] })), {});
  // mixmeta / mvmeta REML: 0.3534, -0.3392; Psi 0.0117, 0.0119, 0.0327
  assert.ok(Math.abs(fit.mu[0] - 0.3534282) < 1e-6 && Math.abs(fit.mu[1] + 0.3392152) < 1e-6);
  assert.ok(Math.abs(fit.Sigma_RE[0][0] - 0.011733025) < 1e-7 && Math.abs(fit.Sigma_RE[0][1] - 0.011915963) < 1e-7 && Math.abs(fit.Sigma_RE[1][1] - 0.032651332) < 1e-7);
});
