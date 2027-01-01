// node simulate.cjs <out.csv> <seed> <cells>   Data sets with the page's interval and a flat-prior Bayesian one (see PROTOCOL.md).
// cells: shape:k:tau2:c:reps joined by commas. Then metautility.R adds the R intervals and summarise.cjs prints the tables.
"use strict";
const fs = require("fs"), path = require("path");
const P = require(path.join(__dirname, "../../shared/proportion-beyond.js")), D = require(path.join(__dirname, "../../shared/rate-glmm.js"))._dist;
const [, , out, seed, cells] = process.argv;
let a = (+seed * 1000003) >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(U())) * Math.cos(2 * Math.PI * U()), pn = x => D.pnormUpper(-x), MU = 0.3;
const SHAPES = {
  normal: { draw: t => MU + t * Z(), above: (t, c) => (t === 0 ? +(MU > c) : pn((MU - c) / t)) },
  skewed: { draw: t => MU - t - t * Math.log(U()), above: (t, c) => Math.min(1, Math.exp(-(c - MU + t) / t)) },
  groups: { draw: t => MU + (U() < 0.5 ? -t : t), above: (t, c) => ((MU - t > c) + (MU + t > c)) / 2 }
};
// posterior nodes: flat prior on tau over (0, 10), mu integrated out, log-spaced grid
function bayes(y, v) {
  const N = []; let mx = -Infinity;
  for (let j = 0; j < 300; j++) {
    const s = 0.002 * Math.pow(5000, j / 299); let w = 0, m = 0, l = 0;
    v.forEach((x, i) => { const q = 1 / (x + s * s); w += q; m += q * y[i]; }); m /= w;
    v.forEach((x, i) => { l -= 0.5 * (Math.log(x + s * s) + (y[i] - m) ** 2 / (x + s * s)); }); l += Math.log(s) - 0.5 * Math.log(w);
    mx = Math.max(mx, l); N.push([l, s, m, Math.sqrt(1 / w)]);
  }
  let S = 0; N.forEach(n => { n[0] = Math.exp(n[0] - mx); S += n[0]; }); N.forEach(n => { n[0] /= S; });
  return N;
}
function bLimits(N, c) {
  const F = z => N.reduce((s, n) => s + n[0] * pn((c + n[1] * z - n[2]) / n[3]), 0);
  return [0.025, 0.975].map(p => { let lo = -38, hi = 38; if (F(lo) >= p) return 0; if (F(hi) < p) return 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; F(m) < p ? lo = m : hi = m; } return pn((lo + hi) / 2); });
}
if (require.main === module) {
  const L = [];
  for (const cell of cells.split(",")) {
    const [shape, k, t2, c, reps] = cell.split(":"), t = Math.sqrt(+t2), sh = SHAPES[shape], tr = sh.above(t, +c);
    for (let r = 0; r < +reps; r++) {
      const v = []; while (v.length < +k) { const z = Z(), x = 0.25 * z * z; if (x > 0.009 && x < 0.6) v.push(x); }
      const y = v.map(x => sh.draw(t) + Math.sqrt(x) * Z()), p = P.analyse(y, v.map(Math.sqrt), { c: +c });
      L.push([shape, k, t2, c, tr, p.lo, p.hi, ...bLimits(bayes(y, v), +c), y.join(" "), v.join(" ")].join(","));
    }
  }
  fs.writeFileSync(out, L.join("\n") + "\n");
}
module.exports = { bayes, bLimits };
