// Which variance and correlation parameters are free in crossed-ma/struct.js, against metafor 4.8 rma.mv
// (REML). Values from R (webR, metafor 4.8-0): logLik, AIC and `parms` (fixed effects plus free parameters).
//  - HCS/HAR: rho is fixed for two levels with a fixed-zero variance, or one row per outer block
//  - UN: missing-pair correlations are fixed at 0 after constructing a Cholesky covariance
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const G = require(path.join(root, "crossed-ma/struct.js"));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

const d1 = { yi: [0, 1, -1, 0.8, -0.7, 0.5, 2], vi: Array(7).fill(0.01), inner: ["a", "a", "a", "a", "a", "a", "b"], outer: ["s1", "s2", "s3", "s4", "s5", "s6", "s1"] };
const d1n = { ...d1, inner: ["1", "1", "1", "1", "1", "1", "2"] };
const d2 = { yi: [0, 0.4, 1, 0.7, -0.5, 0.2], vi: Array(6).fill(0.1), inner: ["a", "b", "a", "c", "b", "c"], outer: ["s1", "s1", "s2", "s2", "s3", "s4"] };
const d23 = { yi: [0.941, 0.046, -0.684, -0.327], vi: [0.048, 0.051, 0.038, 0.044], inner: ["2", "1", "1", "2"], outer: ["s0", "s1", "s2", "s3"] };
const d11 = { yi: [-0.23, -0.146, 0.674, 0.459, -0.412, 0.02, -0.505, -1.04, 1.18, 0.603, 1.272, 0.532], vi: [0.033, 0.043, 0.06, 0.061, 0.102, 0.093, 0.078, 0.105, 0.041, 0.032, 0.035, 0.073],
  inner: ["1", "2", "4", "3", "4", "2", "4", "1", "3", "1", "2", "1"], outer: ["s0", "s0", "s0", "s1", "s1", "s2", "s2", "s3", "s3", "s4", "s4", "s5"] };

const cases = [
  ["HCS, one level in one study only", d1, "HCS", -11.7890606814721, 2],
  ["HAR, one level in one study only", d1n, "HAR", -11.7890606814721, 2],
  ["UN with two levels, one in one study only", d1, "UN", -11.7890606814721, 2],
  ["UN, one pair of levels never together", d2, "UN", -2.85347884520051, 6],
  ["HCS, no two levels ever together", d23, "HCS", -3.04227738418729, 3],
  ["UN, four levels, pairs never together", d11, "UN", -8.29710330305447, 10],
];
for (const [name, d, struct, ll, parms] of cases) {
  test(name + ": parameters counted and log-likelihood as metafor", () => {
    const f = G.fit({ ...d, struct, method: "REML" });
    assert.equal(f.parms, parms, "parms");
    assert.ok(rel(f.AIC, -2 * f.logLik + 2 * parms) < 1e-12, "AIC " + f.AIC);
    assert.ok(rel(f.logLik, ll) < 1e-6, "logLik " + f.logLik + " vs " + ll);
    if (struct === "UN") assert.ok(Math.abs(G.logLikAt({ ...d, struct, method: "REML" }, f.tau2, f.rho).logLik - f.logLik) < 1e-8, "likelihood at reported covariance");
  });
}
for (const triple of [["1", "2", "4"], ["1", "3", "4"]]) {
  test(`sparse UN retains PSD constraints on fully observed triple ${triple}`, () => {
    const f = G.fit({ ...d11, struct: "UN", method: "REML" });
    const [a, b, c] = triple.map(l => f.levels.indexOf(l));
    assert.ok(f.outerPerPair[a][b] && f.outerPerPair[a][c] && f.outerPerPair[b][c]);
    const [r, s, t] = [f.R[a][b], f.R[a][c], f.R[b][c]];
    const det = 1 + 2 * r * s * t - r * r - s * s - t * t;
    assert.ok(det >= -1e-12, `correlation determinant ${det}`);
  });
}
test("HCS: the fixed correlation is reported as fixed at 0", () => {
  const f = G.fit({ ...d1, struct: "HCS" });
  const r = f.params.find((p) => p.kind === "rho");
  assert.equal(r.estimate, 0);
  assert.match(r.note, /fixed at 0/);
});
