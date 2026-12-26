// Independent reference for group-sequential crossing probabilities (test helper, no production code).
// Brownian-motion recursion: the score S_k = Z_k sqrt(t_k) has independent normal increments; the sub-density on the
// continuation region is carried on 5-point Gauss-Legendre panels a quarter of the increment SD wide, so the result
// does not depend on how close two looks are. Check: Pocock constant 2.41318 at five equal looks gives 0.0499995.
const GX = [-0.9061798459386640, -0.5384693101056831, 0, 0.5384693101056831, 0.9061798459386640];
const GW = [0.2369268850561891, 0.4786286704993665, 0.5688888888888889, 0.4786286704993665, 0.2369268850561891];
function erfc(x) {
  const z = Math.abs(x); let r;
  if (z < 2.5) { let s = z, t = z; for (let n = 1; n < 200; n++) { t *= -z * z / n; const a = t / (2 * n + 1); s += a; if (Math.abs(a) < 1e-18 * Math.abs(s)) break; } r = 1 - 2 / Math.sqrt(Math.PI) * s; }
  else { let f = 0; for (let n = 120; n >= 1; n--) f = n / 2 / (z + f); r = Math.exp(-z * z) / Math.sqrt(Math.PI) / (z + f); }
  return x >= 0 ? r : 2 - r;
}
export const pUp = x => 0.5 * erfc(x / Math.SQRT2);
export const pLo = x => 0.5 * erfc(-x / Math.SQRT2);
function grid(lo, hi, w) {
  const n = Math.max(1, Math.ceil((hi - lo) / w)), hw = (hi - lo) / n / 2, x = [], ww = [];
  for (let i = 0; i < n; i++) { const mid = lo + (2 * i + 1) * hw; for (let j = 0; j < 5; j++) { x.push(mid + GX[j] * hw); ww.push(GW[j] * hw); } }
  return { x: Float64Array.from(x), w: Float64Array.from(ww) };
}
// t: information at each look (any scale); b, a: upper and lower Z bounds (a optional); theta: drift per sqrt(information).
// Returns first-crossing probabilities { up[], lo[] }.
export function exactGs(t, b, a, theta = 0) {
  const K = t.length, rt = t.map(Math.sqrt), up = new Array(K).fill(0), lo = new Array(K).fill(0);
  a = a || t.map(() => -Infinity);
  up[0] = pUp(b[0] - theta * rt[0]); lo[0] = pLo(a[0] - theta * rt[0]);
  if (K === 1) return { up, lo };
  const d = t.slice(1).map((x, i) => x - t[i]), sd = d.map(Math.sqrt);
  const L = k => Math.max(a[k] * rt[k], theta * t[k] - 9 * rt[k]), U = k => Math.min(b[k] * rt[k], theta * t[k] + 9 * rt[k]);
  let g = grid(L(0), U(0), Math.min(rt[0], sd[0]) / 4), h = new Float64Array(g.x.length);
  for (let i = 0; i < h.length; i++) { const z = (g.x[i] - theta * t[0]) / rt[0]; h[i] = g.w[i] * Math.exp(-0.5 * z * z) / rt[0] * 0.3989422804014327; }
  for (let k = 1; k < K; k++) {
    const s = sd[k - 1], dr = theta * d[k - 1]; let su = 0, sl = 0;
    for (let i = 0; i < h.length; i++) { const mu = g.x[i] + dr; su += h[i] * pUp((b[k] * rt[k] - mu) / s); if (a[k] > -Infinity) sl += h[i] * pLo((a[k] * rt[k] - mu) / s); }
    up[k] = su; lo[k] = sl;
    if (k < K - 1) {
      if (!(U(k) > L(k))) break;
      const g2 = grid(L(k), U(k), Math.min(s, sd[k]) / 4), h2 = new Float64Array(g2.x.length), c = 0.3989422804014327 / s;
      for (let j = 0; j < h2.length; j++) { let acc = 0; const xj = g2.x[j] - dr; for (let i = 0; i < h.length; i++) { const z = (xj - g.x[i]) / s; if (z > -39 && z < 39) acc += h[i] * Math.exp(-0.5 * z * z); } h2[j] = g2.w[j] * c * acc; }
      g = g2; h = h2;
    }
  }
  return { up, lo };
}
export const sum = v => v.reduce((x, y) => x + y, 0);
