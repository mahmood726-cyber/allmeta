// Independent Student-t IRLS for the robust t-RE NMA, written from the documented model and sharing no code with the
// page. Model: contrasts y (each study's arms against its alphabetically first arm), X the basic-parameter design
// (reference column dropped), V the sampling covariance (shared-arm variances), R the heterogeneity structure
// (1 on the diagonal, 0.5 between contrasts of a study). Robust weights w_i = (nu+1)/(nu+u_i^2), u_i = r_i/sqrt(v_i+tau2);
// the reweighted model is Gaussian with covariance S(tau2) = D^-1/2 (V + tau2 R) D^-1/2, D = diag(w), so the DIAGONAL is
// (v_i + tau2)/w_i. beta = GLS, tau2 = the chosen estimator on S, iterated to a fixed point; HKSJ: se * sqrt(max(1,Q/df)).
'use strict';
const T = (A) => A[0].map((_, j) => A.map(r => r[j]));
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
const mv = (A, x) => A.map(r => r.reduce((s, a, k) => s + a * x[k], 0));
function inv(A) { const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; } }
  return M.map(r => r.slice(n)); }
function logdet(A) { const n = A.length, L = A.map(r => r.slice()); let s = 0;
  for (let j = 0; j < n; j++) { let d = L[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] ** 2; if (!(d > 0)) return NaN; d = Math.sqrt(d); L[j][j] = d; s += 2 * Math.log(d);
    for (let i = j + 1; i < n; i++) { let t = L[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / d; } } return s; }
function design(net) {
  const trts = [...new Set(net.studies.flatMap(s => s.arms.map(a => a.t)))].sort(); const basic = trts.filter(t => t !== net.reference);
  const y = [], X = [], rowStudy = [], armOf = []; const blocks = [];
  net.studies.forEach((st, si) => { const arms = [...st.arms].sort((a, b) => (a.t < b.t ? -1 : 1)); const a0 = arms[0]; const idx = [];
    for (let k = 1; k < arms.length; k++) { idx.push(y.length); y.push(a0.m - arms[k].m); rowStudy.push(si); armOf.push([a0, arms[k]]);
      X.push(basic.map(t => (t === a0.t ? 1 : 0) - (t === arms[k].t ? 1 : 0))); }
    blocks.push(idx); });
  const n = y.length, V = Array.from({ length: n }, () => Array(n).fill(0)), R = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (rowStudy[i] !== rowStudy[j]) continue;
    if (i === j) { V[i][i] = armOf[i][0].v + armOf[i][1].v; R[i][i] = 1; } else { V[i][j] = armOf[i][0].v; R[i][j] = 0.5; } }
  return { y, X, V, R, n, p: basic.length, basic, nStudyContrasts: n };
}
function irls(net) {
  const { y, X, V, R, n, p, basic } = design(net); const nu = Math.max(3, net.nu), est = net.estimator, df = n - p;
  const S = (tau2, w) => V.map((r, i) => r.map((v, j) => (v + tau2 * R[i][j]) / Math.sqrt(w[i] * w[j])));
  const gls = (tau2, w) => { const Si = inv(S(tau2, w)), Xt = T(X), A = mm(mm(Xt, Si), X), Ai = inv(A), beta = mv(Ai, mv(mm(Xt, Si), y));
    const r = y.map((yy, i) => yy - mv([X[i]], beta)[0]), Q = r.reduce((s, ri, i) => s + ri * mv([Si[i]], r)[0], 0); return { Si, A, Ai, beta, r, Q }; };
  const reml = (tau2, w, restricted) => { const g = gls(tau2, w); return -0.5 * (logdet(S(tau2, w)) + g.Q + (restricted ? logdet(g.A) : 0)); };
  const vbar = V.reduce((s, r, i) => s + r[i], 0) / n;
  function tau2Of(w) { if (est === 'FE' || df <= 0) return 0;
    const g0 = gls(0, w);
    if (est === 'DL') { const Si = g0.Si;
      const SX = mm(Si, X), H = mm(mm(SX, g0.Ai), T(SX)); let C = 0; const Rw = R.map((r, i) => r.map((x, j) => x / Math.sqrt(w[i] * w[j])));
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C += (Si[i][j] - H[i][j]) * Rw[i][j];
      return C > 0 ? Math.max(0, (g0.Q - df) / C) : 0; }
    if (est === 'PM') { if (!(g0.Q > df)) return 0; let lo = 0, hi = vbar; while (gls(hi, w).Q > df) hi *= 2;
      for (let it = 0; it < 300; it++) { const m = (lo + hi) / 2; if (gls(m, w).Q > df) lo = m; else hi = m; } return (lo + hi) / 2; }
    const restricted = est === 'REML'; const ll = t => { const v = reml(t, w, restricted); return Number.isFinite(v) ? v : -Infinity; };
    let best = 0, bv = -Infinity, us = []; const G = 60, lo = Math.log(vbar * 1e-10), hi = Math.log(vbar * 1e4);
    for (let g = 0; g <= G; g++) { const u = lo + (hi - lo) * g / G; us.push(u); const v = ll(Math.exp(u)); if (v > bv) { bv = v; best = g; } }
    let a = us[Math.max(0, best - 1)], b = us[Math.min(G, best + 1)]; const gr = (Math.sqrt(5) - 1) / 2;
    for (let it = 0; it < 90; it++) { const c = b - gr * (b - a), d = a + gr * (b - a); if (ll(Math.exp(c)) > ll(Math.exp(d))) b = d; else a = c; }
    const t = Math.exp((a + b) / 2); return ll(0) >= ll(t) ? 0 : t; }
  let w = Array(n).fill(1), tau2 = tau2Of(w), g = gls(tau2, w), it = 0;
  for (; it < 500; it++) { w = g.r.map((ri, i) => (nu + 1) / (nu + ri * ri / (V[i][i] + tau2))); const t2 = tau2Of(w), g2 = gls(t2, w);
    const dB = Math.max(...g2.beta.map((b, j) => Math.abs(b - g.beta[j]))), dT = Math.abs(t2 - tau2); tau2 = t2; g = g2; if (dB < 1e-10 && dT < 1e-10) break; }
  const cf = net.hksj && df > 0 ? Math.max(1, g.Q / df) : 1; const effects = {};
  basic.forEach((t, j) => { effects[t] = { estimate: g.beta[j], se: Math.sqrt(g.Ai[j][j] * cf) }; });
  return { tau2, effects, iterations: it + 1, Q: g.Q, df };
}
module.exports = { irls };
