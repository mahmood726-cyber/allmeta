"use strict";
// Dumps seeded permutation-test cases and the page's p-values for comparison with R (coin::independence_test + independent enumeration).
// Usage: node r-compare-dump.cjs <out.json>   then   Rscript r-compare.R <out.json>
const fs = require("fs"), path = require("path");
const T = require("../../shared/transitivity-test.js");
let a = 20261223; const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const norm = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U());
// 10 unweighted + 3 weighted + 1 ties case; group sizes chosen so some are exactly enumerable (<= 200000 assignments) and some need Monte Carlo
const specs = [
  { sizes: [2, 2], shift: [0, 1.5] }, { sizes: [3, 4], shift: [0, 1] }, { sizes: [2, 3, 3], shift: [0, 0, 1] }, { sizes: [4, 4, 4], shift: [0, 0.5, 1] },
  { sizes: [3, 5, 4], shift: [0, 0, 0] }, { sizes: [5, 5, 5, 5], shift: [0, 0, 0, 2] }, { sizes: [6, 6, 6], shift: [0, 0.3, 0.8] }, { sizes: [8, 7, 9], shift: [0, 0, 0.5] },
  { sizes: [10, 10, 10, 10], shift: [0, 0.2, 0.2, 0.9] }, { sizes: [12, 6, 9, 5, 8], shift: [0, 0, 0.4, 0, 0.6] }
];
const cases = [];
specs.forEach((s, i) => {
  const groups = {}; s.sizes.forEach((k, g) => { groups["g" + g] = []; for (let j = 0; j < k; j++) groups["g" + g].push({ value: +(s.shift[g] + norm()).toFixed(3) }); });
  cases.push({ id: "u" + (i + 1), weighted: false, groups });
});
[{ sizes: [3, 4, 3], shift: [0, 0.5, 1] }, { sizes: [4, 4], shift: [0, 1] }, { sizes: [5, 6, 7], shift: [0, 0.3, 0.6] }].forEach((s, i) => {
  const groups = {}; s.sizes.forEach((k, g) => { groups["g" + g] = []; for (let j = 0; j < k; j++) groups["g" + g].push({ value: +(s.shift[g] + norm()).toFixed(3), n: 20 + Math.floor(U() * 400) }); });
  cases.push({ id: "w" + (i + 1), weighted: true, groups });
});
{ const groups = { a: [1, 1, 2, 2, 3].map(v => ({ value: v })), b: [2, 3, 3, 4, 4, 5].map(v => ({ value: v })), c: [1, 2, 2, 5, 5].map(v => ({ value: v })) }; cases.push({ id: "ties", weighted: false, groups }); }
cases.forEach(c => {
  const ex = T.permutationTest(c.groups, { maxExact: 2e7 });                 // exact if enumerable within 2e7 (slow for the largest, skipped otherwise)
  const mc = T.permutationTest(c.groups, { maxExact: 0, nPerm: 1000000, seed: 11 }); // forced Monte Carlo, B = 1e6
  const dflt = T.permutationTest(c.groups, {});                              // page default behaviour
  c.page = { exact: ex.method === "exact" ? ex.p : null, mc1e6: mc.p, stat: ex.stat, default: { p: dflt.p, method: dflt.method }, exactMethod: ex.method, exactP: ex.p };
});
fs.writeFileSync(process.argv[2] || path.join(__dirname, "r-cases.json"), JSON.stringify({ cases }));
console.log(cases.map(c => [c.id, c.page.exactMethod, c.page.exactP.toFixed(6), c.page.mc1e6.toFixed(6), c.page.default.method].join(" ")).join("\n"));
