// dose-response-ma: the pooled curve must not depend on the unit the dose is typed in (g/day against mg/day).
// The main panel calls shared/dose-response.js fitDR without the "polish" option, i.e. it stops where R dosresmeta /
// mixmeta stop (fixed starting value for the between-study covariance, absolute eigenvalue floor 1e-8, 100 iterations).
// With more than one dose term that stopping point depends on the size of the dose numbers; with polish: true the fit
// is carried to the optimum and is the same in every unit. Data: the 6-study set in hub/shared/tests/_dr_data.json,
// prediction at the dose that is 45 in the entered unit.
// Decision of 24 Dec 2026: the default stays the dosresmeta stopping point (numbers equal the R package); the page fits
// again with polish: true and shows the converged values in a note when a reported prediction differs by more than
// 1e-3 of the converged SE (browser pins: hub/shared/tests/rbug-dose-response-converge-note.spec.mjs).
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

// passes: carried to the optimum, the answer is the same in every unit
for (const model of ["linear", "quadratic", "rcs"]) for (const proc of ["2stage", "1stage"]) for (const method of ["reml", "ml"]) {
  test(`polish on, ${model} ${proc} ${method}: prediction is the same for dose x0.001 to x1000`, () => unitFree({ model, proc, method, polish: true }, 2e-5));
}
// the page default is unchanged: the dosresmeta stopping point in the entered unit (values of main fcd0b4e)
const DEFAULT = { "quadratic 2stage reml": [0.16119, 0.54094], "quadratic 2stage ml": [-0.13124, 0.28383], "quadratic 1stage reml": [-0.03782, 0.34899], "quadratic 1stage ml": [-0.12641, 0.28896],
  "rcs 2stage reml": [0.11059, 0.43589], "rcs 2stage ml": [0.03835, 0.31716], "rcs 1stage reml": [0.10793, 0.43572], "rcs 1stage ml": [0.03839, 0.31716] };
for (const [key, [lp, se]] of Object.entries(DEFAULT)) {
  const [model, proc, method] = key.split(" ");
  test(`page default, ${key}: still the dosresmeta stopping point in the entered unit`, () => {
    const a = at45(1, { model, proc, method });
    assert.ok(Math.abs(a.logRR - lp) < 6e-6 && Math.abs(a.se - se) < 6e-6, `${a.logRR} +- ${a.se}, pinned ${lp} +- ${se}`);
  });
  // what the page's note rests on: in every unit the converged comparison fit exists, whether or not the default does,
  // and the gap (in converged SEs) that the page compares with 1e-3 is finite
  test(`page default, ${key}: the converged comparison exists in every unit, also where the default fit fails`, () => {
    let differs = 0;
    for (const c of [1, ...UNITS]) {
      const b = at45(c, { model, proc, method, polish: true });
      assert.ok(!b.fail, `dose x${c}: converged fit failed (${b.fail})`);
      const a = at45(c, { model, proc, method });
      if (a.fail) { differs++; continue; }
      const gap = Math.max(Math.abs(a.logRR - b.logRR), Math.abs(a.se - b.se)) / b.se;
      assert.ok(Number.isFinite(gap));
      if (gap > 1e-3) differs++;
    }
    // rcs two-stage ML stays within 1e-3 of the optimum in every unit tried (largest gap 5e-4): no note there
    if (key !== "rcs 2stage ml") assert.ok(differs >= 1, "expected at least one unit where the default differs from the optimum (the reason for the note)");
  });
}
test("quadratic one-stage REML: default and optimum differ in the entered unit (note shown), linear two-stage REML they agree (no note)", () => {
  const a = at45(1, { model: "quadratic", proc: "1stage", method: "reml" }), b = at45(1, { model: "quadratic", proc: "1stage", method: "reml", polish: true });
  assert.ok(Math.abs(a.logRR - b.logRR) / b.se > 1e-3);
  const c = at45(1, { model: "linear", proc: "2stage", method: "reml" }), d = at45(1, { model: "linear", proc: "2stage", method: "reml", polish: true });
  assert.ok(Math.max(Math.abs(c.logRR - d.logRR), Math.abs(c.se - d.se)) / d.se < 1e-3);
});
test("dose x100, quadratic one-stage REML: the default fit fails and the converged fit does not", () => {
  assert.match(at45(100, { model: "quadratic", proc: "1stage", method: "reml" }).fail || "", /not positive definite/);
  assert.ok(!at45(100, { model: "quadratic", proc: "1stage", method: "reml", polish: true }).fail);
});
