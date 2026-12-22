// Synthetic sparse designs: an admissible marginal covariance need not imply a PSD G.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const G = require("../../../../crossed-ma/struct.js");
const sparse = {
  yi: [0, .4, 1, .7, -.5, .2], vi: Array(6).fill(.1),
  inner: ["a", "b", "a", "c", "b", "c"],
  outer: ["s1", "s1", "s2", "s2", "s3", "s4"],
  struct: "UN", method: "REML", fixed: "intercept",
};
const det3 = g => g[0][0] * (g[1][1] * g[2][2] - g[1][2] * g[2][1])
  - g[0][1] * (g[1][0] * g[2][2] - g[1][2] * g[2][0])
  + g[0][2] * (g[1][0] * g[2][1] - g[1][1] * g[2][0]);

for (const scale of [1, 1e-6, 1e6]) {
  test(`sparse UN discloses indefinite G without changing the fit (effect scale ${scale})`, () => {
    const f = G.fit({ ...sparse, yi: sparse.yi.map(y => y * scale), vi: sparse.vi.map(v => v * scale ** 2) });
    assert.equal(f.converged, true);
    assert.equal(f.chol, true);
    f.rho.forEach((r, i) => assert.ok(Math.abs(r - [1, 1, 0][i]) < 1e-12));
    const normalizedG = f.G.map(row => row.map(v => v / scale ** 2));
    assert.ok(Math.abs(det3(normalizedG) - (-0.008774687641144524)) < 1e-10);
    assert.ok(Math.abs(f.logLik + 5 * Math.log(scale) - (-2.8534788451988744)) < 1e-8);
    assert.equal(f.indefiniteG, true, "a negative determinant cannot be a covariance matrix");
    const at = G.logLikAt({ ...sparse, yi: sparse.yi.map(y => y * scale), vi: sparse.vi.map(v => v * scale ** 2) }, f.tau2, f.rho);
    assert.ok(Math.abs(at.logLik - f.logLik) < 1e-8, "evaluate the reported missing-pair covariance without projecting it to PSD");
  });
}

test("singular two-level UN is positive semidefinite, not indefinite", () => {
  const f = G.fit({
    yi: [-1, -1, 0, 0, 1, 1], vi: Array(6).fill(.1),
    inner: ["a", "b", "a", "b", "a", "b"],
    outer: ["s1", "s1", "s2", "s2", "s3", "s3"], struct: "UN",
  });
  assert.equal(f.chol, false);
  assert.deepEqual(f.rho, [1]);
  assert.equal(f.indefiniteG, false);
});

test("UN with missing pairs and zero variances is not indefinite", () => {
  const f = G.fit({ ...sparse, yi: Array(6).fill(0) });
  assert.equal(f.chol, true);
  assert.ok(f.tau2.every(t => t < 1e-12));
  assert.equal(f.indefiniteG, false);
});

test("UN with no observed pairs has a valid diagonal G", () => {
  const f = G.fit({ ...sparse, yi: [-1, -1, 1, -1, 1, 1], outer: ["s1", "s2", "s3", "s4", "s5", "s6"] });
  assert.equal(f.chol, true);
  assert.deepEqual(f.rho, [0, 0, 0]);
  assert.ok(f.tau2.every(t => t > 0));
  assert.equal(f.indefiniteG, false);
});
