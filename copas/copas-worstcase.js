/* copas/copas-worstcase.js -- worst-case publication bias when M studies are assumed unpublished.
 *
 * Three bounds on |bias| of the inverse-variance pooled estimate sum(w y)/sum(w), w = 1/(se^2 + tau^2):
 *   cj         Copas & Jackson (2004), as metasens::orbbound():
 *              sum(w sigma)/sum(w) * h(p)/p, h(p) = dnorm(qnorm(p)), p = N/(N+M), sigma^2 = se^2 + tau^2.
 *              Assumes that publication does not become more likely as the standard error grows.
 *   anySelect  the same quantity maximised over EVERY selection rule p(y, se): no assumption about the SE.
 *              For one study E[z | published] <= h(p_i)/p_i (Neyman-Pearson). By Bayes' rule the published
 *              studies satisfy mean(1/p_i) = 1/p, so with u_i = 1/p_i the bound is the concave programme
 *                 max sum(w_i sigma_i u_i h(1/u_i)) / sum(w_i)   subject to  mean(u_i) = 1/p, u_i >= 1,
 *              solved exactly: w_i sigma_i L(z_i) is constant, L(z) = dnorm(z) + z pnorm(z), u_i = 1/pnorm(z_i).
 *              It equals cj when all sigma_i are equal and is never smaller.
 *   corrected  anySelect with a tau^2 that allows for the selection itself. Keeping only the upper fraction p
 *              of a normal distribution leaves the fraction V(p) = 1 + c l - l^2 of its variance (c = qnorm(1-p),
 *              l = h(p)/p), so the tau^2 estimated from published studies is too small exactly when the bias
 *              is large. tauSel^2 solves sum((y - mu_t)^2/(se^2 + t)) = (N - 1) V(p) (Paule-Mandel with the
 *              truncated target); the bound uses max(tauSel^2, tau^2).
 *
 * The extended class of selection models is that of Hu, Zhou, Zhou & Hattori (2025, arXiv:2508.17716), whose
 * numerical bound replaces mean(1/p_i) = 1/p by the weaker mean(p_i) >= p. With that constraint alone the bias has
 * no finite bound (let p_1 -> 0 and the other p_i = 1), so the exact constraint is used here.
 * The programme and the tau^2 step are this project's derivation: see validation/copas-worstcase/RESULTS.md.
 *
 * Pure functions, no DOM.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmCopasWorstCase = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  var S2PI = Math.sqrt(2 * Math.PI);
  function dnorm(z) { return Math.exp(-0.5 * z * z) / S2PI; }
  // Normal CDF: Taylor series in the middle, continued fraction in the tails (relative error about 1e-15).
  function pnorm(z) {
    var a = Math.abs(z), i, t, s, f;
    if (a > 38) return z > 0 ? 1 : 0;
    if (a < 3) {
      t = a; s = a;
      for (i = 1; i < 200; i++) { t *= a * a / (2 * i + 1); s += t; if (t < 1e-17 * s) break; }
      s *= dnorm(a);
      return z >= 0 ? 0.5 + s : 0.5 - s;
    }
    f = 0;
    for (i = 120; i > 0; i--) f = i / (a + f);
    s = dnorm(a) / (a + f);
    return z >= 0 ? 1 - s : s;
  }
  function qnorm(p) {
    if (!(p > 0)) return -Infinity;
    if (!(p < 1)) return Infinity;
    if (p > 0.5) return -qnorm(1 - p);
    var lo = -38, hi = 0, i, m;
    for (i = 0; i < 80; i++) { m = (lo + hi) / 2; if (pnorm(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  function meanShift(p) { return p >= 1 ? 0 : dnorm(qnorm(p)) / p; }          // E[z | z in the top fraction p]
  function varianceKept(p) {                                                   // Var[z | z in the top fraction p]
    if (p >= 1) return 1;
    var c = -qnorm(p), l = meanShift(p);
    return 1 + c * l - l * l;
  }
  function loss(z) { return dnorm(z) + z * pnorm(z); }

  // max sum(a_i u_i h(1/u_i)) subject to mean(u) = 1/p, u >= 1. Returns { value, prob } (prob = p_i).
  function allocate(a, p) {
    var n = a.length;
    if (p >= 1) return { value: 0, prob: a.map(function () { return 1; }) };
    var target = n / p, amax = Math.max.apply(null, a), i;
    // loss(z) = r: log(loss) is concave and increasing, so Newton from the left never overshoots.
    function zOf(r) {
      var z = r < 0.3 ? -Math.sqrt(-2 * Math.log(r)) : -1, j, f, step;
      for (j = 0; j < 60; j++) {
        f = loss(z);
        step = (Math.log(r) - Math.log(f)) * f / pnorm(z);
        z += step;
        if (Math.abs(step) < 1e-13 * (1 + Math.abs(z))) break;
      }
      return z;
    }
    function at(logNu) {
      var nu = Math.exp(logNu), z = a.map(function (v) { return zOf(nu / v); }), s = 0;
      z.forEach(function (v) { s += 1 / pnorm(v); });
      return { z: z, sum: s };
    }
    // With z_p = qnorm(p) the solution lies between min(a) loss(z_p) and max(a) loss(z_p).
    var base = Math.log(loss(qnorm(p))), r, m;
    var lo = base + Math.log(Math.min.apply(null, a)) - 1e-9, hi = base + Math.log(amax) + 1e-9;
    for (i = 0; i < 48; i++) { m = (lo + hi) / 2; r = at(m); if (r.sum > target) lo = m; else hi = m; }
    r = at(hi);
    var value = 0;
    r.z.forEach(function (z, k) { value += a[k] * dnorm(z) / pnorm(z); });
    return { value: value, prob: r.z.map(pnorm) };
  }

  function qGen(y, v, t) {
    var sw = 0, swy = 0, q = 0, i;
    for (i = 0; i < y.length; i++) { sw += 1 / (v[i] + t); swy += y[i] / (v[i] + t); }
    for (i = 0; i < y.length; i++) q += Math.pow(y[i] - swy / sw, 2) / (v[i] + t);
    return q;
  }
  function tau2Selected(y, v, p) {
    var target = (y.length - 1) * varianceKept(p);
    if (!(target > 0)) return NaN;
    if (qGen(y, v, 0) <= target) return 0;
    var hi = Math.max.apply(null, v), i, lo = 0, m;
    for (i = 0; i < 200 && qGen(y, v, hi) > target; i++) hi *= 2;
    for (i = 0; i < 100; i++) { m = (lo + hi) / 2; if (qGen(y, v, m) > target) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // y, se: published studies; tau2: the between-study variance used in the pooling weights; missing: M >= 0.
  function bounds(y, se, tau2, missing) {
    var n = y.length, i;
    if (n < 2 || se.length !== n) throw new Error('At least two studies are needed.');
    for (i = 0; i < n; i++) {
      if (!isFinite(y[i]) || !(se[i] > 0) || !isFinite(se[i])) {
        throw new Error('Study ' + (i + 1) + ': the effect must be a number and the SE a positive number.');
      }
    }
    if (!(tau2 >= 0) || !isFinite(tau2)) throw new Error('tau^2 must be zero or a positive number.');
    if (!(missing >= 0) || missing > 100 * n) {
      throw new Error('Unpublished studies must be between 0 and 100 times the number of published studies.');
    }
    var p = n / (n + missing), v = se.map(function (s) { return s * s; });
    var w = v.map(function (x) { return 1 / (x + tau2); }), sw = w.reduce(function (a, b) { return a + b; }, 0);
    function at(t2) { return w.map(function (x, k) { return x * Math.sqrt(v[k] + t2); }); }
    var a0 = at(tau2), tSel = missing > 0 ? Math.max(tau2, tau2Selected(y, v, p)) : tau2;
    var any = allocate(a0, p), cor = allocate(at(tSel), p);
    return { p: p, tau2Selected: tSel, cj: a0.reduce(function (a, b) { return a + b; }, 0) / sw * meanShift(p),
             anySelect: any.value / sw, corrected: cor.value / sw, prob: cor.prob };
  }

  // Smallest whole number of unpublished studies at which est -+ (bound + crit * se) reaches 0; null above the limit.
  function tipping(y, se, tau2, est, estSe, crit, key, limit) {
    limit = limit || 100 * y.length;
    function reached(M) { return Math.abs(est) - crit * estSe - bounds(y, se, tau2, M)[key] <= 0; }
    if (reached(0)) return 0;
    if (!reached(limit)) return null;
    var lo = 0, hi = limit, m;
    while (hi - lo > 1) { m = Math.floor((lo + hi) / 2); if (reached(m)) hi = m; else lo = m; }
    return hi;
  }

  return { bounds: bounds, tipping: tipping, allocate: allocate, meanShift: meanShift, varianceKept: varianceKept,
           tau2Selected: tau2Selected, pnorm: pnorm, qnorm: qnorm };
});
