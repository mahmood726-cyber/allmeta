'use strict';
// Helper for the rbug-mixmeta-multivariate-ma-*.cjs pinning tests (no tests here): an independent maximiser of the
// exact bivariate random-effects likelihood, written for these tests. It shares no code with the page: own
// likelihood, own Cholesky parameterisation, own Nelder-Mead with restarts, 16 random starts over six orders of
// magnitude plus G = 0; the univariate profile is searched on a dense grid with golden-section refinement.
const L2P = Math.log(2 * Math.PI);
// -logLik on mvmeta's scale for bivariate rows {y, S, x} (x = design row incl. intercept), Psi = [[a, b], [b, c]].
function negll(rows, Psi, reml) {
  const q = rows[0].x.length, p = 2 * q, A = Array.from({ length: p }, () => new Array(p).fill(0)), bv = new Array(p).fill(0), Ws = [];
  let ld = 0;
  for (const r of rows) {
    const a = r.S[0][0] + Psi[0][0], b = r.S[0][1] + Psi[0][1], c = r.S[1][1] + Psi[1][1], det = a * c - b * b;
    if (!(a > 0 && det > 0)) return Infinity;
    ld += Math.log(det); const W = [[c / det, -b / det], [-b / det, a / det]]; Ws.push(W);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let u = 0; u < q; u++) for (let v = 0; v < q; v++) A[i * q + u][j * q + v] += W[i][j] * r.x[u] * r.x[v];
    for (let i = 0; i < 2; i++) { const t = W[i][0] * r.y[0] + W[i][1] * r.y[1]; for (let u = 0; u < q; u++) bv[i * q + u] += t * r.x[u]; }
  }
  // Cholesky solve of A beta = bv
  const Lc = A.map(row => row.map(() => 0)); let ldA = 0;
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j]; for (let t = 0; t < j; t++) s -= Lc[i][t] * Lc[j][t];
    if (i === j) { if (!(s > 0)) return Infinity; Lc[i][i] = Math.sqrt(s); ldA += 2 * Math.log(Lc[i][i]); } else Lc[i][j] = s / Lc[j][j];
  }
  const z = new Array(p), beta = new Array(p);
  for (let i = 0; i < p; i++) { let s = bv[i]; for (let t = 0; t < i; t++) s -= Lc[i][t] * z[t]; z[i] = s / Lc[i][i]; }
  for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let t = i + 1; t < p; t++) s -= Lc[t][i] * beta[t]; beta[i] = s / Lc[i][i]; }
  let rss = 0;
  rows.forEach((r, n) => { const e = [0, 1].map(i => r.y[i] - r.x.reduce((s, xv, u) => s + xv * beta[i * q + u], 0)); rss += e[0] * (Ws[n][0][0] * e[0] + Ws[n][0][1] * e[1]) + e[1] * (Ws[n][1][0] * e[0] + Ws[n][1][1] * e[1]); });
  const N = 2 * rows.length;
  return reml ? 0.5 * ((N - p) * L2P + ld + rss + ldA) : 0.5 * (N * L2P + ld + rss);
}
function nelderMead(f, x0, step, maxit) {
  const n = x0.length; let S = [x0.slice()]; for (let j = 0; j < n; j++) { const p = x0.slice(); p[j] += step; S.push(p); }
  let F = S.map(f);
  for (let it = 0; it < maxit; it++) {
    const idx = F.map((_, i) => i).sort((a, b) => F[a] - F[b]); S = idx.map(i => S[i]); F = idx.map(i => F[i]);
    if (it > 20 && Math.abs(F[n] - F[0]) < 1e-13 * (1 + Math.abs(F[0]))) break;
    const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += S[i][j] / n;
    const xr = c.map((v, j) => 2 * v - S[n][j]), fr = f(xr);
    if (fr < F[0]) { const xe = c.map((v, j) => 3 * v - 2 * S[n][j]), fe = f(xe); if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; } }
    else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
    else { const xc = c.map((v, j) => 0.5 * (v + S[n][j])), fc = f(xc); if (fc < F[n]) { S[n] = xc; F[n] = fc; } else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, j) => 0.5 * (v + S[0][j])); F[i] = f(S[i]); } }
  }
  let b = 0; for (let i = 1; i <= n; i++) if (F[i] < F[b]) b = i; return { x: S[b], f: F[b] };
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// best logLik found (mvmeta scale) over random Cholesky starts and G = 0
function bestLogLik(rows, reml, seed) {
  const R = rng(seed), sc = [0, 1].map(j => { const ys = rows.map(r => r.y[j]), mu = ys.reduce((a, b) => a + b, 0) / ys.length; return Math.sqrt(Math.max(ys.reduce((a, b) => a + (b - mu) * (b - mu), 0) / (ys.length - 1), rows.reduce((a, r) => a + r.S[j][j], 0) / ys.length)); });
  const f = x => { const v = negll(rows, [[x[0] * x[0], x[0] * x[1]], [x[0] * x[1], x[1] * x[1] + x[2] * x[2]]], reml); return Number.isFinite(v) ? v : 1e300; };
  let best = negll(rows, [[0, 0], [0, 0]], reml);
  for (let s = 0; s < 16; s++) {
    const mag = Math.pow(10, -3 + 3.5 * R()), x0 = [sc[0] * mag, sc[1] * mag * (2 * R() - 1), sc[1] * mag];
    let o = nelderMead(f, x0, 0.3 * sc[0], 6000);
    for (let r = 0; r < 4; r++) { const o2 = nelderMead(f, o.x, 0.05 * sc[0], 6000), gain = o.f - o2.f; o = o2; if (gain < 1e-11) break; }
    if (o.f < best) best = o.f;
  }
  return -best;
}
// univariate REML profile: dense log grid of tau2 plus tau2 = 0, golden-section refinement around the grid maximum
function bestUni(y, v) {
  const k = y.length, f = t2 => { let sw = 0, swy = 0, ld = 0; for (let i = 0; i < k; i++) { const w = 1 / (v[i] + t2); sw += w; swy += w * y[i]; ld += Math.log(v[i] + t2); } const mu = swy / sw; let q = 0; for (let i = 0; i < k; i++) q += (y[i] - mu) * (y[i] - mu) / (v[i] + t2); return -0.5 * ((k - 1) * L2P + ld + q + Math.log(sw)) + 0.5 * Math.log(k); };
  const vb = v.reduce((a, b) => a + b, 0) / k; let best = f(0), at = 0; const grid = [];
  for (let e = -12; e <= 6; e += 0.01) grid.push(vb * Math.pow(10, e));
  grid.forEach((t, i) => { const l = f(t); if (l > best) { best = l; at = i; } });
  let lo = grid[Math.max(0, at - 1)], hi = grid[Math.min(grid.length - 1, at + 1)]; const g = (Math.sqrt(5) - 1) / 2;
  for (let it = 0; it < 200; it++) { const a = hi - g * (hi - lo), b = lo + g * (hi - lo); if (f(a) > f(b)) hi = b; else lo = a; }
  return Math.max(best, f(0.5 * (lo + hi)));
}

module.exports = { negll, nelderMead, rng, bestLogLik, bestUni };
