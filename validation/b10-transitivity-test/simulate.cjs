// Seeded simulation: Type I / power of the transitivity permutation test, and how often it fires versus
// the repo's node-split and design-by-treatment code (the shipped nma-inconsistency engine, run in vm).
//   node validation/b10-transitivity-test/simulate.cjs [reps]   -> results.json + table on stdout
"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const TT = require("../../shared/transitivity-test.js");

const html = fs.readFileSync(path.resolve(__dirname, "../../nma-inconsistency/index.html"), "utf8");
const script = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("function fitNMA("));
const els = new Map();
for (const id of ["src", "f-model", "btn-run", "ns-body", "ns-plot", "dbt"]) els.set(id, { value: "", innerHTML: "", textContent: "", setAttribute() {}, addEventListener() {} });
const ctx = { document: { getElementById: id => els.get(id) } }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(script, ctx, { filename: "nma-inconsistency/index.html", timeout: 10000 });
const E = ctx;

const REPS = Number(process.argv[2]) || 1000, ALPHA = 0.05, TAU = 0.1, SE = 0.25;
const THETA = [0, 0.3, 0.5, 0.2], NAMES = ["A", "B", "C", "D"];
// tri: triangle A,B,C (3 comparisons, ONE inconsistency df, so node-split and DBT coincide).
// k4 : complete graph on A,B,C,D (6 comparisons, 3 inconsistency df).
const NETS = { tri: [[0, 1], [0, 2], [1, 2]], k4: [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]] };

function makeRng(seed) { const u = TT.mulberry32(seed); return { u, z() { return Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); } }; }

// sc: {delta: shift of the measured modifier in AC (SD units), b: modifier x effect of C vs A,
//      hidden: extra bias on AC from an UNMEASURED modifier, nNull: extra balanced null modifiers}
function simulate(k, sc, rng) {
  const CMP = NETS[sc.net || "tri"], nc = CMP.length, acIdx = CMP.findIndex(c => c[0] === 0 && c[1] === 2);
  const per = Array(nc).fill(Math.floor(k / nc)); for (let i = 0; i < k % nc; i++) per[i]++;
  const rows = [], trials = [];
  let id = 0;
  CMP.forEach(([s, t], c) => {
    for (let j = 0; j < per[c]; j++) {
      const x = rng.z() + (c === acIdx ? sc.delta : 0);
      const beta = [0, 0, sc.b, 0];
      let te = (THETA[t] - THETA[s]) + (beta[t] - beta[s]) * x + (c === acIdx ? sc.hidden : 0) + TAU * rng.z() + SE * rng.z();
      id++;
      rows.push({ study: "s" + id, A: NAMES[s], B: NAMES[t], te, se: SE });
      const mods = { x }; for (let q = 0; q < sc.nNull; q++) mods["z" + q] = rng.z();
      trials.push({ node: NAMES[s] + NAMES[t], mods });
    }
  });
  return { rows, trials };
}

function oneRep(k, sc, rng, seed) {
  const { rows, trials } = simulate(k, sc, rng);
  const modifiers = [{ id: "x", name: "x" }]; for (let q = 0; q < sc.nNull; q++) modifiers.push({ id: "z" + q, name: "z" + q });
  const tr = TT.assessTransitivityTest({ trials, modifiers, nPerm: 999, maxExact: 40000, seed });
  const out = { transFlag: tr.modifiers[0].flag, transRawP: tr.modifiers[0].p < ALPHA, anyFlag: tr.nFlag > 0, nullFlag: tr.modifiers.slice(1).some(m => m.flag), smdFlag: tr.pairs.some(p => p.flag), smdCiFlag: tr.pairs.some(p => p.smdLo > 0.25 || p.smdHi < -0.25), method: tr.modifiers[0].method };
  try {
    const tau2 = E.estimateTau2(rows, "DL");
    const ns = E.nodeSplit(rows, undefined, tau2), g = E.dbt(rows, tau2);
    out.nsAny = ns.some(s => s.p < ALPHA);
    out.nsHolm = ns.length ? Math.min(1, Math.min(...ns.map(s => s.p)) * ns.length) < ALPHA : false;
    out.dbt = Number.isFinite(g.p) && g.p < ALPHA;
    out.ok = true;
  } catch (e) { out.ok = false; }
  return out;
}

const SCEN = [
  { id: "S1 null (no imbalance, no effect modification)", delta: 0, b: 0, hidden: 0, nNull: 2 },
  { id: "S2 imbalance only (delta=1 SD, b=0)", delta: 1, b: 0, hidden: 0, nNull: 0 },
  { id: "S3 imbalance + effect modification (delta=1, b=0.5)", delta: 1, b: 0.5, hidden: 0, nNull: 0 },
  { id: "S4 imbalance + effect modification (delta=1, b=1)", delta: 1, b: 1, hidden: 0, nNull: 0 },
  { id: "S5 effect modification, balanced (delta=0, b=1)", delta: 0, b: 1, hidden: 0, nNull: 0 },
  { id: "S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced)", delta: 0, b: 0, hidden: 0.5, nNull: 0 },
  { id: "S7 small imbalance (delta=0.5, b=1)", delta: 0.5, b: 1, hidden: 0, nNull: 0 },
];
const RUNS = [];
SCEN.forEach((sc, si) => [6, 12, 18, 30].forEach(k => RUNS.push({ sc: Object.assign({}, sc, { net: "tri" }), si, k })));
[0, 1, 3, 5].forEach(si => [12, 18, 30].forEach(k => RUNS.push({ sc: Object.assign({}, SCEN[si], { net: "k4", id: SCEN[si].id }), si: si + 10, k })));
const results = [];
RUNS.forEach(({ sc, si, k }) => {
  const rng = makeRng(1000 * (si + 1) + k), cnt = { n: 0, trans: 0, transRaw: 0, any: 0, nullFlag: 0, smd: 0, smdCi: 0, ns: 0, nsHolm: 0, dbt: 0, nsOrDbt: 0, transAndInc: 0, transNotInc: 0, incNotTrans: 0, exact: 0, bad: 0 };
  for (let r = 0; r < REPS; r++) {
    const o = oneRep(k, sc, rng, 7919 * r + k);
    if (!o.ok) { cnt.bad++; continue; }
    cnt.n++; cnt.trans += o.transFlag; cnt.transRaw += o.transRawP; cnt.any += o.anyFlag; cnt.nullFlag += o.nullFlag; cnt.smd += o.smdFlag; cnt.smdCi += o.smdCiFlag;
    cnt.ns += o.nsAny; cnt.nsHolm += o.nsHolm; cnt.dbt += o.dbt; const inc = o.nsAny || o.dbt; cnt.nsOrDbt += inc;
    cnt.transAndInc += (o.transFlag && inc); cnt.transNotInc += (o.transFlag && !inc); cnt.incNotTrans += (!o.transFlag && inc); cnt.exact += o.method === "exact";
  }
  const f = (x) => +(x / cnt.n).toFixed(3);
  results.push({ scenario: sc.id, net: sc.net, k, reps: cnt.n, skipped: cnt.bad, trans: f(cnt.trans), transRawP: f(cnt.transRaw), transAnyOfModifiers: f(cnt.any), nullModifierFlagged: sc.nNull ? f(cnt.nullFlag) : null,
    pairSmdFlag: f(cnt.smd), pairSmdCiFlag: f(cnt.smdCi), nodeSplitAny: f(cnt.ns), nodeSplitHolm: f(cnt.nsHolm), dbt: f(cnt.dbt), nodeSplitOrDbt: f(cnt.nsOrDbt), transAndInc: f(cnt.transAndInc), transNotInc: f(cnt.transNotInc), incNotTrans: f(cnt.incNotTrans), exactShare: f(cnt.exact) });
});
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify({ reps: REPS, alpha: ALPHA, tau: TAU, se: SE, theta: THETA, results }, null, 1) + "\n");
console.log("| net | scenario | k | trans raw p | trans Holm | pair SMD>0.25 | SMD CI beyond 0.25 | node-split any | node-split Holm | DBT | NS or DBT | trans only | inc only | both |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
results.forEach(r => console.log(`| ${r.net} | ${r.scenario} | ${r.k} | ${r.transRawP.toFixed(3)} | ${r.trans.toFixed(3)} | ${r.pairSmdFlag.toFixed(3)} | ${r.pairSmdCiFlag.toFixed(3)} | ${r.nodeSplitAny.toFixed(3)} | ${r.nodeSplitHolm.toFixed(3)} | ${r.dbt.toFixed(3)} | ${r.nodeSplitOrDbt.toFixed(3)} | ${r.transNotInc.toFixed(3)} | ${r.incNotTrans.toFixed(3)} | ${r.transAndInc.toFixed(3)} |`));
