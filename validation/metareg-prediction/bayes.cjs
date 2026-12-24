// Added after the confirmatory run: the Bayesian predictive interval of bayesmeta::bmr (flat prior on tau and on the coefficients).
// node bayes.cjs run <seed> <reps> <k,k,...>   page and Bayes on the same data, primary cells
// node bayes.cjs one <sets.json>               limits for given data (checked against bmr by bayes.R)
"use strict";
const fs = require("fs"), root = require("path").join(__dirname, "../../shared/");
const P = require(root + "metareg-prediction.js"), D = require(root + "rate-glmm.js")._dist, pn = z => D.pnormUpper(-z), mean = a => a.reduce((s, q) => s + q, 0) / a.length;
// Posterior of tau: restricted likelihood on tau = s*u/(1-u), midpoint rule in u; central 95% of the predictive mixture.
function bayes(y, v, x, x0, G = 400) {
  const n = y.length, s = Math.sqrt(n / v.reduce((a, q) => a + 1 / q, 0)) * 2, N = [];
  for (let g = 0; g < G; g++) {
    const u = (g + 0.5) / G, tau = s * u / (1 - u), t = tau * tau; let w = 0, mx = 0, my = 0, sx = 0, sy = 0, Q = 0, l = 0, i;
    for (i = 0; i < n; i++) { const q = 1 / (v[i] + t); w += q; mx += q * x[i]; my += q * y[i]; l += Math.log(q); } mx /= w; my /= w;
    for (i = 0; i < n; i++) { const q = 1 / (v[i] + t); sx += q * (x[i] - mx) ** 2; sy += q * (x[i] - mx) * (y[i] - my); } const b = sy / sx;
    for (i = 0; i < n; i++) Q += (y[i] - my - b * (x[i] - mx)) ** 2 / (v[i] + t);
    N.push([0.5 * (l - Math.log(w) - Math.log(sx) - Q) - 2 * Math.log(1 - u), my + b * (x0 - mx), Math.sqrt(t + 1 / w + (x0 - mx) ** 2 / sx)]);
  }
  const m = Math.max(...N.map(q => q[0])); let S = 0; N.forEach(q => { q[0] = Math.exp(q[0] - m); S += q[0]; });
  const F = z => N.reduce((a, q) => a + q[0] * pn((z - q[1]) / q[2]), 0) / S;
  return [0.025, 0.975].map(p => { let lo = -1, hi = 1; while (F(lo) > p) lo *= 2; while (F(hi) < p) hi *= 2; for (let i = 0; i < 40; i++) { const c = (lo + hi) / 2; F(c) < p ? lo = c : hi = c; } return (lo + hi) / 2; });
}
const [, , mode, ...a] = process.argv;
if (mode === "one") console.log(JSON.parse(fs.readFileSync(a[0], "utf8")).map(s => bayes(s.y, s.v, s.x, s.x0, 4000).join(" ")).join("\n"));
else {
  let z = (+a[0] * 1000003) >>> 0; const U = () => { z = (z + 0x6D2B79F5) >>> 0; let t = Math.imul(z ^ (z >>> 15), z | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  const Z = () => Math.sqrt(-2 * Math.log(U())) * Math.cos(2 * Math.PI * U());
  for (const k of a[2].split(",").map(Number)) for (const t2 of [0.02, 0.1, 0.4]) for (const x0 of [0, 1.5]) {
    const R = [[], []], tau = Math.sqrt(t2);
    for (let r = 0; r < +a[1]; r++) {
      const v = []; while (v.length < k) { const e = Z(), q = 0.25 * e * e; if (q > 0.009 && q < 0.6) v.push(q); }
      const x = v.map(Z), y = x.map((q, i) => 0.3 + 0.3 * q + Math.sqrt(t2 + v[i]) * Z()), p = P.interval(y, v, x, x0), m = 0.3 + 0.3 * x0;
      // exact expected coverage and miss distance for a normal new effect
      const L = q => { const h = q / tau; return tau * (Math.exp(-h * h / 2) / Math.sqrt(2 * Math.PI) - h * D.pnormUpper(h)); };
      [[p.lo, p.hi], bayes(y, v, x, x0)].forEach(([lo, hi], j) => R[j].push([pn((hi - m) / tau) - pn((lo - m) / tau), hi - lo, hi - lo + 40 * (L(hi - m) + L(m - lo))]));
    }
    console.log([k, t2, x0, ...R.flatMap(g => [100 * mean(g.map(q => q[0])), mean(g.map(q => q[1])), mean(g.map(q => q[2]))].map(q => q.toFixed(2)))].join(","));
  }
}
