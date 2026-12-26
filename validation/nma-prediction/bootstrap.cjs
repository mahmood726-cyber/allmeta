// node bootstrap.cjs nets resamples seed k    PINMA::PBS (parametric bootstrap prediction interval, Noma et al.) against the page.
// Two-arm networks, tau2 0.05 and 0.20. The bootstrap is written out here because PINMA prints and loops slowly; steps as in PINMA::PBS:
// REML fit; y* ~ N(X d, S + tau2); refit; T* = (new effect - d*) / sqrt(tau2* + se*^2); limits d + quantiles(T*) * sqrt(tau2 + se^2).
globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js');
const E = globalThis.AlmNmaMultiarm, P = require('../../nma/prediction-panel.js'), fs = require('fs');
const nets = +process.argv[2], B = +process.argv[3], seed = +process.argv[4], k = +process.argv[5]; let a = seed * 15485863 + k * 104729 >>> 0;
const U = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const Z = () => Math.sqrt(-2 * Math.log(1 - U())) * Math.cos(2 * Math.PI * U()), T = 'ABCD', th = [0, -0.2, -0.4, -0.5];
const arm = () => { for (;;) { const z = Z(), v = 0.125 * z * z; if (v > 0.0045 && v < 0.3) return v; } }, cdf = (z) => E._dist.pnormUpper(-z);
const PR = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], xr = (i, j) => [1, 2, 3].map((t) => (j === t) - (i === t));
function inv3(m) { const [[A, b, c], [, e, f], [, , i]] = m, p = e * i - f * f, q = c * f - b * i, r = b * f - c * e, D = A * p + b * q + c * r; return [[p / D, q / D, r / D], [q / D, (A * i - c * c) / D, (b * c - A * f) / D], [r / D, (b * c - A * f) / D, (A * e - b * b) / D]]; }
function fit(X, y, v, t) {   // weighted least squares and REML score and information at tau2 = t
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], g = [0, 0, 0];
  X.forEach((x, s) => { const w = 1 / (v[s] + t); for (let p = 0; p < 3; p++) if (x[p]) { g[p] += w * x[p] * y[s]; for (let q = 0; q < 3; q++) A[p][q] += w * x[p] * x[q]; } });
  const C = inv3(A), d = C.map((r) => r[0] * g[0] + r[1] * g[1] + r[2] * g[2]); let U1 = 0, I = 0, ll = -0.5 * -Math.log(Math.abs(C[0][0] * (C[1][1] * C[2][2] - C[1][2] ** 2) - C[0][1] * (C[0][1] * C[2][2] - C[1][2] * C[0][2]) + C[0][2] * (C[0][1] * C[1][2] - C[1][1] * C[0][2])));
  const h = X.map((x) => { let s = 0; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) s += x[p] * C[p][q] * x[q]; return s; });
  X.forEach((x, s) => { const w = 1 / (v[s] + t), r = y[s] - x[0] * d[0] - x[1] * d[1] - x[2] * d[2]; U1 += w * w * r * r - w + w * w * h[s]; I += w * w * (1 - w * h[s]) ** 2; ll += -0.5 * (Math.log(v[s] + t) + w * r * r); });
  return { d, C, U: U1, I, ll };
}
function reml(X, y, v) {     // sign change of the score on a grid with the highest likelihood, then bisection
  const s = v.reduce((q, x) => q + x, 0) / v.length; let best = fit(X, y, v, 0), t = 0, lo = 0, hi = 0; best.t = 0; let prev = best;
  if (best.U <= 0) best.at0 = true;
  for (let e = -4; e <= 7; e += 0.5) { const u = s * 2 ** e, f = fit(X, y, v, u); f.t = u; if (prev.U > 0 && f.U <= 0) { let l = prev.t, h = u, m; for (let i = 0; i < 24; i++) { m = (l + h) / 2; const g = fit(X, y, v, m); if (g.U > 0) l = m; else h = m; } const g = fit(X, y, v, (l + h) / 2); g.t = (l + h) / 2; if (g.ll > best.ll) best = g; } prev = f; }
  return best;
}
const se2 = (C, x) => { let s = 0; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) s += x[p] * C[p][q] * x[q]; return s; }, dot = (x, d) => x[0] * d[0] + x[1] * d[1] + x[2] * d[2], res = [];
function limits(X, y, v, f) {
  const bt = PR.map(() => []);
  for (let b = 0; b < B; b++) { const g = reml(X, X.map((x, s) => dot(x, f.d) + Math.sqrt(f.t + v[s]) * Z()), v);
    const u = [0, 1, 2, 3].map(() => Math.sqrt(f.t / 2) * Z()); PR.forEach(([i, j], q) => { const x = xr(i, j); bt[q].push((dot(x, f.d) + u[j] - u[i] - dot(x, g.d)) / Math.sqrt(g.t + se2(g.C, x))); }); }
  return PR.map(([i, j], q) => { const x = xr(i, j), z = bt[q].sort((m, o) => m - o), Q = (u) => { const h = (B - 1) * u, l = Math.floor(h); return z[l] + (h - l) * (z[Math.min(B - 1, l + 1)] - z[l]); }, e = dot(x, f.d), h = Math.sqrt(f.t + se2(f.C, x)); return [e + Q(0.025) * h, e + Q(0.975) * h]; });
}
if (process.argv[6] === 'check') {   // the two-arm network of networks.json, for bootstrap-check.R
  const r = JSON.parse(fs.readFileSync(`${__dirname}/networks.json`))[1].rows, X = r.map((q) => xr(T.indexOf(q.t1), T.indexOf(q.t2))), y = r.map((q) => q.est), v = r.map((q) => q.se ** 2), f = reml(X, y, v);
  console.log('tau2', f.t, JSON.stringify(limits(X, y, v, f).slice(0, 3).map((q) => q.map((z) => +z.toFixed(3))))); process.exit();
}
for (const tau2 of [0.05, 0.2]) {
  const S = [0, 1].map(() => ({ c: 0, c2: 0, w: 0 })); let dd = 0, worst = 0;
  for (let n = 0; n < nets; n++) {
    let X, y, v, rows; for (;;) {
      X = []; y = []; v = []; rows = []; const par = [0, 1, 2, 3], find = (q) => (par[q] === q ? q : find(par[q]));
      for (let s = 0; s < k; s++) { const [i, j] = PR[Math.floor(U() * 6)], w = 2 * arm(), e = th[j] - th[i] + Math.sqrt(tau2 + w) * Z(); X.push(xr(i, j)); y.push(e); v.push(w); rows.push({ study: 's' + s, t1: T[i], t2: T[j], est: e, se: Math.sqrt(w) }); par[find(i)] = find(j); }
      if ([1, 2, 3].every((q) => find(q) === find(0))) break;
    }
    const f = reml(X, y, v), p = P.analyse(rows, { ref: 'A', step: 0.1 }), pbs = limits(X, y, v, f);
    if (n < 50) worst = Math.max(worst, Math.abs(f.t - E.fit(rows, { model: 're', method: 'REML', ref: 'A' }).tau2));
    const cov = [0, 0], sd = Math.sqrt(tau2);
    PR.forEach(([i, j], q) => { const c = p.contrasts[q], tru = th[j] - th[i];
      [pbs[q], [c.lower, c.upper]].forEach(([l, m], w) => { cov[w] += (cdf((m - tru) / sd) - cdf((l - tru) / sd)) / 6; S[w].w += (m - l) / 6; }); });
    cov.forEach((x, w) => { S[w].c += x; S[w].c2 += x * x; }); dd += (cov[1] - cov[0]) ** 2;
  }
  const [b, g] = S.map((s) => ({ coverage: +(s.c / nets).toFixed(4), mcse: +Math.sqrt((s.c2 / nets - (s.c / nets) ** 2) / nets).toFixed(4), width: +(s.w / nets).toFixed(3) })), D = (S[1].c - S[0].c) / nets;
  res.push({ k, tau2, nets, B, bootstrap: b, page: g, difference: +D.toFixed(4), mcseDifference: +Math.sqrt((dd / nets - D * D) / nets).toFixed(4), remlCheck: worst }); console.log(JSON.stringify(res[res.length - 1]));
}
fs.writeFileSync(`${__dirname}/bootstrap-${seed}-${k}.json`, JSON.stringify(res, null, 1));
