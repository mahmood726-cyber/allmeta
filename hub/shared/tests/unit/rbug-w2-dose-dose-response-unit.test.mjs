// dose-response-ma: the pooled curve must not depend on the unit the dose is typed in (g/day against mg/day).
// The main panel calls shared/dose-response.js fitDR without the "polish" option, i.e. it stops where R dosresmeta /
// mixmeta stop (fixed starting value for the between-study covariance, absolute eigenvalue floor 1e-8, 100 iterations).
// With more than one dose term that stopping point depends on the size of the dose numbers; with polish: true the fit
// is carried to the optimum and is the same in every unit. Data: the 6-study set in hub/shared/tests/_dr_data.json,
// prediction at the dose that is 45 in the entered unit.
// Fault class: unit dependence / absolute tolerance (wave-2 lane w2-dose of the R-package bug registers).
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const DR = require(path.join(root, "shared/dose-response.js"));
const data = require(path.join(root, "hub/shared/tests/_dr_data.json"));
const studies = data.map((rows, i) => ({ id: "s" + i, rows }));
const scaled = (c) => studies.map((s) => ({ ...s, rows: s.rows.map((r) => ({ ...r, dose: r.dose * c })) }));
const at45 = (c, opts) => { const f = DR.fitDR(scaled(c), opts); if (!f.ok) return { fail: f.error || "no fit" }; const p = f.predict([45 * c])[0]; return { logRR: p.logRR, se: p.se }; };
const UNITS = [1e-3, 1e-2, 0.1, 10, 100, 1000];
function unitFree(opts, tol) {
  const base = at45(1, opts);
  assert.ok(!base.fail, `fit in the entered unit failed: ${base.fail}`);
  for (const c of UNITS) {
    const r = at45(c, opts);
    assert.ok(!r.fail, `dose x${c}: fit failed (${r.fail}); entered unit gives ${base.logRR} +- ${base.se}`);
    assert.ok(Math.abs(r.logRR - base.logRR) <= tol && Math.abs(r.se - base.se) <= tol, `dose x${c}: ${r.logRR} +- ${r.se}, entered unit ${base.logRR} +- ${base.se}`);
  }
}
const TODO = { todo: "decision: carry the main-panel fit to the optimum (polish) or keep the dosresmeta stopping point and say so on the page" };

// passes today: carried to the optimum, the answer is the same in every unit
for (const model of ["linear", "quadratic", "rcs"]) for (const proc of ["2stage", "1stage"]) for (const method of ["reml", "ml"]) {
  test(`polish on, ${model} ${proc} ${method}: prediction is the same for dose x0.001 to x1000`, () => unitFree({ model, proc, method, polish: true }, 2e-5));
}
// the page's own call (no polish): fails for curves with two dose terms
for (const model of ["quadratic", "rcs"]) for (const proc of ["2stage", "1stage"]) for (const method of ["reml", "ml"]) {
  test(`page default, ${model} ${proc} ${method}: prediction is the same for dose x0.001 to x1000`, TODO, () => unitFree({ model, proc, method }, 1e-3));
}
test("page default, quadratic one-stage REML equals the optimum in the entered unit", TODO, () => {
  const a = at45(1, { model: "quadratic", proc: "1stage", method: "reml" }), b = at45(1, { model: "quadratic", proc: "1stage", method: "reml", polish: true });
  assert.ok(Math.abs(a.logRR - b.logRR) < 1e-3, `page ${a.logRR} +- ${a.se}, optimum ${b.logRR} +- ${b.se}`);
});
