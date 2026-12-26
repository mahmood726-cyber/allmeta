/* Harmonic mean p-value (HMP), for the p-curve page.
 *
 * Sources
 *  [W]  Wilson DJ. PNAS 2019;116:1195-1200, doi:10.1073/pnas.1814092116; correction doi:10.1073/pnas.1914128116
 *       (thresholds depend on the total number of tests L, not on the size of a subset; here L is always the number of
 *       p-values combined, the case in which the correction changes nothing).
 *  [VW] Vovk V, Wang R. Combining p-values via averaging. Biometrika 2020;107:791-808, arXiv:1212.4966v5, Prop. 9.
 *  [LX] Liu Y, Xie J. Cauchy combination test. JASA 2020;115:393-402, arXiv:1808.09011v2, eq. (1) and (3).
 *
 * Exact null distribution (not in [W], which uses the large-L limit). For independent uniform p_i the variables
 * X_i = 1/p_i are Pareto(1), with Laplace transform E exp(-tX) = E_2(t), the exponential integral. Y = sum w_i X_i has
 * transform prod E_2(w_i t). Folding the inversion contour of (1 - prod)/t on to the cut along the negative axis, where
 * E_2(-r - i0) = exp(r) - r Ei(r) + i pi r, gives one real integral:
 *      P(Y > x) = (1/pi) int_0^inf exp(-x r) Im prod_i [exp(w_i r) - w_i r Ei(w_i r) + i pi w_i r] dr / r ,  x > 1.
 * The Landau integral of [W, eq. 4] folds in the same way:
 *      P = (1/pi) int_0^inf exp(-r (z + log r)) sin(pi r) dr / r ,  z = 1/HMP - log L - 1 + gamma.
 * Both are summed by the double exponential rule, halving the step until two sums agree. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.AlmHmp = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const EULER = 0.57721566490153286061, MAX_K = 1000, MIN_P = 1e-300;

  /* exp(-r) Ei(r), r > 0: series (all terms positive), or the asymptotic series once its smallest term is below 1e-17. */
  function eiScaled(r) {
    if (r > 40) { let t = 1 / r, s = t; for (let n = 1; n < r; n++) { t *= n / r; s += t; if (t < 1e-17 * s) break; } return s; }
    let t = 1, s = 0;
    for (let n = 1; n < 400; n++) { t *= r / n; s += t / n; if (t / n < 1e-17 * s) break; }
    return Math.exp(-r) * (EULER + Math.log(r) + s);
  }
  /* exp(t) E_2(t), t > 0 */
  function e2Scaled(t) {
    if (t < 1) {
      let term = 1, s = 0;
      for (let n = 1; n < 60; n++) { term *= -t / n; s -= term / n; if (Math.abs(term) < 1e-18) break; }
      return 1 - t * Math.exp(t) * (-EULER - Math.log(t) + s);
    }
    let f = 0; for (let n = 200; n >= 1; n--) f = n * (n + 1) / (t + 2 * n + 2 - f);   // continued fraction of E_2
    return 1 / (t + 2 - f);
  }

  /* int_0^inf f(r) dr, r = c exp(pi/2 sinh t). Returns { value, error }: error is the change at the last halving plus rounding. */
  function doubleExponential(f, c) {
    const T = 6.2, node = (t) => {
      const r = c * Math.exp(Math.PI / 2 * Math.sinh(t));
      if (r < 1e-20 * c || r === Infinity) return 0;   // f is bounded near 0
      const y = f(r) * r * Math.PI / 2 * Math.cosh(t);
      return Number.isFinite(y) ? y : 0;
    };
    let h = 0.25, sum = 0, abs = 0, old = NaN, value = 0, error = Infinity;
    const add = (t) => { const y = node(t); sum += y; abs += Math.abs(y); };
    for (let i = -Math.round(T / h); i <= Math.round(T / h); i++) add(i * h);
    for (let level = 0; level < 8; level++) {
      value = sum * h; error = Math.abs(value - old) + 4e-16 * abs * h;
      if (Math.abs(value - old) <= 1e-13 * Math.abs(value) + 1e-16 * abs * h) break;
      old = value; h /= 2;
      for (let t = h; t <= T; t += 2 * h) { add(t); add(-t); }
    }
    return { value, error };
  }

  function groups(w) {
    const m = new Map(); for (const v of w) m.set(v, (m.get(v) || 0) + 1);
    return [...m].sort((a, b) => a[0] - b[0]);
  }
  /* Chernoff bound on P(Y < x): min over t > 0 of exp(t x) prod E_2(w_i t). Keeps the answer right near 1, where the
   * integral cancels: rounding is about eps/bound, so the smaller of the two never exceeds about 1e-8. */
  function lowerTailBound(x, g) {
    const f = (u) => { const t = Math.exp(u); let s = (x - 1) * t; for (const [w, n] of g) s += n * Math.log(e2Scaled(w * t)); return s; };
    let a = -30, b = 12; const q = (Math.sqrt(5) - 1) / 2;
    let c = b - q * (b - a), d = a + q * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < 50; i++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - q * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + q * (b - a); fd = f(d); } }
    return Math.exp(Math.min(0, fc, fd));
  }
  const nearOne = (q) => !(q.value > 0 && q.value < 0.5 * Math.PI) || q.error > 1e-9;   // cancellation only happens there
  const settle = (q, bound) => {
    const raw = q.value / Math.PI, p = Math.min(1, Math.max(raw, 1 - bound));
    return { p, error: Math.min(q.error / Math.PI, bound === 1 ? Infinity : Math.max(bound, 1e-16)) };
  };

  /* P(HMP <= h) for independent uniform p-values with weights w (summing to 1). */
  function exactTail(h, w) {
    const x = 1 / h; if (!(x > 1)) return { p: 1, error: 0 };
    const g = groups(w);
    if (g.length === 1 && g[0][1] === 1) return { p: h, error: 0 };
    const q = doubleExponential((r) => {
      if ((x - 1) * r > 745) return 0;
      let mag = 1, ang = 0;
      for (const [wi, n] of g) {
        const s = wi * r, re = 1 - s * eiScaled(s), im = Math.PI * s * Math.exp(-s);
        const m = Math.hypot(re, im); mag *= n === 1 ? m : Math.pow(m, n); ang += n * Math.atan2(im, re);
      }
      return Math.exp(-(x - 1) * r) * mag * Math.sin(ang) / r;
    }, 1 / x);
    return settle(q, nearOne(q) ? lowerTailBound(x, g) : 1);
  }
  /* [W, eq. 4]: the asymptotically exact p-value, as harmonicmeanp::p.hmp(p, w, L = length(p)). */
  function landauTail(h, L) {
    const z = 1 / h - Math.log(L) - 1 + EULER, left = Math.exp(-Math.exp(-z - 1));
    if (left < 1e-15) return { p: 1, error: left };
    const q = doubleExponential((r) => Math.exp(-r * (z + Math.log(r))) * Math.sin(Math.PI * r) / r, z > 1 ? 1 / z : Math.exp(Math.min(3, -z - 1)));
    return settle(q, nearOne(q) ? left : 1);
  }

  /* [VW, Prop. 9]: a_K = (y + K)^2 / ((y + 1) K) with y^2 = K((y + 1) log(y + 1) - y); a_2 = 2 (y -> 0, Bonferroni).
   * a_K * HMP is a valid p-value whatever the dependence. [VW] state it for equal weights. It holds for any weights
   * summing to 1: with c > 0 and D = x - Kc > 0, sum w_i/p_i >= x implies sum min(1, max(0, w_i/p_i - c)/D) >= 1, so
   * P <= sum E min(...) <= sum (w_i/D) log(1 + D/c) = log(1 + D/c)/D, free of the w_i; minimised over c it is a_K/x. */
  function arbitraryFactor(K) {
    if (K === 1) return 1; if (K === 2) return 2;
    let a = 1e-6, b = 1e9;
    for (let i = 0; i < 200; i++) { const y = Math.sqrt(a * b); if (y * y > K * ((y + 1) * Math.log1p(y) - y)) b = y; else a = y; }
    const y = Math.sqrt(a * b); return (y + K) * (y + K) / ((y + 1) * K);
  }

  function solve(tail, alpha) {   // h with tail(h) = alpha; secant steps kept inside a bracket, on the log scale
    const f = (u) => Math.log(tail(Math.exp(u))) - Math.log(alpha);
    let b = Math.log(alpha), fb = f(b), a = b, fa = fb;
    while (fa > 0) { b = a; fb = fa; a -= 0.5; fa = f(a); if (a < -690) return NaN; }
    while (fb < 0) { a = b; fa = fb; b = Math.min(0, b + 0.5); fb = f(b); if (b === 0) break; }
    if (fa === 0) return Math.exp(a);
    let side = 0;
    for (let i = 0; i < 80 && b - a > 1e-11; i++) {
      const u = (fa * b - fb * a) / (fa - fb), fu = f(u);
      if (!(u > a && u < b) || Math.abs(fu) < 1e-11) return Math.exp(u);
      if (fu < 0) { a = u; fa = fu; if (side === -1) fb /= 2; side = -1; } else { b = u; fb = fu; if (side === 1) fa /= 2; side = 1; }
    }
    return Math.exp((a + b) / 2);
  }
  const exactThreshold = (alpha, w) => solve((h) => exactTail(h, w).p, alpha);
  const landauThreshold = (alpha, L) => solve((h) => landauTail(h, L).p, alpha);

  /* [W, eq. 8] with weights summing to 1 */
  function harmonicMean(p, w) { let s = 0; for (let i = 0; i < p.length; i++) s += w[i] / p[i]; return 1 / s; }
  /* [LX, eq. 1 and 3]; tan((1/2 - p) pi) = 1/tan(pi p), taken from the nearer end so that small p keep their digits */
  function cauchy(p, w) {
    if (p.some((v) => v === 1)) return NaN;
    let t = 0; for (let i = 0; i < p.length; i++) t += w[i] * (p[i] < 0.5 ? 1 / Math.tan(Math.PI * p[i]) : -1 / Math.tan(Math.PI * (1 - p[i])));
    return t > 0 ? Math.atan(1 / t) / Math.PI : t === 0 ? 0.5 : 1 + Math.atan(1 / t) / Math.PI;
  }
  function fisher(p) {   // P(chi-square on 2k df > -2 sum log p), closed form
    let s = 0; for (const v of p) s -= Math.log(v);
    if (s === 0) return 1;
    let lt = -s, m = lt; const l = [lt]; for (let j = 1; j < p.length; j++) { lt += Math.log(s / j); l.push(lt); if (lt > m) m = lt; }
    let q = 0; for (const v of l) q += Math.exp(v - m); return Math.min(1, Math.exp(m) * q);
  }
  function bonferroni(p, w) { let m = Infinity; for (let i = 0; i < p.length; i++) m = Math.min(m, p[i] / w[i]); return Math.min(1, m); }

  function fit(p, weights, opt) {
    const alpha = opt && opt.alpha !== undefined ? opt.alpha : 0.05, K = Array.isArray(p) ? p.length : 0;
    if (K < 2) throw Error('at least two p-values are needed.');
    if (K > MAX_K) throw Error('at most ' + MAX_K + ' p-values can be combined here (' + K + ' given).');
    p.forEach((v, i) => {
      if (typeof v !== 'number' || !(v >= 0 && v <= 1)) throw Error('p-value ' + (i + 1) + ' (' + v + ') does not lie between 0 and 1.');
      if (v < MIN_P) throw Error('p-value ' + (i + 1) + ' is ' + (v === 0 ? '0' : 'below 1e-300') + '. No test gives a p-value of exactly 0: enter the value itself, or its reported upper limit (for "p < 0.001" enter 0.001).');
    });
    if (!(alpha > 0 && alpha <= 0.5)) throw Error('the significance level must be above 0 and at most 0.5.');
    if (weights && weights.length !== K) throw Error('there must be one weight per p-value.');
    if (weights) weights.forEach((v, i) => { if (!(v > 0 && v < Infinity)) throw Error('weight ' + (i + 1) + ' (' + v + ') must be a positive number.'); });
    const pairs = p.map((v, i) => [v, weights ? weights[i] : 1]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);   // study order cannot matter
    const equal = pairs.every((q) => q[1] === pairs[0][1]);
    const sum = pairs.map((q) => q[1]).sort((a, b) => a - b).reduce((a, b) => a + b, 0);
    if (!(sum < Infinity)) throw Error('the weights are too large to add up.');
    const w = pairs.map((q) => (equal ? 1 / K : q[1] / sum)), ps = pairs.map((q) => q[0]);
    if (w.some((v) => !(v > 1e-12))) throw Error('the weights differ too much: the smallest is below 1e-12 of their sum.');
    const hmp = Math.min(1, harmonicMean(ps, w)), e = exactTail(hmp, w), l = landauTail(hmp, K), aK = arbitraryFactor(K);
    return { k: K, equal, alpha, hmp, pExact: e.p, pExactError: e.error, pLandau: l.p, aK, pArbitrary: Math.min(1, aK * hmp),
      pCauchy: cauchy(ps, w), pBonferroni: bonferroni(ps, w), pFisher: fisher(ps),
      thresholds: { exact: exactThreshold(alpha, w), landau: landauThreshold(alpha, K), arbitrary: alpha / aK },
      topShare: hmp * Math.max(...ps.map((v, i) => w[i] / v)), allSignificant: ps[K - 1] < 0.05 };
  }
  return { fit, harmonicMean, exactTail, landauTail, exactThreshold, landauThreshold, arbitraryFactor, cauchy, fisher, bonferroni, eiScaled, e2Scaled, MAX_K };
});
