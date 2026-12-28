/* proportion-ma/glmm-plsbc.js - profile-likelihood confidence interval with the simplified Bartlett correction (PLSBC) for the
 * binomial-normal GLMM of single proportions (logit scale), after Hanada and Sugimoto, "Random-effects meta-analysis via
 * generalized linear mixed models: A Bartlett-corrected approach for few studies" (Biometrics 2026, doi:10.1093/biomtc/ujag148; arXiv:2508.08758).
 * Statistic: T(b0) = D(b0, tau~(b0)) - D(hat), the deviance difference of the profile fit (tau^2 maximised for fixed mean b0) from the ML fit, and
 *   T_SBC = T / (1 + 2 C),  C = sum w_k^3 / ( sum w_k * sum w_k^2 ),  w_k = 1 / (s_k^2 + tau~^2(b0)),
 * s_k^2 = 1/(x_k + 1/2) + 1/(n_k - x_k + 1/2) (within-study variance of the logit). The interval is {b0 : T_SBC <= qchisq(level, 1)}.
 * With C = 0 it is the ordinary profile-likelihood (gPL) interval. The likelihood is the one of proportion-ma/glmm-browser.js
 * (lme4 deviance, 7-point adaptive quadrature), so the ML fit equals metafor::rma.glmm(measure = "PLO") with nAGQ = 7.
 * Ported from draft #1433's stated formula. Binomial only; R checks are in validate/glmm-plsbc-reference.R.
 * Browser: window.AlmGlmmPlsbc. Node: module.exports. */
(function (root) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;
  var G = root.AlmPropGlmmBrowser || (isNode ? require("./glmm-browser.js") : null);
  var plogis = function (e) { return e >= 0 ? 1 / (1 + Math.exp(-e)) : Math.exp(e) / (1 + Math.exp(e)); };
  // minimise D(tau, b0) over tau >= 0 (D is even in tau): coarse grid then golden section around the best cell
  function profileTau(rows, b0, nAGQ, tauMax) {
    var grid = [0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 12, 20, 35].filter(function (t) { return t < tauMax; });
    grid.push(tauMax);
    var f = grid.map(function (t) { return G.deviance(rows, t, b0, nAGQ); }), i, bi = 0;
    for (i = 1; i < grid.length; i++) if (f[i] < f[bi]) bi = i;
    if (!Number.isFinite(f[bi]) || bi === grid.length - 1) throw new Error('The profile variance could not be bounded.');
    var a = grid[Math.max(0, bi - 1)], b = grid[Math.min(grid.length - 1, bi + 1)], gr = 0.6180339887498949;
    var c = b - gr * (b - a), d = a + gr * (b - a), fc = G.deviance(rows, c, b0, nAGQ), fd = G.deviance(rows, d, b0, nAGQ);
    for (i = 0; i < 60 && b - a > 1e-7; i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = G.deviance(rows, c, b0, nAGQ); }
      else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = G.deviance(rows, d, b0, nAGQ); }
    }
    var t = (a + b) / 2, ft = G.deviance(rows, t, b0, nAGQ);
    if (f[0] <= ft && bi === 0) return { tau: 0, dev: f[0] };      // boundary
    return ft <= f[bi] ? { tau: t, dev: ft } : { tau: grid[bi], dev: f[bi] };
  }
  function within(rows) { return rows.map(function (r) { return 1 / (r.x + 0.5) + 1 / (r.n - r.x + 0.5); }); }
  function cSbc(s2, tau2) {
    var s1 = 0, s2s = 0, s3 = 0; for (var i = 0; i < s2.length; i++) { var w = 1 / (s2[i] + tau2); s1 += w; s2s += w * w; s3 += w * w * w; }
    return s3 / (s1 * s2s);
  }
  function plsbc(rows, opts) {
    opts = opts || {};
    var nAGQ = opts.nAGQ === 1 ? 1 : 7, level = opts.level === undefined ? 0.95 : opts.level, bartlett = opts.bartlett !== false, tauMax = opts.tauMax === undefined ? 50 : opts.tauMax;
    if (!(Number.isFinite(level) && level > 0 && level < 1)) throw new Error('Confidence level must be between 0 and 1.');
    if (!(Number.isFinite(tauMax) && tauMax > 0)) throw new Error('The profile variance bound must be positive and finite.');
    var fit = G.fit(rows, { nAGQ: nAGQ });
    if (fit.status !== "ok") return { status: "refused", reason: fit.reason, message: fit.message };
    var z = require_qchisq(level), s2 = within(rows), dHat = fit.deviance, se = fit.se;
    var stat = function (b0) {
      var p = profileTau(rows, b0, nAGQ, tauMax), T = Math.max(0, p.dev - dHat), C = bartlett ? cSbc(s2, p.tau * p.tau) : 0;
      return T / (1 + 2 * C);
    };
    var eq = function (b0) {
      var value = stat(b0) - z;
      if (!Number.isFinite(value)) throw new Error('The profile statistic is not finite.');
      return value;
    };
    function side(dir) {
      var step = 2 * se, lim = fit.mu, n = 0, far = fit.mu + dir * step;
      while (eq(far) < 0 && n++ < 60) { lim = far; step *= 1.6; far = far + dir * step; }
      if (eq(far) < 0) throw new Error('The profile interval could not be bracketed.');
      // Bisect the bracket without loading unrelated meta-analysis engines.
      for (var i = 0; i < 100 && Math.abs(far - lim) > 1e-9; i++) {
        var mid = (lim + far) / 2;
        if (eq(mid) < 0) lim = mid; else far = mid;
      }
      return (lim + far) / 2;
    }
    var lo, hi;
    try { lo = side(-1); hi = side(1); }
    catch (err) { return { status: 'refused', reason: 'profile_nonconvergence', message: err.message }; }
    return { status: "ok", method: bartlett ? "PLSBC" : "PL", level: level, nAGQ: nAGQ, k: rows.length, mu: fit.mu, tau2: fit.tau2, ciLo: lo, ciHi: hi,
      estimate: plogis(fit.mu), estimateLo: plogis(lo), estimateHi: plogis(hi), wald: { lo: fit.ciLo, hi: fit.ciHi }, deviance: dHat };
  }
  function require_qchisq(level) {          // qchisq(level, 1) = qnorm((1+level)/2)^2
    if (level === 0.95) return 1.959963984540054 ** 2;
    var tail = root.AlmTail || (isNode ? require('../shared/upper-tail.js') : null), lo = 0, hi = 40;
    for (var i = 0; i < 100; i++) {
      var mid = (lo + hi) / 2;
      if (tail.p2norm(mid) > 1 - level) lo = mid; else hi = mid;
    }
    return ((lo + hi) / 2) ** 2;
  }
  var api = { plsbc: plsbc, _cSbc: cSbc, _within: within, _profileTau: profileTau };
  if (isNode) module.exports = api;
  root.AlmGlmmPlsbc = api;
})(typeof window !== "undefined" ? window : globalThis);
