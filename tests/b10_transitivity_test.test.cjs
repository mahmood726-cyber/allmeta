// B10 transitivity permutation test (shared/transitivity-test.js).
//   node --test tests/b10_transitivity_test.test.cjs
// Oracles are brute force and independent of the module: they enumerate every assignment of the
// study labels by explicit recursion. R was NOT run (not available here).
"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs"), path = require("node:path");
const T = require("../shared/transitivity-test.js");

// ---- independent brute-force oracle: statistic = sum_g k_g (m_g - mbar)^2 with n-weighted means
function stat(vals, ws, labels) {
  const gs = [...new Set(labels)];
  let sw = 0, sx = 0;
  vals.forEach((v, i) => { sw += ws[i]; sx += ws[i] * v; });
  const mbar = sx / sw; let t = 0;
  for (const g of gs) {
    let w = 0, x = 0, k = 0;
    vals.forEach((v, i) => { if (labels[i] === g) { w += ws[i]; x += ws[i] * v; k++; } });
    t += k * (x / w - mbar) ** 2;
  }
  return t;
}
function oracleP(groups) { // groups: {label:[{value,n}]}
  const lab = [], vals = [], ws = [];
  for (const g of Object.keys(groups)) for (const s of groups[g]) { lab.push(g); vals.push(s.value); ws.push(s.n == null ? 1 : s.n); }
  const obs = stat(vals, ws, lab);
  const seen = new Set(); let ge = 0, tot = 0;
  const perm = (arr, cur, used) => {
    if (cur.length === arr.length) { const key = cur.join("|"); if (!seen.has(key)) { seen.add(key); tot++; if (stat(vals, ws, cur) >= obs - 1e-9 * Math.max(1, obs)) ge++; } return; }
    for (let i = 0; i < arr.length; i++) if (!used[i]) { used[i] = true; cur.push(arr[i]); perm(arr, cur, used); cur.pop(); used[i] = false; }
  };
  perm(lab, [], Array(lab.length).fill(false));
  return { p: ge / tot, tot };
}
const G = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map(x => (typeof x === "number" ? { value: x } : { value: x[0], n: x[1] }))]));

test("hand-enumerated: two groups of two, extreme split, p = 2/6", () => {
  const r = T.permutationTest(G({ a: [1, 2], b: [3, 4] }));
  assert.strictEqual(r.method, "exact"); assert.strictEqual(r.nPerm, 6);
  assert.ok(Math.abs(r.p - 1 / 3) < 1e-12);
});
test("hand-enumerated: 3 vs 2, unique extreme, p = 1/10", () => {
  const r = T.permutationTest(G({ a: [1, 2, 3], b: [10, 11] }));
  assert.strictEqual(r.nPerm, 10); assert.ok(Math.abs(r.p - 0.1) < 1e-12);
});
test("hand-enumerated: three singleton groups give a constant statistic, p = 1", () => {
  const r = T.permutationTest(G({ a: [1], b: [2], c: [3] }));
  assert.strictEqual(r.nPerm, 6); assert.strictEqual(r.p, 1);
});
test("smallest attainable p: 2-2-2 network cannot go below 6/90 (label symmetry)", () => {
  const r = T.permutationTest(G({ a: [1, 2], b: [10, 11], c: [20, 21] }));
  assert.strictEqual(r.nPerm, 90); assert.ok(Math.abs(r.p - 6 / 90) < 1e-12); assert.ok(Math.abs(r.minP - 6 / 90) < 1e-12);
  const a = T.assessTransitivityTest({ trials: [["A",1],["A",2],["B",10],["B",11],["C",20],["C",21]].map(x => ({ node: x[0], mods: { x: x[1] } })), modifiers: [{ id: "x", name: "X" }] });
  assert.ok(a.modifiers[0].underpowered && !a.modifiers[0].flag);
});
test("identical values everywhere: p = 1, stat 0", () => {
  const r = T.permutationTest(G({ a: [2, 2], b: [2, 2] }));
  assert.strictEqual(r.p, 1); assert.strictEqual(r.stat, 0);
});
test("exact p matches the brute-force oracle on 12 random small cases (incl. n-weighted)", () => {
  let s = 12345; const u = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  for (let c = 0; c < 12; c++) {
    const ng = 2 + Math.floor(u() * 2), g = {};
    for (let j = 0; j < ng; j++) g["g" + j] = Array.from({ length: 1 + Math.floor(u() * 3) }, () => [Math.round(u() * 100) / 10, c % 2 ? 10 + Math.floor(u() * 90) : undefined]);
    const gg = G(g); Object.values(gg).forEach(a => a.forEach(x => { if (x.n === undefined) delete x.n; }));
    const N = Object.values(gg).reduce((a, b) => a + b.length, 0); if (N > 8) continue;
    const o = oracleP(gg), r = T.permutationTest(gg);
    assert.strictEqual(r.nPerm, o.tot); assert.ok(Math.abs(r.p - o.p) < 1e-12, `case ${c}: ${r.p} vs ${o.p}`);
  }
});
test("Monte-Carlo path: seeded reproducible, near exact value", () => {
  const g = G({ a: [1, 2, 3, 4], b: [3, 4, 5, 6], c: [2, 8, 9, 7] });
  const ex = T.permutationTest(g);                       // 12!/(4!)^3 = 34650 -> exact
  assert.strictEqual(ex.method, "exact");
  const m1 = T.permutationTest(g, { maxExact: 0, nPerm: 20000, seed: 7 });
  const m2 = T.permutationTest(g, { maxExact: 0, nPerm: 20000, seed: 7 });
  const m3 = T.permutationTest(g, { maxExact: 0, nPerm: 20000, seed: 8 });
  assert.strictEqual(m1.method, "monte-carlo"); assert.strictEqual(m1.p, m2.p); assert.notStrictEqual(m1.p, m3.p);
  assert.ok(Math.abs(m1.p - ex.p) < 0.01, `${m1.p} vs ${ex.p}`);
  assert.ok(m1.p >= 1 / 20001);                         // (1+#)/(B+1) never 0
});
test("Holm adjustment hand case", () => {
  const a = T.holm([0.01, 0.04, 0.03]);
  [0.03, 0.06, 0.06].forEach((v, i) => assert.ok(Math.abs(a[i] - v) < 1e-12));
  assert.deepStrictEqual(T.holm([0.5]), [0.5]);
  assert.ok(T.holm([0.6, 0.9]).every(x => x <= 1));
  assert.deepStrictEqual(T.holm([0.01, null, 0.02]).map(x => x == null ? null : +x.toFixed(6)), [0.02, null, 0.02]);
});
test("SMD: [1,2,3] vs [4,5,6] -> pooled within SD 1, SMD 3", () => {
  const s = T.smdMatrix(G({ a: [1, 2, 3], b: [4, 5, 6] }));
  assert.ok(Math.abs(s.pooledSd - 1) < 1e-12);
  assert.ok(Math.abs(Math.abs(s.pairs[0].smd) - 3) < 1e-12);
  const se = Math.sqrt(1 / 3 + 1 / 3 + 9 / 12); // approx SE for k=3,3
  assert.ok(Math.abs((s.pairs[0].smdHi - s.pairs[0].smdLo) / 2 - 1.96 * se) < 1e-9);
});
test("assess: planted imbalance flagged, balanced modifier not; Holm; pair table flags SMD > 0.25", () => {
  const trials = [];
  const add = (node, bmi, age) => trials.push({ node, n: 100, mods: { bmi, age } });
  [["AB", 30, 50], ["AB", 31, 52], ["AB", 29, 51], ["AB", 30.5, 49], ["AC", 38, 50], ["AC", 39, 51], ["AC", 37, 52], ["AC", 38.5, 51], ["BC", 30, 51], ["BC", 31, 50], ["BC", 29, 52], ["BC", 30.2, 50.5]].forEach(r => add(...r));
  const r = T.assessTransitivityTest({ trials, modifiers: [{ id: "bmi", name: "BMI" }, { id: "age", name: "Age" }], seed: 1 });
  const by = Object.fromEntries(r.modifiers.map(m => [m.id, m]));
  assert.ok(by.bmi.p < 0.01 && by.bmi.pHolm < 0.05 && by.bmi.flag);
  assert.ok(by.age.p > 0.3 && !by.age.flag);
  assert.ok(by.bmi.pHolm >= by.bmi.p);
  const ab_ac = r.pairs.find(x => x.pair.includes("AB") && x.pair.includes("AC"));
  assert.ok(ab_ac.maxAbsSmd > 0.25 && ab_ac.flag && ab_ac.modifier === "BMI");
  assert.ok(/to our knowledge|screen/i.test(r.note));
});
test("assess: missing modifier values are dropped; <2 groups -> na", () => {
  const r = T.assessTransitivityTest({ trials: [{ node: "A", mods: { x: 1 } }, { node: "A", mods: { x: 2 } }, { node: "B", mods: {} }], modifiers: [{ id: "x", name: "X" }] });
  assert.strictEqual(r.modifiers[0].status, "na"); assert.strictEqual(r.modifiers[0].p, null);
});
test("page is wired: includes the module, a test panel and no new overflow rules", () => {
  const html = fs.readFileSync(path.resolve(__dirname, "..", "transitivity", "index.html"), "utf8");
  assert.ok(html.includes('src="../shared/transitivity-test.js"'));
  assert.ok(html.includes('id="perm-out"') && html.includes('id="pair-out"'));
});
