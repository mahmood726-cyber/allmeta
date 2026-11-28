/* p-curve/pcurve-signed.js - signed analyses of the statistics mode (no DOM in the engine part):
 *   pubBiasP(z)   fixed effect of all signed z (unit variances) and the p-uniform publication-bias test (method "P");
 *   puniStarML(z) p-uniform* by maximum likelihood with profile-likelihood intervals;
 * and the renderers of #sig-body / #star-body. Installed into window.PCurveEngine / window.PCurveExt after the page's inline script.
 *
 * Definitions: P25 pre-registration addendum 2, sections 5-6, and AMENDMENT_1 (M5-M7); names and codes: CONTRACT.md.
 * Written from the published method descriptions (van Assen, van Aert & Wicherts 2015, Psychol Methods 20:293-309;
 * van Aert & van Assen 2021, p-uniform*, Behav Res Methods), not from package code.
 *
 * p-uniform* likelihood. Each z_i ~ N(d, 1 + tau^2) observed conditional on its side of the critical value z_cv = Phi^-1(.975):
 *   l(d, v) = sum_i log phi((z_i - d)/s)/s - ns log P(Z > (z_cv - d)/s) - nn log P(Z < (z_cv - d)/s),  s^2 = 1 + v, v = tau^2,
 * ns results with z > z_cv, nn the others. It depends on z only through K, mean, sum of squares, ns, nn.
 * Search box (addendum, own choice): d in [min z - 10, max z + 10], tau in [0, 10 + range z]. Joint maximum: 41 x 21 start grid,
 * the best 5 refined by projected Newton on the analytic score/Hessian in (d, v), the best of those polished by undamped Newton.
 * Tests and intervals: L0 = 2[l_max - max_tau l(0, tau)], p = P(chi2_1 > L0); Lhet = 2[l_max - max_d l(d, 0)], p = P(chi2_1 > Lhet)/2;
 * 95% profile-likelihood bounds where -2[profile - l_max] = chi2_1(.95), searched outward from the estimate in steps of .05
 * (first crossing; none inside the box = no bound, STAR_NO_CI); the lower bound of tau^2 is 0 when the profile at tau = 0 is inside.
 */
(function (global) {
  "use strict";
  var core = null, ZCV = null, CV95 = null;
  var PB_KEYS = ["fe_est", "fe_se", "fe_z", "fe_pval1", "fe_ci_lb", "fe_ci_ub", "fe_Q", "fe_Qp", "pb_K", "pb_ksig", "pb_L", "pb_p"];
  var ST_KEYS = ["star_K", "star_ksig", "star_est", "star_ci_lb", "star_ci_ub", "star_L0", "star_pval0", "star_tau2", "star_tau2_lb", "star_tau2_ub",
    "star_Lhet", "star_pval_het", "star_loglik", "star_tau2_ub_at_box"];
  var LN_SQRT_2PI = 0.918938533204672741780329736406;

  function mean(v) {                              // with one correction pass (the residual mean), as R's mean()
    var n = v.length, s = 0, t = 0, i;
    for (i = 0; i < n; i++) s += v[i];
    s /= n;
    for (i = 0; i < n; i++) t += v[i] - s;
    return s + t / n;
  }
  function blank(keys) { var o = {}; keys.forEach(function (k) { o[k] = null; }); return o; }
  function upperOK(v) { return core.pnormR(v, false) < 0.025; }   // significant in the predicted direction, as the package decides
  function chi1Upper(x) { return x > 0 ? 2 * core.pnormR(Math.sqrt(x), false) : 1; }

  // ------------------------------------------------------------------ fixed effect and publication-bias test
  function pubBiasP(z) {
    if (z === null) return { status: null, values: blank(PB_KEYS) };            // the keys of a refused block (CONTRACT: missing numeric = null)
    var K = z.length, sig = z.map(upperOK), ks = sig.filter(Boolean).length, vals = blank(PB_KEYS), counts = { K: K, ksig: ks };
    var fe = mean(z);
    if (ks === 0) return { status: { ok: false, code: "PB_NO_SIG", counts: counts }, values: vals };
    if (ZCV - fe > 38) return { status: { ok: false, code: "PB_EXTREME", counts: counts }, values: vals };
    var se = 1 / Math.sqrt(K), zq = core.qnormR(0.025, false), Q = 0, lc = core.pnormR(ZCV - fe, false, true), sq = 0;
    z.forEach(function (v, i) { Q += (v - fe) * (v - fe); if (sig[i]) sq += Math.exp(core.pnormR(v - fe, false, true) - lc); });
    var L = (sq - ks / 2) / Math.sqrt(ks / 12);
    vals.fe_est = fe; vals.fe_se = se; vals.fe_z = fe / se; vals.fe_pval1 = core.pnormR(fe / se, false);
    vals.fe_ci_lb = fe - zq * se; vals.fe_ci_ub = fe + zq * se; vals.fe_Q = Q; vals.fe_Qp = K > 1 ? core.pchiUpper(Q, K - 1) : 0;
    vals.pb_K = K; vals.pb_ksig = ks; vals.pb_L = L; vals.pb_p = core.pnormR(L, false);
    return { status: { ok: true, code: null, counts: counts }, values: vals };
  }

  // ------------------------------------------------------------------ p-uniform* likelihood, score and Hessian in (d, v)
  function suff(z) {
    var zb = mean(z), SS = 0, ns = 0;
    z.forEach(function (v) { SS += (v - zb) * (v - zb); if (v > ZCV) ns++; });
    return { K: z.length, zb: zb, SS: SS, ns: ns, nn: z.length - ns };
  }
  function lik(M, d, v) {
    var s2 = 1 + v, s = Math.sqrt(s2), a = (ZCV - d) / s, r = -M.K / 2 * (2 * LN_SQRT_2PI + Math.log(s2)) - (M.SS + M.K * (M.zb - d) * (M.zb - d)) / (2 * s2);
    if (M.ns) r -= M.ns * core.pnormR(a, false, true);
    if (M.nn) r -= M.nn * core.pnormR(a, true, true);
    return r;
  }
  function der(M, d, v) {
    var s2 = 1 + v, s = Math.sqrt(s2), a = (ZCV - d) / s, lphi = -0.5 * a * a - LN_SQRT_2PI;
    var h = M.ns ? Math.exp(lphi - core.pnormR(a, false, true)) : 0, m = M.nn ? Math.exp(lphi - core.pnormR(a, true, true)) : 0;
    var G = M.ns * h - M.nn * m, Gp = M.ns * h * (h - a) + M.nn * m * (m + a), A = M.SS + M.K * (M.zb - d) * (M.zb - d);
    return {
      ld: M.K * (M.zb - d) / s2 - G / s,
      lv: -M.K / (2 * s2) + A / (2 * s2 * s2) - G * a / (2 * s2),
      ldd: -M.K / s2 + Gp / s2,
      ldv: -M.K * (M.zb - d) / (s2 * s2) + G / (2 * s * s2) + a * Gp / (2 * s * s2),
      lvv: M.K / (2 * s2 * s2) - A / (s2 * s2 * s2) + a * (Gp * a + G) / (4 * s2 * s2) + G * a / (2 * s2 * s2)
    };
  }
  function clamp(x, lo, hi) { return Math.min(Math.max(x, lo), hi); }
  // eigen-decomposition of a symmetric 2 x 2 matrix [[a, b], [b, c]] -> [[l1, u1], [l2, u2]]
  function eig2(a, b, c) {
    if (b === 0) return [[a, [1, 0]], [c, [0, 1]]];
    var m = 0.5 * (a + c), r = Math.hypot(0.5 * (a - c), b), l1 = m + r, l2 = m - r, u = [b, l1 - a], w = [l2 - c, b];
    var nu = Math.hypot(u[0], u[1]), nw = Math.hypot(w[0], w[1]);
    if (!(nu > 0)) { u = [l1 - c, b]; nu = Math.hypot(u[0], u[1]); }
    if (!(nw > 0)) { w = [b, l2 - a]; nw = Math.hypot(w[0], w[1]); }
    return [[l1, [u[0] / nu, u[1] / nu]], [l2, [w[0] / nw, w[1] / nw]]];
  }
  // projected damped Newton inside the box, the Hessian's eigenvalues taken in absolute value (ascent direction)
  function newton(M, d, v, box) {
    var l = lik(M, d, v);
    for (var it = 1; it <= 300; it++) {
      var D = der(M, d, v), g1 = D.ld, g2 = D.lv;
      var fixv = (v <= 0 && g2 <= 0) || (v >= box.V && g2 >= 0), fixd = (d <= box.dmin && g1 <= 0) || (d >= box.dmax && g1 >= 0);
      if (fixd && fixv) break;
      var st = [0, 0];
      if (!fixd && !fixv) {
        if (![D.ldd, D.ldv, D.lvv].every(Number.isFinite)) break;
        var E = eig2(-D.ldd, -D.ldv, -D.lvv);
        E.forEach(function (e) { var lam = Math.max(Math.abs(e[0]), 1e-8), c = (e[1][0] * g1 + e[1][1] * g2) / lam; st[0] += c * e[1][0]; st[1] += c * e[1][1]; });
      } else if (!fixd) { if (!Number.isFinite(D.ldd)) break; st[0] = g1 / Math.max(Math.abs(D.ldd), 1e-8); }
      else { if (!Number.isFinite(D.lvv)) break; st[1] = g2 / Math.max(Math.abs(D.lvv), 1e-8); }
      var mx = Math.max(Math.abs(st[0]), Math.abs(st[1])), small = mx < 1e-7;
      if (mx > 5) { st[0] *= 5 / mx; st[1] *= 5 / mx; }
      var t = 1, done = false, dn, vn, ln;
      for (var b = 0; b < 40; b++) {
        dn = clamp(d + t * st[0], box.dmin, box.dmax); vn = clamp(v + t * st[1], 0, box.V); ln = lik(M, dn, vn);
        if (Number.isFinite(ln) && (ln > l || (small && ln >= l - 1e-11 * Math.max(1, Math.abs(l))))) { done = true; break; }
        t /= 2;
      }
      if (!done) break;
      var dl = Math.abs(dn - d) + Math.abs(vn - v); d = dn; v = vn; l = ln;
      if (dl < 1e-15 * Math.max(1, Math.abs(d), v) || (it > 2 && dl < 1e-14)) break;
    }
    return { d: d, v: v, l: l };
  }
  // AMENDMENT_1 M5: undamped Newton on the free coordinates, projected; a step is kept only if l falls by at most 1e-12 max(1, |l|)
  function polish(M, p, box) {
    var d = p.d, v = p.v, l = lik(M, d, v);
    for (var it = 0; it < 60; it++) {
      var D = der(M, d, v), st;
      if (v <= 0 && D.lv <= 0) { if (!(D.ldd !== 0 && Number.isFinite(D.ldd))) break; st = [-D.ld / D.ldd, 0]; }
      else {
        var det = D.ldd * D.lvv - D.ldv * D.ldv;
        if (!(det !== 0 && Number.isFinite(det))) break;
        st = [-(D.lvv * D.ld - D.ldv * D.lv) / det, -(D.ldd * D.lv - D.ldv * D.ld) / det];
      }
      var dn = clamp(d + st[0], box.dmin, box.dmax), vn = clamp(v + st[1], 0, box.V), ln = lik(M, dn, vn);
      if (!Number.isFinite(ln) || ln < l - 1e-12 * Math.max(1, Math.abs(l))) break;
      var ch = Math.abs(dn - d) + Math.abs(vn - v); d = dn; v = vn; l = Math.max(l, ln);
      if (ch < 1e-16 * Math.max(1, Math.abs(d), v)) break;
    }
    return { d: d, v: v, l: lik(M, d, v) };
  }
  function seq(a, b, n) { var o = [a], h = (b - a) / (n - 1); for (var i = 1; i < n - 1; i++) o.push(a + i * h); o.push(b); return o; }
  function jointMax(M, box) {
    var ds = seq(box.dmin, box.dmax, 41), ts = seq(0, box.T, 21), g = [];
    ts.forEach(function (t) { ds.forEach(function (d) { g.push({ d: d, v: t * t, l: lik(M, d, t * t), i: g.length }); }); });
    g.sort(function (x, y) { return (y.l - x.l) || (x.i - y.i); });
    var best = null;
    for (var i = 0; i < 5; i++) { var r = newton(M, g[i].d, g[i].v, box); if (!best || r.l > best.l) best = r; }
    return polish(M, best, box);
  }

  // ------------------------------------------------------------------ one-dimensional profiles
  // Brent (1973) root of f on [a, b], f(a) f(b) <= 0
  function root(f, a, b, fa, fb) {
    var c = a, fc = fa, d = b - a, e = d;
    for (var it = 0; it < 300; it++) {
      if ((fb > 0) === (fc > 0)) { c = a; fc = fa; d = b - a; e = d; }
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      var tol = 2.2e-16 * Math.abs(b) + 1e-17, m = 0.5 * (c - b);
      if (Math.abs(m) <= tol || fb === 0) return b;
      if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
        var s = fb / fa, p, q, r;
        if (a === c) { p = 2 * m * s; q = 1 - s; }
        else { q = fa / fc; r = fb / fc; p = s * (2 * m * q * (q - r) - (b - a) * (r - 1)); q = (q - 1) * (r - 1) * (s - 1); }
        if (p > 0) q = -q; else p = -p;
        if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = m; }
      } else { d = m; e = m; }
      a = b; fa = fb;
      b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
      fb = f(b);
    }
    return b;
  }
  var NG = 201;
  // max of f on [a, b]: grid, then the root of its derivative g next to the best grid point
  function max1(f, g, a, b) {
    var xs = seq(a, b, NG), bi = 0, bv = -Infinity;
    for (var i = 0; i < NG; i++) { var y = f(xs[i]); if (y > bv) { bv = y; bi = i; } }
    var gi = g(xs[bi]), lo, hi;
    if (gi > 0 && bi < NG - 1) { lo = xs[bi]; hi = xs[bi + 1]; } else if (gi < 0 && bi > 0) { lo = xs[bi - 1]; hi = xs[bi]; } else return bv;
    var glo = g(lo), ghi = g(hi);
    if (glo > 0 && ghi < 0) return Math.max(bv, f(root(g, lo, hi, glo, ghi)));
    return bv;
  }
  function profD(M, d, nu) { return max1(function (t) { return lik(M, d, t * t); }, function (t) { return der(M, d, t * t).lv; }, 0, nu.T); }
  function profT(M, t, nu) { var v = t * t; return max1(function (d) { return lik(M, d, v); }, function (d) { return der(M, d, v).ld; }, nu.dmin, nu.dmax); }
  // first sign change of F on the scan e0, e0 +- .05, ..., e1 (outward from the estimate); its root, or null if none
  function scanRoot(F, e0, e1) {
    if (e0 === e1) return null;
    var sgn = e1 > e0 ? 1 : -1, n = Math.floor(Math.abs(e1 - e0) / 0.05 + 1e-9), prev = e0, fp = F(e0);
    for (var k = 1; k <= n + 1; k++) {
      var x;
      if (k <= n) { x = e0 + sgn * 0.05 * k; if (k === n && Math.abs(x - e1) <= 1e-12) x = e1; }
      else { if (Math.abs(e0 + sgn * 0.05 * n - e1) <= 1e-12) break; x = e1; }
      var fx = F(x);
      if ((fx > 0) !== (fp > 0)) return prev < x ? root(F, prev, x, fp, fx) : root(F, x, prev, fx, fp);
      prev = x; fp = fx;
    }
    return null;
  }

  // ------------------------------------------------------------------ p-uniform*
  function puniStarML(z) {
    var vals = blank(ST_KEYS); vals.star_codes = [];
    if (z === null) return { status: null, values: vals };
    var K = z.length, ks = z.filter(upperOK).length, counts = { K: K, ksig: ks };
    if (K < 3) return { status: { ok: false, code: "STAR_K_LT_3", counts: counts }, values: vals };
    var lo = Math.min.apply(null, z), hi = Math.max.apply(null, z), T = 10 + (hi - lo);
    var box = { dmin: lo - 10, dmax: hi + 10, T: T, V: T * T }, M = suff(z), best = jointMax(M, box);
    if (best.d - box.dmin < 1e-6 || box.dmax - best.d < 1e-6 || box.T - Math.sqrt(best.v) < 1e-6) return { status: { ok: false, code: "STAR_NO_MAX", counts: counts }, values: vals };
    var est = best.d, tau = Math.sqrt(best.v), ll = lik(M, est, tau * tau);
    // nuisance ranges of the profiles, and the outer ends of the interval searches
    var NUIS = { dmin: box.dmin, dmax: box.dmax, T: box.T }, CI = { dlo: box.dmin, dhi: box.dmax, tlo: 0, thi: box.T };
    var Fd = function (x) { return -2 * (profD(M, x, NUIS) - ll) - CV95; }, Ft = function (t) { return -2 * (profT(M, t, NUIS) - ll) - CV95; };
    var p0 = profT(M, 0, NUIS);
    if (tau === 0 && est >= NUIS.dmin && est <= NUIS.dmax) p0 = Math.max(p0, ll);   // tau = 0, estimate inside the d-range: the profile maximum is the joint maximum
    var L0 = 2 * (ll - profD(M, 0, NUIS)), Lhet = 2 * (ll - p0);
    var cl = scanRoot(Fd, est, CI.dlo), cu = scanRoot(Fd, est, CI.dhi);
    var tl = -2 * (p0 - ll) - CV95 < 0 ? 0 : scanRoot(Ft, tau, CI.tlo), tu = scanRoot(Ft, tau, CI.thi);
    vals.star_K = K; vals.star_ksig = ks; vals.star_est = est; vals.star_ci_lb = cl; vals.star_ci_ub = cu;
    vals.star_L0 = L0; vals.star_pval0 = chi1Upper(L0); vals.star_tau2 = tau * tau;
    vals.star_tau2_lb = tl === null ? null : tl * tl; vals.star_tau2_ub = tu === null ? null : tu * tu;
    vals.star_Lhet = Lhet; vals.star_pval_het = 0.5 * chi1Upper(Lhet); vals.star_loglik = ll;
    if (vals.star_tau2_ub !== null) {                         // AMENDMENT_1 M7: is the d of the profile at the tau2 upper bound at a box edge?
      var xs = seq(box.dmin, box.dmax, 2000), bi = 0, bv = -Infinity;
      xs.forEach(function (x, i) { var y = lik(M, x, vals.star_tau2_ub); if (y > bv) { bv = y; bi = i; } });
      vals.star_tau2_ub_at_box = bi === 0 || bi === xs.length - 1;
    }
    if (cl === null || cu === null || tl === null || tu === null) vals.star_codes.push("STAR_NO_CI");
    return { status: { ok: true, code: null, counts: counts }, values: vals };
  }

  // ------------------------------------------------------------------ display (#sig-body, #star-body)
  function $(id) { return document.getElementById(id); }
  function fmt(x, d) { return typeof x === "number" && Number.isFinite(x) ? x.toFixed(d === undefined ? 3 : d) : "—"; }
  function cell(q, text) { return '<td data-q="' + q + '">' + text + "</td>"; }
  function rows(A, list) { return list.map(function (r) { return "<tr><td>" + r[1] + "</td>" + cell(r[0], r[2] ? String(A[r[0]]) : fmt(A[r[0]])) + "</tr>"; }).join(""); }
  function renderSig(A) {
    $("sig-body").innerHTML = rows(A, [["pb_K", "Results (all entered, signed)", 1], ["pb_ksig", "Significant in the predicted direction", 1],
      ["fe_est", "Fixed-effect estimate (mean of the signed z)"], ["fe_se", "Standard error (1/&radic;K)"], ["fe_z", "z of the fixed effect"],
      ["fe_pval1", "One-tailed p of the fixed effect"], ["fe_ci_lb", "95% CI lower bound"], ["fe_ci_ub", "95% CI upper bound"],
      ["fe_Q", "Q (heterogeneity)"], ["fe_Qp", "p of Q (chi-squared, K &minus; 1 df)"],
      ["pb_L", "Publication-bias test (p-uniform), L"], ["pb_p", "Publication-bias test, one-tailed p"]]) +
      '<tr><td colspan="2" class="hint">In z-units, each result a z of unit variance. The test compares the significant results with the fixed effect of all results, as puniform 0.2.8 <code>puniform(yi = z, vi = 1, side = "right", method = "P")</code>; a small p suggests publication bias.</td></tr>';
  }
  function renderStar(A) {
    var codes = (A.star_codes || []).length ? '<tr><td colspan="2" class="hint">' + A.star_codes.join(", ") + ": no bound inside the search box where shown as a dash.</td></tr>" : "";
    var box = A.star_tau2_ub_at_box === true ? '<tr><td colspan="2" class="hint">The upper bound of &tau;&sup2; is determined by the search box: at that bound the profile&rsquo;s &delta; lies at the edge of the box.</td></tr>' : "";
    $("star-body").innerHTML = rows(A, [["star_K", "Results (all entered, signed)", 1], ["star_ksig", "Significant in the predicted direction", 1],
      ["star_est", "p-uniform* effect estimate (&delta;, z-units)"], ["star_ci_lb", "95% CI lower bound (profile likelihood)"], ["star_ci_ub", "95% CI upper bound (profile likelihood)"],
      ["star_L0", "Test of no effect, likelihood ratio"], ["star_pval0", "Test of no effect, p"],
      ["star_tau2", "Between-study variance &tau;&sup2;"], ["star_tau2_lb", "&tau;&sup2; 95% CI lower bound"], ["star_tau2_ub", "&tau;&sup2; 95% CI upper bound"],
      ["star_Lhet", "Test of no heterogeneity, likelihood ratio"], ["star_pval_het", "Test of no heterogeneity, p (half the chi-squared tail)"],
      ["star_loglik", "Log-likelihood at the maximum"]]) + codes + box +
      '<tr><td colspan="2" class="hint">Maximum likelihood in z-units as located by a search over &delta; in [min z &minus; 10, max z + 10] and &tau; in [0, 10 + range of z]; this box is wider than puniform&rsquo;s default <code>puni_star</code>, so values may differ from its defaults. Bootstrap is not offered.</td></tr>';
  }

  global.PCurveSigned = {
    install: function (engine, ui) {
      core = { pnormR: engine.pnormR, qnormR: engine.qnormR, pchiUpper: engine.pchiUpper };
      ZCV = core.qnormR(0.025, false); CV95 = ZCV * ZCV;
      engine.pubBiasP = pubBiasP; engine.puniStarML = puniStarML;
      if (ui) { ui.renderSig = renderSig; ui.renderStar = renderStar; }
      return engine;
    }
  };
  if (global.PCurveEngine) global.PCurveSigned.install(global.PCurveEngine, global.PCurveExt);
})(typeof window !== "undefined" ? window : globalThis);
