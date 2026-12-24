// mixmeta 1.2.2 register row 1 (a structured between-study covariance stops at a false optimum and says
// "converged"), checked on the covariance-structure panel of crossed-ma (crossed-ma/struct.js).
//
// What main did, on simulated sets with little or no heterogeneity (6 to 20 studies, 3 or 4 levels):
//   - CS, AR, CAR: stopped at tau2 = 0 with converged = true although the likelihood rises along another
//     correlation. With every variance at 0 the correlation is not in the likelihood, so its gradient is 0.
//     Set A below: CAR REML 19.169980 where the ID structure on the same page (CAR with rho = 0) gives
//     19.184370; AR ML 22.114995 against 22.143661; CS ML 22.114995 against 22.266188.
//   - HCS, HAR: stopped at a lower local maximum. Seed 93, HAR ML: -1.514668 against 0.838458.
//     Seed 144, HCS REML: 1.312258 against 2.418722. Seed 5, AR REML: 36.739817 against 36.767794.
// Independent checks: (1) metafor 4.8-0 (webR, R 4.5.1) rma.mv(..., random = ~ inner | outer, struct = ...)
// reaches the higher values (set A: 19.1843703881, 22.1436612421, 22.2661884461 from its default start;
// seeds 93, 144, 5: 0.838458357786, 2.41872161201, 36.7677940376 when started near that point, and the lower
// values -1.5146681464, 1.31225828826, 36.7398172842 from its default start, so R stops where main stopped);
// (2) a separate multistart Nelder-Mead optimiser of a dense likelihood agrees to 1e-9;
// (3) in this file, a dense likelihood written here is evaluated at the fitted parameters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");

// seeded generator of the simulated sets (mulberry32 + Box-Muller), as in the scratch battery
function rng(seed) {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => { let a = 0; while (a === 0) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
  return { u, n };
}
function simulated(seed) {
  const R = rng(9000 + seed), m = 3 + (seed % 2), nO = 6 + Math.floor(R.u() * 14), t = [0, 0, 0.002, 0.02][seed % 4], miss = seed % 2 === 0 ? 0.3 : 0;
  const d = { yi: [], vi: [], inner: [], outer: [], fixed: seed % 3 ? "levels" : "intercept", rhoW: 0 };
  for (let o = 0; o < nO; o++) for (let a = 0; a < m; a++) {
    if (R.u() < miss) continue;
    const v = 0.005 + 0.045 * R.u();
    d.yi.push(0.2 * a + Math.sqrt(t) * R.n() + Math.sqrt(v) * R.n()); d.vi.push(v); d.inner.push(String(a + 1)); d.outer.push("s" + o);
  }
  return d;
}
const A = {
  yi: [0.0018, 0.2211, 0.2505, 0.1364, 0.3164, 0.0113, 0.4036, 0.1569, -0.0676, -0.136, 0.3628, -0.0529, 0.0301, 0.4186, 0.0958, 0.1328, 0.599, 0.4332, 0.0171, -0.0335, 0.411, 0.3425, -0.077, 0.1231, 0.0163, 0.324, 0.0922, 0.2648, 0.1871, -0.2194, 0.2453, 0.2974, 0.1481, 0.0541, 0.2606, 0.2665, 0.208, 0.4886, -0.1004, 0.3982, 0.46, -0.0204, 0.1022],
  vi: [0.0406, 0.0172, 0.0273, 0.0236, 0.034, 0.0311, 0.0434, 0.0328, 0.0321, 0.0284, 0.0351, 0.0489, 0.0302, 0.0065, 0.0301, 0.0223, 0.028, 0.0171, 0.0471, 0.0105, 0.0172, 0.0473, 0.0381, 0.0344, 0.0359, 0.0111, 0.0168, 0.04, 0.0075, 0.0252, 0.0221, 0.0063, 0.0211, 0.0444, 0.0303, 0.0135, 0.0232, 0.0106, 0.0488, 0.0393, 0.0161, 0.0393, 0.0322],
  inner: "1212312312312312331231231312312311232312313".split(""),
  outer: "0,0,1,1,1,2,2,2,4,4,4,5,5,5,6,6,6,7,8,8,8,9,9,9,10,10,11,11,11,12,12,12,13,14,14,14,15,15,16,16,16,17,17".split(",").map((x) => "s" + x),
  fixed: "levels", rhoW: 0,
};
const fit = (d, struct, method) => G.fit({ ...d, struct, method });

// Dense ML log-likelihood of an intercept-only model with G_ab = tau_a tau_b rho^|a-b| (HAR), written here.
function denseHarML(d, tau2, rho) {
  const n = d.yi.length, M = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) M[i][j] = d.vi[i];
    if (d.outer[i] === d.outer[j]) { const a = +d.inner[i] - 1, b = +d.inner[j] - 1; M[i][j] += Math.sqrt(tau2[a] * tau2[b]) * Math.pow(rho, Math.abs(a - b)); }
  }
  const L = Array.from({ length: n }, () => new Array(n).fill(0)); let logdet = 0;
  for (let j = 0; j < n; j++) {
    let s = M[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    L[j][j] = Math.sqrt(s); logdet += 2 * Math.log(L[j][j]);
    for (let i = j + 1; i < n; i++) { let t = M[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  const solve = (b) => { const x = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; } return x; };
  const z1 = solve(new Array(n).fill(1)), zy = solve(d.yi); let S = 0, Sy = 0, Syy = 0;
  for (let i = 0; i < n; i++) { S += z1[i] * z1[i]; Sy += z1[i] * zy[i]; Syy += zy[i] * zy[i]; }
  return -0.5 * (n * Math.log(2 * Math.PI) + logdet + Syy - Sy * Sy / S);
}

test("set A: a zero-variance fit is not accepted when the likelihood rises along another correlation", () => {
  const id = fit(A, "ID", "REML"), car = fit(A, "CAR", "REML"), ar = fit(A, "AR", "ML"), cs = fit(A, "CS", "ML");
  assert.ok(Math.abs(id.logLik - 19.1843703905) < 1e-7, `ID REML ${id.logLik}`);
  // CAR contains ID (rho = 0): its maximum cannot be lower. Main: 19.169980 with tau2 = 0, converged.
  assert.ok(car.logLik >= id.logLik - 1e-9, `CAR ${car.logLik} below ID ${id.logLik}`);
  assert.ok(Math.abs(car.logLik - 19.1843703881) < 1e-6);                 // metafor
  assert.ok(Math.abs(car.tau2[0] - 0.0005868886) < 1e-7 && car.rho[0] < 1e-6 && car.converged);
  // AR ML: metafor 22.1436612421 (tau2 0.000566121, rho -1). Main: 22.114995, tau2 0.
  assert.ok(Math.abs(ar.logLik - 22.1436612421) < 1e-6, `AR ML ${ar.logLik}`);
  assert.ok(Math.abs(ar.tau2[0] - 0.000566121) < 1e-6 && ar.rho[0] < -0.999 && ar.converged && !ar.indefiniteG);
  // CS ML: metafor 22.2661884461 (tau2 0.00166657, rho -1; G is not positive semidefinite there, and the page says so)
  assert.ok(Math.abs(cs.logLik - 22.2661884461) < 1e-6, `CS ML ${cs.logLik}`);
  assert.ok(cs.converged && cs.indefiniteG === true);
});

test("seed 93, HAR ML: the higher maximum (0.838458, metafor when started there) is found; main and metafor's default start give -1.514668", () => {
  const d = simulated(93), f = fit(d, "HAR", "ML");
  assert.equal(d.yi.length, 24);
  assert.ok(f.converged && !f.indefiniteG);
  assert.ok(Math.abs(f.logLik - 0.838458357786) < 1e-6, `HAR ML ${f.logLik}`);
  // independent dense likelihood at the fitted parameters, and at the point where main stopped
  assert.ok(Math.abs(denseHarML(d, f.tau2, f.rho[0]) - f.logLik) < 1e-8);
  const atMain = denseHarML(d, [0.059015011215416746, 0.04631298670316355, 0.001248621929419248, 0.13478108081620274], 0.2561835816577211);
  assert.ok(Math.abs(atMain - (-1.5146681464)) < 1e-8);
  assert.ok(f.logLik > atMain + 2.3);
});

test("seed 144, HCS REML and seed 5, AR REML: the higher maxima that metafor confirms", () => {
  const h = fit(simulated(144), "HCS", "REML");
  assert.ok(h.converged && !h.indefiniteG && Math.abs(h.logLik - 2.41872161201) < 1e-6, `HCS REML ${h.logLik}`);   // main 1.312258
  const a = fit(simulated(5), "AR", "REML");
  assert.ok(a.converged && Math.abs(a.logLik - 36.7677940376) < 1e-6, `AR REML ${a.logLik}`);                       // main 36.739817, tau2 0
  assert.ok(a.tau2[0] > 3e-4 && a.rho[0] < -0.999);
});

test("HCS is never reported below CS, nor HAR below AR, when both fits converged (30 simulated sets)", () => {
  let compared = 0;
  for (let seed = 131; seed <= 160; seed++) {
    const d = simulated(seed);
    for (const [big, small] of [["HCS", "CS"], ["HAR", "AR"]]) {
      const b = fit(d, big, "REML"), s = fit(d, small, "REML");
      if (!b.converged || !s.converged) continue;
      compared++;
      assert.ok(b.logLik >= s.logLik - 1e-7, `seed ${seed}: ${big} ${b.logLik} below ${small} ${s.logLik}`);
    }
  }
  assert.ok(compared >= 40, `${compared} comparisons`);
});

test("a search that runs towards a singular covariance does not replace a converged fit (seed 125, HCS REML)", () => {
  const f = fit(simulated(125), "HCS", "REML");
  assert.equal(f.converged, true);
  assert.ok(f.logLik < 30, `logLik ${f.logLik}`);      // the diverging run reaches 71 and beyond, with a gradient that never vanishes
});
