// Audit of R pimeta 1.1.4 (24 Dec 2026, lane B): faults reproduced in the R package that these engines do not show on
// the inputs below. Evidence: project files r-package-bug-registers/csmed-evidence/pim/.
//   pimeta: tau2h(method = "PM") uses uniroot() with an absolute tolerance (1.2e-4): BCG log risk ratios x 0.01 give
//           tau2 / s^2 = 0.7028 where the converged value is 0.3181; k5 below gives 0 where it is 0.0163.
//   pimeta: REML / ML / EB / AREML stop at |change| / (1 + tau2) < 1e-5 and return the DerSimonian-Laird start for
//           outcomes in small units (k5 x 0.01: 0.012967 where REML is 0.0098431).
//   pimeta: tau2h_ml() can stop at an interior stationary point when the likelihood is higher at tau2 = 0
//           (set 1 of the pinned reference: 0.04494, log-likelihood 1.3083 against 1.3526 at 0).
//   pimeta: method = "boot" is unit-, location- and row-order-free in 1.1.4 (checked on the compiled sources); the
//           page engine is a port and is pinned to the same behaviour here.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const P = require(path.join(root, "shared/pima.js"));
const M = require(path.join(root, "shared/ma-core.js"));

const k5 = { y: [0.21, 0.55, -0.10, 0.40, 0.32], se: [0.11, 0.25, 0.18, 0.32, 0.15] };
const k8 = { y: [0.12, 0.31, -0.05, 0.44, 0.28, 0.09, 0.51, 0.20], se: [0.10, 0.14, 0.12, 0.20, 0.09, 0.16, 0.22, 0.11] };
// set 1 of prediction-interval-ma/validate/pimeta-reference.json
const local = { y: [0.5364052972217451, 0.6825670987187319, -0.21215088204791266], se: [0.44760374039178713, 0.1011778601910919, 0.3700623839860782] };
const SCALES = [1e-4, 1e-2, 1, 1e3, 1e6];
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test("ma-core tau2 estimators do not depend on the unit of the outcome (pimeta PM, REML, ML, EB do)", () => {
  // metafor 4.8 at control = list(threshold = 1e-13), unit 1. ML is not from metafor: it is 0 because the score of the
  // log-likelihood at tau2 = 0 is negative on these data.
  const want = { k5: { DL: 0.0129666071, PM: 0.0163123865, REML: 0.00984306675, HE: 0.01315, HS: 0.00363981952, SJ: 0.0308716923, EB: 0.0163123865, ML: 0 } };
  for (const d of [k5, k8]) {
    for (const m of ["DL", "PM", "REML", "ML", "HE", "HS", "SJ", "EB"]) {
      const at1 = M.pool(d.y, d.se.map((s) => s * s), { method: m }).tau2;
      for (const s of SCALES) {
        const t = M.pool(d.y.map((v) => v * s), d.se.map((v) => v * v * s * s), { method: m }).tau2 / (s * s);
        if (at1 === 0) assert.ok(t < 1e-12, `${m} x${s}: ${t}, 0 in unit 1`);
        else assert.ok(rel(t, at1) < 1e-7, `${m} x${s}: ${t} against ${at1} in unit 1`);
      }
      if (d === k5 && want.k5[m] != null) assert.ok(rel(at1, want.k5[m]) < 1e-7, `${m}: ${at1}, metafor ${want.k5[m]}`);
    }
  }
});

test("ma-core ML returns the boundary when the likelihood is higher there (pimeta tau2h_ml returns 0.0449)", () => {
  const vi = local.se.map((s) => s * s);
  assert.equal(M.pool(local.y, vi, { method: "ML" }).tau2, 0);
  // the page engine in its default mode copies pimeta; its converged mode finds the boundary
  assert.ok(Math.abs(P.tau2ML(local.y, local.se) - 0.04493801933410194) < 1e-12);
  assert.equal(P.tau2ML(local.y, local.se, 100000, 1e-13), 0);
});

test("bootstrap interval of the page engine: same seed gives the same interval in any unit, after a shift, in any row order", () => {
  const o = { method: "boot", B: 2000, seed: 7 }, base = P.pima(k5.y, k5.se, o), w = base.upi - base.lpi;
  for (const s of [1e-4, 1e6]) {
    const r = P.pima(k5.y.map((v) => v * s), k5.se.map((v) => v * s), o);
    for (const f of ["lpi", "upi", "lci", "uci"]) assert.ok(Math.abs(r[f] / s - base[f]) < 1e-8 * w, `x${s} ${f}: ${r[f] / s} against ${base[f]}`);
  }
  for (const c of [1e6]) {
    const r = P.pima(k5.y.map((v) => v + c), k5.se, o);
    for (const f of ["lpi", "upi", "lci", "uci"]) assert.ok(Math.abs(r[f] - c - base[f]) < 1e-6 * w, `+${c} ${f}: ${r[f] - c} against ${base[f]}`);
  }
  const rev = P.pima(k5.y.slice().reverse(), k5.se.slice().reverse(), o);
  for (const f of ["lpi", "upi", "lci", "uci"]) assert.ok(Math.abs(rev[f] - base[f]) < 1e-9 * w, `rows reversed ${f}`);
});

test("bootstrap at the page defaults equals the compiled C++ of pimeta 1.1.4 (B = 25000, seed 7)", () => {
  // src/pi-boot.cpp and src/rtau2-cd.cpp of pimeta 1.1.4, compiled unchanged, fed R's random number stream for seed 7
  const want = { lpi: -0.332848803, upi: 0.864104845, lci: -0.0315624202, uci: 0.511938724 };
  const r = P.pima(k5.y, k5.se, { method: "boot", seed: 7 });
  for (const f of Object.keys(want)) assert.ok(Math.abs(r[f] - want[f]) < 5e-9, `${f}: page ${r[f]}, compiled pimeta ${want[f]}`);
  assert.equal(r.notes.nInf, 0);
  assert.equal(r.notes.nNA, 0);
});

test("a zero standard error is refused by every method (pimeta: NaN limits from the bootstrap, obscure errors elsewhere)", () => {
  for (const m of ["boot", "HTS", "HK", "SJ", "KR", "APX"]) assert.throws(() => P.pima(k5.y, [0, 0.25, 0.18, 0.32, 0.15], { method: m, B: 200, seed: 1 }), /standard error must be above 0/, m);
  for (const m of ["PL", "BC"]) assert.throws(() => P.cima(k5.y, [0, 0.25, 0.18, 0.32, 0.15], { method: m }), /standard error must be above 0/, m);
});
