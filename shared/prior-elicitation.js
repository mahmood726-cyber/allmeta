/* shared/prior-elicitation.js - fit a parametric prior to elicited quantiles / cumulative probabilities.
 *
 * Method (general, written from the elicitation literature: Oakley and O'Hagan, SHELF; O'Hagan et al. 2006): the expert
 * states values x_1 < ... < x_m with P(X <= x_i) = p_i. For each candidate family the parameters are chosen to minimise
 * the sum over i of (F(x_i; theta) - p_i)^2, the squared error on the probability scale, and the minimum is reported as
 * `ssq` so the families can be compared. Families (x measured from the lower limit `lower`, or mirrored from `upper`):
 *   normal          location/scale
 *   t               location/scale with fixed degrees of freedom (tdf, default 3)
 *   gamma           on x - lower
 *   lognormal       on x - lower
 *   logt            log-Student-t on x - lower (fixed df)
 *   beta            on (x - lower) / (upper - lower)
 *   mirrorgamma, mirrorlognormal, mirrorlogt   the same families on upper - x (long left tail)
 * `fromRoulette(edges, chips)` converts a histogram (chips in bins, as in the roulette method) to values and
 * cumulative probabilities; those are then fitted exactly like quantiles.
 * Checked against SHELF 1.13.0 fitdist() on 14 elicitations (see the test file). Parameter agreement is limited by R's
 * Nelder-Mead stopping rule, not by this code: the squared error here is never larger than R's.
 * Not built: skew-normal, mixtures / linear pooling of several experts, bivariate / Dirichlet elicitation, plotting.
 * No SHELF source was read or copied; the test fixtures come from running SHELF. Licence: MIT.
 * Browser: window.AlmPriorElicitation; Node: module.exports.
 */
(function (global) {
  "use strict";

  /* ---------- special functions ---------- */
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    // Lanczos (g = 7, n = 9)
    var g = 7, co = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    x -= 1; var a = co[0], t = x + g + 0.5;
    for (var i = 1; i < 9; i++) a += co[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function pnorm(x) {
    var z = Math.abs(x) / Math.SQRT2, e;
    if (z < 2.5) { var sum = z, term = z, n = 0; do { n++; term *= -z * z / n; sum += term / (2 * n + 1); } while (Math.abs(term) > 1e-18 * Math.abs(sum) && n < 200); e = 1 - 2 / Math.sqrt(Math.PI) * sum; }
    else { var f = 0; for (var k = 60; k >= 1; k--) f = k / 2 / (z + f); e = Math.exp(-z * z) / (Math.sqrt(Math.PI) * (z + f)); }
    return x >= 0 ? 1 - e / 2 : e / 2;
  }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) throw new Error("probability must be in (0, 1)");
    var lo = -40, hi = 40, x = 0;
    for (var i = 0; i < 200; i++) { x = 0.5 * (lo + hi); if (pnorm(x) < p) lo = x; else hi = x; if (hi - lo < 1e-15 * Math.max(1, Math.abs(x))) break; }
    return 0.5 * (lo + hi);
  }
  /* regularised incomplete gamma P(a, x). The series and the fraction need about 8 sqrt(a) terms near x = a, so the limit grows
     with a (values far from `lower` relative to their spread give shapes of 1e5 and more); above 1e6 Wilson-Hilferty is used. */
  function pgammaStd(a, x) {
    if (x <= 0) return 0;
    if (a > 1e6) return pnorm((Math.cbrt(x / a) - 1 + 1 / (9 * a)) * 3 * Math.sqrt(a));
    var gl = lgamma(a), nMax = 1000 + 20 * Math.sqrt(a);
    if (x < a + 1) { var ap = a, sum = 1 / a, del = sum; for (var n = 0; n < nMax; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; } return sum * Math.exp(-x + a * Math.log(x) - gl); }
    var b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (var i = 1; i < nMax; i++) { var an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del2 = d * c; h *= del2; if (Math.abs(del2 - 1) < 1e-16) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - gl) * h;
  }
  /* regularised incomplete beta I_x(a, b) */
  function pbetaStd(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    var cf = function (xx, aa, bb) {
      var qab = aa + bb, qap = aa + 1, qam = aa - 1, c = 1, d = 1 - qab * xx / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; var h = d;
      for (var m = 1; m < 2000; m++) {
        var m2 = 2 * m, aa1 = m * (bb - m) * xx / ((qam + m2) * (aa + m2)); d = 1 + aa1 * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa1 / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
        aa1 = -(aa + m) * (qab + m) * xx / ((aa + m2) * (qap + m2)); d = 1 + aa1 * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa1 / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
      }
      return h;
    };
    return x < (a + 1) / (a + b + 2) ? bt * cf(x, a, b) / a : 1 - bt * cf(1 - x, b, a) / b;
  }
  function ptStd(t, df) { var x = df / (df + t * t), p = 0.5 * pbetaStd(x, df / 2, 0.5); return t > 0 ? 1 - p : p; }
  function qtStd(p, df) {
    if (!(p > 0 && p < 1)) throw new Error("probability must be in (0, 1)");
    var lo = -1e3, hi = 1e3; while (ptStd(lo, df) > p) lo *= 10; while (ptStd(hi, df) < p) hi *= 10;
    for (var i = 0; i < 300; i++) { var m = 0.5 * (lo + hi); if (ptStd(m, df) < p) lo = m; else hi = m; if (hi - lo < 1e-14 * Math.max(1, Math.abs(m))) break; }
    return 0.5 * (lo + hi);
  }

  /* ---------- Nelder-Mead with restarts ---------- */
  function nelderMead(f, x0, step, tol, maxit) {
    var n = x0.length, S = [x0.slice()], fv = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += step[i]; S.push(x); fv.push(f(x)); }
    for (var it = 0; it < maxit; it++) {
      var idx = fv.map(function (_, k) { return k; }).sort(function (a, b) { return fv[a] - fv[b]; });
      S = idx.map(function (k) { return S[k]; }); fv = idx.map(function (k) { return fv[k]; });
      if (Math.abs(fv[n] - fv[0]) < tol && it > 20) { var small = true; for (j = 1; j <= n; j++) for (i = 0; i < n; i++) if (Math.abs(S[j][i] - S[0][i]) > 1e-10 * (1 + Math.abs(S[0][i]))) small = false; if (small) break; }
      var cen = new Array(n).fill(0); for (j = 0; j < n; j++) for (i = 0; i < n; i++) cen[i] += S[j][i] / n;
      var xr = cen.map(function (c, k) { return c + (c - S[n][k]); }), fr = f(xr);
      if (fr < fv[0]) { var xe = cen.map(function (c, k) { return c + 2 * (c - S[n][k]); }), fe = f(xe); if (fe < fr) { S[n] = xe; fv[n] = fe; } else { S[n] = xr; fv[n] = fr; } }
      else if (fr < fv[n - 1]) { S[n] = xr; fv[n] = fr; }
      else {
        var xc = fr < fv[n] ? cen.map(function (c, k) { return c + 0.5 * (xr[k] - c); }) : cen.map(function (c, k) { return c + 0.5 * (S[n][k] - c); }), fc = f(xc);
        if (fc < Math.min(fr, fv[n])) { S[n] = xc; fv[n] = fc; }
        else for (j = 1; j <= n; j++) { S[j] = S[j].map(function (v, k) { return S[0][k] + 0.5 * (v - S[0][k]); }); fv[j] = f(S[j]); }
      }
    }
    var b = 0; for (j = 1; j <= n; j++) if (fv[j] < fv[b]) b = j;
    return { x: S[b], f: fv[b] };
  }
  /* `extra` starts are tried once each and refined only when they beat the best so far. They are the fits through two
     neighbouring elicited points: with three or more values that no family fits well, the squared error has several
     local minima (one smooth fit, and steep fits that pass through a neighbouring pair), and the usual starts can stop
     in one that is not the smallest. Without them a family could be reported with several times its true minimum. */
  function minimise(f, starts, step, extra) {
    var best = null, small = step.map(function (v) { return v * 0.3; });
    starts.forEach(function (s) { var r = nelderMead(f, s, step, 1e-30, 4000); for (var k = 0; k < 6; k++) r = nelderMead(f, r.x, small, 1e-30, 4000); if (!best || r.f < best.f) best = r; });
    (extra || []).forEach(function (s) {
      if (!s.every(isFinite)) return;
      var r = nelderMead(f, s, small, 1e-30, 4000);
      if (r.f < best.f - 1e-12) { for (var k = 0; k < 6; k++) r = nelderMead(f, r.x, small, 1e-30, 4000); if (r.f < best.f) best = r; }
    });
    return best;
  }
  /* location a and scale b of the line x = a + b z through each neighbouring pair of points (none with two values) */
  function pairLines(zs, xs) {
    var out = [];
    if (xs.length > 2) for (var j = 0; j + 1 < xs.length; j++) { var b = (xs[j + 1] - xs[j]) / (zs[j + 1] - zs[j]); if (b > 0 && isFinite(b)) out.push([xs[j] - b * zs[j], b]); }
    return out;
  }

  /* ---------- families ---------- */
  var cdfOf = {
    normal: function (x, th) { return pnorm((x - th[0]) / th[1]); },
    t: function (x, th, df) { return ptStd((x - th[0]) / th[1], df); },
    gamma: function (x, th) { return pgammaStd(th[0], th[1] * x); },
    lognormal: function (x, th) { return x <= 0 ? 0 : pnorm((Math.log(x) - th[0]) / th[1]); },
    logt: function (x, th, df) { return x <= 0 ? 0 : ptStd((Math.log(x) - th[0]) / th[1], df); },
    beta: function (x, th) { return pbetaStd(x, th[0], th[1]); }
  };
  function sum2(a) { return a.reduce(function (s, v) { return s + v * v; }, 0); }
  function lsLine(zs, xs) {   // x = a + b z by least squares
    var n = zs.length, mz = zs.reduce(function (s, v) { return s + v; }, 0) / n, mx = xs.reduce(function (s, v) { return s + v; }, 0) / n, sxz = 0, szz = 0;
    for (var i = 0; i < n; i++) { sxz += (zs[i] - mz) * (xs[i] - mx); szz += (zs[i] - mz) * (zs[i] - mz); }
    var b = sxz / szz; return [mx - b * mz, b];
  }
  function startsLoc(xs, ps, zq) { var l = lsLine(ps.map(zq), xs); return [l[0], Math.max(Math.abs(l[1]), 1e-8)]; }

  /* fit one family to (xs, ps) on its own scale (xs already shifted/mirrored); returns {theta, ssq} */
  function fitFamily(fam, xs, ps, df) {
    var m = xs.length;
    if (fam === "normal" || fam === "t") {
      var cd = fam === "normal" ? function (x, th) { return cdfOf.normal(x, th); } : function (x, th) { return cdfOf.t(x, th, df); }, qf = fam === "normal" ? qnorm : function (p) { return qtStd(p, df); };
      var l = lsLine(ps.map(qf), xs), s0 = Math.max(Math.abs(l[1]), 1e-8);
      var objn = function (u) { var th = [u[0], Math.exp(u[1])]; return sum2(xs.map(function (x, i) { return cd(x, th) - ps[i]; })); };
      var rn = minimise(objn, [[l[0], Math.log(s0)], [xs[Math.floor(m / 2)], Math.log(s0 * 1.5)], [l[0], Math.log(s0 * 0.5)]], [Math.max(Math.abs(s0), 1e-8) * 0.3, 0.3],
        pairLines(ps.map(qf), xs).map(function (q) { return [q[0], Math.log(q[1])]; }));
      return { theta: [rn.x[0], Math.exp(rn.x[1])], ssq: rn.f };
    }
    if (xs.some(function (x) { return !(x > 0) && fam !== "beta"; })) return null;
    var obj, starts, step, extra = [], zn = ps.map(qnorm);
    if (fam === "gamma") {
      extra = pairLines(zn, xs).filter(function (q) { return q[0] > 0; }).map(function (q) { return [2 * Math.log(q[0] / q[1]), Math.log(q[0] / (q[1] * q[1]))]; });
      obj = function (u) { var th = [Math.exp(u[0]), Math.exp(u[1])]; return sum2(xs.map(function (x, i) { return cdfOf.gamma(x, th) - ps[i]; })); };
      var med = xs[Math.floor(m / 2)], sdg = Math.max((xs[m - 1] - xs[0]) / 3, 1e-8);
      starts = [[1, 0], [Math.log(Math.max(1e-3, (med / sdg) * (med / sdg))), Math.log(Math.max(1e-6, med / (sdg * sdg)))], [3, Math.log(3 / med)], [0, -Math.log(med)], [Math.log(20), Math.log(20 / med)]];
      step = [0.5, 0.5];
    } else if (fam === "lognormal" || fam === "logt") {
      var lx = xs.map(Math.log), df2 = fam === "logt" ? df : null;
      obj = function (u) { var th = [u[0], Math.exp(u[1])]; return sum2(lx.map(function (z, i) { return (fam === "lognormal" ? pnorm((z - th[0]) / th[1]) : ptStd((z - th[0]) / th[1], df2)) - ps[i]; })); };
      var l3 = lsLine(ps.map(fam === "lognormal" ? qnorm : function (p) { return qtStd(p, df2); }), lx);
      starts = [[l3[0], Math.log(Math.max(Math.abs(l3[1]), 1e-6))], [lx[Math.floor(m / 2)], Math.log(0.5)], [lx[Math.floor(m / 2)], 0]];
      extra = pairLines(ps.map(fam === "lognormal" ? qnorm : function (p) { return qtStd(p, df2); }), lx).map(function (q) { return [q[0], Math.log(q[1])]; });
      step = [0.3, 0.3];
    } else if (fam === "beta") {
      if (xs.some(function (x) { return !(x > 0 && x < 1); })) return null;
      obj = function (u) { var th = [Math.exp(u[0]), Math.exp(u[1])]; return sum2(xs.map(function (x, i) { return pbetaStd(x, th[0], th[1]) - ps[i]; })); };
      var mu = xs[Math.floor(m / 2)], s0 = Math.max(0.02, (xs[m - 1] - xs[0]) / 4), nu = Math.max(1, mu * (1 - mu) / (s0 * s0) - 1);
      starts = [[Math.log(mu * nu), Math.log((1 - mu) * nu)], [0, 0], [Math.log(2 * mu * 10), Math.log(2 * (1 - mu) * 10)], [Math.log(mu * 200), Math.log((1 - mu) * 200)]];
      step = [0.5, 0.5];
      extra = pairLines(zn, xs).filter(function (q) { return q[0] > 0 && q[0] < 1 && q[0] * (1 - q[0]) > q[1] * q[1]; }).map(function (q) { var n2 = q[0] * (1 - q[0]) / (q[1] * q[1]) - 1; return [Math.log(q[0] * n2), Math.log((1 - q[0]) * n2)]; });
    } else throw new Error("unknown family " + fam);
    var r = minimise(obj, starts, step, extra), th3;
    if (fam === "gamma" || fam === "beta") th3 = [Math.exp(r.x[0]), Math.exp(r.x[1])]; else th3 = [r.x[0], Math.exp(r.x[1])];
    return { theta: th3, ssq: r.f };
  }

  var FAMS = ["normal", "t", "gamma", "lognormal", "logt", "beta", "mirrorgamma", "mirrorlognormal", "mirrorlogt"];

  function validate(o) {
    var xs = o.vals, ps = o.probs;
    if (!Array.isArray(xs) || !Array.isArray(ps) || xs.length !== ps.length || xs.length < 2) throw new Error("need at least two values with matching probabilities");
    for (var i = 0; i < xs.length; i++) {
      if (!(ps[i] > 0 && ps[i] < 1)) throw new Error("probabilities must be strictly between 0 and 1");
      if (i && !(xs[i] > xs[i - 1] && ps[i] > ps[i - 1])) throw new Error("values and probabilities must be strictly increasing");
    }
    var lo = o.lower == null ? -Infinity : o.lower, hi = o.upper == null ? Infinity : o.upper;
    if (!(lo < xs[0])) throw new Error("lower must be below the smallest elicited value");
    if (!(hi > xs[xs.length - 1])) throw new Error("upper must be above the largest elicited value");
    return { lo: lo, hi: hi };
  }

  /* fit every family; opts: {vals, probs, lower, upper, tdf}. Returns {fits: {family: {params, ssq, cdf, quantile}}, best, tied, ssq};
     `tied` names the families that fit equally well (always all of them with two values): `best` is then only the first by
     rounding error and must not be presented as the best-fitting family */
  function fitdist(o) {
    var b = validate(o), df = o.tdf == null ? 3 : o.tdf, xs = o.vals, ps = o.probs, fits = {}, ssq = {};
    FAMS.forEach(function (fam) {
      var base = fam.indexOf("mirror") === 0 ? fam.slice(6) : fam, mirror = fam !== base, t, p, shift = isFinite(b.lo);
      var ok = true, px, pp;
      if (base === "normal" || base === "t") { px = xs; pp = ps; }
      else if (mirror) { if (!isFinite(b.hi)) ok = false; px = xs.map(function (x) { return b.hi - x; }).reverse(); pp = ps.map(function (p0) { return 1 - p0; }).reverse(); }
      else if (base === "beta") { if (!isFinite(b.lo) || !isFinite(b.hi)) ok = false; px = xs.map(function (x) { return (x - b.lo) / (b.hi - b.lo); }); pp = ps; }
      else { px = xs.map(function (x) { return x - (isFinite(b.lo) ? b.lo : 0); }); pp = ps; }
      if (!ok) { fits[fam] = null; ssq[fam] = null; return; }
      var r = fitFamily(base, px, pp, df);
      if (!r) { fits[fam] = null; ssq[fam] = null; return; }
      var th = r.theta, cdf, params;
      var lowShift = isFinite(b.lo) ? b.lo : 0;
      if (base === "normal") { params = { mean: th[0], sd: th[1] }; cdf = function (x) { return cdfOf.normal(x, th); }; }
      else if (base === "t") { params = { location: th[0], scale: th[1], df: df }; cdf = function (x) { return cdfOf.t(x, th, df); }; }
      else if (mirror) { var f0 = base === "gamma" ? cdfOf.gamma : base === "lognormal" ? cdfOf.lognormal : function (x, t2) { return cdfOf.logt(x, t2, df); }; cdf = function (x) { return b.hi - x <= 0 ? 1 : 1 - f0(b.hi - x, th); }; params = base === "gamma" ? { shape: th[0], rate: th[1] } : base === "lognormal" ? { meanlog: th[0], sdlog: th[1] } : { locationlog: th[0], scalelog: th[1], df: df }; }
      else if (base === "beta") { cdf = function (x) { return cdfOf.beta((x - b.lo) / (b.hi - b.lo), th); }; params = { shape1: th[0], shape2: th[1] }; }
      else { var f1 = base === "gamma" ? cdfOf.gamma : base === "lognormal" ? cdfOf.lognormal : function (x, t3) { return cdfOf.logt(x, t3, df); }; cdf = function (x) { return f1(x - lowShift, th); }; params = base === "gamma" ? { shape: th[0], rate: th[1] } : base === "lognormal" ? { meanlog: th[0], sdlog: th[1] } : { locationlog: th[0], scalelog: th[1], df: df }; }
      // each family's own support: a gamma, log-normal or log-t is not cut at `upper` (nor a mirrored one at `lower`), as qgamma() etc.
      var span = xs[xs.length - 1] - xs[0], qlo, qhi;
      if (base === "beta") { qlo = b.lo; qhi = b.hi; } else if (base === "normal" || base === "t") { qlo = -Infinity; qhi = Infinity; } else if (mirror) { qlo = -Infinity; qhi = b.hi; } else { qlo = lowShift; qhi = Infinity; }
      var quantile = function (pr) {
        var l2 = qlo, h2 = qhi, step, i2;
        if (!isFinite(l2)) { for (step = span, l2 = xs[0] - step, i2 = 0; cdf(l2) > pr && i2 < 1000; i2++) { step *= 2; l2 = xs[0] - step; } }
        if (!isFinite(h2)) { for (step = span, h2 = xs[xs.length - 1] + step, i2 = 0; cdf(h2) < pr && i2 < 1000; i2++) { step *= 2; h2 = xs[xs.length - 1] + step; } }
        for (i2 = 0; i2 < 300; i2++) { var m2 = 0.5 * (l2 + h2); if (cdf(m2) < pr) l2 = m2; else h2 = m2; }
        return 0.5 * (l2 + h2);
      };
      var s = sum2(xs.map(function (x, i) { return cdf(x) - ps[i]; }));
      fits[fam] = { params: params, ssq: s, cdf: cdf, quantile: quantile }; ssq[fam] = s;
    });
    var best = null; Object.keys(ssq).forEach(function (k) { if (ssq[k] != null && (best === null || ssq[k] < ssq[best])) best = k; });
    // Two values fix two parameters, so every family fits exactly and the smallest rounding error would pick the "best"
    var tied = Object.keys(ssq).filter(function (k) { return ssq[k] != null && ssq[k] <= ssq[best] + 1e-12; });
    return { fits: fits, ssq: ssq, best: best, tied: tied.length > 1 ? tied : [] };
  }

  /* roulette / histogram: bin edges (length m+1) and chips (length m) -> elicited values (upper edges, last dropped when its
     cumulative probability is 1) and cumulative probabilities */
  function fromRoulette(edges, chips) {
    if (edges.length !== chips.length + 1) throw new Error("edges must have one more entry than chips");
    var tot = chips.reduce(function (s, v) { return s + v; }, 0);
    if (!(tot > 0)) throw new Error("no chips placed");
    var vals = [], probs = [], cum = 0;
    for (var i = 0; i < chips.length; i++) { cum += chips[i]; var p = cum / tot; if (p > 0 && p < 1) { if (!vals.length || p > probs[probs.length - 1]) { vals.push(edges[i + 1]); probs.push(p); } } }
    return { vals: vals, probs: probs };
  }

  var api = { fitdist: fitdist, fromRoulette: fromRoulette, families: FAMS, _internal: { pnorm: pnorm, qnorm: qnorm, pgammaStd: pgammaStd, pbetaStd: pbetaStd, ptStd: ptStd, qtStd: qtStd, lgamma: lgamma } };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.AlmPriorElicitation = api;
})(typeof window !== "undefined" ? window : globalThis);
