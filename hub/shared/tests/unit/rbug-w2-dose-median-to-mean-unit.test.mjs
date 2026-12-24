// median-to-mean: a mean and SD estimated from a median and quartiles must scale with the measurement unit
// (minutes against hours, mg against g): multiply every summary by c and the mean and SD are multiplied by c.
// The closed-form methods and the Box-Cox method do so exactly. The quantile-estimation (QE) and method for unknown
// non-normal distributions (MLN) follow R estmeansd 1.0.1: numerical fits with fixed starting values and absolute
// stopping rules, and a choice among candidate distributions that depends on the size of the numbers.
// Fault class: unit dependence / absolute tolerance (wave-2 lane w2-dose of the R-package bug registers).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
globalThis.window = globalThis;
const FN = require(path.join(root, "median-to-mean/fivenum-engine.js"));
const rows = [
  { min: 2, q1: 5, median: 8, q3: 12, max: 30, n: 40 },
  { q1: 5, median: 8, q3: 12, n: 60 },
  { min: 2, median: 8, max: 30, n: 25 },
  { min: 1, q1: 4, median: 6, q3: 9, max: 14, n: 200 },
];
const scale = (c) => rows.map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === "n" ? v : v * c])));
const run = (method, c) => FN.fivenumRows(scale(c), { method, test: false, transf: false }).rows.map((r) => ({ mean: r.mean / c, sd: r.sd / c }));
function unitFree(method, tol) {
  const base = run(method, 1);
  for (const c of [1e-4, 1e-2, 100]) {
    run(method, c).forEach((r, i) => {
      // a method that does not apply to a row (summaries it needs are missing) gives no value in any unit
      if (!Number.isFinite(base[i].mean)) { assert.ok(!Number.isFinite(r.mean), `${method}, unit x${c}, row ${i + 1}: value appears only in this unit`); return; }
      const dm = Math.abs(r.mean - base[i].mean) / Math.abs(base[i].mean), ds = Math.abs(r.sd - base[i].sd) / Math.abs(base[i].sd);
      assert.ok(dm <= tol && ds <= tol, `${method}, unit x${c}, row ${i + 1}: mean ${r.mean}, SD ${r.sd}; entered unit mean ${base[i].mean}, SD ${base[i].sd}`);
    });
  }
}
for (const method of ["default", "wan2014", "hozo2005", "walter2007", "bland2015", "bc"]) {
  test(`${method}: mean and SD scale with the unit (x1e-4, x0.01, x100)`, () => unitFree(method, 1e-9));
}
// Decision of 24 Dec 2026: QE and MLN keep the estmeansd numbers; the panel adds a unit caution on the rows where the
// value depends on the unit (pins: rbug-w2-dose-median-to-mean-unit-caution.test.mjs). What is pinned here is that the
// dependence is real, so the caution is needed: across x1e-4, x0.01 and x100 at least one row moves by more than 1e-3.
for (const method of ["qe", "mln"]) {
  test(`${method}: follows estmeansd and is not unit-free (reason for the unit caution on the page)`, () => {
    assert.throws(() => unitFree(method, 1e-3), /entered unit mean/);
  });
}
