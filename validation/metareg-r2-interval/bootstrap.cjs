// Fast copy of the metafor bootstrap for R^2 (REML; boot::boot.ci types "perc" and "bca"). Checked against R by check.R.
"use strict";
const path = require("path"), D = require(path.join(__dirname, "../../shared/rate-glmm.js"))._dist;
const pn = z => D.pnormUpper(-z);
// restricted log-likelihood; reg: with the moderator
function ll(y, x, v, t, reg) {
  const n = y.length; let w = 0, mx = 0, my = 0, s = 0, sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { const q = 1 / (v[i] + t); w += q; mx += q * x[i]; my += q * y[i]; s -= Math.log(q); }
  mx /= w; my /= w;
  for (let i = 0; i < n; i++) { const q = 1 / (v[i] + t), a = x[i] - mx, b = y[i] - my; sxx += q * a * a; sxy += q * a * b; syy += q * b * b; }
  return -0.5 * (s + Math.log(w) + (reg ? Math.log(sxx) + syy - sxy * sxy / sxx : syy));
}
function reml(y, x, v, reg) {
  let best = ll(y, x, v, 0, reg), at = null;
  for (let e = -5; e <= 1; e += 0.25) { const f = ll(y, x, v, 10 ** e, reg); if (f > best) { best = f; at = e; } }
  if (at === null) return 0;
  let lo = at - 0.25, hi = at + 0.25; const g = 0.6180339887498949; let p = hi - g * (hi - lo), q = lo + g * (hi - lo), fp = ll(y, x, v, 10 ** p, reg), fq = ll(y, x, v, 10 ** q, reg);
  for (let i = 0; i < 17; i++) { if (fp > fq) { hi = q; q = p; fq = fp; p = hi - g * (hi - lo); fp = ll(y, x, v, 10 ** p, reg); } else { lo = p; p = q; fp = fq; q = lo + g * (hi - lo); fq = ll(y, x, v, 10 ** q, reg); } }
  return 10 ** ((lo + hi) / 2);
}
function r2(y, x, v) { if (x.every(q => q === x[0])) return NaN; const t = reml(y, x, v, false); return t > 0 ? Math.max(0, 1 - reml(y, x, v, true) / t) : 0; }
// boot:::norm.inter
function inter(t, a) {
  const R = t.length, rk = (R + 1) * a, k = Math.trunc(rk);
  if (k <= 0) return t[0]; if (k >= R) return t[R - 1]; if (k === rk) return t[k - 1];
  const z = D.qnorm(a), z1 = D.qnorm(k / (R + 1)), z2 = D.qnorm((k + 1) / (R + 1));
  return t[k - 1] + (z - z1) / (z2 - z1) * (t[k] - t[k - 1]);
}
// boot::empinf(type = "reg"): regress t* on resampling frequencies (first study left out)
function influence(F, t) {
  const n = F[0].length, p = n, A = Array.from({ length: p }, () => new Float64Array(p + 1));
  F.forEach((f, r) => { const z = [1]; for (let j = 1; j < n; j++) z.push(f[j] / n); for (let i = 0; i < p; i++) { for (let j = 0; j < p; j++) A[i][j] += z[i] * z[j]; A[i][p] += z[i] * t[r]; } });
  for (let c = 0; c < p; c++) { let m = c; for (let i = c + 1; i < p; i++) if (Math.abs(A[i][c]) > Math.abs(A[m][c])) m = i; [A[c], A[m]] = [A[m], A[c]]; if (Math.abs(A[c][c]) < 1e-14) return null; for (let i = 0; i < p; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let j = c; j <= p; j++) A[i][j] -= f * A[c][j]; } }
  const b = [0]; for (let i = 1; i < p; i++) b.push(A[i][p] / A[i][i]); const m = b.reduce((s, q) => s + q, 0) / n; return b.map(q => q - m);
}
// I: resamples as arrays of 0-based study indices. Returns [perc lo, hi, bca lo, hi]; NaN when boot.ci stops.
function boot(y, x, v, I) {
  const t0 = r2(y, x, v), all = I.map(r => r2(r.map(i => y[i]), r.map(i => x[i]), r.map(i => v[i]))), keep = all.map((q, r) => r).filter(r => isFinite(all[r]));
  const T = keep.map(r => all[r]), s = T.slice().sort((p, q) => p - q);
  if (s[0] === s[s.length - 1]) return [s[0], s[0], NaN, NaN];
  const out = [inter(s, 0.025), inter(s, 0.975), NaN, NaN], w = D.qnorm(T.filter(q => q < t0).length / T.length);
  if (!isFinite(w)) return out;
  const L = influence(keep.map(r => { const f = new Array(y.length).fill(0); I[r].forEach(i => f[i]++); return f; }), T); if (!L) return out;
  const a = L.reduce((q, z) => q + z ** 3, 0) / (6 * L.reduce((q, z) => q + z * z, 0) ** 1.5); if (!isFinite(a)) return out;
  [0.025, 0.975].forEach((p, j) => { const z = w + D.qnorm(p); out[2 + j] = inter(s, pn(w + z / (1 - a * z))); });
  return out;
}
module.exports = { boot, r2, reml };
if (require.main === module) { // node bootstrap.cjs <sets.json>: used by check.R
  const sets = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
  console.log(sets.map(s => [r2(s.y, s.x, s.v), ...boot(s.y, s.x, s.v, s.I)].map(q => (q === q ? q : "NA")).join(" ")).join("\n"));
}
