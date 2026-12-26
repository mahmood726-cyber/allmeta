// Replays the 28 seeded settings of benchmark/beyond-r/shape-sensitivity/run.cjs (PR #1388) and writes every replicate's
// summary + the page's SD band to CSV, so that R (estmeansd::get_SE) sees identical inputs.
// usage: node export-1388.cjs [reps=100] [B=60] [seed=20261223] [out=data-1388.csv]   env M2M_DIR as in export-1264.cjs
'use strict';
const fs = require('fs'), path = require('path');
const dir = process.env.M2M_DIR || path.resolve(__dirname, '../../../median-to-mean');
const S = require(path.join(dir, 'shape-sensitivity.js')), E = require(path.join(dir, 'fivenum-estmeansd.js'));
const reps = +process.argv[2] || 100, B = +process.argv[3] || 60, seed = +process.argv[4] || 20261223, out = process.argv[5] || path.join(__dirname, 'data-1388.csv');
const Z = (u, rnd) => { const a = Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * u); return a; };
// truths: sampler(rnd) and true SD (analytic)
function gammaSample(k, rnd) { // Marsaglia-Tsang, k>=1
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { const u1 = rnd(), u2 = rnd(); x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = rnd(); if (Math.log(u) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
}
const nrm = rnd => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
const TRUTH = {
  'normal(10,2)': { f: r => 10 + 2 * nrm(r), sd: 2, inFamily: true },
  'lognormal(sigma .5)': { f: r => Math.exp(2 + .5 * nrm(r)), sd: Math.sqrt(Math.expm1(.25) * Math.exp(4 + .25)), inFamily: true },
  'lognormal(sigma 1)': { f: r => Math.exp(1 + nrm(r)), sd: Math.sqrt(Math.expm1(1) * Math.exp(2 + 1)), inFamily: true },
  'gamma(2,1)': { f: r => gammaSample(2, r), sd: Math.sqrt(2), inFamily: true },
  'weibull(1.5,5)': { f: r => 5 * Math.pow(-Math.log(1 - r()), 1 / 1.5), sd: 5 * Math.sqrt(Math.exp(E.lgamma(1 + 2 / 1.5)) - Math.exp(2 * E.lgamma(1 + 1 / 1.5))), inFamily: true },
  'log-logistic(shape 4)': { f: r => { const u = r(); return 5 * Math.pow(u / (1 - u), 1 / 4); }, sd: 5 * Math.sqrt((Math.PI / 4) * 2 / Math.sin(2 * Math.PI / 4) - Math.pow((Math.PI / 4) / Math.sin(Math.PI / 4), 2)), inFamily: false },
  'two-normal mixture 80/20': { f: r => (r() < .8 ? 10 + 2 * nrm(r) : 18 + 3 * nrm(r)), sd: Math.sqrt(.8 * 4 + .2 * 9 + .8 * .2 * 64), inFamily: false }
};
function mulberry(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rows = ['setting,truth,in_family,n,scenario,rep,min,q1,median,q3,max,true_sd,page_band_lo,page_band_hi,page_range_lo,page_range_hi,page_qe_sd,n_plausible,page_ms'];
let sid = 0; const f = v => (v === undefined || v === null || !isFinite(v)) ? 'NA' : String(v);
for (const name of Object.keys(TRUTH)) for (const n of [20, 100]) for (const sc of ['S1', 'S2']) {
  sid++; const T = TRUTH[name]; const rnd = mulberry(seed + n * 7 + (sc === 'S1' ? 1 : 2) + name.length * 131);
  for (let r = 0; r < reps; r++) {
    const xs = Array.from({ length: n }, () => T.f(rnd)).sort((a, b) => a - b);
    const s = S.summaryOf(sc, xs); const t0 = process.hrtime.bigint(); let res = null;
    try { res = S.analyse(s, { B, seed: seed + r }); } catch (e) {}
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    rows.push([sid, JSON.stringify(name), T.inFamily ? 1 : 0, n, sc, r, f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max), T.sd,
      res ? f(res.bandLo) : 'NA', res ? f(res.bandHi) : 'NA', res ? f(res.sdMin) : 'NA', res ? f(res.sdMax) : 'NA', res ? f(res.qeSd) : 'NA', res ? res.plausible.length : 'NA', ms.toFixed(2)].join(','));
  }
}
fs.writeFileSync(out, rows.join('\n') + '\n'); console.log('rows', rows.length - 1, 'settings', sid);
