// Lane B of the allmeta-vs-metaSEM fault bench (24 Dec 2026): data and an independent reference.
// Random-effects meta-regression by hand: GLS by Gauss-Jordan on an equilibrated X'WX; tau2 by the closed form (DL)
// or by bisection on the estimating equation (PM: Q_E(tau2) = k - p; REML: y'PPy = tr P; ML: y'PPy = tr W).
// Nothing here is taken from the allmeta engines. R was not available in this container; the numbers in the
// tests were produced by this file (node 22) and agree with the page engines to 1e-9, which were themselves
// checked against metafor 4.8-0 in the existing b2-metareg-estimators tests.
export function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function rnorm(r) { const u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// 30 studies; 8 have no moderator value and sit far from the regression line, so a null model
// fitted to all 30 has a much larger tau2 than one fitted to the 22 with x.
export function makeData(seed = 20261224) {
  const r = mulberry32(seed), rows = [];
  const miss = new Set([2, 5, 9, 13, 17, 21, 25, 28]);
  for (let i = 0; i < 30; i++) {
    const x = Math.round((1 + 9 * r()) * 10) / 10, se = Math.round((0.06 + 0.10 * r()) * 1000) / 1000;
    let y = 0.10 + 0.085 * x + 0.12 * rnorm(r) + se * rnorm(r);
    if (miss.has(i)) y = (i % 2 ? 1.9 : -0.9) + 0.25 * rnorm(r);
    rows.push({ label: 'S' + String(i + 1).padStart(2, '0'), y: Math.round(y * 10000) / 10000, se, x: miss.has(i) ? null : x });
  }
  return rows;
}

function solve(A, b) { // Gauss-Jordan with partial pivoting on a column-equilibrated system
  const n = A.length, s = A.map((_, j) => Math.sqrt(A[j][j]) || 1);
  const M = A.map((row, i) => row.map((v, j) => v / (s[i] * s[j])).concat([b[i] / s[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < n; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i] / s[i]);
}
function inv(A) { const n = A.length; const cols = []; for (let j = 0; j < n; j++) cols.push(solve(A, A.map((_, i) => (i === j ? 1 : 0)))); return A.map((_, i) => cols.map((c) => c[i])); }

// X: k x p design (with intercept column if wanted). Columns are centred/scaled internally for stability.
export function gls(y, v, X, tau2) {
  const k = y.length, p = X[0].length, w = v.map((vi) => 1 / (vi + tau2));
  // scale columns by max abs
  const sc = []; for (let j = 0; j < p; j++) sc.push(Math.max(...X.map((r) => Math.abs(r[j]))) || 1);
  const Z = X.map((r) => r.map((val, j) => val / sc[j]));
  const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
  for (let i = 0; i < k; i++) for (let a = 0; a < p; a++) { b[a] += w[i] * Z[i][a] * y[i]; for (let c = 0; c < p; c++) A[a][c] += w[i] * Z[i][a] * Z[i][c]; }
  const Ai = inv(A), g = Ai.map((row) => row.reduce((s, t, j) => s + t * b[j], 0));
  const beta = g.map((t, j) => t / sc[j]), vb = Ai.map((row, i) => row.map((t, j) => t / (sc[i] * sc[j])));
  const res = y.map((yi, i) => yi - X[i].reduce((s, t, j) => s + t * beta[j], 0));
  let rss = 0, sw2r2 = 0, sw = 0, trP = 0, sw2 = 0, logdetW = 0;
  for (let i = 0; i < k; i++) { rss += w[i] * res[i] ** 2; sw2r2 += w[i] ** 2 * res[i] ** 2; sw += w[i]; sw2 += w[i] ** 2; logdetW += Math.log(v[i] + tau2); }
  // tr(P) = sum w - tr((X'WX)^-1 X'W^2X)
  let t2 = 0; for (let a = 0; a < p; a++) for (let c = 0; c < p; c++) { let s = 0; for (let i = 0; i < k; i++) s += w[i] ** 2 * Z[i][a] * Z[i][c]; t2 += Ai[c][a] * s; }
  trP = sw - t2;
  let logdetA = 0; { // log det X'WX (unscaled)
    const L = A.map((r) => r.slice()); let d = 0;
    for (let c = 0; c < p; c++) { let pv = c; for (let i = c + 1; i < p; i++) if (Math.abs(L[i][c]) > Math.abs(L[pv][c])) pv = i; [L[c], L[pv]] = [L[pv], L[c]]; d += Math.log(Math.abs(L[c][c])); for (let i = c + 1; i < p; i++) { const f = L[i][c] / L[c][c]; for (let j = c; j < p; j++) L[i][j] -= f * L[c][j]; } }
    logdetA = d + 2 * sc.reduce((s, t) => s + Math.log(t), 0);
  }
  return { beta, vb, res, rss, sw, sw2, sw2r2, trP, k, p, w, logdetW, logdetA };
}
function bisect(f, lo, hi) { // f decreasing through 0 between lo and hi
  for (let i = 0; i < 400; i++) { const m = lo + (hi - lo) / 2; if (m === lo || m === hi) break; if (f(m) > 0) lo = m; else hi = m; }
  return lo + (hi - lo) / 2;
}
export function tau2(y, v, X, method) {
  const k = y.length, p = X[0].length;
  const vmax = Math.max(...v), ybar = y.reduce((a, b) => a + b, 0) / k, sy = y.reduce((a, b) => a + (b - ybar) ** 2, 0) / k;
  const top = 100 * (sy + vmax);
  if (method === 'DL') { const f = gls(y, v, X, 0); return Math.max(0, (f.rss - (k - p)) / f.trP); }
  let score;
  if (method === 'PM') score = (t) => gls(y, v, X, t).rss - (k - p);
  else if (method === 'REML') score = (t) => { const f = gls(y, v, X, t); return f.sw2r2 - f.trP; };
  else if (method === 'ML') score = (t) => { const f = gls(y, v, X, t); return f.sw2r2 - f.sw; };
  else throw new Error(method);
  if (score(0) <= 0) return 0;
  return bisect(score, 0, top);
}
export function metareg(y, v, x, method = 'REML') { // one moderator + intercept; x may be array of arrays
  const X = y.map((_, i) => [1].concat(Array.isArray(x[i]) ? x[i] : [x[i]]));
  const ones = y.map(() => [1]);
  const t = tau2(y, v, X, method), t0 = tau2(y, v, ones, method);
  const f = gls(y, v, X, t), fe = gls(y, v, X, 0);
  const k = y.length, p = X[0].length;
  const R2 = t0 > 0 ? Math.max(0, (t0 - t) / t0) : 0;
  // QM (Wald chi2 on slopes)
  const b = f.beta.slice(1), V = f.vb.slice(1).map((r) => r.slice(1)), Vi = inv(V);
  let QM = 0; for (let a = 0; a < b.length; a++) for (let c = 0; c < b.length; c++) QM += b[a] * Vi[a][c] * b[c];
  const vt = (k - p) / fe.trP;
  return { k, p, tau2: t, tau2_0: t0, R2, beta: f.beta, se: f.vb.map((r, i) => Math.sqrt(r[i])), vb: f.vb, QE: fe.rss, QEdf: k - p, QM, I2: t / (t + vt), rss: f.rss, s2w: f.rss / (k - p) };
}
export function r2pair(rows, method) { // (a) null on complete cases, (b) null on all rows
  const cc = rows.filter((r) => r.x !== null);
  const m = metareg(cc.map((r) => r.y), cc.map((r) => r.se ** 2), cc.map((r) => r.x), method);
  const t0all = tau2(rows.map((r) => r.y), rows.map((r) => r.se ** 2), rows.map(() => [1]), method);
  return { fit: m, tau2_mod: m.tau2, tau2_null_cc: m.tau2_0, tau2_null_all: t0all, R2_a: m.R2, R2_b: Math.max(0, (t0all - m.tau2) / t0all) };
}
