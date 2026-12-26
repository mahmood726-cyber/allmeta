'use strict';
/* gmeta "exact1" fast enough for a simulation. Same steps, starting values, Nelder-Mead rule, integration grid and root finder
 * as shared/gmeta-exact.js (the checked port of gmeta 2.3-1); only the integrand is evaluated from precomputed logarithms and the
 * noncentral hypergeometric terms from precomputed binomial coefficients. "node exact1-fast.cjs" compares it with the stored
 * output of the real R package (exact-rare-events/validate/gmeta-reference.json). The adjusted version is not offered: it depends
 * on the fitted risks themselves, and where the fitted beta distribution collapses to a point the shortcut was off by up to 0.19. */
const G = require('../../shared/gmeta-exact.js'), D = require('../../shared/rate-glmm.js')._dist;
const lg = D.lgamma, sum = a => a.reduce((s, v) => s + v, 0), mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const Q = [], W = [];
for (let i = 0; i <= 999; i++) { Q.push(Math.min(0.0001 + i * 0.0001, 0.1)); W.push(0.0001); }
for (let i = 0; i <= 898; i++) { Q.push(Math.min(0.101 + i * 0.001, 0.999)); W.push(0.001); }
const LQ = Q.map(Math.log), L1 = Q.map(q => Math.log1p(-q));
function weights(x, y, N, M) {
  const K = x.length; if (!sum(x) || !sum(y)) return G.estimates(x, y, N, M);
  const mu = mean(y.map((v, i) => v / M[i])), v2 = variance(y.map((v, i) => v / M[i])), b1 = mu * (mu * (1 - mu) / v2 - 1), b2 = b1 * (1 - mu) / mu;
  const cst = x.map((v, i) => lg(N[i] + 1) - lg(v + 1) - lg(N[i] - v + 1) + lg(M[i] + 1) - lg(y[i] + 1) - lg(M[i] - y[i] + 1));
  // log integral of dbinom(x, N, q1) dbinom(y, M, q) dbeta(q, a, b), and the mean of q under the integrand
  const run = (i, a, b, ps, D1, lb, wantMean) => {
    const e1 = x[i] + y[i] + a - 1, e2 = N[i] - x[i] + M[i] - y[i] + b - 1, base = x[i] * Math.log(ps) + cst[i] - lb; let s = 0, q = 0;
    for (let j = 0; j < Q.length; j++) { const v = W[j] * Math.exp(base + e1 * LQ[j] + e2 * L1[j] - N[i] * D1[j]); s += v; if (wantMean) q += v * Q[j]; }
    return wantMean ? q / s : Math.log(s);
  };
  const setup = p => { const a = Math.exp(p[0]), b = Math.exp(p[1]), ps = Math.exp(p[2]); return [a, b, ps, Q.map(q => Math.log(1 - q + ps * q)), lg(a) + lg(b) - lg(a + b)]; };
  const opt = G.nelderMead(p => { const s = setup(p); let f = 0; for (let i = 0; i < K; i++) f += run(i, ...s, false); return -f; }, [Math.log(b1), Math.log(b2), Math.log(G.conditionalMLE(x, y, N, M))]);
  const s = setup(opt.par), psi = s[2], pc = x.map((_, i) => run(i, ...s, true)), pt = pc.map(q => psi * q / (1 - q + psi * q));
  return { orHat: psi, ptHat: pt, pcHat: pc, weight: pt.map((q, i) => 1 / Math.sqrt(1 / (N[i] * q * (1 - q)) + 1 / (M[i] * pc[i] * (1 - pc[i])))) };
}
function exact1(x, n, y, m, level) {
  const est = weights(x, y, n, m), w = est.weight, sw = Math.sqrt(sum(w.map(v => v * v))), al = 1 - level;
  const T = x.map((v, i) => { const t = v + y[i], lo = Math.max(0, t - m[i]), hi = Math.min(t, n[i]), l = []; for (let j = lo; j <= hi; j++) l.push(-lg(j + 1) - lg(n[i] - j + 1) - lg(t - j + 1) - lg(m[i] - t + j + 1)); return { lo, l, at: v - lo }; });
  const midp = (t, lo) => { let mx = -Infinity; const e = t.l.map((v, j) => { const u = v + (t.lo + j) * lo; if (u > mx) mx = u; return u; }); let tot = 0, c = 0; e.forEach((v, j) => { const p = Math.exp(v - mx); tot += p; if (j < t.at) c += p; else if (j === t.at) c += p / 2; }); return 1 - c / tot; };
  const cd = th => { let z = 0; const lo = Math.log(th); T.forEach((t, i) => { let f = midp(t, lo); z += w[i] * D.qnorm(f < 1 - 1e-12 ? f : 1 - 1e-12); }); return D.pnormUpper(-z / sw); };
  const ci = F => [Math.log(G.quantileCD(F, al / 2)), Math.log(G.quantileCD(F, 1 - al / 2))];
  return { weight: w, ci: ci(cd) };
}
module.exports = { exact1 };
if (require.main === module) {
  let worst = 0;
  for (const r of require('../../exact-rare-events/validate/gmeta-reference.json')) {
    const f = exact1(r.x, r.n, r.y, r.m, r.level), num = v => (v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v), d = (a, b) => (a === num(b) ? 0 : Math.abs(a - num(b)));
    const e = Math.max(d(f.ci[0], r.ci[0]), d(f.ci[1], r.ci[1]));
    worst = Math.max(worst, e); console.log(r.id, r.level, 'exact1', e.toExponential(1));
  }
  console.log('largest difference from R gmeta 2.3-1, log scale: exact1 ' + worst.toExponential(1));
}
