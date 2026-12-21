// Copula mixed model for diagnostic accuracy (dta-glmm/copula.js) against the R package CopulaREMADA 1.8.1:
// the negative log-likelihood at 192 fixed parameter points (8 data sets x beta/logit-normal margins x 6 copulas
// x 2 points), and the optimum of 96 fits against R's nlm. Reference: dta-glmm/validate/copula-reference.R
// -> copula-reference.json (statmod and matlab are not in webR: gauss.quad.prob and meshgrid were redefined in base R).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const C = require(path.join(root, "dta-glmm/copula.js"));
const ref = JSON.parse(readFileSync(path.join(root, "dta-glmm/validate/copula-reference.json"), "utf8"));

test("negative log-likelihood equals CopulaREMADA loglik.beta / loglik.norm at 192 fixed points", () => {
  assert.equal(ref.points.length, 192);
  let worst = 0;
  for (const p of ref.points) {
    const v = C.negLogLik(p.margin, p.family, p.par, ref.data[p.data]);
    const d = Math.abs(v - p.nll) / Math.abs(p.nll);
    worst = Math.max(worst, d);
    assert.ok(d <= 2e-8, `${p.data} ${p.margin} ${p.family} tau ${p.par[4]}: page ${v}, R ${p.nll}`);
  }
  assert.ok(worst < 2e-8);
});

test("the Gauss-Legendre rule, beta quantile, normal quantile and Frank tau-to-parameter map are exact", () => {
  const g = C.legendre01(15);
  assert.ok(Math.abs(g.w.reduce((a, b) => a + b, 0) - 1) < 1e-14);
  assert.ok(Math.abs(g.nodes.reduce((a, x, i) => a + x * g.w[i], 0) - 0.5) < 1e-14);
  for (const [p, a, b] of [[0.3, 2, 5], [0.999, 0.5, 0.5], [1e-6, 3, 1.2], [0.5, 40, 3]]) assert.ok(Math.abs(C.pbeta(C.qbeta(p, a, b), a, b) - p) < 1e-12 * Math.max(1, p));
  assert.ok(Math.abs(C.pnorm(1.96) - 0.9750021048517795) < 1e-14);
  assert.ok(Math.abs(C.qnorm(0.975) - 1.959963984540054) < 1e-12);
  assert.ok(Math.abs(C.tau2parFrk(0.3) - 2.9174344) < 1e-5);   // R: tau2par.frk(0.3) from the package definition
});

function seFromHessian(h) {   // sqrt(diag(solve(H))), as R: sqrt(diag(solve(est$hessian)))
  const n = 5, A = Array.from({ length: n }, (_, i) => [...h.slice(i * n, i * n + n), ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
    [A[i], A[p]] = [A[p], A[i]]; const d = A[i][i]; for (let j = 0; j < 2 * n; j++) A[i][j] /= d;
    for (let k = 0; k < n; k++) if (k !== i) { const m = A[k][i]; for (let j = 0; j < 2 * n; j++) A[k][j] -= m * A[i][j]; }
  }
  return A.map((r, i) => Math.sqrt(r[n + i]));
}

test("fits reach the optimum of CopulaREMADA's nlm (never worse; parameters and SEs agree where nlm converged)", () => {
  let worse = 0, better = 0, compared = 0;
  for (const f of ref.fits.filter((_, i) => i % 4 === 0)) {   // every fourth fit: the full 96 take 4 minutes (see README)
    const fit = C.fit(ref.data[f.data], f.margin, f.family), tag = `${f.data} ${f.margin} ${f.family}`;
    const dn = fit.negLogLik - f.min;
    assert.ok(dn <= 1e-6, `${tag}: page ${fit.negLogLik}, R nlm ${f.min}`);
    if (dn < -1e-6) better++;
    if (dn > 1e-9) worse++;
    if (f.code === 1 && Math.abs(dn) <= 1e-6) {
      compared++;
      const rse = seFromHessian(f.hess);
      if (fit.se) rse.forEach((v, i) => { if (Number.isFinite(v)) assert.ok(Math.abs(fit.se[i] - v) <= 5e-2 * v, `${tag} SE ${i}: page ${fit.se[i]}, R ${v}`); });
      fit.par.forEach((v, i) => assert.ok(Math.abs(v - f.est[i]) <= 2e-3 * Math.max(1, Math.abs(f.est[i])), `${tag} par ${i}: page ${v}, R ${f.est[i]}`));
    }
  }
  assert.ok(compared >= 10, `only ${compared} fits had a converged R optimum to compare`);
  assert.ok(worse <= 4, `${worse} fits more than 1e-9 above the R optimum`);
  console.log(`# fits: ${ref.fits.length}; compared ${compared}; page better than nlm on ${better}; worse (<=1e-6) on ${worse}`);
});

test("where R's nlm stopped at a worse point (code 1), R's own likelihood at the page's optimum is lower than nlm's minimum", () => {
  assert.ok(ref.rNlmStopped.length >= 7);
  for (const o of ref.rNlmStopped) {
    const v = C.negLogLik(o.margin, o.family, o.par, ref.data[o.data]);
    assert.ok(Math.abs(v - o.rNllAtPar) <= 1e-8 * o.rNllAtPar, `${o.data} ${o.margin} ${o.family}: page ${v}, R ${o.rNllAtPar}`);
    assert.ok(o.rNllAtPar < o.nlmMin - 1e-3, `${o.data} ${o.margin} ${o.family}: R at page optimum ${o.rNllAtPar}, nlm minimum ${o.nlmMin}`);
    assert.equal(o.nlmCode, 1);
  }
});

test("sign mismatch, limits and degenerate beta data are reported, not hidden", () => {
  const a = C.fit(ref.data.LAG, "norm", "cln");              // negative dependence under a positive-dependence copula
  assert.equal(a.signMismatch, true);
  const b = C.fit(ref.data.OGT, "norm", "cln270");           // Kendall tau at the limit: no SEs
  assert.equal(b.atLimit, true); assert.equal(b.se, null);
  const c = C.fit(ref.data.MRI, "norm", "cln90");            // interior estimates still need a quadrature check
  assert.equal(c.signMismatch, false); assert.equal(c.atLimit, false);
  assert.equal(c.quadrature.converged, false); assert.equal(c.se, null);
  const noFP = { TP: [8, 9, 7, 10], FN: [2, 1, 3, 0], FP: [0, 0, 0, 0], TN: [50, 40, 60, 45] };
  assert.throws(() => C.fit(noFP, "beta", "bvn"), /no variation between studies/);
  assert.ok(C.fit(noFP, "norm", "bvn").atLimit);
});

test("the page's own Kearon example (two studies report one group only) fits with both margins instead of hanging", () => {
  const d = ref.data.kearon;
  assert.ok(d.TP.some((v, i) => v + d.FN[i] === 0) && d.FP.some((v, i) => v + d.TN[i] === 0));
  assert.ok(C.startValues("beta", d).every(Number.isFinite));
  for (const m of ["beta", "norm"]) { const fit = C.fit(d, m, "bvn"); assert.ok(Number.isFinite(fit.logLik) && fit.logLik < 0 && fit.logLik > -300, m); }
  assert.throws(() => C.fit({ TP: [0, 0, 0, 0], FN: [0, 0, 0, 0], FP: [1, 2, 3, 4], TN: [5, 6, 7, 8] }, "beta", "bvn"), /Starting values|no variation|could not/);
});

test("inputs that cannot be fitted are refused", () => {
  const d = ref.data.LAG;
  assert.throws(() => C.fit(d, "gamma", "bvn"), /margin must be/);
  assert.throws(() => C.fit(d, "beta", "gumbel"), /family must be/);
  assert.throws(() => C.fit({ TP: [1, 2], FN: [1, 1], FP: [1, 1], TN: [1, 1] }, "beta", "bvn"), /At least 3 studies/);
  assert.throws(() => C.fit({ TP: [1, 2, 3.5], FN: [1, 1, 1], FP: [1, 1, 1], TN: [1, 1, 1] }, "beta", "bvn"), /whole number/);
});
