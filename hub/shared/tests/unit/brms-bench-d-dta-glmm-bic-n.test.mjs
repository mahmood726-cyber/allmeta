// The sample size behind each BIC on the dta-glmm page is part of the fit object, so the page and the
// downloads can state it: rows (lme4 nobs) for the binomial-normal model, studies for the copula panel.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const C = require(path.join(root, "dta-glmm/copula.js"));

const rows = [[25, 3, 8, 60], [40, 10, 12, 80], [18, 6, 5, 44], [60, 9, 20, 130], [33, 4, 9, 70], [22, 7, 14, 90], [48, 12, 10, 100]];
const data = { TP: rows.map(r => r[0]), FN: rows.map(r => r[1]), FP: rows.map(r => r[2]), TN: rows.map(r => r[3]) };

test("copula fit: BIC uses the number of studies and says so in bicN", () => {
  const f = C.fit(data, "norm", "bvn");
  assert.equal(f.bicN, 7);
  assert.ok(Math.abs(f.BIC - (-2 * f.logLik + 5 * Math.log(7))) < 1e-9);
  assert.ok(Math.abs(f.AIC - (-2 * f.logLik + 10)) < 1e-9);
});
