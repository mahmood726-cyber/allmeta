/* shared/rate-glmm.js — Poisson-normal generalised linear mixed models for incidence rates.
 *
 * Events x observed over person-time t.
 *   single(...)  one group per study: x_i ~ Poisson(t_i * exp(mu + u_i)), u_i ~ N(0, tau^2).
 *                R: metafor::rma.glmm(measure = "IRLN"), meta::metarate(method = "GLMM").
 *   ratio(...)   two groups per study, incidence rate ratio. R: metafor::rma.glmm(measure = "IRR"),
 *                meta::metainc(method = "GLMM"). Models:
 *                "UM.FS"  Poisson, fixed study effects, random log rate ratio
 *                "UM.RS"  Poisson, random study effects and random log rate ratio (independent)
 *                "CM.EL"  conditional on the study total: x1 | x1 + x2 is binomial (exact)
 * Maximum likelihood with adaptive Gauss-Hermite quadrature. nAGQ = 7 by default, as metafor;
 * UM.RS has two random effects per study and uses nAGQ = 1 (Laplace) by default, as metafor must
 * (lme4 cannot do more), but any nAGQ can be asked for here.
 * The optimum is found by Newton's method to a gradient below 1e-9; R (lme4) stops earlier.
 *
 * Checked against metafor 4.8-0 / lme4 in rate-glmm/validate/ (R script and saved results).
 * Browser: window.AlmRateGlmm. Node: module.exports.
 */
(function (global) {
  "use strict";

  // ---- Distribution functions (self-contained; checked against R to 1e-12) ----
  // lgamma: Lanczos (g = 7, 9 terms). Incomplete gamma and beta by series / Lentz continued fraction.
  var _LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = _LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += _LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x).
  function gammq(a, x) {
    if (!(x > 0)) return 1;
    if (x === Infinity) return 0;
    var gln = lgamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 100000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var dl = d * c; h *= dl; if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function pchisqUpper(x, df) { return x <= 0 ? 1 : gammq(df / 2, x / 2); }
  function pnorm(z) {
    if (z !== z) return NaN;
    if (z === 0) return 0.5;
    var q = 0.5 * gammq(0.5, 0.5 * z * z);       // upper tail of |z|
    return z > 0 ? 1 - q : q;
  }
  function pnormUpper(z) { return z > 0 ? 0.5 * gammq(0.5, 0.5 * z * z) : 1 - 0.5 * gammq(0.5, 0.5 * z * z); }
  function qnorm0(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      var r = 0.180625 - q * q;
      return q * (((((((2509.0809287301226727 * r + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((5226.495278852854561 * r + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    var rr = q < 0 ? p : 1 - p;
    var u = Math.sqrt(-Math.log(rr));
    var z;
    if (u <= 5) {
      u -= 1.6;
      z = (((((((0.00077454501427834140764 * u + 0.0227238449892691845833) * u + 0.24178072517745061177) * u + 1.27045825245236838258) * u + 3.64784832476320460504) * u + 5.7694972214606914055) * u + 4.6303378461565452959) * u + 1.42343711074968357734)
        / (((((((1.05075007164441684324e-9 * u + 0.0005475938084995344946) * u + 0.0151986665636164571966) * u + 0.14810397642748007459) * u + 0.68976733498510000455) * u + 1.6763848301838038494) * u + 2.05319162663775882187) * u + 1);
    } else {
      u -= 5;
      z = (((((((2.01033439929228813265e-7 * u + 0.0000271155556874348757815) * u + 0.0012426609473880784386) * u + 0.026532189526576123093) * u + 0.29656057182850489123) * u + 1.7848265399172913358) * u + 5.4637849111641143699) * u + 6.6579046435011037772)
        / (((((((2.04426310338993978564e-15 * u + 1.4215117583164458887e-7) * u + 1.8463183175100546818e-5) * u + 0.0007868691311456132591) * u + 0.0148753612908506148525) * u + 0.13692988092273580531) * u + 0.59983220655588793769) * u + 1);
    }
    return q < 0 ? -z : z;
  }

  // AS241 start, then one Newton step on the exact tail probability.
  function qnorm(p) {
    if (!(p > 0)) return p === 0 ? -Infinity : NaN;
    if (!(p < 1)) return p === 1 ? Infinity : NaN;
    var z = qnorm0(p);
    var e = p < 0.5 ? pnorm(z) - p : (1 - p) - pnormUpper(z);
    var dens = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    if (dens > 0 && isFinite(e)) z -= (p < 0.5 ? e : -e) / dens;
    return z;
  }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, FP = 1e-300;
    if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 100000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  // Two-sided tail of Student t: P(|T| > |t|).
  function ptTwo(t, df) { if (df === Infinity) return 2 * pnormUpper(Math.abs(t)); return betai(df / 2, 0.5, df / (df + t * t)); }
  function qt(p, df) {
    if (df === Infinity) return qnorm(p);
    if (p === 0.5) return 0;
    var up = p > 0.5, tail = up ? 1 - p : p;                 // tail probability, one-sided
    var z = -qnorm(tail), t = z + (z * z * z + z) / (4 * df) + (5 * Math.pow(z, 5) + 16 * z * z * z + 3 * z) / (96 * df * df);
    if (!(t > 0) || !isFinite(t)) t = 1;
    var lc = lgamma((df + 1) / 2) - lgamma(df / 2) - 0.5 * Math.log(df * Math.PI);
    var lo = 0, hi = Infinity;
    for (var i = 0; i < 200; i++) {
      var f = 0.5 * ptTwo(t, df) - tail;                     // decreasing in t
      if (f > 0) lo = t; else hi = t;
      var dens = Math.exp(lc - (df + 1) / 2 * Math.log(1 + t * t / df));
      var tn = t + f / dens;
      if (!(tn > lo) || !(tn < hi) || !isFinite(tn)) tn = hi === Infinity ? 2 * t : 0.5 * (lo + hi);
      if (Math.abs(tn - t) <= 1e-15 * Math.abs(t)) { t = tn; break; }
      t = tn;
    }
    return up ? t : -t;
  }
  function qchisq(p, df) {                                    // lower-tail quantile
    if (p <= 0) return 0; if (p >= 1) return Infinity;
    var z = qnorm(p), x = df * Math.pow(1 - 2 / (9 * df) + z * Math.sqrt(2 / (9 * df)), 3);
    if (!(x > 0)) x = 1e-3;
    var lo = 0, hi = Infinity, lg = lgamma(df / 2);
    for (var i = 0; i < 300; i++) {
      var f = (1 - p) - pchisqUpper(x, df);                   // >0 means x too large
      if (f > 0) hi = x; else lo = x;
      var dens = Math.exp((df / 2 - 1) * Math.log(x) - x / 2 - (df / 2) * Math.log(2) - lg);
      var xn = x - f / dens;
      if (!(xn > lo) || !(xn < hi) || !isFinite(xn)) xn = hi === Infinity ? 2 * x : 0.5 * (lo + hi);
      if (Math.abs(xn - x) <= 1e-15 * x) { x = xn; break; }
      x = xn;
    }
    return x;
  }

  // ---- Generalised linear mixed model kernel (shared by the Ahmadmeta GLMM pages) ----
  // Gauss-Hermite nodes and weights for the weight exp(-x^2) (Golub-Welsch by Newton on the Hermite recurrence).
  var _ghCache = {};
  function gaussHermite(n) {
    if (_ghCache[n]) return _ghCache[n];
    var x = new Array(n), w = new Array(n), m = Math.floor((n + 1) / 2), z = 0, pp = 1, i, j, its;
    for (i = 0; i < m; i++) {
      if (i === 0) z = Math.sqrt(2 * n + 1) - 1.85575 * Math.pow(2 * n + 1, -1 / 6);
      else if (i === 1) z -= 1.14 * Math.pow(n, 0.426) / z;
      else if (i === 2) z = 1.86 * z - 0.86 * x[0];
      else if (i === 3) z = 1.91 * z - 0.91 * x[1];
      else z = 2 * z - x[i - 2];
      for (its = 0; its < 200; its++) {
        var p1 = 0.7511255444649425, p2 = 0, p3;
        for (j = 0; j < n; j++) { p3 = p2; p2 = p1; p1 = z * Math.sqrt(2 / (j + 1)) * p2 - Math.sqrt(j / (j + 1)) * p3; }
        pp = Math.sqrt(2 * n) * p2;
        var z1 = z; z = z1 - p1 / pp;
        if (Math.abs(z - z1) <= 1e-15 * Math.max(1, Math.abs(z))) break;
      }
      x[i] = z; x[n - 1 - i] = -z; w[i] = 2 / (pp * pp); w[n - 1 - i] = w[i];
    }
    if (n % 2 === 1) x[m - 1] = 0;
    return (_ghCache[n] = { x: x, w: w });
  }
  function log1pexp(e) { return e > 35 ? e : (e < -35 ? Math.exp(e) : Math.log1p(Math.exp(e))); }
  function lchoose(n, y) { return lgamma(n + 1) - lgamma(y + 1) - lgamma(n - y + 1); }

  // Independent CM.EL likelihood at fixed parameters, NOT another AGHQ fit.
  // Given N=a+b, A|z ~ Binomial(N, expit(theta+log(t1)-log(t2)+tau*z)), z~N(0,1).
  // Integrate the log-concave kernel using adaptive Simpson, scaled at its mode.
  // Contour splits resolve narrow peaks AND broad asymmetric tails; a fixed
  // normal grid or a second AGHQ order can miss either at very large tau.
  function logLikConditional(a, ta, b, tb, theta, tau2) {
    if (!isFinite(theta) || !isFinite(tau2) || tau2 < 0) return NaN;
    var tau = Math.sqrt(tau2), total = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] + b[i] === 0) continue;
      var offset = theta + Math.log(ta[i]) - Math.log(tb[i]);
      var ai = a[i], bi = b[i];
      function kernel(z) {
        var eta = offset + tau * z;
        return -ai * log1pexp(-eta) - bi * log1pexp(eta) - z * z / 2;
      }
      if (tau === 0) { total += lchoose(ai + bi, ai) + kernel(0); continue; }
      function score(z) {
        var eta = offset + tau * z;
        return tau * (ai / (1 + Math.exp(eta)) - bi / (1 + Math.exp(-eta))) - z;
      }
      // The score is strictly decreasing (curvature at least 1).
      var lo = -1, hi = 1, j;
      for (j = 0; j < 100 && score(lo) < 0; j++) lo *= 2;
      for (j = 0; j < 100 && score(hi) > 0; j++) hi *= 2;
      if (!(score(lo) >= 0 && score(hi) <= 0)) return NaN;
      for (j = 0; j < 100; j++) {
        var mid = (lo + hi) / 2;
        if (score(mid) > 0) lo = mid; else hi = mid;
      }
      var mode = (lo + hi) / 2, peak = kernel(mode);
      if (!isFinite(peak)) return NaN;
      function contour(direction, drop) {
        // Curvature >=1 bounds every drop contour within sqrt(2*drop).
        var left = 0, right = Math.sqrt(2 * drop);
        for (var c = 0; c < 80; c++) {
          var distance = (left + right) / 2;
          if (kernel(mode + direction * distance) > peak - drop) left = distance; else right = distance;
        }
        return mode + direction * (left + right) / 2;
      }
      var left1 = contour(-1, 1), right1 = contour(1, 1), scale = right1 - left1;
      if (!(scale > 0) || !isFinite(scale)) return NaN;
      var points = [contour(-1,45),contour(-1,16),contour(-1,4),left1,mode,right1,contour(1,4),contour(1,16),contour(1,45)];
      var lower = points[0], upper = points[8], evaluations = 0, valid = true;
      points = points.map(function (z) { return (z - mode) / scale; });
      function density(x) { evaluations++; return Math.exp(kernel(mode + scale * x) - peak); }
      function simpson(l, r, fl, fm, fr, whole, tol, depth) {
        if (evaluations > 200000) { valid = false; return 0; }
        var m = (l + r) / 2, f1 = density((l + m) / 2), f2 = density((m + r) / 2);
        var s1 = (m - l) * (fl + 4*f1 + fm) / 6, s2 = (r - m) * (fm + 4*f2 + fr) / 6;
        var delta = s1 + s2 - whole;
        if (Math.abs(delta) <= 15 * tol) return s1 + s2 + delta / 15;
        if (!depth) { valid = false; return 0; }
        return simpson(l,m,fl,f1,fm,s1,tol/2,depth-1) + simpson(m,r,fm,f2,fr,s2,tol/2,depth-1);
      }
      var integral = 0;
      for (j = 1; j < points.length; j++) {
        var l = points[j-1], r = points[j], fl = density(l), fm = density((l+r)/2), fr = density(r);
        integral += simpson(l,r,fl,fm,fr,(r-l)*(fl+4*fm+fr)/6,1e-11,24);
      }
      // Log-concavity bounds both omitted tails by density / |score|.
      var tailBound = (Math.exp(kernel(lower)-peak)/score(lower) + Math.exp(kernel(upper)-peak)/(-score(upper))) / scale;
      if (!valid || !(integral > 0) || !(tailBound <= 1e-9 * integral)) return NaN;
      total += lchoose(ai + bi, ai) + peak + Math.log(scale * integral) - 0.5 * Math.log(2 * Math.PI);
    }
    return total;
  }

  function checkConditionalLikelihood(out, a, ta, b, tb) {
    var accurate = logLikConditional(a, ta, b, tb, out.estimate, out.tau2);
    var difference = Math.abs(accurate - out.logLik);
    if (!isFinite(accurate) || !isFinite(out.logLik) || !(difference <= 0.05)) {
      fail("CM.EL likelihood accuracy check failed: " + (isFinite(difference) ?
        "the fitted and independently integrated log-likelihoods differ by " + difference.toPrecision(6) + " (limit 0.05)." :
        "the final conditional likelihood could not be verified.") + " No random-effects result is reported. Try more quadrature points or a different model.");
    }
    // Keep legacy fitted numbers; expose the accurate value explicitly, including
    // for one study and when the optional 31-point refit check is disabled.
    out.likelihoodCheck = { method: "adaptive Simpson at final parameters", logLik: accurate,
      claimedLogLik: out.logLik, difference: difference, tolerance: 0.05 };
    return out;
  }

  /* One cluster of a GLMM with q = 1 or 2 standard-normal random effects b:
   *   eta_j = eta0[j] + sum_r Z[j][r] * b_r
   *   family "poisson": y_j ~ Poisson(exp(eta_j))            (put log exposure into eta0)
   *   family "binomial": y_j ~ Binomial(n[j], expit(eta_j))
   * Returns log of the integral of prod_j f(y_j | eta_j) over b ~ N(0, I), by adaptive Gauss-Hermite
   * quadrature with nq nodes per dimension centred at the mode (nq = 1 is the Laplace approximation).
   * Constants (factorials, binomial coefficients) are included. */
  function clusterLogLik(family, y, n, eta0, Z, q, nq) {
    var J = y.length, pois = family === "poisson", j, r, c0 = 0;
    for (j = 0; j < J; j++) c0 += pois ? -lgamma(y[j] + 1) : lchoose(n[j], y[j]);
    function ll(b) {
      var s = 0;
      for (var j2 = 0; j2 < J; j2++) {
        var e = eta0[j2]; for (var r2 = 0; r2 < q; r2++) e += Z[j2][r2] * b[r2];
        s += pois ? y[j2] * e - Math.exp(e) : y[j2] * e - n[j2] * log1pexp(e);
      }
      for (var r3 = 0; r3 < q; r3++) s -= 0.5 * b[r3] * b[r3];
      return s;
    }
    var b = q === 1 ? [0] : [0, 0], cur = ll(b), H = null, it;
    function curvature(bv) {
      var g = q === 1 ? [0] : [0, 0], h00 = 1, h01 = 0, h11 = 1;
      for (var j2 = 0; j2 < J; j2++) {
        var e = eta0[j2]; for (var r2 = 0; r2 < q; r2++) e += Z[j2][r2] * bv[r2];
        var mu, wt;
        if (pois) { mu = Math.exp(e); wt = mu; } else { var pr = 1 / (1 + Math.exp(-e)); mu = n[j2] * pr; wt = mu * (1 - pr); }
        var d = y[j2] - mu;
        g[0] += d * Z[j2][0]; h00 += wt * Z[j2][0] * Z[j2][0];
        if (q === 2) { g[1] += d * Z[j2][1]; h01 += wt * Z[j2][0] * Z[j2][1]; h11 += wt * Z[j2][1] * Z[j2][1]; }
      }
      for (var r3 = 0; r3 < q; r3++) g[r3] -= bv[r3];
      return { g: g, h00: h00, h01: h01, h11: h11 };
    }
    for (it = 0; it < 200; it++) {
      H = curvature(b);
      var step;
      if (q === 1) step = [H.g[0] / H.h00];
      else { var det = H.h00 * H.h11 - H.h01 * H.h01; step = [(H.h11 * H.g[0] - H.h01 * H.g[1]) / det, (H.h00 * H.g[1] - H.h01 * H.g[0]) / det]; }
      var f = 1, nb, val, ok = false;
      for (var half = 0; half < 60; half++) {
        nb = b.map(function (v, k) { return v + f * step[k]; }); val = ll(nb);
        if (isFinite(val) && val >= cur - 1e-14 * Math.abs(cur)) { ok = true; break; }
        f *= 0.5;
      }
      if (!ok) break;
      var move = 0; for (r = 0; r < q; r++) move = Math.max(move, Math.abs(nb[r] - b[r]));
      b = nb; cur = val;
      if (move < 1e-14 * (1 + Math.abs(b[0]) + (q === 2 ? Math.abs(b[1]) : 0))) break;
    }
    H = curvature(b);
    if (q === 1) {
      var s = 1 / Math.sqrt(H.h00);
      if (nq === 1) return c0 + cur + Math.log(s);
      var gh = gaussHermite(nq), terms = new Array(nq), mx = -Infinity, k2;
      for (k2 = 0; k2 < nq; k2++) { terms[k2] = Math.log(gh.w[k2]) + ll([b[0] + Math.SQRT2 * s * gh.x[k2]]) + gh.x[k2] * gh.x[k2]; if (terms[k2] > mx) mx = terms[k2]; }
      var sum = 0; for (k2 = 0; k2 < nq; k2++) sum += Math.exp(terms[k2] - mx);
      return c0 + mx + Math.log(sum) + Math.log(s) - 0.5 * Math.log(Math.PI);
    }
    // q = 2: H = L L' (lower Cholesky); b = mode + sqrt(2) * L^-T x
    var l00 = Math.sqrt(H.h00), l10 = H.h01 / l00, l11 = Math.sqrt(H.h11 - l10 * l10), detL = l00 * l11;
    if (nq === 1) return c0 + cur - Math.log(detL);
    var g2 = gaussHermite(nq), tt = [], mx2 = -Infinity, a, c;
    for (a = 0; a < nq; a++) for (c = 0; c < nq; c++) {
      var x1 = g2.x[a], x2 = g2.x[c];
      // solve L' d = x : d1 = x2 / l11 ; d0 = (x1 - l10 * d1) / l00
      var d1 = x2 / l11, d0 = (x1 - l10 * d1) / l00;
      var v = Math.log(g2.w[a]) + Math.log(g2.w[c]) + ll([b[0] + Math.SQRT2 * d0, b[1] + Math.SQRT2 * d1]) + x1 * x1 + x2 * x2;
      tt.push(v); if (v > mx2) mx2 = v;
    }
    var s2 = 0; for (a = 0; a < tt.length; a++) s2 += Math.exp(tt[a] - mx2);
    return c0 + mx2 + Math.log(s2) - Math.log(Math.PI) - Math.log(detL);
  }

  // Dense symmetric solve / inverse by Gauss-Jordan with partial pivoting (small systems).
  function matInverse(A) {
    var n = A.length, M = A.map(function (r, i) { var e = new Array(n).fill(0); e[i] = 1; return r.slice().concat(e); }), i, j, k;
    for (i = 0; i < n; i++) {
      var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      if (!(Math.abs(M[p][i]) > 0)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      var d = M[i][i]; for (k = 0; k < 2 * n; k++) M[i][k] /= d;
      for (j = 0; j < n; j++) if (j !== i) { var f = M[j][i]; if (f !== 0) for (k = 0; k < 2 * n; k++) M[j][k] -= f * M[i][k]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }

  // Gradient and Hessian of a smooth scalar function by central differences with one Richardson step.
  function numDerivs(fn, p, wantHess) {
    var d = p.length, f0 = fn(p), g = new Array(d), Hm = null, i, j;
    var h = p.map(function (v) { return 2e-3 * Math.max(1, Math.abs(v)); });
    var at = function (di, si, dj, sj) { var q = p.slice(); q[di] += si; if (dj != null) q[dj] += sj; return fn(q); };
    var fp = [], fm = [], fp2 = [], fm2 = [];
    for (i = 0; i < d; i++) {
      fp[i] = at(i, h[i]); fm[i] = at(i, -h[i]); fp2[i] = at(i, h[i] / 2); fm2[i] = at(i, -h[i] / 2);
      g[i] = (4 * (fp2[i] - fm2[i]) / h[i] - (fp[i] - fm[i]) / (2 * h[i])) / 3;
    }
    if (wantHess) {
      Hm = []; for (i = 0; i < d; i++) Hm.push(new Array(d).fill(0));
      for (i = 0; i < d; i++) {
        var hi = 5 * h[i];                       // a wider step keeps rounding error out of second differences
        var a1 = (at(i, hi) - 2 * f0 + at(i, -hi)) / (hi * hi), a2 = (at(i, hi / 2) - 2 * f0 + at(i, -hi / 2)) / (hi * hi / 4);
        Hm[i][i] = (4 * a2 - a1) / 3;
        for (j = 0; j < i; j++) {
          var hj = 5 * h[j];
          var c1 = (at(i, hi, j, hj) - at(i, hi, j, -hj) - at(i, -hi, j, hj) + at(i, -hi, j, -hj)) / (4 * hi * hj);
          var c2 = (at(i, hi / 2, j, hj / 2) - at(i, hi / 2, j, -hj / 2) - at(i, -hi / 2, j, hj / 2) + at(i, -hi / 2, j, -hj / 2)) / (hi * hj);
          Hm[i][j] = Hm[j][i] = (4 * c2 - c1) / 3;
        }
      }
    }
    return { f: f0, g: g, H: Hm };
  }

  /* Maximise F = sum_i term(i, shared, alpha_i) by Newton's method.
   *   term(i, par): par = shared parameters, followed by the cluster's own nuisance parameter when
   *   alpha0 is given (an arrowhead Hessian: solved through its Schur complement).
   * Returns { shared, alpha, logLik, cov (of the shared parameters, nuisance profiled out), gradient, iterations, converged }. */
  function maximise(nClusters, term, shared0, alpha0) {
    var m = shared0.length, s = shared0.slice(), al = alpha0 ? alpha0.slice() : null, i, a, b2;
    function total(sv, av) { var t = 0; for (var c = 0; c < nClusters; c++) t += term(c, av ? sv.concat([av[c]]) : sv); return t; }
    function assemble(sv, av) {
      var F = 0, gs = new Array(m).fill(0), S = [], ga = [], Haa = [], Has = [], gmax = 0;
      for (a = 0; a < m; a++) S.push(new Array(m).fill(0));
      for (var c = 0; c < nClusters; c++) {
        var idx = c, D = numDerivs(function (par) { return term(idx, par); }, av ? sv.concat([av[c]]) : sv, true);
        F += D.f;
        if (av) {
          var haa = D.H[m][m];
          if (D.g[m] === 0 && haa === 0) {       // this cluster's term does not involve its nuisance parameter
            ga.push(0); Haa.push(-1); Has.push(new Array(m).fill(0));
            for (a = 0; a < m; a++) { gs[a] += D.g[a]; for (b2 = 0; b2 < m; b2++) S[a][b2] += D.H[a][b2]; }
            continue;
          }
          ga.push(D.g[m]); Haa.push(haa); Has.push(D.H[m].slice(0, m));
          gmax = Math.max(gmax, Math.abs(D.g[m]));
          for (a = 0; a < m; a++) { gs[a] += D.g[a] - D.H[a][m] * D.g[m] / haa; for (b2 = 0; b2 < m; b2++) S[a][b2] += D.H[a][b2] - D.H[a][m] * D.H[m][b2] / haa; }
        } else { for (a = 0; a < m; a++) { gs[a] += D.g[a]; for (b2 = 0; b2 < m; b2++) S[a][b2] += D.H[a][b2]; } }
      }
      return { F: F, gs: gs, S: S, ga: ga, Haa: Haa, Has: Has, gaMax: gmax };
    }
    var A = assemble(s, al), it, converged = false, lastStep = Infinity;
    for (it = 0; it < 300; it++) {
      var graw = 0;                                     // true gradient norm of the shared block
      if (al) { // gs holds the reduced gradient; near the optimum (ga ~ 0) the two coincide
        graw = Math.max.apply(null, A.gs.map(Math.abs).concat([A.gaMax]));
      } else graw = Math.max.apply(null, A.gs.map(Math.abs));
      if (graw < 1e-9 && lastStep < 1e-7) { converged = true; break; }
      var lam = 0, ds = null, tries;
      for (tries = 0; tries < 40; tries++) {
        var negS = A.S.map(function (r, ri) { return r.map(function (v, ci) { return -v + (ri === ci ? lam : 0); }); });
        var inv = matInverse(negS), okDir = !!inv;
        if (okDir) {
          ds = inv.map(function (r) { var t = 0; for (var c2 = 0; c2 < m; c2++) t += r[c2] * A.gs[c2]; return t; });
          var slope = 0; for (a = 0; a < m; a++) slope += ds[a] * A.gs[a];
          okDir = slope > 0 || graw < 1e-9;
        }
        if (okDir) break;
        lam = lam === 0 ? 1e-3 : lam * 10;
      }
      if (!ds) break;
      var f = 1, ns, na, Fn, accepted = false;
      for (var half = 0; half < 50; half++) {
        ns = s.map(function (v, k) { return v + f * ds[k]; });
        if (al) na = al.map(function (v, c) { var t = A.ga[c]; for (var k = 0; k < m; k++) t += A.Has[c][k] * ds[k]; return v + f * (A.Haa[c] < 0 ? -t / A.Haa[c] : A.ga[c]); });
        else na = null;
        Fn = total(ns, na);
        if (isFinite(Fn) && Fn >= A.F - 1e-12 * Math.abs(A.F)) { accepted = true; break; }
        f *= 0.5;
      }
      if (!accepted) break;
      lastStep = 0; for (a = 0; a < m; a++) lastStep = Math.max(lastStep, Math.abs(ns[a] - s[a]));
      if (al) for (i = 0; i < nClusters; i++) lastStep = Math.max(lastStep, Math.abs(na[i] - al[i]));
      s = ns; al = na; A = assemble(s, al);
    }
    var cov = matInverse(A.S.map(function (r) { return r.map(function (v) { return -v; }); }));
    var covA = null;
    if (al && cov) {   // covariance of the nuisance parameters: D^-1 + D^-1 B C B' D^-1 (D = -Haa, B = -Has)
      covA = [];
      for (i = 0; i < nClusters; i++) {
        var row = new Array(nClusters).fill(0);
        for (var j2 = 0; j2 < nClusters; j2++) {
          var t2 = 0; for (a = 0; a < m; a++) for (b2 = 0; b2 < m; b2++) t2 += A.Has[i][a] * cov[a][b2] * A.Has[j2][b2];
          row[j2] = t2 / (A.Haa[i] * A.Haa[j2]) + (i === j2 ? -1 / A.Haa[i] : 0);
        }
        covA.push(row);
      }
    }
    // The derivatives are numerical, and their rounding error grows with the counts: with a few thousand
    // participants or events per study the gradient cannot get below 1e-9 although the optimum is reached.
    // Second rule, used only when the gradient rule has failed: the last Newton step is below 1e-6 of a
    // standard error for every parameter (shared and nuisance). No estimate changes; convergedBy says which rule held.
    var convergedBy = converged ? "gradient" : null, scaledStep = null;
    if (cov) {
      scaledStep = 0;
      for (a = 0; a < m; a++) {
        var stepA = 0; for (b2 = 0; b2 < m; b2++) stepA += cov[a][b2] * A.gs[b2];
        scaledStep = cov[a][a] > 0 ? Math.max(scaledStep, Math.abs(stepA) / Math.sqrt(cov[a][a])) : NaN;
      }
      if (al) for (i = 0; i < nClusters; i++) if (A.Haa[i] < 0 && A.ga[i] !== 0) scaledStep = Math.max(scaledStep, Math.abs(A.ga[i]) / Math.sqrt(-A.Haa[i]));
      if (!converged && scaledStep < 1e-6) { converged = true; convergedBy = "step"; }
    }
    return { shared: s, alpha: al, logLik: A.F, cov: cov, covNuisance: covA, gradient: A.gs, gradNuisanceMax: A.gaMax, iterations: it, converged: converged, convergedBy: convergedBy, scaledStep: scaledStep };
  }

  /* The likelihood of a model with one between-study SD can have more than one stationary point in
   * that SD: sigma = 0 is always one (the likelihood is even in sigma), and it is a saddle when the
   * studies disagree more than chance allows; an interior stationary point can also sit below the
   * sigma = 0 value. A single Newton run reports whichever it reaches as converged. So the fit is
   * repeated from sigma = 0 and from larger values and the highest log-likelihood is kept. The first
   * run is kept unless another is higher by more than 1e-8, so a fit that was already at the maximum
   * returns exactly what it did before. */
  function bestOverSigma(run, sig0) {
    var best = run(sig0), starts = [0, 0.5, 1.5, 3], i, f;
    for (i = 0; i < starts.length; i++) {
      try { f = run(starts[i]); } catch (e) { continue; }
      if (f && f.cov && isFinite(f.logLik) && isFinite(f.cov[0][0]) && f.cov[0][0] > 0 && f.logLik > best.logLik + 1e-8) best = f;
    }
    return best;
  }

  function isCount(v) { return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v; }
  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function dpoisLog(x, mu) { return mu > 0 ? x * Math.log(mu) - mu - lgamma(x + 1) : (x === 0 ? 0 : -Infinity); }
  function dbinomLog(x, n, p) {
    if (p <= 0) return x === 0 ? 0 : -Infinity; if (p >= 1) return x === n ? 0 : -Infinity;
    return lchoose(n, x) + x * Math.log(p) + (n - x) * Math.log(1 - p);
  }
  // Q statistic of effects y with variances v (weights 1 / v); studies with infinite variance carry no weight.
  function wald(y, v) {
    var sw = 0, swy = 0, i; for (i = 0; i < y.length; i++) { sw += 1 / v[i]; swy += y[i] / v[i]; }
    var m = swy / sw, q = 0; for (i = 0; i < y.length; i++) q += (y[i] - m) * (y[i] - m) / v[i];
    return q;
  }
  // "Typical" sampling variance (Higgins & Thompson), as metafor: (k - 1) * sum(w) / (sum(w)^2 - sum(w^2)).
  function typicalV(v) { var sw = 0, cross = 0; v.forEach(function (x) { var w = 1 / x; cross += w * sw; sw += w; }); return (v.length - 1) / (2 * (cross / sw)); }

  function finish(out, est, se, tau2, opts, k) {
    var level = opts.level || 0.95, crit = opts.test === "t" ? qt(1 - (1 - level) / 2, k - 1) : qnorm(1 - (1 - level) / 2);
    out.estimate = est; out.se = se; out.lower = est - crit * se; out.upper = est + crit * se;
    out.statistic = est / se; out.test = opts.test === "t" ? "t" : "z"; out.df = opts.test === "t" ? k - 1 : null;
    out.p = opts.test === "t" ? ptTwo(est / se, k - 1) : 2 * pnormUpper(Math.abs(est / se));
    out.tau2 = tau2; out.tau = Math.sqrt(tau2); out.level = level;
    // Prediction interval as metafor predict(): estimate +/- crit * sqrt(se^2 + tau^2).
    var sp = Math.sqrt(se * se + tau2); out.prediction = { lower: est - crit * sp, upper: est + crit * sp };
    return out;
  }
  function heterogeneity(out, llFE, llSat, y, v, anyZero, tau2, k) {
    out.logLikFE = llFE; out.logLikSaturated = llSat;
    out.QE = { df: k - 1 };
    out.QE.LRT = Math.max(0, -2 * (llFE - llSat)); out.QE.pLRT = k > 1 ? pchisqUpper(out.QE.LRT, k - 1) : null;
    // Wald test of equal study effects. With a zero count the saturated model has an infinite
    // coefficient; R then reports whatever glm() stopped at, so no value is given here.
    out.QE.Wald = anyZero ? null : wald(y, v); out.QE.pWald = anyZero || k < 2 ? null : pchisqUpper(out.QE.Wald, k - 1);
    if (k > 1) { var vt = typicalV(v); out.I2 = 100 * tau2 / (vt + tau2); out.H2 = tau2 / vt + 1; out.typicalVariance = vt; }
    else { out.I2 = null; out.H2 = null; }
  }

  /* One group per study. x: events, t: person-time. opts: { nAGQ: 7, level: 0.95, test: "z"|"t" }.
   * Returns the log rate (estimate, se, lower, upper), tau2, logLik, heterogeneity tests, the
   * common-effect (tau = 0) fit, and per-study observed log rates. */
  function singleFit(x, t, opts) {
    opts = opts || {};
    var k = x.length, nq = opts.nAGQ || 7, i;
    if (!k) fail("No studies.");
    if (t.length !== k) fail("Events and person-time have different lengths.");
    for (i = 0; i < k; i++) { if (!isCount(x[i])) fail("Study " + (i + 1) + ": events must be a whole number of 0 or more."); if (!(t[i] > 0) || !isFinite(t[i])) fail("Study " + (i + 1) + ": person-time must be greater than 0."); }
    var sx = 0, st = 0; for (i = 0; i < k; i++) { sx += x[i]; st += t[i]; }
    if (sx === 0) fail("No events in any study: the rate cannot be estimated.");
    var lt = t.map(Math.log), out = { model: "IRLN", k: k, nAGQ: nq, events: sx, personTime: st };
    // Common effect (tau = 0): Poisson regression with intercept only.
    var muFE = Math.log(sx / st), llFE = 0, llSat = 0, anyZero = false;
    for (i = 0; i < k; i++) { llFE += dpoisLog(x[i], t[i] * sx / st); llSat += dpoisLog(x[i], x[i]); if (x[i] === 0) anyZero = true; }
    out.common = finish({}, muFE, Math.sqrt(1 / sx), 0, opts, k);
    // Observed log rates and variances as metafor::escalc(measure = "IRLN") (0.5 added to a zero count).
    var y = [], v = [];
    for (i = 0; i < k; i++) { var xa = x[i] === 0 ? 0.5 : x[i]; y.push(Math.log(xa / t[i])); v.push(1 / xa); }
    out.yi = y; out.vi = v;
    if (k === 1) { finish(out, muFE, Math.sqrt(1 / sx), 0, opts, k); out.logLik = llFE; heterogeneity(out, llFE, llSat, y, v, anyZero, 0, k); out.converged = true; out.convergedBy = "exact"; out.note = "One study: no between-study variance."; return out; }
    var m0 = 0, s0 = 0; y.forEach(function (q) { m0 += q / k; }); y.forEach(function (q) { s0 += (q - m0) * (q - m0) / (k - 1); });
    var Z1 = [[0]];
    var fit = bestOverSigma(function (sg) { return maximise(k, function (c, par) { Z1[0][0] = par[1]; return clusterLogLik("poisson", [x[c]], null, [lt[c] + par[0]], Z1, 1, nq); }, [muFE, sg], null); }, Math.max(0.1, Math.sqrt(Math.max(s0 - 1 / (sx / k), 0.01))));
    var tau2 = fit.shared[1] * fit.shared[1];
    finish(out, fit.shared[0], Math.sqrt(fit.cov[0][0]), tau2, opts, k);
    out.logLik = fit.logLik; out.converged = fit.converged; out.convergedBy = fit.convergedBy; out.scaledStep = fit.scaledStep; out.iterations = fit.iterations; out.gradient = fit.gradient;
    out.sigma = Math.abs(fit.shared[1]); out.cov = fit.cov;
    heterogeneity(out, llFE, llSat, y, v, anyZero, tau2, k);
    return out;
  }

  /* Two groups per study: incidence rate ratio (group 1 against group 2).
   * opts: { model: "UM.FS"|"UM.RS"|"CM.EL", nAGQ, level, test, drop00: true }.
   * Studies with no event in either group carry no information on the ratio and are left out
   * (drop00, as metafor); they are listed in result.dropped. */
  function ratioFit(x1, t1, x2, t2, opts) {
    opts = opts || {};
    var model = opts.model || "UM.FS", K = x1.length, i;
    if (["UM.FS", "UM.RS", "CM.EL"].indexOf(model) < 0) fail("Unknown model: " + model);
    if (!K) fail("No studies.");
    if (t1.length !== K || x2.length !== K || t2.length !== K) fail("The four columns must have the same number of studies.");
    for (i = 0; i < K; i++) {
      if (!isCount(x1[i]) || !isCount(x2[i])) fail("Study " + (i + 1) + ": events must be whole numbers of 0 or more.");
      if (!(t1[i] > 0) || !(t2[i] > 0) || !isFinite(t1[i]) || !isFinite(t2[i])) fail("Study " + (i + 1) + ": person-time must be greater than 0.");
    }
    var keep = [], dropped = [];
    for (i = 0; i < K; i++) { if (opts.drop00 !== false && x1[i] === 0 && x2[i] === 0) dropped.push(i); else keep.push(i); }
    var a = keep.map(function (j) { return x1[j]; }), b = keep.map(function (j) { return x2[j]; });
    var ta = keep.map(function (j) { return t1[j]; }), tb = keep.map(function (j) { return t2[j]; }), k = keep.length;
    var s1 = 0, s2 = 0; for (i = 0; i < k; i++) { s1 += a[i]; s2 += b[i]; }
    if (!k || s1 === 0 || s2 === 0) fail("The rate ratio cannot be estimated: " + (!k ? "no study has an event." : "one group has no events in any study."));
    // With one event per informative study and a common exposure ratio, CM.EL is
    // Bernoulli with one shared marginal probability. That probability cannot
    // identify both theta and tau2. Adaptive quadrature can create a spurious
    // optimum along this ridge; refuse it before optimisation at any node count.
    if (model === "CM.EL") {
      var bernoulli = true, exposureRatio = null;
      for (i = 0; i < k; i++) {
        if (a[i] + b[i] === 0) continue; // zero-total studies add no information
        var ratioTime = ta[i] / tb[i];
        if (a[i] + b[i] !== 1 || !(ratioTime > 0) || !isFinite(ratioTime)) { bernoulli = false; break; }
        if (exposureRatio === null) exposureRatio = ratioTime;
        // One part per billion absorbs decimal person-time rounding (e.g. .1/.3
        // versus 1/3), without treating a substantive 0.1% difference as equal.
        // Relative to the ratios themselves, never to an absolute floor of 1.
        else if (Math.abs(ratioTime - exposureRatio) > 1e-9 * Math.max(ratioTime, exposureRatio)) { bernoulli = false; break; }
      }
      if (bernoulli) fail("CM.EL random-effects parameters are not identifiable: every informative study has one total event and the same person-time ratio. No random-effects result is reported.");
    }
    var nq = opts.nAGQ || (model === "UM.RS" ? 1 : 7);
    var out = { model: model, k: k, nAGQ: nq, dropped: dropped, kept: keep };
    // Common effect: the conditional (binomial) maximum-likelihood estimate; identical to the Poisson fit with study effects.
    var th = Math.log((s1 / ta.reduce(function (p, c) { return p + c; }, 0)) / (s2 / tb.reduce(function (p, c) { return p + c; }, 0))), it;
    var thLo = -Infinity, thHi = Infinity, nx;   // the score falls with th: a Newton step out of the bracket (studies pulling far apart) is replaced
    for (it = 0; it < 200; it++) {
      var g = 0, h = 0;
      for (i = 0; i < k; i++) { var n = a[i] + b[i], p = 1 / (1 + tb[i] / ta[i] * Math.exp(-th)); g += a[i] - n * p; h += n * p * (1 - p); }
      if (g > 0) thLo = th; else if (g < 0) thHi = th;
      nx = th + g / h;
      if (g !== 0 && !(nx >= thLo && nx <= thHi && Math.abs(nx - th) < 50)) nx = isFinite(thLo) && isFinite(thHi) ? (thLo + thHi) / 2 : th + (g > 0 ? 2 : -2);
      var stp = nx - th; th = nx; if (Math.abs(stp) < 1e-15 * (1 + Math.abs(th))) break;
    }
    var info = 0, llFEp = 0, llFEb = 0, llSatP = 0, llSatB = 0, anyZero = false;
    for (i = 0; i < k; i++) {
      var n2 = a[i] + b[i], p2 = 1 / (1 + tb[i] / ta[i] * Math.exp(-th)); info += n2 * p2 * (1 - p2);
      llFEp += dpoisLog(a[i], n2 * p2) + dpoisLog(b[i], n2 * (1 - p2)); llSatP += dpoisLog(a[i], a[i]) + dpoisLog(b[i], b[i]);
      llFEb += dbinomLog(a[i], n2, p2); llSatB += dbinomLog(a[i], n2, n2 ? a[i] / n2 : 0);
      if (a[i] === 0 || b[i] === 0) anyZero = true;
    }
    out.common = finish({}, th, Math.sqrt(1 / info), 0, opts, k);
    // Observed log rate ratios as metafor::escalc(measure = "IRR") (0.5 added to both counts when one is zero).
    var y = [], v = [];
    for (i = 0; i < k; i++) { var ad = (a[i] === 0 || b[i] === 0) ? 0.5 : 0; y.push(Math.log((a[i] + ad) / ta[i]) - Math.log((b[i] + ad) / tb[i])); v.push(1 / (a[i] + ad) + 1 / (b[i] + ad)); }
    out.yi = y; out.vi = v;
    var cond = model === "CM.EL", llFE = cond ? llFEb : llFEp, llSat = cond ? llSatB : llSatP;
    if (k === 1) { finish(out, th, Math.sqrt(1 / info), 0, opts, k); out.logLik = llFE; heterogeneity(out, llFE, llSat, y, v, anyZero, 0, k); out.converged = true; out.convergedBy = "exact"; out.note = "One study: no between-study variance."; return cond ? checkConditionalLikelihood(out, a, ta, b, tb) : out; }
    var m0 = 0, sv = 0; y.forEach(function (q) { m0 += q / k; }); y.forEach(function (q, j) { sv += ((q - m0) * (q - m0) - v[j]) / (k - 1); });
    var sig0 = Math.max(0.1, Math.sqrt(Math.max(sv, 0.01))), fit, tau2, la = ta.map(Math.log), lb = tb.map(Math.log);
    if (cond) {
      var Zc = [[0]];
      fit = bestOverSigma(function (sg) { return maximise(k, function (c, par) { Zc[0][0] = par[1]; return clusterLogLik("binomial", [a[c]], [a[c] + b[c]], [la[c] - lb[c] + par[0]], Zc, 1, nq); }, [th, sg], null); }, sig0);
      tau2 = fit.shared[1] * fit.shared[1];
    } else if (model === "UM.FS") {
      // eta1 = log t1 + alpha_i + theta + sigma * b / 2 ; eta2 = log t2 + alpha_i - sigma * b / 2
      var Zf = [[0], [0]];
      var al0 = []; for (i = 0; i < k; i++) al0.push(Math.log((b[i] + 0.5) / tb[i]));
      fit = bestOverSigma(function (sg) { return maximise(k, function (c, par) { Zf[0][0] = par[1] / 2; Zf[1][0] = -par[1] / 2; return clusterLogLik("poisson", [a[c], b[c]], null, [la[c] + par[2] + par[0], lb[c] + par[2]], Zf, 1, nq); }, [th, sg], al0); }, sig0);
      tau2 = fit.shared[1] * fit.shared[1];
    } else {
      // UM.RS: eta1 = log t1 + a0 + theta + s_int * b1 + s_slope * b2 / 2 ; eta2 = log t2 + a0 + s_int * b1 - s_slope * b2 / 2
      var Zr = [[0, 0], [0, 0]], a0 = 0, si = 0, lr = [];
      for (i = 0; i < k; i++) { lr.push(Math.log((b[i] + 0.5) / tb[i])); a0 += lr[i] / k; }
      lr.forEach(function (q) { si += (q - a0) * (q - a0) / (k - 1); });
      // Several starts for the SD of the log rate ratio, as for the other two models: one Newton run can stop at the
      // tau = 0 stationary point when a higher interior maximum exists, or at an interior one below the tau = 0 value.
      fit = bestOverSigma(function (sg) { return maximise(k, function (c, par) {
        Zr[0][0] = par[2]; Zr[1][0] = par[2]; Zr[0][1] = par[3] / 2; Zr[1][1] = -par[3] / 2;
        return clusterLogLik("poisson", [a[c], b[c]], null, [la[c] + par[1] + par[0], lb[c] + par[1]], Zr, 2, nq);
      }, [th, a0, Math.max(0.1, Math.sqrt(si)), sg], null); }, sig0);
      tau2 = fit.shared[3] * fit.shared[3]; out.sigma2 = fit.shared[2] * fit.shared[2]; out.intercept = fit.shared[1];
      // Heterogeneity tests as metafor builds them for this model: both the common-ratio model and the
      // model with one ratio per study keep the random study effect.
      var Zi = [[0], [0]], Z0 = [[0]];
      var fe = maximise(k, function (c, par) { Zi[0][0] = par[2]; Zi[1][0] = par[2]; return clusterLogLik("poisson", [a[c], b[c]], null, [la[c] + par[1] + par[0], lb[c] + par[1]], Zi, 1, nq); }, [th, a0, Math.max(0.1, Math.sqrt(si))], null);
      var sat = maximise(k, function (c, par) {
        if (a[c] === 0) { Z0[0][0] = par[1]; return clusterLogLik("poisson", [b[c]], null, [lb[c] + par[0]], Z0, 1, nq); }   // ratio -> 0: the group-1 term tends to 1
        Zi[0][0] = par[1]; Zi[1][0] = par[1];
        return clusterLogLik("poisson", [a[c], b[c]], null, [la[c] + par[0] + par[2], lb[c] + par[0]], Zi, 1, nq);
      }, [fe.shared[1], Math.abs(fe.shared[2]) + 0.05], y.slice());
      llFE = fe.logLik; llSat = sat.logLik;
      // Common effect for this model keeps the random study baseline rates (as metafor and meta do).
      out.common = finish({ converged: fe.converged, sigma2: fe.shared[2] * fe.shared[2] }, fe.shared[0], Math.sqrt(fe.cov[0][0]), 0, opts, k);
      out.rsWald = null;
      if (!a.some(function (q) { return q === 0; }) && sat.covNuisance) {
        var Vi = matInverse(sat.covNuisance);
        if (Vi) {
          var num1 = 0, den1 = 0, quad = 0, r1, c1, w1 = new Array(k).fill(0);
          for (r1 = 0; r1 < k; r1++) for (c1 = 0; c1 < k; c1++) { w1[r1] += Vi[r1][c1]; quad += sat.alpha[r1] * Vi[r1][c1] * sat.alpha[c1]; }
          for (r1 = 0; r1 < k; r1++) { num1 += w1[r1] * sat.alpha[r1]; den1 += w1[r1]; }
          out.rsWald = quad - num1 * num1 / den1;
        }
      }
    }
    finish(out, fit.shared[0], Math.sqrt(fit.cov[0][0]), tau2, opts, k);
    out.logLik = fit.logLik; out.converged = fit.converged; out.convergedBy = fit.convergedBy; out.scaledStep = fit.scaledStep; out.iterations = fit.iterations; out.gradient = fit.gradient; out.cov = fit.cov;
    if (cond) checkConditionalLikelihood(out, a, ta, b, tb);
    heterogeneity(out, llFE, llSat, y, v, anyZero, tau2, k);
    if (model === "UM.RS") { out.QE.Wald = out.rsWald; out.QE.pWald = out.rsWald == null ? null : pchisqUpper(out.rsWald, k - 1); delete out.rsWald; }
    return out;
  }

  /* Quadrature check. The default number of points is metafor's (7; 1 for UM.RS) and is kept for every
   * reported number. With very large heterogeneity that rule is not converged. Unless opts.quadratureCheck
   * is false, the same model is fitted once more with 31 points and the result is attached as
   * out.quadratureCheck; it is flagged when the estimate moves by more than 1% of its standard error, the
   * standard error by more than 1%, or the log-likelihood by more than 0.05. */
  var QUAD_CHECK_NODES = 31, QUAD_CHECK_EST = 0.01, QUAD_CHECK_SE = 0.01, QUAD_CHECK_LL = 0.05;
  function withQuadratureCheck(out, opts, refit) {
    if ((opts && opts.quadratureCheck === false) || !(out.k >= 2) || out.nAGQ >= QUAD_CHECK_NODES) return out;
    var o = {}, key; for (key in (opts || {})) o[key] = opts[key];
    o.nAGQ = QUAD_CHECK_NODES; o.quadratureCheck = false;
    var r;
    try { r = refit(o); } catch (e) { out.quadratureCheck = { nodes: QUAD_CHECK_NODES, available: false, flagged: false }; return out; }
    var dEst = Math.abs(out.estimate - r.estimate) / r.se, dSe = Math.abs(out.se - r.se) / r.se, dLL = Math.abs(out.logLik - r.logLik);
    out.quadratureCheck = { nodes: QUAD_CHECK_NODES, available: true, estimate: r.estimate, se: r.se, lower: r.lower, upper: r.upper, tau2: r.tau2, logLik: r.logLik,
      estimateDifferenceInSE: dEst, seRelativeDifference: dSe, logLikDifference: dLL,
      thresholds: { estimateInSE: QUAD_CHECK_EST, seRelative: QUAD_CHECK_SE, logLik: QUAD_CHECK_LL },
      flagged: r.converged !== false && !(dEst <= QUAD_CHECK_EST && dSe <= QUAD_CHECK_SE && dLL <= QUAD_CHECK_LL) };
    return out;
  }
  function single(x, t, opts) { return withQuadratureCheck(singleFit(x, t, opts), opts, function (o) { return singleFit(x, t, o); }); }
  function ratio(x1, t1, x2, t2, opts) { return withQuadratureCheck(ratioFit(x1, t1, x2, t2, opts), opts, function (o) { return ratioFit(x1, t1, x2, t2, o); }); }

  // Marginal log-likelihood of the single-rate model at given parameters (used by the tests).
  function logLikSingle(x, t, mu, tau2, nAGQ) {
    var s = 0, Z = [[Math.sqrt(tau2)]];
    for (var i = 0; i < x.length; i++) s += clusterLogLik("poisson", [x[i]], null, [Math.log(t[i]) + mu], Z, 1, nAGQ || 7);
    return s;
  }

  var api = { single: single, ratio: ratio, logLikSingle: logLikSingle, logLikConditional: logLikConditional, clusterLogLik: clusterLogLik, gaussHermite: gaussHermite, maximise: maximise,
    _dist: { qnorm: qnorm, pnormUpper: pnormUpper, qt: qt, ptTwo: ptTwo, pchisqUpper: pchisqUpper, lgamma: lgamma } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRateGlmm = api;
})(typeof window !== "undefined" ? window : globalThis);
