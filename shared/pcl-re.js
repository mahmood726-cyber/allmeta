/* shared/pcl-re.js -- penalised conditional-likelihood random-effects log odds ratio (candidate PCL-RE).
 *
 * Study i has events e1, e0 and sizes n1, n0 (arm 1 treatment). Given the study's total events m = e1 + e0 the number of
 * events x in arm 1 follows Fisher's noncentral hypergeometric distribution with log odds ratio psi_i; the study intercept
 * (control risk) has been conditioned away. psi_i ~ N(theta, tau^2) across studies. The log likelihood of (theta, tau) is
 *   sum_i log integral phi(psi; theta, tau^2) f_i(x_i | psi) dpsi  -  theta^2 / (2 * 5^2)
 * (the integral by 15-point Gauss-Hermite; the last term is a fixed weak ridge penalty, so that a likelihood that has no
 * maximum in theta, for instance all events in one arm, still has a finite estimate and finite interval limits).
 * A study whose margins leave x no freedom (m = 0, or m = n1 + n0, or n1 = 0, or n0 = 0) has f_i = 1 for every psi, so it
 * adds nothing to the likelihood; it is not dropped from the count of studies.
 * Estimate: theta_hat maximises the profile log likelihood l_p(theta) = max over tau in [0, 4] of l(theta, tau).
 * Interval: the two theta where 2 (l_p(theta_hat) - l_p(theta)) = 3.841459 (chi-square(1), 0.95), the profile-likelihood
 * interval, with k_info the number of studies with freedom in x (reported, not used in the cut). The search is bounded to [-200, 200], so every returned limit is finite. An answer is returned for every
 * input with at least one study; only invalid input (non-integer, negative, events above size) gives no answer.
 * tau search: grid {0, .25, .5, 1, 2, 4} then golden section (24 steps) between the neighbours of the best grid value.
 * theta search: golden section on [-12, 12] (40 steps) for the maximum; limits by bisection (60 steps) outward from it.
 * Deterministic, no random numbers. Returns { ok, est, lo, hi, tau2, kInfo, k } on the log odds ratio scale.
 */
(function (global) {
  'use strict';
  var GH_X = [-4.499990707309392, -3.669950373404453, -2.967166927905603, -2.325732486173858, -1.719992575186489,
    -1.136115585210921, -0.565069583255576, 0, 0.565069583255576, 1.136115585210921, 1.719992575186489,
    2.325732486173858, 2.967166927905603, 3.669950373404453, 4.499990707309392];
  var GH_W = [1.522475804253517e-9, 1.059115547711635e-6, 1.000044412324999e-4, 2.778068842912911e-3,
    3.078003387254607e-2, 1.584889157959357e-1, 4.120286874988986e-1, 5.641003087264175e-1, 4.120286874988986e-1,
    1.584889157959357e-1, 3.078003387254607e-2, 2.778068842912911e-3, 1.000044412324999e-4, 1.059115547711635e-6,
    1.522475804253517e-9];
  var RIDGE_SD = 5, TAU_MAX = 4;
  function lgam(n) { var s = 0; for (var i = 2; i <= n; i++) s += Math.log(i); return s; }
  var LF = [0]; function lf(n) { while (LF.length <= n) LF.push(lgam(LF.length)); return LF[n]; }
  function lchoose(n, r) { return lf(n) - lf(r) - lf(n - r); }
  function prepare(rows) {
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], e1 = r.e1, n1 = r.n1, e0 = r.e0, n0 = r.n0;
      var ok = [e1, n1, e0, n0].every(function (v) { return typeof v === 'number' && isFinite(v) && v === Math.floor(v) && v >= 0; });
      if (!ok || e1 > n1 || e0 > n0) return null;
      var m = e1 + e0, lo = Math.max(0, m - n0), hi = Math.min(n1, m), s = [];
      for (var x = lo; x <= hi; x++) s.push({ x: x, c: lchoose(n1, x) + lchoose(n0, m - x) });
      out.push({ x: e1, c: lchoose(n1, e1) + lchoose(n0, m - e1), s: s, free: hi > lo });
    }
    return out;
  }
  function logf(st, psi) { // log noncentral hypergeometric probability of the observed x at log odds ratio psi
    var mx = -Infinity, j, v;
    for (j = 0; j < st.s.length; j++) { v = st.s[j].c + st.s[j].x * psi; if (v > mx) mx = v; }
    var sum = 0; for (j = 0; j < st.s.length; j++) sum += Math.exp(st.s[j].c + st.s[j].x * psi - mx);
    return st.c + st.x * psi - mx - Math.log(sum);
  }
  function ll(st, theta, tau) {
    var tot = 0, i, q, a, mx, sum, v, ps = [];
    for (i = 0; i < st.length; i++) {
      if (!st[i].free) continue;
      mx = -Infinity;
      for (q = 0; q < GH_X.length; q++) { v = Math.log(GH_W[q]) + logf(st[i], theta + Math.SQRT2 * tau * GH_X[q]); ps[q] = v; if (v > mx) mx = v; }
      sum = 0; for (q = 0; q < GH_X.length; q++) sum += Math.exp(ps[q] - mx);
      tot += mx + Math.log(sum) - 0.5 * Math.log(Math.PI);
    }
    a = theta / RIDGE_SD;
    return tot - 0.5 * a * a;
  }
  function golden(f, a, b, steps) { // maximise f on [a, b]
    var g = (Math.sqrt(5) - 1) / 2, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (var i = 0; i < steps; i++) {
      if (fc < fd) { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
      else { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); }
    }
    var x = (a + b) / 2; return { x: x, f: f(x) };
  }
  function profile(st, theta) { // max over tau of l(theta, tau)
    var grid = [0, 0.25, 0.5, 1, 2, 4], vals = grid.map(function (t) { return ll(st, theta, t); }), b = 0, i;
    for (i = 1; i < grid.length; i++) if (vals[i] > vals[b]) b = i;
    var lo = grid[Math.max(b - 1, 0)], hi = grid[Math.min(b + 1, grid.length - 1)];
    var r = golden(function (t) { return ll(st, theta, t); }, lo, hi, 24);
    if (r.f >= vals[b]) return { f: r.f, tau: r.x };
    return { f: vals[b], tau: grid[b] };
  }
  function fit(rows) {
    if (!Array.isArray(rows) || rows.length < 1) return { ok: false, reason: 'no_studies' };
    var st = prepare(rows); if (!st) return { ok: false, reason: 'invalid_counts' };
    var kInfo = st.filter(function (s) { return s.free; }).length, cut = 3.841458820694124; // chi-square(1) 0.95 quantile
    var best = golden(function (th) { return profile(st, th).f; }, -12, 12, 40), est = best.x, top = best.f;
    // the maximum can sit at the edge of [-12, 12] only when the ridge is overpowered; refine outward in that case
    if (Math.abs(est) > 11.5) { var wide = golden(function (th) { return profile(st, th).f; }, -200, 200, 80); if (wide.f > top) { est = wide.x; top = wide.f; } }
    function limit(dir) {
      var inside = est, outside = est + dir * 200, i, mid;
      if (2 * (top - profile(st, outside).f) < cut) return outside; // cannot happen with the ridge; kept finite regardless
      for (i = 0; i < 60; i++) { mid = (inside + outside) / 2; if (2 * (top - profile(st, mid).f) < cut) inside = mid; else outside = mid; }
      return (inside + outside) / 2;
    }
    var lo = limit(-1), hi = limit(1);
    return { ok: true, est: est, lo: lo, hi: hi, tau2: Math.pow(profile(st, est).tau, 2), kInfo: kInfo, k: rows.length };
  }
  var api = { fit: fit, _ll: function (rows, th, tau) { return ll(prepare(rows), th, tau); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else global.AlmPclRe = api;
})(typeof window !== 'undefined' ? window : globalThis);
