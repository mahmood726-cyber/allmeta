// Beats-R claim 2: the borrowing-of-strength statistic (Jackson et al. 2017, eq. 5) is reported per outcome.
// Neither rma.mv nor mvmeta reports it; the R-side value in the fixture is computed by hand in oracle.R from the
// metafor fit (Var_mv = vcov, Var_uv = 1 / sum 1/(S_i,jj + Sigma_jj) over studies reporting j).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/multivariate-outcomes.js");
const { ORACLE } = require("./compare.cjs");

for (const [id, d] of Object.entries(ORACLE.datasets)) {
  for (const m of ["REML", "ML"]) {
    test(`${id}/${m}: BoS per outcome agrees with the hand computation from metafor's fit (0.5 points)`, () => {
      const app = E.fit(d, { method: m }), R = d.fits[m].metafor;
      app.outcomes.forEach((o, j) => {
        assert.ok(Number.isFinite(o.bos));
        assert.ok(Math.abs(o.bos - R.bos[j]) <= 0.5, `${o.name}: app ${o.bos} R ${R.bos[j]}`);
        assert.ok(o.bos > -1e-6 && o.bos < 100, "eq. 5 BoS lies in [0, 100)");
      });
    });
  }
}

test("R namespaces checked on the node contain no borrowing-of-strength function", () => {
  assert.deepEqual(ORACLE.meta.bos_functions_in_metafor_mvmeta, []);
});
