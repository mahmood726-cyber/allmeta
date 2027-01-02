/* shared/dta-glmm.js — bivariate binomial-normal model for diagnostic test accuracy.
 *
 *   TP_i ~ Binomial(diseased_i, expit(muA + a_i)),  TN_i ~ Binomial(healthy_i, expit(muB + b_i)),
 *   (a_i, b_i) ~ bivariate normal(0, Sigma)                         (Chu and Cole 2006)
 *
 * The exact binomial likelihood within studies: no continuity correction, zero cells are kept.
 * R: lme4::glmer(cbind(true, n - true) ~ 0 + sens + spec + (0 + sens + spec | study), binomial),
 * which is the Laplace approximation (nAGQ = 1). lme4 cannot use more quadrature points with two
 * random effects; this engine can (adaptive Gauss-Hermite on an nAGQ x nAGQ grid), as Stata
 * metandi / SAS NLMIXED do.
 *
 * Parameters: muA, muB (logit sensitivity and specificity) and the Cholesky factor of Sigma,
 * L = [l11 0; l21 l22] (lme4's theta). Newton's method on numerical derivatives of each study's
 * log-likelihood (Richardson-extrapolated central differences), to a gradient below 1e-9.
 * A fit that ends with a zero on the diagonal of L (a stationary point by symmetry, not always a maximum)
 * is restarted from interior covariance matrices and the higher log-likelihood is kept.
 *
 * Checked against lme4 and an independent R implementation in dta-glmm/validate/.
 * Browser: window.AlmDtaGlmm. Node: module.exports.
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
  function maximise(nClusters, term, shared0, alpha0, maxIter) {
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
    for (it = 0; it < (maxIter || 300); it++) {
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

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }
  function isCount(v) { return typeof v === "number" && isFinite(v) && v >= 0 && Math.floor(v) === v; }
  function expit(x) { return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)); }
  function logit(p) { return Math.log(p / (1 - p)); }

  function check(studies) {
    if (!studies || !studies.length) fail("No studies.");
    var nd = 0, nh = 0, nBoth = 0;
    studies.forEach(function (s, i) {
      ["tp", "fn", "fp", "tn"].forEach(function (key) { if (!isCount(s[key])) fail("Study " + (i + 1) + ": " + key.toUpperCase() + " must be a whole number of 0 or more."); });
      if (s.tp + s.fn + s.fp + s.tn === 0) fail("Study " + (i + 1) + ": all four cells are 0.");
      if (s.tp + s.fn > 0) nd++; if (s.fp + s.tn > 0) nh++; if (s.tp + s.fn > 0 && s.fp + s.tn > 0) nBoth++;
    });
    if (nd < 2 || nh < 2) fail("At least two studies with diseased participants and two with non-diseased participants are needed.");
    // the between-study correlation is informed only by studies that report both groups; with none, the likelihood is flat in it
    if (nBoth < 1) fail("At least one study must report both diseased and non-diseased participants: the correlation between sensitivity and specificity is not identified when every study reports only one group.");
    // complete separation: a modelled outcome with no successes or no failures in every study has no finite estimate (glmer refuses: "Response is constant")
    var sTP = 0, sFN = 0, sTN = 0, sFP = 0;
    studies.forEach(function (s) { sTP += s.tp; sFN += s.fn; sTN += s.tn; sFP += s.fp; });
    var sepSens = sTP === 0 || sFN === 0, sepSpec = sTN === 0 || sFP === 0;
    if (sepSens || sepSpec) {
      fail("Complete separation: " + (sepSens ? "sensitivity (" + (sTP === 0 ? "no true positives in any study" : "no false negatives in any study") + ")" : "") + (sepSens && sepSpec ? " and " : "") + (sepSpec ? "specificity (" + (sTN === 0 ? "no true negatives in any study" : "no false positives in any study") + ")" : "") + ". The summary has no finite maximum-likelihood estimate, so no model is fitted (R glmer also refuses).");
    }
  }

  function totalLogLik(studies, par, nq) {
    var Z = [[par[2], 0], [par[3], par[4]]], s = 0;
    for (var i = 0; i < studies.length; i++) { var d = studies[i]; s += clusterLogLik("binomial", [d.tp, d.tn], [d.tp + d.fn, d.fp + d.tn], [par[0], par[1]], Z, 2, nq); }
    return s;
  }
  /* Marginal log-likelihood at given parameters {muA, muB, l11, l21, l22} (used by the tests). */
  function logLikAt(studies, p, nAGQ) { check(studies); return totalLogLik(studies, [p.muA, p.muB, p.l11, p.l21, p.l22], nAGQ || 1); }

  function interval(est, se, z) { return { estimate: est, se: se, lower: est - z * se, upper: est + z * se }; }

  /* fit(studies, { nAGQ: 1, level: 0.95 }); studies: [{ tp, fn, fp, tn }] */
  function fit(studies, opts) {
    opts = opts || {};
    check(studies);
    var nq = opts.nAGQ || 1, level = opts.level == null ? 0.95 : opts.level, k = studies.length, i;
    if (!(nq >= 1 && nq <= 31 && Math.floor(nq) === nq)) fail("The number of quadrature points must be a whole number from 1 to 31.");
    // start: empirical logits (0.5 added) and their spread
    var la = [], lb = [], ma = 0, mb = 0, va = 0, vb = 0;
    studies.forEach(function (d) { if (d.tp + d.fn > 0) la.push(Math.log((d.tp + 0.5) / (d.fn + 0.5))); if (d.fp + d.tn > 0) lb.push(Math.log((d.tn + 0.5) / (d.fp + 0.5))); });
    la.forEach(function (v) { ma += v / la.length; }); lb.forEach(function (v) { mb += v / lb.length; });
    la.forEach(function (v) { va += (v - ma) * (v - ma) / Math.max(la.length - 1, 1); }); lb.forEach(function (v) { vb += (v - mb) * (v - mb) / Math.max(lb.length - 1, 1); });
    var Z = [[0, 0], [0, 0]];
    var term = function (c, par) {
      var d = studies[c]; Z[0][0] = par[2]; Z[1][0] = par[3]; Z[1][1] = par[4];
      return clusterLogLik("binomial", [d.tp, d.tn], [d.tp + d.fn, d.fp + d.tn], [par[0], par[1]], Z, 2, nq);
    };
    var starts = [[ma, mb, Math.max(0.3, Math.sqrt(va) * 0.8), 0, Math.max(0.3, Math.sqrt(vb) * 0.8)]], best = null;
    starts.push([ma, mb, starts[0][2], -0.5 * starts[0][4], 0.8 * starts[0][4]], [ma, mb, starts[0][2], 0.5 * starts[0][4], 0.8 * starts[0][4]]);
    for (i = 0; i < starts.length; i++) {
      var r = maximise(k, term, starts[i], null);
      if (!best || (r.converged && !best.converged) || (r.converged === best.converged && r.logLik > best.logLik + 1e-9)) best = r;
      if (i === 0 && r.converged && opts.multiStart === false) break;
    }
    // A zero on the diagonal of L (a variance of 0, or a correlation of +-1) is a stationary point of
    // the likelihood by symmetry (Sigma depends on l11 and l22 through even functions when the other
    // entries are 0), whether or not it is a maximum, so Newton's method can stop on a saddle there with
    // a gradient below 1e-9. When the fit ends on such a point the search is pushed off it: the
    // likelihood is evaluated on a small grid of interior covariance matrices, the search is restarted
    // from the best of them, and a restart is kept only when its log-likelihood is higher.
    if (opts.multiStart !== false) {
      var totalAt = function (par) { var t = 0; for (var c = 0; c < k; c++) t += term(c, par); return t; };
      for (var round = 0; round < 2; round++) {
        var bs = best.shared, sdA0 = Math.abs(bs[2]), sdB0 = Math.sqrt(bs[3] * bs[3] + bs[4] * bs[4]);
        if (!(sdA0 < 1e-4 || Math.abs(bs[4]) < 1e-4)) break;
        var cands = [];
        [Math.max(sdA0, 0.3), Math.max(sdA0, 1), Math.max(2 * sdA0, 2)].forEach(function (sa) {
          [Math.max(sdB0, 0.3), Math.max(sdB0, 1), Math.max(2 * sdB0, 2)].forEach(function (sb) {
            [-0.9, 0, 0.9].forEach(function (rh) {
              var par = [bs[0], bs[1], sa, rh * sb, Math.sqrt(1 - rh * rh) * sb], v = totalAt(par);
              if (isFinite(v)) cands.push({ par: par, v: v });
            });
          });
        });
        cands.sort(function (a, b) { return b.v - a.v; });
        var lead = null;                                // a short search from the three best grid points ...
        cands.slice(0, 3).forEach(function (cd) {
          var r2 = maximise(k, term, cd.par, null, 40);
          if (isFinite(r2.logLik) && r2.logLik > best.logLik + 1e-7 && (!lead || r2.logLik > lead.logLik)) lead = r2;
        });
        if (!lead) break;
        var r3 = maximise(k, term, lead.shared, null);  // ... and a full one from the best of those, if any is higher
        best = isFinite(r3.logLik) && r3.logLik >= lead.logLik ? r3 : lead;
      }
    }
    var p = best.shared, sg = p[2] < 0 ? -1 : 1, l11 = Math.abs(p[2]), l21 = sg * p[3], l22 = Math.abs(p[4]);
    var varA = l11 * l11, varB = l21 * l21 + l22 * l22, covAB = l11 * l21;
    // The correlation is not defined when a variance is 0 (below 1e-10, which the page prints as 0: what is left in
    // L then is rounding, not an estimate), and not identified when no study reports both groups (l21 stays at its
    // starting value 0 because the likelihood does not depend on it).
    var paired = studies.some(function (d) { return d.tp + d.fn > 0 && d.fp + d.tn > 0; });
    var corrUndefined = !(varA >= 1e-10 && varB >= 1e-10) ? "zero variance" : !paired ? "no study with both groups" : null;
    var rho = corrUndefined ? null : covAB / Math.sqrt(varA * varB);
    var cov = best.cov, z = qnorm(1 - (1 - level) / 2);
    var out = { k: k, nAGQ: nq, level: level, converged: best.converged, convergedBy: best.convergedBy, scaledStep: best.scaledStep, iterations: best.iterations, gradient: best.gradient.slice(), logLik: best.logLik };
    out.par = { muA: p[0], muB: p[1], l11: l11, l21: l21, l22: l22 };
    var nobs = 0; studies.forEach(function (d) { if (d.tp + d.fn > 0) nobs++; if (d.fp + d.tn > 0) nobs++; });
    out.nobs = nobs; out.AIC = -2 * best.logLik + 10; out.BIC = -2 * best.logLik + 5 * Math.log(nobs);
    var ok = cov && cov[0][0] > 0 && cov[1][1] > 0;
    var seA = ok ? Math.sqrt(cov[0][0]) : null, seB = ok ? Math.sqrt(cov[1][1]) : null, cAB = ok ? cov[0][1] : null;
    out.covarianceUsable = !!ok;
    out.logitSens = ok ? interval(p[0], seA, z) : { estimate: p[0], se: null, lower: null, upper: null };
    out.logitSpec = ok ? interval(p[1], seB, z) : { estimate: p[1], se: null, lower: null, upper: null };
    out.covFixed = cAB; out.covariance = cov;
    var sens = expit(p[0]), spec = expit(p[1]);
    out.sens = { estimate: sens, lower: ok ? expit(out.logitSens.lower) : null, upper: ok ? expit(out.logitSens.upper) : null };
    out.spec = { estimate: spec, lower: ok ? expit(out.logitSpec.lower) : null, upper: ok ? expit(out.logitSpec.upper) : null };
    out.between = { varSens: varA, varSpec: varB, sdSens: Math.sqrt(varA), sdSpec: Math.sqrt(varB), cov: covAB, corr: rho, corrUndefined: corrUndefined,
      onBoundary: varA < 1e-10 || varB < 1e-10 || (rho != null && Math.abs(rho) > 1 - 1e-8) };
    // Derived summaries on the log scale (delta method)
    var derived = function (est, gA, gB) {
      if (!ok) return { estimate: Math.exp(est), lower: null, upper: null, logEstimate: est, logSe: null };
      var se = Math.sqrt(Math.max(gA * gA * cov[0][0] + gB * gB * cov[1][1] + 2 * gA * gB * cov[0][1], 0));
      return { estimate: Math.exp(est), lower: Math.exp(est - z * se), upper: Math.exp(est + z * se), logEstimate: est, logSe: se };
    };
    out.dor = derived(p[0] + p[1], 1, 1);
    out.lrPos = derived(Math.log(sens) - Math.log(1 - spec), 1 - sens, spec);
    out.lrNeg = derived(Math.log(1 - sens) - Math.log(spec), -sens, -(1 - spec));
    // Regions in ROC space: ellipses on the logit scale, chi-square with 2 df
    var c2 = Math.sqrt(qchisq(level, 2));
    var ellipse = function (m00, m01, m11) {
      if (!(m00 > 0) || !(m11 > 0)) return null;
      var a = Math.sqrt(m00), b = m01 / a, c = Math.sqrt(Math.max(m11 - b * b, 0)), pts = [];
      for (var t = 0; t <= 120; t++) { var ang = 2 * Math.PI * t / 120, x = Math.cos(ang), y = Math.sin(ang); pts.push({ fpr: 1 - expit(p[1] + c2 * (b * x + c * y)), sens: expit(p[0] + c2 * a * x) }); }
      return pts;
    };
    out.confidenceRegion = ok ? ellipse(cov[0][0], cov[0][1], cov[1][1]) : null;
    out.predictionRegion = ok ? ellipse(cov[0][0] + varA, cov[0][1] + covAB, cov[1][1] + varB) : null;
    // Summary ROC curve (Rutter and Gatsonis form from the bivariate parameters; Harbord 2007):
    // logit(sens) = muA + (sdSens / sdSpec) * (logit(fpr) + muB), drawn over the observed range of specificity
    out.sroc = null;
    if (varA > 1e-10 && varB > 1e-10) {
      var lo = 1, hi = 0; studies.forEach(function (d) { if (d.fp + d.tn > 0) { var f = (d.fp + 0.5) / (d.fp + d.tn + 1); lo = Math.min(lo, f); hi = Math.max(hi, f); } });
      var ratio = Math.sqrt(varA / varB), pts = [], l0 = logit(lo), l1 = logit(hi);
      for (i = 0; i <= 100; i++) { var lf = l0 + (l1 - l0) * i / 100; pts.push({ fpr: expit(lf), sens: expit(p[0] + ratio * (lf + p[1])) }); }
      out.sroc = { slope: ratio, lambda: Math.sqrt(Math.sqrt(varB / varA)) * p[0] + Math.sqrt(Math.sqrt(varA / varB)) * p[1], beta: Math.log(Math.sqrt(varB / varA)), points: pts, fprRange: [lo, hi] };
    }
    // Observed study values with Wilson intervals
    var wilson = function (x, n) { if (!n) return null; var ph = x / n, d = 1 + z * z / n, c = (ph + z * z / (2 * n)) / d, h = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / d; return { estimate: ph, lower: Math.max(0, c - h), upper: Math.min(1, c + h) }; };
    out.studies = studies.map(function (d) { return { sens: wilson(d.tp, d.tp + d.fn), spec: wilson(d.tn, d.fp + d.tn) }; });
    return out;
  }

  var api = { fit: fit, logLikAt: logLikAt, _dist: { qnorm: qnorm, qchisq: qchisq } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmDtaGlmm = api;
})(typeof window !== "undefined" ? window : globalThis);
