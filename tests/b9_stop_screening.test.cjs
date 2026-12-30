// B9 "When can I stop screening?" — shared/stop-screening.js
//   node --test tests/b9_stop_screening.test.cjs
// (1) hypergeometric CDF vs brute-force subset enumeration, (2) the stopping test vs enumeration,
// (3) seeded simulation: realised failure rate (stop while true recall < target) of the rule <= alpha,
// (4) the "m consecutive irrelevant" heuristic, reported (not asserted to be safe).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const SS = require("../shared/stop-screening.js");

// brute force: enumerate every size-k subset of an urn with K relevant of M, count those with <= q relevant
function bruteCdf(M, K, k, q) {
  let good = 0, total = 0;
  const rec = (i, picked, rel) => {
    if (picked === k) { total++; if (rel <= q) good++; return; }
    if (i === M || M - i < k - picked) return;
    rec(i + 1, picked + 1, rel + (i < K ? 1 : 0)); // items 0..K-1 are relevant
    rec(i + 1, picked, rel);
  };
  rec(0, 0, 0);
  return good / total;
}

test("hypergeometric CDF equals brute-force enumeration (all small urns)", () => {
  let checked = 0;
  for (let M = 1; M <= 14; M++) for (let K = 0; K <= M; K++) for (let k = 0; k <= M; k++) for (let q = -1; q <= k; q++) {
    const a = SS.phyper(q, K, M - K, k), b = bruteCdf(M, K, k, q);
    assert.ok(Math.abs(a - b) < 1e-12, `M=${M} K=${K} k=${k} q=${q}: ${a} vs ${b}`);
    checked++;
  }
  assert.ok(checked > 5000);
});

test("hypergeometric CDF is accurate for large urns (known value and sum-to-one)", () => {
  // P(X<=0), M=1000, K=10, k=100: C(990,100)/C(1000,100) computed independently as a product
  let prod = 1; for (let i = 0; i < 10; i++) prod *= (900 - i) / (1000 - i);
  assert.ok(Math.abs(SS.phyper(0, 10, 990, 100) - prod) / prod < 1e-10);
  assert.ok(Math.abs(SS.phyper(10, 10, 990, 100) - 1) < 1e-12);
});

test("stop test p-value equals brute-force enumeration of the window draw", () => {
  // N=14 records; screened n=10 in order; window = last w. Test is P(X<=rW) with urn = window+unscreened.
  const labels = [1, 1, 0, 1, 0, 0, 0, 0, 0, 0];
  const N = 14, w = 5, target = 0.8;
  const t = SS.stopTest({ labels, N, target, confidence: 0.95, window: w });
  const r = 3, rW = 0, rBefore = 3;
  const Kmin = Math.floor(r / target) + 1;        // smallest relevant total with recall < target: 3/K<0.8 -> K>=4
  assert.equal(t.kMin, Kmin);
  const urn = N - (labels.length - w), K = Kmin - rBefore; // relevant that would sit in window+unscreened under H0
  assert.equal(t.urn, urn); assert.equal(t.urnRelevantH0, K);
  assert.ok(Math.abs(t.p - bruteCdf(urn, K, w, rW)) < 1e-12);
  assert.ok(Math.abs(t.confidence - (1 - t.p)) < 1e-15);
});

test("stop is withheld when nothing relevant is found, and trivially granted when everything is screened", () => {
  assert.equal(SS.stopTest({ labels: [0, 0, 0, 0], N: 100, window: 4 }).stop, false);
  const all = SS.stopTest({ labels: [1, 0, 1, 0], N: 4, window: 4 });
  assert.equal(all.stop, true); assert.equal(all.saved, 0);
});

test("monotone: a longer irrelevant tail never lowers the confidence", () => {
  const base = [];
  for (let i = 0; i < 40; i++) base.push(i % 4 === 0 ? 1 : 0);
  let prev = -1;
  for (let extra = 0; extra <= 300; extra += 20) {
    const t = SS.stopTest({ labels: base.concat(new Array(extra).fill(0)), N: 1000, window: 40 + extra > 100 ? 100 : 40 + extra });
    assert.ok(t.confidence >= prev - 1e-9, `extra=${extra}`); prev = t.confidence;
  }
});

test("consecutive-irrelevant heuristic", () => {
  assert.deepEqual(SS.consecutiveIrrelevant([1, 0, 0, 0], 3), { run: 3, m: 3, stop: true });
  assert.equal(SS.consecutiveIrrelevant([1, 0, 0, 1, 0], 3).stop, false);
  assert.equal(SS.consecutiveIrrelevant([], 3).run, 0);
});

test("input validation", () => {
  assert.throws(() => SS.stopTest({ labels: [0, 1], N: 1 }), /N/);
  assert.throws(() => SS.stopTest({ labels: [0, 2], N: 5 }), /0\/1/);
  assert.throws(() => SS.stopTest({ labels: [0, 1], N: 5, target: 1.2 }), /target/);
});

// ---------- seeded simulation ----------
const sim = require("../validation/b9-stop-screening/simulate.cjs");
test("simulation: realised failure rate of the quantile rule is <= alpha in every scenario", () => {
  const out = sim.run({ reps: 400, seed: 20261223 });
  for (const s of out.scenarios) {
    assert.ok(s.rule.failures / s.rule.stops <= 0.05, `scenario ${JSON.stringify(s.key)} failure ${s.rule.failures}/${s.rule.stops}`);
  }
  assert.ok(out.pooled.rule.failureRate <= 0.05, `pooled failure ${out.pooled.rule.failureRate}`);
});
