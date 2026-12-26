/* validation/binary-asymmetry/binary-null.js -- Egger's test for odds ratios with a simulated null distribution.
 * The log odds ratio and its standard error are computed from the same counts, so they are correlated without any bias and
 * the usual t reference for Egger's regression is off centre. Here the t statistic is compared with its distribution in
 * data sets drawn without small-study effects: study effects from N(mu, tau^2), events from binomials with each study's arm
 * sizes and control risk. mu: Mantel-Haenszel log odds ratio; tau^2: DerSimonian-Laird; control risk (c + 0.5)/(n2 + 1).
 * p = 2 min(P(T* <= T), P(T* >= T)), each with +1 in numerator and denominator, capped at 1.
 * The idea of resampling asymmetry tests is that of Lin 2020 (R package altmeta), which perturbs the log odds ratios instead of
 * drawing events, and measures tails around zero. Pure functions, no DOM. rows: [{ a, n1, c, n2 }], events and totals.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AlmBinaryNull = api;
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  // log odds ratio and SE; 0.5 is added to all four cells of a study with an empty cell, as metafor::escalc(measure = "OR").
  function effect(a, n1, c, n2) {
    var b = n1 - a, d = n2 - c;
    if ((a === 0 && c === 0) || (b === 0 && d === 0)) return null;              // no information: metafor drops these too (drop00)
    if (a === 0 || b === 0 || c === 0 || d === 0) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; }
    return [Math.log(a * d / (b * c)), Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d)];
  }
  // t of the slope on SE in the weighted regression y ~ SE, weights 1/SE^2: metafor::regtest(model = "lm", predictor = "sei").
  function egger(E) {
    var k = E.length, w = 0, x = 0, y = 0, xx = 0, xy = 0, yy = 0, i;
    if (k < 3) return NaN;
    for (i = 0; i < k; i++) { var s = E[i][1], u = 1 / (s * s); w += u; x += u * s; y += u * E[i][0]; }
    x /= w; y /= w;
    for (i = 0; i < k; i++) { var v = 1 / (E[i][1] * E[i][1]), p = E[i][1] - x, q = E[i][0] - y; xx += v * p * p; xy += v * p * q; yy += v * q * q; }
    var b = xy / xx, rss = yy - b * xy;
    return b / Math.sqrt(rss / (k - 2) / xx);
  }
  function check(rows) {
    rows.forEach(function (r, i) {
      if (![r.a, r.n1, r.c, r.n2].every(function (x) { return Number.isInteger(x) && x >= 0; }) || !(r.n1 > 0) || !(r.n2 > 0) || r.a > r.n1 || r.c > r.n2)
        throw new Error('Row ' + (i + 1) + ': events and totals must be whole numbers with events no larger than the total.');
    });
    var used = rows.filter(function (r) { return effect(r.a, r.n1, r.c, r.n2); });
    if (used.length < 5) throw new Error('At least 5 studies with events and non-events are needed.');
    return used;
  }
  function nullModel(rows) {
    var num = 0, den = 0, E = rows.map(function (r) { return effect(r.a, r.n1, r.c, r.n2); }), w = 0, m = 0, ww = 0, Q = 0;
    rows.forEach(function (r) { var n = r.n1 + r.n2; num += r.a * (r.n2 - r.c) / n; den += r.c * (r.n1 - r.a) / n; });
    if (!(num > 0 && den > 0)) { num += 0.5; den += 0.5; }
    E.forEach(function (e) { var u = 1 / (e[1] * e[1]); w += u; ww += u * u; m += u * e[0]; });
    m /= w; E.forEach(function (e) { Q += (e[0] - m) * (e[0] - m) / (e[1] * e[1]); });
    return { mu: Math.log(num / den), tau2: Math.max(0, (Q - (rows.length - 1)) / (w - ww / w)), p0: rows.map(function (r) { return (r.c + 0.5) / (r.n2 + 1); }), t: egger(E) };
  }
  function rng(seed) {
    var s = seed | 0;
    return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function logGamma(x) {                                                       // Stirling series, shifted to x >= 8
    var s = 0; while (x < 8) { s -= Math.log(x); x++; }
    var z = 1 / (x * x);
    return s + (x - 0.5) * Math.log(x) - x + 0.9189385332046727 + (1 / 12 - z * (1 / 360 - z * (1 / 1260 - z / 1680))) / x;
  }
  // Binomial draw by inversion outwards from the mode (exact up to rounding).
  function rbinom(n, p, u) {
    if (p <= 0) return 0;
    if (p >= 1) return n;
    var m = Math.min(n, Math.floor((n + 1) * p)), q = p / (1 - p), pm = Math.exp(logGamma(n + 1) - logGamma(m + 1) - logGamma(n - m + 1) + m * Math.log(p) + (n - m) * Math.log1p(-p));
    var lo = m, hi = m, pl = pm, ph = pm, x = u() - pm;
    while (x > 0) {
      if (hi < n) { ph *= q * (n - hi) / (hi + 1); hi++; x -= ph; if (x <= 0) return hi; }
      if (lo > 0) { pl *= lo / (q * (n - lo + 1)); lo--; x -= pl; if (x <= 0) return lo; }
      if (hi >= n && lo <= 0) return m;
      if (ph < 1e-300 && pl < 1e-300) return m;
    }
    return m;
  }
  // Generator: yields the number of finished draws, returns the result.
  function* steps(rows, opts) {
    opts = opts || {};
    var used = check(rows), N = nullModel(used), B = opts.draws || 1999, u = rng(opts.seed === undefined ? 1 : opts.seed), le = 0, ge = 0, n = 0, sum = 0, b, i;
    if (!isFinite(N.t)) throw new Error("Egger's statistic cannot be computed (the standard errors do not vary).");
    var tau = Math.sqrt(N.tau2), lo = N.p0.map(function (p) { return Math.log(p / (1 - p)); });
    for (b = 0; b < B; b++) {
      var E = [];
      for (i = 0; i < used.length; i++) {
        for (var tries = 0, e = null; !e && tries < 200; tries++) {
          var th = N.mu + (tau ? tau * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) : 0);
          e = effect(rbinom(used[i].n1, 1 / (1 + Math.exp(-lo[i] - th)), u), used[i].n1, rbinom(used[i].n2, N.p0[i], u), used[i].n2);
        }
        if (e) E.push(e);
      }
      var t = egger(E);
      if (isFinite(t)) { n++; sum += t; if (t <= N.t) le++; if (t >= N.t) ge++; }
      if (b % 50 === 49) yield b + 1;
    }
    return { t: N.t, k: used.length, dropped: rows.length - used.length, mu: N.mu, tau2: N.tau2, draws: n, nullMean: sum / n, p: Math.min(1, 2 * (1 + Math.min(le, ge)) / (1 + n)) };
  }
  function test(rows, opts) { var g = steps(rows, opts), r; do { r = g.next(); } while (!r.done); return r.value; }
  return { test: test, steps: steps, nullModel: nullModel, effect: effect, egger: egger, rbinom: rbinom, rng: rng };
});
