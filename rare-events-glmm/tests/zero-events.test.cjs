// rare-events-glmm: zero-event handling must match metafor::rma.glmm (drop00 = TRUE) and refuse
// inputs with no finite maximum-likelihood odds ratio.
//   node --test rare-events-glmm/tests/zero-events.test.cjs
//
// Requirements (P30 PREREG/Methods; metafor 5.2.1 rma.glmm defaults; lane p30z prereg 6d1f7bb):
//  R1 drop00: a study with no events in both arms, or events in every participant of both arms, carries no
//     information and is removed before fitting, in EVERY model. Adding such studies must leave every
//     estimate unchanged and k must count only the studies used. (Before: UM.FS and the "CM.AL" slot kept
//     them; two double-zero studies moved the CM.AL-slot log OR from -1.2360 to -1.2667 and k from 8 to 10.)
//  R2 complete separation must be refused also when it is not at the arm level: every study has a = 0 or
//     d = 0 (each study's own OR is 0). (Before: UM.FS displayed OR exp(-10.59), CM.EL OR exp(-26.9).)
//  R3 fewer than 2 studies after drop00 (including all-zero data) must be refused. (Before: all-zero data
//     gave UM.FS log OR -14.7; one informative study gave a pooled OR "from k = 3".)
//  R4 the zero-event count is sum(ai == 0 | ci == 0) over the entered studies (P30 analysis/oracle.R:127).
//  R5 the CM.EL objective at a fixed point must equal an independent brute-force integral (composite Simpson,
//     400,000 panels over +-14 tau, exact noncentral hypergeometric density) to 1e-9 relative. At tau2 = 22
//     the archive engine's 48-node adaptive Gauss-Hermite rule was 7.8e-6 low, which moved its log OR by
//     5.0e-5 (probe::heterogeneous, the largest log-OR failure of the P30 gate).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const E = require("../../shared/rare-events-glmm.js");
const rows = (a) => a.map((r, i) => ({ label: "S" + (i + 1), events_T: r[0], n_T: r[1], events_C: r[2], n_C: r[3] }));
const BASE = [[0, 250, 1, 248], [2, 500, 5, 510], [0, 180, 3, 182], [1, 320, 4, 325], [3, 600, 7, 605], [0, 95, 2, 98], [2, 450, 6, 445], [1, 210, 3, 215]];
const FITS = { "UM.FS": (r) => E.fitUnconditional(r), "CM.EL": (r) => E.fitConditionalExact(r), "CM.AL": (r) => E.fit(r) };
if (typeof E.fitUMRS === "function") FITS["UM.RS"] = (r) => E.fitUMRS(r);

for (const [m, f] of Object.entries(FITS)) {
  for (const [name, extra] of Object.entries({ "two double-zero studies": [[0, 150, 0, 150], [0, 80, 0, 85]], "a double-all-events study": [[20, 20, 15, 15]] })) {
    test(m + " R1 drop00: " + name + " change nothing and are not counted", () => {
      const a = f(rows(BASE)), b = f(rows(BASE.concat(extra)));
      assert.strictEqual(a.ok, true); assert.strictEqual(b.ok, true);
      assert.strictEqual(b.k, 8, "k counts studies removed by drop00");
      for (const q of ["theta", "se_theta", "tau2"]) assert.ok(Math.abs(a[q] - b[q]) <= 1e-12 * Math.max(1, Math.abs(a[q])), q + ": " + a[q] + " vs " + b[q]);
      assert.strictEqual(b.k_dropped00, extra.length, "number of studies removed by drop00");
      assert.deepStrictEqual(b.dropped00_labels, extra.map((_, i) => "S" + (9 + i)), "removed studies are named");
    });
  }
  test(m + " R2 refuses separation that is not at the arm level (every study a = 0 or d = 0)", () => {
    const g = f(rows([[0, 50, 3, 50], [4, 40, 40, 40], [0, 60, 5, 58]]));
    assert.strictEqual(g.ok, false, "fitted OR " + g.OR); assert.match(String(g.error), /separation/i);
  });
  test(m + " R2 refuses positive separation that is not at the arm level (every study b = 0 or c = 0)", () => {
    const g = f(rows([[50, 50, 3, 50], [4, 40, 0, 40]]));
    assert.strictEqual(g.ok, false, "fitted OR " + g.OR); assert.match(String(g.error), /separation/i);
  });
  test(m + " R3 refuses all-zero data", () => {
    const g = f(rows([[0, 50, 0, 50], [0, 40, 0, 41], [0, 60, 0, 58]]));
    assert.strictEqual(g.ok, false, "fitted OR " + g.OR); assert.match(String(g.error), /at least 2 studies/i);
  });
  test(m + " R3 refuses one study left after drop00", () => {
    const g = f(rows([[2, 50, 5, 50], [0, 40, 0, 41], [0, 60, 0, 58]]));
    assert.strictEqual(g.ok, false, "fitted OR " + g.OR); assert.match(String(g.error), /at least 2 studies/i);
  });
  test(m + " R3 fits two studies left after drop00, with k = 2", () => {
    const g = f(rows([[2, 50, 5, 50], [1, 45, 4, 44], [0, 40, 0, 41]]));
    assert.strictEqual(g.ok, true, String(g.error)); assert.strictEqual(g.k, 2);
  });
  test(m + " R4 zero-event count is sum(ai == 0 | ci == 0)", () => {
    const g = f(rows(BASE.concat([[0, 150, 0, 150], [20, 20, 15, 15], [4, 30, 0, 30]])));
    assert.strictEqual(g.n_zero_cell_studies, 5);
  });
}

test("R5 CM.EL objective at tau2 = 22 equals the brute-force integral (1e-9 relative)", () => {
  assert.strictEqual(typeof E.objective, "function", "engine exposes no objective()");
  const het = rows([[0, 100, 10, 100], [10, 100, 1, 100], [0, 50, 8, 50], [9, 80, 0, 80], [1, 200, 15, 200], [12, 150, 2, 150], [0, 90, 0, 95]]);
  const brute = 12.038377946196826;   // p30z-work/brute.js probe::heterogeneous -0.7727176984759307 3.090618060877471
  const o = E.objective("CM.EL", het, [-0.7727176984759307, 3.090618060877471]);
  assert.ok(Math.abs(o - brute) / brute <= 1e-9, "objective " + o + " vs brute force " + brute + " (rel " + Math.abs(o - brute) / brute + ")");
});
