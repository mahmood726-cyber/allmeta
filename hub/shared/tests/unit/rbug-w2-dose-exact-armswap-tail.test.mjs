// exact-rare-events: which arm is called "treatment" must not decide whether a clear effect is found.
// shared/gmeta-exact.js computed each study's mid-p upper tail as 1 - P(X <= x). When the control arm has all the
// events (x = 0 treated events is the usual rare-events layout; swap the arms and x = all events) that tail is far
// below 1e-16, the subtraction returns 0 or a small negative number, the normal quantile of a negative number is
// NaN, and the combined p-value came out as exactly 1 with an interval that included no effect.
// Fault class: wave-1 "arm swap" and "absolute cutoff" checks of the R-package bug registers.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const G = require(path.join(root, "shared/gmeta-exact.js"));

// six studies, 1 event in 4800 treated against 141 events in 1800 controls
const x = [0, 0, 1, 0, 0, 0], n = [900, 800, 950, 700, 600, 850];
const y = [25, 19, 30, 22, 18, 27], m = [300, 300, 300, 300, 300, 300];

test("mid-p upper tail is never negative and equals the directly summed tail", () => {
  const cases = [[25, 300, 900, 25, 1], [30, 300, 950, 31, 1], [19, 300, 800, 19, 2], [22, 300, 700, 22, 0.5], [3, 40, 50, 7, 1.3]];
  for (const [xx, N, M, t, odds] of cases) {
    const r = G.fnch(N, M, t, odds);
    let tail = 0;
    for (let i = r.hi; i > xx; i--) tail += r.p[i - r.lo];
    const want = tail + r.p[xx - r.lo] / 2, got = G.midp(xx, N, M, t, odds);
    assert.ok(got >= 0, `midp(${xx}, ${N}, ${M}, ${t}, ${odds}) = ${got} is negative`);
    assert.ok(Math.abs(got - want) <= 1e-12 * want + 1e-300, `midp(${xx}, ${N}, ${M}, ${t}, ${odds}) = ${got}, direct sum ${want}`);
  }
});

test("swapping the arms keeps the conclusion: p-value stays tiny and the interval excludes no effect", () => {
  const a = G.exact1(x, n, y, m), b = G.exact1(y, m, x, n);
  assert.ok(a.pvalue < 1e-20, `as entered: p = ${a.pvalue}`);
  assert.ok(b.pvalue < 1e-20, `arms swapped: p = ${b.pvalue} (as entered ${a.pvalue})`);
  assert.ok(a.ci[1] < 0, `as entered: upper limit ${a.ci[1]}`);
  assert.ok(b.ci[0] > 0, `arms swapped: lower limit ${b.ci[0]} should be above 0 (mirror of ${a.ci[1]})`);
  // the finite limits mirror each other to the root finder's stopping rule (0.001 on the odds-ratio scale, as R)
  assert.ok(Math.abs(b.ci[0] + a.ci[1]) < 0.01, `finite limits ${a.ci[1]} and ${b.ci[0]} are not mirror images`);
  assert.ok(Math.abs(b.mean + a.mean) < 0.1, `medians ${a.mean} and ${b.mean} are not mirror images`);
  assert.ok(b.pvalueAdj < 1e-20 && a.pvalueAdj < 1e-20, `adjusted p ${a.pvalueAdj} / ${b.pvalueAdj}`);
});
