// Replays the 36 seeded settings of benchmark/beyond-r/median-to-mean/run.cjs (PR #1264) and writes every replicate's
// summary + the page's own answers to CSV so that R (estmeansd::get_SE) sees byte-identical inputs.
// usage: node export-1264.cjs [R=100] [B=200] [out=data-1264.csv]   env M2M_DIR = folder with fivenum-estmeansd.js and uncertainty.js (default ../../../median-to-mean)
const fs = require("fs"), path = require("path");
const dir = process.env.M2M_DIR || path.resolve(__dirname, "../../../median-to-mean");
const K = require(path.join(dir, "fivenum-estmeansd.js")), U = require(path.join(dir, "uncertainty.js"));
const R = +process.argv[2] || 100, B = +process.argv[3] || 200, out = process.argv[4] || path.join(__dirname, "data-1264.csv");
const DISTS = {
  "lognormal s=0.5": { draw: z => Math.exp(0.5 * z()), mean: Math.exp(0.125), sd: Math.sqrt(Math.expm1(0.25) * Math.exp(0.25)) },
  "lognormal s=1": { draw: z => Math.exp(z()), mean: Math.exp(0.5), sd: Math.sqrt(Math.expm1(1) * Math.exp(1)) },
  "exponential": { draw: (z, u) => -Math.log(1 - u()), mean: 1, sd: 1 },
  "gamma k=2": { draw: (z, u) => -Math.log(1 - u()) - Math.log(1 - u()), mean: 2, sd: Math.SQRT2 },
};
const rows = ["setting,dist,n,scenario,rep,min,q1,median,q3,max,true_mean,true_sd,luo_mean,wan_sd,page_luo_se,page_luo_ms,page_bc_mean,page_bc_se,page_bc_ms"];
let seed = 20261222, sid = 0;
for (const [dn, D] of Object.entries(DISTS)) for (const n of [15, 50, 200]) for (const sc of ["S1", "S2", "S3"]) {
  sid++;
  const u = U._rng(seed++), zf = U._normal(U._rng(seed++));
  for (let r = 0; r < R; r++) {
    const xs = Array.from({ length: n }, () => D.draw(zf, u));
    const s = U._summarise(xs, sc), full = Object.assign({ n }, s);
    const X = sc === "S1" ? [s.min, s.median, s.max] : sc === "S3" ? [s.min, s.q1, s.median, s.q3, s.max] : [s.q1, s.median, s.q3];
    const luo = K.luoMean(X, n, sc), wan = K.wanSD(X, n, sc);
    let t0 = process.hrtime.bigint(), pl = NaN, lms = NaN, pb = NaN, pbse = NaN, bms = NaN;
    try { pl = U.propagate(full, { B, seed: seed + r }).seConverted; } catch (e) {}
    lms = Number(process.hrtime.bigint() - t0) / 1e6; t0 = process.hrtime.bigint();
    try { const q = U.propagate(full, { B: Math.min(B, 100), seed: seed + 7 * r, estimator: "bc" }); pb = q.mean; pbse = q.seConverted; } catch (e) {}
    bms = Number(process.hrtime.bigint() - t0) / 1e6;
    const f = v => (v === undefined || v === null || !isFinite(v)) ? "NA" : String(v);
    rows.push([sid, JSON.stringify(dn), n, sc, r, f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max), D.mean, D.sd, luo, wan, f(pl), lms.toFixed(2), f(pb), f(pbse), bms.toFixed(2)].join(","));
  }
}
fs.writeFileSync(out, rows.join("\n") + "\n");
console.log("rows", rows.length - 1, "settings", sid);
