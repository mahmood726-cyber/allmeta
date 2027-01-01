// Moe B5: "Intervention Mean" / "Control Mean" were read as group sizes, so means landed in the sample-size boxes.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const A = createRequire(import.meta.url)("../../../../shared/analyse-my-data.js");
const det = (head, rows) => A.detect(A.parseTable([head.join("\t")].concat(rows.map((r) => r.join("\t"))).join("\n")));
const R = [["a", 10, 2, 30, 12, 2.1, 31], ["b", 9, 2, 40, 11, 2.2, 41], ["c", 8, 3, 20, 11, 2.5, 22]];
for (const [g1, g0] of [["Intervention", "Control"], ["Experimental", "Control"], ["Treatment", "Placebo"], ["Treated", "Controls"]]) {
  test(`${g1} / ${g0} Mean, SD, N are read as that group's mean, SD and n`, () => {
    const d = det(["Study", `${g1} Mean`, `${g1} SD`, `${g1} N`, `${g0} Mean`, `${g0} SD`, `${g0} N`], R);
    assert.equal(d.type, "continuous");
    assert.deepEqual([d.mapping.m1, d.mapping.sd1, d.mapping.n1, d.mapping.m0, d.mapping.sd0, d.mapping.n0], [1, 2, 3, 4, 5, 6]);
  });
}
test("events and totals under Intervention/Control headings still map", () => {
  const d = det(["Study", "Intervention Events", "Intervention Total", "Control Events", "Control Total"], [["a", 10, 50, 20, 50], ["b", 9, 40, 15, 41], ["c", 8, 30, 11, 32]]);
  assert.equal(d.type, "binary");
  assert.deepEqual([d.mapping.ev1, d.mapping.n1, d.mapping.ev0, d.mapping.n0], [1, 2, 3, 4]);
});
