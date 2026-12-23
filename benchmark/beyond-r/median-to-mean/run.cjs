// Seeded simulation: how good are converted means, and is the propagated SE better calibrated than SD/sqrt(n)?
// node benchmark/beyond-r/median-to-mean/run.cjs [R=400] [B=200]  -> results.json (and a Markdown table on stdout)
const fs = require("fs"), path = require("path");
const K = require("../../../median-to-mean/fivenum-estmeansd.js"), U = require("../../../median-to-mean/uncertainty.js");
const R = +process.argv[2] || 400, B = +process.argv[3] || 200;
const DISTS = {
  "lognormal s=0.5": { draw: z => Math.exp(0.5 * z()), mean: Math.exp(0.125) },
  "lognormal s=1": { draw: z => Math.exp(z()), mean: Math.exp(0.5) },
  "exponential": { draw: (z, u) => -Math.log(1 - u()), mean: 1 },
  "gamma k=2": null, // built below (sum of two exponentials)
};
DISTS["gamma k=2"] = { draw: (z, u) => -Math.log(1 - u()) - Math.log(1 - u()), mean: 2 };
const sd = v => { const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)); };
const out = [], z975 = 1.959963984540054;
let seed = 20261222;
for (const [dn, D] of Object.entries(DISTS)) for (const n of [15, 50, 200]) for (const sc of ["S1", "S2", "S3"]) {
  const u = U._rng(seed++), zf = U._normal(U._rng(seed++));
  let bcN = 0; const acc = { luo: [], bc: [], mln: [] }, cov = { naive: 0, prop: 0, corr: 0, bc: 0, bcCorr: 0 }, bcCorrErr = [], wid = { naive: 0, prop: 0 }, corrErr = [], ratio = [], fail = { bc: 0, mln: 0, prop: 0 };
  for (let r = 0; r < R; r++) {
    const xs = Array.from({ length: n }, () => D.draw(zf, u));
    const s = U._summarise(xs, sc), full = Object.assign({ n }, s);
    const X = sc === "S1" ? [s.min, s.median, s.max] : sc === "S3" ? [s.min, s.q1, s.median, s.q3, s.max] : [s.q1, s.median, s.q3];
    const luo = K.luoMean(X, n, sc), wan = K.wanSD(X, n, sc);
    acc.luo.push(luo - D.mean);
    try { acc.bc.push(K.bc(full).mean - D.mean); } catch (e) { fail.bc++; }
    try { const m = K.mln(full); if (isFinite(m.mean)) acc.mln.push(m.mean - D.mean); else fail.mln++; } catch (e) { fail.mln++; }
    try { const q = U.propagate(full, { B: Math.min(B, 100), seed: seed + 7 * r, estimator: "bc" }); bcN++; cov.bc += Math.abs(q.mean - D.mean) <= z975 * q.seConverted; cov.bcCorr += Math.abs(q.meanCorrected - D.mean) <= z975 * q.seConverted; bcCorrErr.push(q.meanCorrected - D.mean); } catch (e) { fail.bcProp = (fail.bcProp || 0) + 1; if (process.env.DEBUG) console.error(e.message); }
    const nv = wan / Math.sqrt(n);
    cov.naive += Math.abs(luo - D.mean) <= z975 * nv; wid.naive += 2 * z975 * nv;
    try { const p = U.propagate(full, { B, seed: seed + r }); cov.prop += Math.abs(luo - D.mean) <= z975 * p.seConverted; wid.prop += 2 * z975 * p.seConverted; ratio.push(p.ratio); cov.corr += Math.abs(p.meanCorrected - D.mean) <= z975 * p.seConverted; corrErr.push(p.meanCorrected - D.mean); } catch (e) { fail.prop++; }
  }
  const st = v => ({ k: v.length, bias: v.reduce((a, b) => a + b, 0) / v.length, rmse: Math.sqrt(v.reduce((a, b) => a + b * b, 0) / v.length) });
  const np = R - fail.prop;
  out.push({ dist: dn, n, scenario: sc, R, B, luoWan: st(acc.luo), boxCox: st(acc.bc), mln: st(acc.mln), fail,
    coverageNaive: cov.naive / R, coveragePropagated: np ? cov.prop / np : null, coverageCorrected: np ? cov.corr / np : null, coverageBC: bcN ? cov.bc / bcN : null, coverageBCCorrected: bcN ? cov.bcCorr / bcN : null, bcCorrected: st(bcCorrErr), corrected: st(corrErr), meanWidthNaive: wid.naive / R, meanWidthPropagated: np ? wid.prop / np : null, medianRatio: ratio.sort((a, b) => a - b)[ratio.length >> 1] });
}
fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify({ R, B, seed: 20261222, quantile: "R type 7", rows: out }, null, 1));
const f = x => x === null ? "NA" : x.toFixed(3);
console.log("| distribution | n | summary | Luo bias | Luo RMSE | BC bias | BC RMSE | MLN bias | MLN RMSE | Luo-corrected bias | Luo-corrected RMSE | cover SD/sqrt(n) | cover propagated SE | cover corrected + propagated SE | cover BC + bootstrap SE | cover BC bias-corrected + SE | SE ratio |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of out) console.log(`| ${r.dist} | ${r.n} | ${r.scenario === "S1" ? "min,med,max" : r.scenario === "S3" ? "min,Q1,med,Q3,max" : "Q1,med,Q3"} | ${f(r.luoWan.bias)} | ${f(r.luoWan.rmse)} | ${f(r.boxCox.bias)} | ${f(r.boxCox.rmse)} | ${f(r.mln.bias)} | ${f(r.mln.rmse)} | ${f(r.corrected.bias)} | ${f(r.corrected.rmse)} | ${f(r.coverageNaive)} | ${f(r.coveragePropagated)} | ${f(r.coverageCorrected)} | ${f(r.coverageBC)} | ${f(r.coverageBCCorrected)} | ${f(r.medianRatio)} |`);
