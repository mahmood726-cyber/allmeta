// exact-rare-events: two exactly opposite studies must cancel. A study distribution value next to 1 was capped at
// 1 - 1e-12 while a value next to 0 was not, so 0/1000 v 100/1000 and 100/1000 v 0/1000 gave OR 3.50 (1.62 to 9.62),
// p = 0.0008. R (enumeration of the same combined distribution): OR 1, 0.72 to 1.39, p = 1.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const G = createRequire(import.meta.url)("../../../../shared/gmeta-exact.js");
for (const [name, x, y] of [["first study without treated events", [0, 100], [100, 0]], ["the other order", [100, 0], [0, 100]]])
  test("two opposite studies give no effect: " + name, () => {
    const g = G.exact1(x, [1000, 1000], y, [1000, 1000]);
    assert.ok(Math.abs(g.converged.mean) < 1e-6, `median ${g.converged.mean}`);
    assert.ok(Math.abs(Math.exp(g.converged.ci[0]) - 0.72) < 0.005 && Math.abs(Math.exp(g.converged.ci[1]) - 1.39) < 0.005, `interval ${g.converged.ci.map(Math.exp)}`);
    assert.ok(g.pvalue > 0.999, `p ${g.pvalue}`);
    assert.ok(g.pvalueAdj > 0.999 && Math.abs(g.convergedAdj.mean) < 1e-3, `adjusted p ${g.pvalueAdj}`);
  });
test("swapping the arms mirrors limits and p, plain and adjusted", () => {
  const x = [0, 2, 40], n = [500, 600, 700], y = [60, 30, 1], m = [550, 500, 900];
  const a = G.exact1(x, n, y, m), b = G.exact1(y, m, x, n);
  for (const k of ["converged", "convergedAdj"]) { assert.ok(Math.abs(a[k].mean + b[k].mean) < 1e-3); assert.ok(Math.abs(a[k].ci[0] + b[k].ci[1]) < 1e-3); }
  assert.ok(Math.abs(a.pvalue / b.pvalue - 1) < 0.01, `${a.pvalue} ${b.pvalue}`);
});
