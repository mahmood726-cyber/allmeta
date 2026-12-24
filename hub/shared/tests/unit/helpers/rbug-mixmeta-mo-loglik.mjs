// Exact log-likelihood of the multivariate random-effects model, written independently of the engines under test:
//   y_i (outcomes study i reports) ~ N(A_i mu, S_i + A_i Sigma A_i'), mu profiled out by GLS.
// reml = true gives the restricted log-likelihood WITHOUT the +0.5 log|X'X| constant (mvmeta's convention; mixmeta
// 1.2.2 and metafor add 0.5 * sum_j log k_j, k_j = studies reporting outcome j).
export function chol(M) {
  const n = M.length, L = M.map(r => r.map(() => 0));
  for (let j = 0; j < n; j++) {
    let s = M[j][j]; for (let k = 0; k < j; k++) s -= L[j][k] ** 2;
    if (!(s > 0)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < n; i++) { let t = M[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  return L;
}
export function cholSolve(L, b) {
  const n = L.length, z = new Array(n), x = new Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}
const observed = s => s.y.map((v, j) => (v !== null && v !== undefined && Number.isFinite(v) ? j : -1)).filter(j => j >= 0);
// studies: [{ y: [number | null], S: p x p }]. Returns { logLik, mu, vcov, N, kj }.
export function logLik(studies, Sigma, reml) {
  const p = Sigma.length, M = Sigma.map(r => r.map(() => 0)), b = new Array(p).fill(0), parts = [], kj = new Array(p).fill(0);
  let F = 0, N = 0;
  for (const s of studies) {
    const o = observed(s); if (!o.length) continue;
    N += o.length; o.forEach(j => kj[j]++);
    const L = chol(o.map(a => o.map(c => s.S[a][c] + Sigma[a][c])));
    if (!L) return { logLik: NaN };
    o.forEach((_, a) => { F += 2 * Math.log(L[a][a]); });
    o.forEach((_, a) => { const e = new Array(o.length).fill(0); e[a] = 1; const col = cholSolve(L, e); col.forEach((v, c) => { M[o[c]][o[a]] += v; }); });
    const y = o.map(j => s.y[j]), wy = cholSolve(L, y); wy.forEach((v, a) => { b[o[a]] += v; });
    parts.push({ o, L, y });
  }
  const LM = chol(M); if (!LM) return { logLik: NaN };
  const mu = cholSolve(LM, b);
  if (reml) for (let a = 0; a < p; a++) F += 2 * Math.log(LM[a][a]);
  for (const q of parts) { const r = q.y.map((v, a) => v - mu[q.o[a]]), u = cholSolve(q.L, r); r.forEach((v, a) => { F += v * u[a]; }); }
  const vcov = mu.map((_, a) => { const e = new Array(p).fill(0); e[a] = 1; return cholSolve(LM, e); });
  return { logLik: -0.5 * ((N - (reml ? p : 0)) * Math.log(2 * Math.PI) + F), mu, vcov, N, kj };
}
