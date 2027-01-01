// Cross-check of shared/bias-aware-ma.js against the author's R package BAmeta 0.2.0 (github.com/mingxuanzou/BAmeta, MIT), run on the
// 14 independent comparisons of Lumley's network (BAmeta's lumley_data() without ISIS-3 rows 2 and 3, which come from a 3-arm trial).
// Reference values: bama_network(..., target = "accelerated t-PA", q_method = "exact") and bama_tables(), printed to 10 digits.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const B = createRequire(import.meta.url)("../../../../shared/bias-aware-ma.js");
const names = ["t-PA", "accelerated t-PA", "streptokinase", "angioplasty", "reteplase"];
const D = [["ISIS-3","streptokinase","t-PA",-0.0260,0.0394],["GUSTO","streptokinase","accelerated t-PA",-0.1727,0.0552],["GISSI-2 Extension","t-PA","streptokinase",-0.0684,0.0778],["GISSI-2","t-PA","streptokinase",-0.0432,0.0634],
 ["Grinfeld","streptokinase","angioplasty",-0.122,0.6350],["Ribeiro","streptokinase","angioplasty",1.1403,1.1726],["Ziljstra","streptokinase","angioplasty",-1.3760,0.6620],["DeWood","t-PA","angioplasty",0.3819,0.9383],
 ["Gibbons","t-PA","angioplasty",0.1823,1.020],["GUSTO-2B","accelerated t-PA","angioplasty",-0.2231,0.2450],["Garcia","accelerated t-PA","angioplasty",-1.2949,0.6754],["INJECT","reteplase","streptokinase",0.0588,0.0891],
 ["GUSTO III","reteplase","accelerated t-PA",-0.0337,0.0667],["RAPID-2","reteplase","accelerated t-PA",0.7631,0.4857]];
test("network engine equals BAmeta on Lumley's independent comparisons", () => {
  const n = B.bamaNetwork(D.map((r) => ({ study: r[0], t1: names.indexOf(r[1]), t2: names.indexOf(r[2]), y: r[3], se: r[4] })), 5, {});
  const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-8, m + ": " + a + " vs " + b);
  near(n.Q, 12.38540929, "Q"); assert.equal(n.df, 10); near(n.pQ0, 0.2600900898, "p(Q)");
  assert.equal(n.minBiasForCompatibility.exact, 0);
  near(n.global.T, 12.24038499, "global T"); near(n.global.pG0, 0.01565041676, "global p"); near(n.global.maxBiasForSignificance.exact, 0.3047345217, "global max bias");
  const ref = { "t-PA": [0.8471830511, 0.3222446507, -0.2677075615, -0.04092836750], streptokinase: [0.6836003858, 0.5573304904, -0.2469737883, -0.05451964186], angioplasty: [0.5539659372, 0, -0.1019921669, 0.66242930118], reteplase: [0.6551723296, 0, -0.1543418317, 0.06463439920] };
  for (const c of n.contrasts) {
    const other = c.i === 1 ? c.j : c.j === 1 ? c.i : -1; if (other < 0) continue;
    const r = ref[names[other]], sgn = c.j === 1 ? 1 : -1; // BAmeta contrast is accelerated t-PA minus the other treatment
    near(c.kappa, r[0], "kappa " + names[other]); near(c.maxBiasForSignificance.exact, r[1], "max bias " + names[other]);
    const lo = c.optimistic.lo * sgn, hi = c.optimistic.hi * sgn; near(Math.min(lo, hi), r[2], "optimistic lo " + names[other]); near(Math.max(lo, hi), r[3], "optimistic hi " + names[other]);
  }
});
