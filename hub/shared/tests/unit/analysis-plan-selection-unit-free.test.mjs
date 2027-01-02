// Analyse my data, selection model: the same studies entered in another unit must give the same answer (after scaling back).
// The engine's search and its finite-difference standard error worked in plain numbers, so eight studies entered in
// thousandths gave a standard error of 0.072 where 0.107 is right (metafor selmodel, ordinary scale: 0.10648429).
import test from "node:test";
import assert from "node:assert/strict";
import { A, P } from "../../../../benchmark/beyond-r/analysis-plan/pairwise/cases.mjs";
const Y = [0.31, 0.28, 0.45, 0.12, 0.38, 0.22, 0.55, 0.19, 0.41, 0.09, 0.33], S = [0.11, 0.19, 0.23, 0.09, 0.31, 0.14, 0.27, 0.16, 0.12, 0.2, 0.25];
function selection(c) {
  const table = A.parseTable("study,yi,sei\n" + Y.map((y, i) => "S" + (i + 1) + "," + (y * c).toPrecision(12) + "," + (S[i] * c).toPrecision(12)).join("\n")), det = A.detect(table), plan = P.propose(P.design(table, det));
  plan.items.forEach((i) => P.setOn(plan, i.id, i.id === "main" || i.id === "selection"));
  const r = P.run(plan, table, det).results.find((x) => x.id === "selection");
  assert.ok(r && !r.error, "selection model ran at x" + c + ": " + (r && r.error));
  return { est: r.nums.estimate / c, se: r.nums["standard error"] / c, rel: r.nums["relative chance of publication"], p: r.nums["p of selection"] };
}
test("selection model: estimate, standard error, relative chance of publication and p do not depend on the unit", () => {
  const base = selection(1);
  assert.ok(base.se > 0 && Number.isFinite(base.est));
  for (const c of [1e-3, 1e-2, 1e2, 1e3]) {
    const r = selection(c);
    for (const k of ["est", "se", "rel", "p"]) assert.ok(Math.abs(r[k] - base[k]) <= 1e-6 * Math.max(Math.abs(base[k]), 1e-6), "x" + c + " " + k + ": " + r[k] + " against " + base[k]);
  }
});
