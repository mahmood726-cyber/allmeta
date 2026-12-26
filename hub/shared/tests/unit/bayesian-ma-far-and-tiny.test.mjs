// bayesian-ma, full Bayesian panel: estimates far from zero beside their SEs, and units near the smallest numbers.
//  - one study y = 1000000.31, SE = 1e-9 and tau next to 0: the posterior SD is the SE; it was 1.29e-9.
//  - the 95% interval 1000000.09 to 1000000.38 was printed as "1000000 to 1000000".
//  - with SEs near 1e-154 the weighted sums lost digits and another answer was given without a word; refused now.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const B = createRequire(import.meta.url)("../../../../bayesian-ma/bayes-full.js");
const y = [0.1, 0.5, 0.3, 0.7, -0.1], se = [0.2, 0.3, 0.25, 0.2, 0.15];
const fit = (at, c) => B.fit(y.map((v, i) => ({ est: at + v * c, se: se[i] * c })), { tauPrior: { type: "halfnormal", scale: 0.5 * c } });

test("the posterior SD of the effect does not depend on where zero lies", () => {
  const r = B.fit([{ est: 1000000.31, se: 1e-9 }], { tauPrior: { type: "halfnormal", scale: 1e-20 } });
  assert.ok(Math.abs(r.mu.sd / 1e-9 - 1) < 1e-6, `SD ${r.mu.sd}`);
});
test("the printed interval of shifted data has a width", () => {
  const html = B.renderHTML(fit(1e6, 1)), want = fit(0, 1).mu;
  assert.doesNotMatch(html, /1000000 to 1000000/);
  const m = [...html.matchAll(/(1000000\.\d+|999999\.\d+) to (1000000\.\d+)/g)][0];
  assert.ok(m, "no interval printed");
  assert.ok(Math.abs(Number(m[1]) - 1e6 - want.lower) < 1e-3 && Math.abs(Number(m[2]) - 1e6 - want.upper) < 1e-3, `${m[0]} v ${want.lower}..${want.upper}`);
});
test("tiny units: the same answer or a refusal, never another answer", () => {
  const a = fit(0, 1).mu;
  for (const c of [1e-100, 1e-140, 1e-144]) { const b = fit(0, c).mu; assert.ok(Math.abs(b.lower / c - a.lower) < 1e-9 && Math.abs(b.upper / c - a.upper) < 1e-9, `unit ${c}`); }
  for (const c of [1e-150, 1e-153, 1e-154]) assert.throws(() => fit(0, c), /outside the supported numerical range/, `unit ${c}`);
});
