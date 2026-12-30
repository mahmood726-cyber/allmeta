// SPDX-License-Identifier: GPL-3.0-or-later
// Ported in part or in full from: estmeansd 1.0.1 (GPL (>= 3)); R itself (GPL-2-or-later).
// Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
// median-to-mean/fivenum-estmeansd.js -- the estmeansd 1.0.1 methods that metafor::conv.fivenum calls for
// method = "qe", "bc" and "mln", for one study at a time (B8). Follows the estmeansd 1.0.1 / metaBLUE 1.0.0 source
// (deparsed on pc2): same starts, bounds, optimisers and selection rules, so the page stops where estmeansd stops.
//
//   qe  : qe.fit / set.qe.fit.control. Probabilities 1/n, .25, .5, .75, 1 - 1/n. Starts from metaBLUE's Luo mean and
//         Wan SD; one optim(method = "L-BFGS-B") per family (R's own L-BFGS-B and finite-difference gradient, ported
//         in ../shared/copas-core.js) within estmeansd's bounds: normal mu in [q1, q3] (S2: and S1 [min, max]; S3
//         [q1, q3]), sigma in [0.001, 50]; log-normal mu in log of the same, sigma in [0.001, 10]; gamma and Weibull
//         parameters in [0.001, 100]; beta in [0.001, 40]. Weibull start: the shape whose CV equals SD/mean (the
//         root estmeansd's nlminb finds), or estmeansd's start.val = (mean/SD)^1.086 where its nlminb
//         warns or stops elsewhere (fivenum-weibull-start.js). A family whose optim() errors (e.g. "L-BFGS-B needs finite
//         values of 'fn'") has no fit, as in estmeansd. Any negative quantile: normal only. Smallest objective wins.
//   bc  : bc.mean.sd with avoid.mc = TRUE (the deterministic branch). lambda = optimize() of the quantile-symmetry
//         criterion on (-2, 3), rounded as round_lambda; Luo/Wan on the transformed scale; truncated-normal moments
//         of the back-transform by integration (log-normal moments when lambda <= 0.01). estmeansd's DEFAULT
//         (avoid.mc = FALSE, which metafor::conv.fivenum uses) is a different approximation: the sample mean and SD
//         of n + 1000 simulated draws (truncated only when lambda >= 1e-8). It is not this number plus noise; for
//         heavy-tailed fits the two differ a lot (pc2, min 0.0122 / median 1.22 / max 1190, n = 100: avoid.mc
//         19.476 / 272.909, default 16.629 / 95.895), so the page labels its BC value as the avoid.mc = TRUE one.
//   mln : mln.mean.sd. lambda = optimize(logL.lambda, c(0, 10), tol = 0.001, maximum = TRUE) with the Luo/Wan
//         plug-in on the transformed scale and no Jacobian (as estmeansd), then round_lambda; ranks
//         floor(.25n + 1), floor(.5n + 1), floor(.75n + 1); (mu, sigma) = R's optim(Nelder-Mead) from the Luo/Wan
//         start (R's nmmin, ported), i.e. where estmeansd's own optimiser stops (pc2: location/scale to ~1e-12).
//         Mean and SD: estmeansd draws 10,000 normals (truncated to (-1/lambda, 2 mu + 1/lambda) when lambda != 0)
//         and back-transforms; the page integrates that truncated normal exactly, i.e. it returns the expectation of
//         R's Monte Carlo, so R's own answer carries Monte Carlo error around it. A degenerate fit (lambda within
//         1e-3 of the search bound 10, or scale < 1e-4 x |location|) is flagged: R's answer is then unreliable.
// Tied quantiles: estmeansd warns and estimates; so does the page (warnings[]). Where R then fails (MLN: Nelder-Mead
// cannot start when a tie makes the likelihood -Inf), the page fails with R's message.
(function (root) {
  "use strict";
  var DBL_EPSILON = 2.220446049250313e-16, DBL_MAX = 1.7976931348623157e308;
  var core = null;
  function C() {   // pnorm / qnorm from fivenum-engine.js (loaded on first use; avoids duplicating them)
    if (!core) core = (typeof module === "object" && module.exports) ? require("./fivenum-engine.js") : root.M2MFivenum;
    return core;
  }
  var cc = null;
  function CC() {   // R's optim(L-BFGS-B) port and R's long-double sum(), from ../shared/copas-core.js
    if (!cc) cc = (typeof module === "object" && module.exports) ? require("../shared/copas-core.js") : root.AlmCopasCore;
    if (!cc) throw new Error("../shared/copas-core.js is not loaded");
    return cc;
  }
  var LN_SQRT_2PI = 0.918938533204672741780329736406;

  // ---- special functions
  var LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {   // Lanczos (g = 7), x > 0; reflection below 0.5
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LZ[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LZ[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function dnormLog(z) { return -LN_SQRT_2PI - z * z / 2; }

  // Regularised incomplete gamma P(a, x) and Q(a, x) (series / Lentz continued fraction).
  function gammaPQ(a, x) {
    if (x <= 0) return [0, 1];
    var lpre = a * Math.log(x) - x - lgamma(a), i;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (i = 0; i < 100000; i++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-17) break; }
      var P = Math.exp(lpre) * sum;
      return [P, 1 - P];
    }
    var tiny = 1e-300, b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
      c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-17) break;
    }
    var Q = Math.exp(lpre) * h;
    return [1 - Q, Q];
  }
  // Regularised incomplete beta I_x(a, b) and its complement.
  function betacf(a, b, x) {
    var tiny = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, h;
    if (Math.abs(d) < tiny) d = tiny;
    d = 1 / d; h = d;
    for (m = 1; m < 100000; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-17) break;
    }
    return h;
  }
  function betaPQ(a, b, x) {
    if (x <= 0) return [0, 1];
    if (x >= 1) return [1, 0];
    var lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
    if (x < (a + 1) / (a + b + 2)) { var P = Math.exp(lbt) * betacf(a, b, x) / a; return [P, 1 - P]; }
    var Q = Math.exp(lbt) * betacf(b, a, 1 - x) / b;
    return [1 - Q, Q];
  }
  // Invert a CDF on an unbounded coordinate u: cdf(u) returns [P, Q, dP/du]. Safeguarded Newton from u0 inside the
  // bracket [lo, hi]; upper quantiles are solved on Q (no cancellation).
  function invert(cdf, p, lo, hi, u0) {
    var upper = p > 0.5, target = upper ? 1 - p : p;
    var h = function (u) { var r = cdf(u); return [upper ? target - r[1] : r[0] - target, r[2]]; };   // increasing in u
    var u = Math.min(Math.max(u0, lo), hi), i;
    for (i = 0; i < 200; i++) {
      var r = h(u), f = r[0];
      if (f === 0) return u;
      if (f < 0) lo = u; else hi = u;
      var step = f / r[1], un = u - step;
      if (!(un > lo && un < hi) || !isFinite(un)) un = (lo === -Infinity || hi === Infinity) ? u + (f < 0 ? 1 : -1) * Math.max(1, Math.abs(u)) : (lo + hi) / 2;
      if (Math.abs(un - u) <= 1e-15 * Math.max(1, Math.abs(u))) return un;
      if (hi - lo <= 1e-15 * Math.max(1, Math.abs(lo) + Math.abs(hi))) return (lo + hi) / 2;
      u = un;
    }
    return u;
  }
  function qgammaStd(p, a) {   // shape a, rate 1
    if (p <= 0) return 0;
    if (p >= 1) return Infinity;
    var lga = lgamma(a);
    // Wilson-Hilferty start (or the small-x series for small shapes)
    var z = C().qnorm(p), wh = a * Math.pow(1 - 1 / (9 * a) + z / (3 * Math.sqrt(a)), 3);
    var u0 = (a < 1 || !(wh > 0)) ? (Math.log(p) + lgamma(a + 1)) / a : Math.log(wh);
    if (a < 1 && p > 0.5) u0 = Math.log(-Math.log1p(-p) + 1e-300);
    var u = invert(function (u) {
      var x = Math.exp(u), r = gammaPQ(a, x);
      return [r[0], r[1], Math.exp(a * u - x - lga)];
    }, p, -745, 710, u0);
    return Math.exp(u);
  }
  function qbeta(p, a, b) {
    var u = qbetaLogit(p, a, b);
    return u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u));
  }
  function qbetaLogit(p, a, b) {   // logit of the beta quantile
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var lB = lgamma(a) + lgamma(b) - lgamma(a + b);
    var logit = function (u) { return u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u)); };
    return invert(function (u) {
      var x = logit(u), lx = -Math.log1p(Math.exp(-u)), l1x = -Math.log1p(Math.exp(u));   // log x, log(1 - x)
      var r = u > 0 ? (function () { var q = betaPQ(b, a, logit(-u)); return [q[1], q[0]]; })() : betaPQ(a, b, x);
      return [r[0], r[1], Math.exp(a * lx + b * l1x - lB)];
    }, p, -745, 745, Math.log(a / b));
  }

  // ---- optimisers
  // R's optimize(): Brent_fmin (src/library/stats/src/optimize.c), non-finite values replaced as R's fcn1 does.
  function optimize(f, ax, bx, tol) {
    if (tol === undefined) tol = Math.pow(DBL_EPSILON, 0.25);
    var g = function (x) { var s = f(x); if (!isFinite(s)) return s === -Infinity ? -DBL_MAX : DBL_MAX; return s; };
    var c = (3 - Math.sqrt(5)) * 0.5, a = ax, b = bx, v = a + c * (b - a), w = v, x = v, d = 0, e = 0;
    var fx = g(x), fv = fx, fw = fx, eps = Math.sqrt(DBL_EPSILON), tol3 = tol / 3, p, q, r, u, fu, xm, tol1, t2;
    for (;;) {
      xm = (a + b) * 0.5; tol1 = eps * Math.abs(x) + tol3; t2 = tol1 * 2;
      if (Math.abs(x - xm) <= t2 - (b - a) * 0.5) break;
      p = 0; q = 0; r = 0;
      if (Math.abs(e) > tol1) {
        r = (x - w) * (fx - fv); q = (x - v) * (fx - fw); p = (x - v) * q - (x - w) * r; q = (q - r) * 2;
        if (q > 0) p = -p; else q = -q;
        r = e; e = d;
      }
      if (Math.abs(p) >= Math.abs(q * 0.5 * r) || p <= q * (a - x) || p >= q * (b - x)) {
        e = x < xm ? b - x : a - x; d = c * e;
      } else {
        d = p / q; u = x + d;
        if (u - a < t2 || b - u < t2) { d = tol1; if (x >= xm) d = -d; }
      }
      if (Math.abs(d) >= tol1) u = x + d; else if (d > 0) u = x + tol1; else u = x - tol1;
      fu = g(u);
      if (fu <= fx) {
        if (u < x) b = x; else a = x;
        v = w; w = x; x = u; fv = fw; fw = fx; fx = fu;
      } else {
        if (u < x) a = u; else b = u;
        if (fu <= fw || w === x) { v = w; fv = fw; w = u; fw = fu; }
        else if (fu <= fv || v === x || v === w) { v = u; fv = fu; }
      }
    }
    return { minimum: x, objective: fx };
  }

  // R's optim(method = "Nelder-Mead") with its defaults (alpha 1, beta .5, gamma 2, reltol 1.49e-8, maxit 500):
  // a port of nmmin (src/appl/optim.c), as in ../shared/dose-response.js. estmeansd's MLN location/scale is this
  // optimiser's stopping point, which for a near-degenerate fit can be far from the true maximum and still decide
  // the mean, so the page follows R's path rather than polishing the optimum.
  function nmmin(fn, x0, maxit, reltol) {
    if (maxit === undefined) maxit = 500;
    if (reltol === undefined) reltol = Math.sqrt(DBL_EPSILON);
    var n = x0.length, n1 = n + 1, C = n + 2, big = 1.0e+35, alpha = 1, bet = 0.5, gamm = 2, i, j;
    var P = []; for (i = 0; i < n1; i++) P.push(new Array(n + 2).fill(0));
    var Bvec = x0.slice(), f = fn(Bvec), funcount = 1, fail = 0, L, H, VH, VL, VR, size, oldsize, step, trystep, calcvert, temp;
    if (!isFinite(f)) throw new Error("function cannot be evaluated at initial parameters");
    var convtol = reltol * (Math.abs(f) + reltol);
    P[n1 - 1][0] = f; for (i = 0; i < n; i++) P[i][0] = Bvec[i];
    L = 1; size = 0; step = 0;
    for (i = 0; i < n; i++) if (0.1 * Math.abs(Bvec[i]) > step) step = 0.1 * Math.abs(Bvec[i]);
    if (step === 0) step = 0.1;
    for (j = 2; j <= n1; j++) {
      for (i = 0; i < n; i++) P[i][j - 1] = Bvec[i];
      trystep = step; while (P[j - 2][j - 1] === Bvec[j - 2]) { P[j - 2][j - 1] = Bvec[j - 2] + trystep; trystep *= 10; }
      size += trystep;
    }
    oldsize = size; calcvert = true;
    do {
      if (calcvert) {
        for (j = 0; j < n1; j++) if (j + 1 !== L) { for (i = 0; i < n; i++) Bvec[i] = P[i][j]; f = fn(Bvec); if (!isFinite(f)) f = big; funcount++; P[n1 - 1][j] = f; }
        calcvert = false;
      }
      VL = P[n1 - 1][L - 1]; VH = VL; H = L;
      for (j = 1; j <= n1; j++) if (j !== L) { f = P[n1 - 1][j - 1]; if (f < VL) { L = j; VL = f; } if (f > VH) { H = j; VH = f; } }
      if (VH <= VL + convtol) break;
      for (i = 0; i < n; i++) { temp = -P[i][H - 1]; for (j = 0; j < n1; j++) temp += P[i][j]; P[i][C - 1] = temp / n; }
      for (i = 0; i < n; i++) Bvec[i] = (1 + alpha) * P[i][C - 1] - alpha * P[i][H - 1];
      f = fn(Bvec); if (!isFinite(f)) f = big; funcount++; VR = f;
      if (VR < VL) {
        P[n1 - 1][C - 1] = f;
        for (i = 0; i < n; i++) { f = gamm * Bvec[i] + (1 - gamm) * P[i][C - 1]; P[i][C - 1] = Bvec[i]; Bvec[i] = f; }
        f = fn(Bvec); if (!isFinite(f)) f = big; funcount++;
        if (f < VR) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = f; }
        else { for (i = 0; i < n; i++) P[i][H - 1] = P[i][C - 1]; P[n1 - 1][H - 1] = VR; }
      } else {
        if (VR < VH) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = VR; }
        for (i = 0; i < n; i++) Bvec[i] = (1 - bet) * P[i][H - 1] + bet * P[i][C - 1];
        f = fn(Bvec); if (!isFinite(f)) f = big; funcount++;
        if (f < P[n1 - 1][H - 1]) { for (i = 0; i < n; i++) P[i][H - 1] = Bvec[i]; P[n1 - 1][H - 1] = f; }
        else if (VR >= VH) {
          calcvert = true; size = 0;
          for (j = 0; j < n1; j++) if (j + 1 !== L) for (i = 0; i < n; i++) { P[i][j] = bet * (P[i][j] - P[i][L - 1]) + P[i][L - 1]; size += Math.abs(P[i][j] - P[i][L - 1]); }
          if (size < oldsize) oldsize = size; else { fail = 10; break; }
        }
      }
    } while (funcount <= maxit);
    var x = []; for (i = 0; i < n; i++) x.push(P[i][L - 1]);
    if (funcount > maxit) fail = 1;
    return { par: x, value: P[n1 - 1][L - 1], convergence: fail, counts: funcount };
  }

  // ---- input handling (estmeansd's scenarios and checks)
  function scenarioOf(s) {
    var has = function (k) { return typeof s[k] === "number" && s[k] === s[k]; };
    if (has("min") && has("max") && has("q1") && has("q3")) return "S3";
    if (has("min") && has("max") && !has("q1") && !has("q3")) return "S1";
    if (!has("min") && !has("max") && has("q1") && has("q3")) return "S2";
    return null;
  }
  function prepare(s) {
    var sc = scenarioOf(s);
    if (!sc) throw new Error("needs min/median/max, q1/median/q3 or all five values");
    var n = s.n;
    if (!(n >= 3 && n <= 1e6)) throw new Error("n must be between 3 and 1,000,000");
    var x = sc === "S1" ? [s.min, s.median, s.max] : sc === "S2" ? [s.q1, s.median, s.q3] : [s.min, s.q1, s.median, s.q3, s.max];
    if (x.some(function (v) { return !(typeof v === "number" && isFinite(v)); })) throw new Error("the median is missing or a value is not finite");
    var warnings = [];
    for (var i = 1; i < x.length; i++) {
      if (x[i] < x[i - 1]) throw new Error("quantiles not in increasing order");
      if (x[i] === x[i - 1] && !warnings.length) warnings.push("tied quantiles: estmeansd warns and estimates anyway; so does the page");
    }
    return { sc: sc, n: n, x: x, warnings: warnings };
  }

  // ---- correctly rounded x^(p/q) for x > 0 (C's pow(), which R calls, is correctly rounded on the platforms R ships;
  // V8's Math.pow is not: e.g. 772^0.75 is 1 ulp off, enough to send an ill-conditioned L-BFGS-B fit elsewhere).
  // Exact by BigInt: pick the double y with mid(prev(y), y)^q < x^p <= mid(y, next(y))^q.
  var F64 = new Float64Array(1), I64 = new BigInt64Array(F64.buffer);
  function nextUp(d, dir) { F64[0] = d; I64[0] += BigInt(dir); return F64[0]; }   // d > 0 finite
  function frac(d) {   // d = m * 2^e exactly
    F64[0] = d; var bits = I64[0], ex = Number((bits >> 52n) & 0x7ffn), m = bits & 0xfffffffffffffn;
    if (ex === 0) return { m: m, e: -1074 };
    return { m: m | 0x10000000000000n, e: ex - 1075 };
  }
  function fmid(a, b) { var A = frac(a), B = frac(b), e = Math.min(A.e, B.e);
    return { m: (A.m << BigInt(A.e - e)) + (B.m << BigInt(B.e - e)), e: e - 1 }; }
  function fpow(f, k) { return { m: f.m ** BigInt(k), e: f.e * k }; }
  function fcmp(a, b) { var e = Math.min(a.e, b.e), A = a.m << BigInt(a.e - e), B = b.m << BigInt(b.e - e); return A < B ? -1 : A > B ? 1 : 0; }
  function powRat(x, p, q) {
    var y = Math.pow(x, p / q);
    if (!(x > 0 && isFinite(x) && y > 0 && isFinite(y))) return y;
    var X = fpow(frac(x), p);
    for (var it = 0; it < 4; it++) {
      if (fcmp(fpow(fmid(nextUp(y, -1), y), q), X) >= 0) { y = nextUp(y, -1); continue; }
      if (fcmp(fpow(fmid(y, nextUp(y, 1)), q), X) < 0) { y = nextUp(y, 1); continue; }
      break;
    }
    return y;
  }

  // ---- metaBLUE 1.0.0 Luo mean and Wan SD (estmeansd's starts and its Box-Cox location/scale)
  function luoMean(X, n, sc) {
    if (sc === "S1") { var w = 4 / (4 + powRat(n, 3, 4)); return w * (X[0] + X[2]) / 2 + (1 - w) * X[1]; }
    if (sc === "S2") return (0.7 + 0.39 / n) * (X[0] + X[2]) / 2 + (0.3 - 0.39 / n) * X[1];
    var a = 2.2 / (2.2 + powRat(n, 3, 4)), b = 0.72 / Math.pow(n, 0.55);   // R: n^0.55 with the double 0.55
    return a * (X[0] + X[4]) / 2 + (0.7 - b) * (X[1] + X[3]) / 2 + (0.3 + b - a) * X[2];
  }
  function wanSD(X, n, sc) {
    var qn = C().qnorm, tao = 2 * qn((n - 0.375) / (n + 0.25)), eta = 2 * qn((0.75 * n - 0.125) / (n + 0.25));
    if (sc === "S1") return (X[2] - X[0]) / tao;
    if (sc === "S2") return (X[2] - X[0]) / eta;
    return 0.5 * (X[4] - X[0]) / tao + 0.5 * (X[3] - X[1]) / eta;
  }

  // ---- QE (estmeansd qe.fit with set.qe.fit.control's defaults)
  function weibullCV(k) { return Math.sqrt(Math.exp(lgamma((k + 2) / k) - 2 * lgamma((k + 1) / k)) - 1); }
  // The root of CV(k) = SD/mean (CV decreases in k): where estmeansd's nlminb converges when it does (class R).
  function weibullRoot(mh, sh) {
    var start = Math.pow(mh / sh, 1.086), target = sh / mh;
    if (weibullCV(0.001) <= target) return 0.001;
    var lo = Math.log(0.001), hi = Math.log(Math.max(start, 1)) + 1, f = function (u) { return weibullCV(Math.exp(u)) - target; };
    for (var j = 0; j < 200 && f(hi) > 0; j++) hi += 2;
    if (f(hi) > 0) return start;
    for (var i = 0; i < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(hi)); i++) { var mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
    return Math.exp((lo + hi) / 2);
  }
  var ws = null;
  function WS() {   // the table of what estmeansd's nlminb does, from fivenum-weibull-start.js
    if (!ws) ws = (typeof module === "object" && module.exports) ? require("./fivenum-weibull-start.js") : root.M2MWeibullStart;
    if (!ws) throw new Error("fivenum-weibull-start.js is not loaded");
    return ws;
  }
  // estmeansd: weibull.shape.start <- nlminb(start.val, obj.fun, lower = 0.001)$par, or start.val = (mean/SD)^1.086
  // when nlminb errors OR warns (it warns "NA/NaN function evaluation" whenever its search steps below k ~ 0.0117,
  // where gamma() overflows). Returns the candidate starts, most likely first; more than one only where R's outcome
  // alternates within 0.002 in log10(SD/mean) (an unstable band of the table).
  function weibullShapeStarts(mh, sh) {
    var start = Math.pow(mh / sh, 1.086), r = sh / mh;
    if (!(r > 0 && isFinite(r)) || !isFinite(start)) return { list: [start], classes: ["W"], unstable: false };
    var c = WS().classes(r), seen = [], list = [];
    c.list.forEach(function (k) {
      var v = k === "R" ? weibullRoot(mh, sh) : k === "P" ? start + 1 : start;   // W and S: start.val
      if (list.indexOf(v) < 0) { list.push(v); seen.push(k); }
    });
    return { list: list, classes: seen, unstable: c.unstable && list.length > 1 };
  }
  function weibullShapeStart(mh, sh) { return weibullShapeStarts(mh, sh).list[0]; }
  function rGamma(x) { return Math.exp(lgamma(x)); }
  var QF = {
    normal: function (p, a, b) { return a + b * C().qnorm(p); },
    "log-normal": function (p, a, b) { return Math.exp(a + b * C().qnorm(p)); },
    gamma: function (p, a, b) { return (a > 0 && b > 0) ? qgammaStd(p, a) * (1 / b) : NaN; },
    weibull: function (p, a, b) { return (a > 0 && b > 0) ? b * Math.pow(-Math.log1p(-p), 1 / a) : NaN; },
    // R's qbeta() warns "qbeta(a, *) =: x0 with |pbeta(x0,*) - alpha| = ... is not accurate" when the quantile is
    // closer to 1 than the largest double below 1 (1 - x < 2^-53; e.g. shape2 = 0.001), and estmeansd drops the beta
    // fit on any warning: emulated by throwing. Below the smallest double R returns ~0 without a warning, as here.
    beta: function (p, a, b) {
      if (!(a > 0 && b > 0)) return NaN;
      var u = qbetaLogit(p, a, b);
      if (u > 36.7368005696771) throw new Error(QBETA_WARN);
      return u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u));
    },
    // The same quantile without the emulated warning. R does not always warn there: qbeta(1/6, 0.00642, 0.001) is 1
    // with no warning, qbeta(1/6, 1, 0.001) is 1 - 2^-53 with one; which depends on qbeta's internal Newton path
    // (log-x or probability scale accuracy check), not reproduced here. Used only to tell whether it matters.
    betaNoWarn: function (p, a, b) {
      if (!(a > 0 && b > 0)) return NaN;
      var u = qbetaLogit(p, a, b);
      return u >= 0 ? 1 / (1 + Math.exp(-u)) : Math.exp(u) / (1 + Math.exp(u));
    }
  };
  var QBETA_WARN = "qbeta(a, *) =: x0 is not accurate (R warns, estmeansd drops beta)";
  function qeControl(x, n, sc, ks) {
    var lohi = sc === "S3" ? [x[1], x[3]] : [x[0], x[2]];
    var mh = luoMean(x, n, sc), sh = wanSD(x, n, sc), cv2 = (sh / mh) * (sh / mh);
    var b1 = mh * (((mh * (1 - mh)) / (sh * sh)) - 1);
    var lmu = Math.min.apply(null, x) > 0 ? [Math.log(lohi[0]), Math.log(lohi[1])] : null;
    return {
      normal: { start: [mh, sh], lower: [lohi[0], 0.001], upper: [lohi[1], 50] },
      // no log-normal mu bounds when a quantile is 0: optim() recycles c(NULL, 0.001) / c(NULL, 10) (reading, see README)
      "log-normal": { start: [Math.log(mh / Math.sqrt(1 + cv2)), Math.sqrt(Math.log(1 + cv2))],
        lower: lmu ? [lmu[0], 0.001] : [0.001, 0.001], upper: lmu ? [lmu[1], 10] : [10, 10] },
      gamma: { start: [mh * mh / (sh * sh), mh / (sh * sh)], lower: [0.001, 0.001], upper: [100, 100] },
      weibull: { start: [ks, mh / rGamma((ks + 1) / ks)], lower: [0.001, 0.001], upper: [100, 100] },
      beta: { start: [b1, b1 * (1 - mh) / mh], lower: [1e-3, 1e-3], upper: [40, 40] }
    };
  }
  // A deterministic pseudo-random number in [-1, 1) from the bits of t (for the last-bit sensitivity check).
  function lastBits(t) {
    var h = 2166136261;
    for (var i = 0; i < t.length; i++) { F64[0] = t[i]; var lo = Number(I64[0] & 0xffffffffn), hi = Number((I64[0] >> 32n) & 0xffffffffn);
      h = Math.imul(h ^ lo, 16777619) >>> 0; h = Math.imul(h ^ hi, 16777619) >>> 0; }
    h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
    return (h >>> 0) / 2147483648 - 1;
  }
  function qeMoments(sel, t) {
    if (sel === "normal") return [t[0], t[1]];
    if (sel === "log-normal") return [Math.exp(t[0] + t[1] * t[1] / 2), Math.sqrt(Math.expm1(t[1] * t[1]) * Math.exp(2 * t[0] + t[1] * t[1]))];
    if (sel === "gamma") return [t[0] / t[1], Math.sqrt(t[0] / (t[1] * t[1]))];
    if (sel === "weibull") { var g1 = rGamma(1 + 1 / t[0]), g2 = rGamma(1 + 2 / t[0]); return [t[1] * g1, Math.sqrt(t[1] * t[1] * (g2 - g1 * g1))]; }
    var ab = t[0] + t[1]; return [t[0] / ab, Math.sqrt(t[0] * t[1] / (ab * ab * (ab + 1)))];
  }
  function qe(s) {
    var P = prepare(s), x = P.x.slice(), n = P.n, sc = P.sc, warnings = P.warnings.slice();
    var p = sc === "S1" ? [1 / n, 0.5, 1 - 1 / n] : sc === "S2" ? [0.25, 0.5, 0.75] : [1 / n, 0.25, 0.5, 0.75, 1 - 1 / n];
    if (x.every(function (v) { return v === 0; })) x = x.map(function () { return 0.01; });   // estmeansd: only when all are 0
    var mh = luoMean(x, n, sc), sh = wanSD(x, n, sc), ksAll = weibullShapeStarts(mh, sh);
    var fams = Math.min.apply(null, x) < 0 ? ["normal"] : ["normal", "log-normal", "gamma", "weibull", "beta"];
    var fitFam = function (fam, c, notes, jitter, qfName) {
      var qf = QF[qfName || fam];
      var obj = function (t) {
        var d = new Array(p.length);
        for (var j = 0; j < p.length; j++) { var e = qf(p[j], t[0], t[1]) - x[j]; d[j] = e * e; }
        var v = CC().rsum(d);
        return jitter ? v * (1 + jitter * lastBits(t)) : v;
      };
      try { return CC().optimLBFGSB(obj, null, c.start, c.lower, c.upper); }
      catch (e) { if (notes) notes.push(fam + ": optim() fails (" + e.message + "), no fit, as in estmeansd"); return null; }
    };
    var select = function (fits) {
      var sel = null;
      fams.forEach(function (k) { if (fits[k] && (sel === null || fits[k].value < fits[sel].value)) sel = k; });
      return sel;
    };
    var ct = qeControl(x, n, sc, ksAll.list[0]), fits = {}, S = {}, notes = [];
    fams.forEach(function (fam) { var o = fitFam(fam, ct[fam], notes); fits[fam] = o; S[fam] = o ? o.value : NaN; });
    var sel = select(fits);
    if (sel === null) throw new Error("no distribution could be fitted");
    var t = fits[sel].par, mo = qeMoments(sel, t), uncertain = false, qbetaUncertain = false;
    // Beta dropped only because a quantile came within 2^-53 of 1 (emulated qbeta() warning): if R does not warn
    // there, estmeansd keeps beta. When the beta fit would then be selected, the row's answer depends on R's qbeta
    // path: flagged, with both answers (Codex #880: n 6, 0.0003573 / 0.004062 / 0.01614 / 0.05265 / 0.8219).
    if (fams.indexOf("beta") >= 0 && !fits.beta && notes.some(function (m) { return m.indexOf(QBETA_WARN) >= 0; })) {
      var bk = fitFam("beta", ct.beta, null, 0, "betaNoWarn");
      if (bk && isFinite(bk.value) && bk.value < fits[sel].value) {
        var mb = qeMoments("beta", bk.par);
        qbetaUncertain = true;
        warnings.push("beta fit dropped because R's qbeta() may warn that a quantile within 2^-53 of 1 is not accurate (estmeansd then drops beta); " +
          "R does not always warn there, and if it does not, estmeansd selects beta " + mb[0].toPrecision(6) + " / " + mb[1].toPrecision(6) +
          " (page: " + sel + " " + mo[0].toPrecision(6) + " / " + mo[1].toPrecision(6) + "), so R may report that instead");
      }
    }
    if (ksAll.unstable && fams.indexOf("weibull") >= 0) {
      // R's nlminb outcome alternates for SD/mean ratios this close: refit the Weibull from each other candidate start
      ksAll.list.slice(1).forEach(function (ks, i) {
        var alt = Object.assign({}, fits); alt.weibull = fitFam("weibull", qeControl(x, n, sc, ks).weibull, null);
        var s2 = select(alt), m2 = s2 === null ? [NaN, NaN] : qeMoments(s2, alt[s2].par);
        if (s2 !== sel || !(Math.abs(m2[0] - mo[0]) <= 1e-6 * Math.abs(mo[0]) && Math.abs(m2[1] - mo[1]) <= 1e-6 * Math.abs(mo[1]))) {
          uncertain = true;
          warnings.push("estmeansd's nlminb search for the Weibull start behaves erratically at this SD/mean ratio (" + (sh / mh).toPrecision(6) +
            "); with the other start it would give (class " + ksAll.classes[i + 1] + ") " + (s2 || "no fit") + " " + m2[0].toPrecision(6) + " / " + m2[1].toPrecision(6) +
            ", so R may report that instead");
        }
      });
    }
    // Last-bit sensitivity: refit every family with the objective perturbed by a few units in the last place, and from
    // starts moved by one unit in the last place (the size of the libm / long-double differences between R builds and
    // this page). If that changes the selected family or
    // the mean/SD by more than 1e-3, R's own answer here depends on its platform's last bits (it can stop at a point
    // that is not the optimum, e.g. L-BFGS-B's relative-reduction test firing on a narrow valley): flagged.
    var pathSensitive = false;
    if (fams.length > 1) {
      [[-8e-16, 0], [8e-16, 0], [0, 1], [0, -1]].forEach(function (tr) {
        if (pathSensitive) return;
        var alt = {};
        fams.forEach(function (fam) {   // tr[0]: objective jitter; tr[1]: starts moved by one unit in the last place
          var c = ct[fam], c2 = tr[1] ? { start: c.start.map(function (v) { return v > 0 && isFinite(v) ? nextUp(v, tr[1]) : v; }), lower: c.lower, upper: c.upper } : c;
          alt[fam] = fitFam(fam, c2, null, tr[0]);
        });
        var s2 = select(alt), m2 = s2 === null ? [NaN, NaN] : qeMoments(s2, alt[s2].par);
        if (s2 !== sel || !(Math.abs(m2[0] - mo[0]) <= 1e-3 * Math.abs(mo[0]) && Math.abs(m2[1] - mo[1]) <= 1e-3 * Math.abs(mo[1]))) {
          pathSensitive = true;
          warnings.push("ill-conditioned fit: perturbing the objective or the starts in their last bits changes the result to " + (s2 || "no fit") + " " +
            m2[0].toPrecision(6) + " / " + m2[1].toPrecision(6) + " (page: " + sel + " " + mo[0].toPrecision(6) + " / " + mo[1].toPrecision(6) +
            "), so R's own answer depends on its platform's floating-point details and may differ from the page's");
        }
      });
    }
    if (sel === "gamma") warnings.push("gamma fit: R's optimiser may stop at a slightly different point, so R's mean and SD can differ by about 0.1%");
    if (fits[sel].convergence !== 0) warnings.push("optim() for the selected " + sel + " fit stopped with code " + fits[sel].convergence + " (R reports the same fit; its last digits depend on the optimiser's path)");
    return { mean: mo[0], sd: mo[1], dist: sel, par: t, S: S, scenario: sc, warnings: warnings, notes: notes,
      weibullStart: { value: ksAll.list[0], cls: ksAll.classes[0], unstable: ksAll.unstable }, weibullStartUncertain: uncertain, pathSensitive: pathSensitive, qbetaUncertain: qbetaUncertain };
  }

  // Every family's quantile fit, not only the winner (Kumaranathunga, De Livera & Prendergast 2026, arXiv 2606.17424,
  // section 4.1): the same starts, bounds and optimiser as qe(), one result per family: {sse, par, mean, sd, ok}.
  // Used by the shape-sensitivity panel (shape-sensitivity.js); qe() itself is unchanged.
  function shapeFits(s, only) {
    var P = prepare(s), x = P.x.slice(), n = P.n, sc = P.sc;
    var p = sc === "S1" ? [1 / n, 0.5, 1 - 1 / n] : sc === "S2" ? [0.25, 0.5, 0.75] : [1 / n, 0.25, 0.5, 0.75, 1 - 1 / n];
    if (x.every(function (v) { return v === 0; })) x = x.map(function () { return 0.01; });
    var mh = luoMean(x, n, sc), sh = wanSD(x, n, sc), ksAll = weibullShapeStarts(mh, sh);
    var fams = Math.min.apply(null, x) < 0 ? ["normal"] : ["normal", "log-normal", "gamma", "weibull", "beta"];
    var ct = qeControl(x, n, sc, ksAll.list[0]), out = {};
    if (only) fams = fams.filter(function (f) { return f === only; });
    fams.forEach(function (fam) {
      var qf = QF[fam];
      var obj = function (t) {
        var d = new Array(p.length);
        for (var j = 0; j < p.length; j++) { var e = qf(p[j], t[0], t[1]) - x[j]; d[j] = e * e; }
        return CC().rsum(d);
      };
      try {
        var o = CC().optimLBFGSB(obj, null, ct[fam].start, ct[fam].lower, ct[fam].upper), m = qeMoments(fam, o.par);
        out[fam] = { ok: isFinite(m[0]) && isFinite(m[1]), sse: o.value, par: o.par, mean: m[0], sd: m[1] };
      } catch (e) { out[fam] = { ok: false, error: e.message }; }
    });
    return { scenario: sc, n: n, fits: out, families: fams };
  }

  // ---- Box-Cox helpers
  function bct(l, x) { return l === 0 ? Math.log(x) : (Math.pow(x, l) - 1) / l; }
  function roundLambda(l) { return Math.abs(l) < 1e-8 ? 0 : Math.max(0, l); }
  // Adaptive Gauss-Kronrod (7-15) on [a, b].
  var GK_X = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926,
    0.741531185599394439863864773280788, 0.586087235467691130294144845693013, 0.405845151377397166906606412076961,
    0.207784955007898467600689403773245, 0];
  var GK_W = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518,
    0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014,
    0.204432940075298892414161999234649, 0.209482141084727828012999174891714];
  var G_W = [0.129484966168869693270611432679082, 0.279705391489276667901467771423780, 0.381830050505118944950369775488975,
    0.417959183673469387755102040816327];
  function gk(f, a, b) {
    var c = (a + b) / 2, h = (b - a) / 2, fc = f(c), rk = fc * GK_W[7], rg = fc * G_W[3];
    for (var j = 0; j < 7; j++) {
      var f1 = f(c - h * GK_X[j]), f2 = f(c + h * GK_X[j]);
      rk += GK_W[j] * (f1 + f2);
      if (j % 2 === 1) rg += G_W[(j - 1) / 2] * (f1 + f2);
    }
    return { v: rk * h, e: Math.abs((rk - rg) * h) };
  }
  function integrate(f, a, b) {
    var segs = [], k, total;
    for (k = 0; k < 16; k++) { var lo = a + (b - a) * k / 16, hi = a + (b - a) * (k + 1) / 16, r = gk(f, lo, hi); segs.push({ a: lo, b: hi, v: r.v, e: r.e }); }
    for (var it = 0; it < 4000; it++) {
      total = 0; var err = 0, worst = 0;
      for (k = 0; k < segs.length; k++) { total += segs[k].v; err += segs[k].e; if (segs[k].e > segs[worst].e) worst = k; }
      if (err <= 1e-14 * Math.abs(total) || err === 0) return total;
      var sg = segs[worst], m = (sg.a + sg.b) / 2, L = gk(f, sg.a, m), R = gk(f, m, sg.b);
      segs.splice(worst, 1, { a: sg.a, b: m, v: L.v, e: L.e }, { a: m, b: sg.b, v: R.v, e: R.e });
    }
    total = 0; for (k = 0; k < segs.length; k++) total += segs[k].v;
    return total;
  }
  // Mean and SD of the back-transform of Y ~ N(mu, s^2) truncated to (-1/lambda, 2 mu + 1/lambda) (the range estmeansd
  // keeps; symmetric about mu), lambda > 0; log-normal moments at lambda = 0 (estmeansd does not truncate there).
  function truncMoments(mu, s, l) {
    if (l === 0) { var m0 = Math.exp(mu + s * s / 2); return [m0, Math.sqrt(Math.expm1(s * s) * Math.exp(2 * mu + s * s))]; }
    var b = Math.min(Math.abs(mu + 1 / l) / s, 40), pn = C().pnorm;
    var inv = function (z) { var y = 1 + l * (mu + s * z); return y > 0 ? Math.exp(Math.log(y) / l) : 0; };
    var phi = function (z) { return Math.exp(dnormLog(z)); };
    var mass = 1 - 2 * pn(-b);
    var m = integrate(function (z) { return inv(z) * phi(z); }, -b, b) / mass;
    var v = integrate(function (z) { var d = inv(z) - m; return d * d * phi(z); }, -b, b) / mass;
    return [m, Math.sqrt(v)];
  }
  // estmeansd bc.mean.sd(avoid.mc = TRUE): integrate when lambda > 0.01, else log-normal moments.
  function bcMoments(mu, s, l) { return truncMoments(mu, s, l > 0.01 ? l : 0); }

  // ---- BC (bc.mean.sd, avoid.mc = TRUE)
  function bc(s) {
    var P = prepare(s), x = P.x, sc = P.sc;
    if (x.some(function (v) { return v < 0; })) throw new Error("Box-Cox needs non-negative values");
    var pairs = sc === "S3" ? [[0, 4], [1, 3]] : [[0, 2]], mi = sc === "S3" ? 2 : 1;
    if (pairs.some(function (pr) { return x[pr[0]] === x[mi] && x[pr[1]] === x[mi]; })) throw new Error("both quartiles (or both extremes) equal the median: the Box-Cox criterion is 0/0 and estmeansd stops");
    // The lower quantile at the median makes the criterion infinite at every lambda; every upper quantile at the median
    // makes it constant. optimize() then ends at an arbitrary lambda, which estmeansd reports; so does the page, flagged.
    if (pairs.some(function (pr) { return x[pr[0]] === x[mi]; }) || pairs.every(function (pr) { return x[pr[1]] === x[mi]; })) {
      P.warnings.push("the median equals a neighbouring quantile, so the Box-Cox power cannot be identified: lambda, mean and SD are an artefact of the search interval; do not use this estimate");
    }
    // With a quantile of 0 the transform is -Inf at lambda <= 0; estmeansd's criterion is NaN there (pc2: the real
    // package's lambda is reproduced to 1e-12 only this way), which optimize() replaces by DBL_MAX and carries on.
    var obj = function (l) {
      var y = x.map(function (v) { return bct(l, v); }), sum = 0;
      if (!y.every(isFinite)) return NaN;
      pairs.forEach(function (pr) { var r = (y[pr[1]] - y[mi]) / (y[mi] - y[pr[0]]) - 1; sum += r * r; });
      return sum;
    };
    var s0 = obj(0);
    var l = roundLambda(isFinite(s0) && s0 < 1e-8 ? 0 : optimize(obj, -2, 3).minimum);
    var y = x.map(function (v) { return bct(l, v); }), loc = luoMean(y, P.n, sc), scl = wanSD(y, P.n, sc);
    if (!(isFinite(loc) && isFinite(scl) && scl > 0)) throw new Error("transformed location or scale not usable");
    var mo = bcMoments(loc, scl, l);
    return { mean: mo[0], sd: mo[1], location: loc, scale: scl, shape: l, scenario: sc, warnings: P.warnings };
  }

  // ---- MLN (mln.mean.sd)
  function mlnRanks(n) { return [Math.floor(0.25 * n + 1), Math.floor(0.5 * n + 1), Math.floor(0.75 * n + 1)]; }
  // estmeansd's log-likelihood on the transformed scale (no Jacobian, no constants), for (mu, sigma), in R's
  // operation order: sum(dnorm(x.l, mu, sigma, log = TRUE)) (long-double sum) plus the order-statistic terms.
  function mlnLogLik(mu, sg, xl, sc, n) {
    if (!(sg > 0)) return NaN;
    var pn = C().pnorm, r = mlnRanks(n), h = r[0], j = r[1], k = r[2], P = [], d = [], i;
    for (i = 0; i < xl.length; i++) { var z = (xl[i] - mu) / sg; P.push(pn(z)); d.push(-(LN_SQRT_2PI + 0.5 * z * z + Math.log(sg))); }
    var L = Math.log, D = CC().rsum(d);
    if (sc === "S1") return D + (j - 2) * L(P[1] - P[0]) + (n - j - 1) * L(P[2] - P[1]);
    if (sc === "S2") return D + (h - 1) * L(P[0]) + (j - h - 1) * L(P[1] - P[0]) + (k - j - 1) * L(P[2] - P[1]) + (n - k) * L(1 - P[2]);
    return D + (h - 2) * L(P[1] - P[0]) + (j - h - 1) * L(P[2] - P[1]) + (k - j - 1) * L(P[3] - P[2]) + (n - k - 1) * L(P[4] - P[3]);
  }
  var MLN_LAMBDA_MAX = 10;
  function mln(s) {
    var P = prepare(s), x = P.x, sc = P.sc, n = P.n, warnings = P.warnings.slice();
    // estmeansd accepts a quantile of 0 here: lambda is searched on (0, 10), where (0^lambda - 1) / lambda is finite.
    // (metafor's conv.fivenum refuses non-positive values before calling it: fivenum-engine.js.)
    if (x.some(function (v) { return v < 0; })) throw new Error("MLN needs non-negative values");
    var plug = function (l) {
      var xl = x.map(function (v) { return bct(l, v); });
      return { xl: xl, mu: luoMean(xl, n, sc), sg: wanSD(xl, n, sc) };
    };
    // optimize(f = logL.lambda, interval = c(0, 10), tol = 0.001, maximum = TRUE): Brent's fmin on -logL.lambda
    var opt = optimize(function (l) { var q = plug(l); return -mlnLogLik(q.mu, q.sg, q.xl, sc, n); }, 0, MLN_LAMBDA_MAX, 0.001);
    var l = roundLambda(opt.minimum), q = plug(l);
    // optim(par = c(mean.LW, sd.LW), fn = logL): R's Nelder-Mead from the Luo/Wan start on the transformed scale.
    // R stops with "function cannot be evaluated at initial parameters" when the start is not finite (e.g. q1 =
    // median: log(0) terms), so estmeansd's mln.mean.sd fails and conv.fivenum leaves the row NA.
    var nll = function (t) { return -mlnLogLik(t[0], t[1], q.xl, sc, n); };
    var o = nmmin(nll, [q.mu, q.sg]), mu = o.par[0], sg = o.par[1];
    if (!(isFinite(mu) && sg > 0 && isFinite(sg))) throw new Error("MLN location or scale not usable");
    // Degenerate fit: lambda pinned at the top of estmeansd's search interval, or a scale that is negligible next to
    // the location. The likelihood is then nearly flat along a ridge, Nelder-Mead stops at an arbitrary point on it,
    // and the back-transformed mean depends on the last digits of that point: R's own answer is not reliable.
    var degenerate = MLN_LAMBDA_MAX - l < 1e-3 || sg < 1e-4 * Math.max(Math.abs(mu), 1e-300);
    if (degenerate) warnings.push("degenerate MLN fit (lambda " + l.toPrecision(6) + (MLN_LAMBDA_MAX - l < 1e-3 ? ", at the upper end of estmeansd's search interval (0, 10)" : "") +
      "; scale " + sg.toPrecision(3) + " against location " + mu.toPrecision(6) + "): the page reproduces R's answer, but that answer depends on where R's optimiser happens to stop and is not a reliable estimate");
    var mo = truncMoments(mu, sg, l);
    return { mean: mo[0], sd: mo[1], location: mu, scale: sg, shape: l, loglik: -o.value, nmCounts: o.counts, degenerate: degenerate, scenario: sc, warnings: warnings };
  }

  var METHODS = { qe: qe, bc: bc, mln: mln };
  // One study as conv.fivenum passes it: returns {mean, sd, dist?, warnings, error?}; an estmeansd error becomes NA
  // mean/SD (conv.fivenum wraps the call in try()).
  function estimate(method, s) {
    try {
      var r = METHODS[method](s);
      if (!(isFinite(r.mean) && isFinite(r.sd))) throw new Error("estimate not finite");
      return r;
    } catch (e) {
      return { mean: NaN, sd: NaN, failed: e.message };
    }
  }

  var api = { shapeFits: shapeFits, QF: QF, qe: qe, bc: bc, mln: mln, estimate: estimate, optimize: optimize, nmmin: nmmin, qgammaStd: qgammaStd,
    qbeta: qbeta, lgamma: lgamma, bcMoments: bcMoments, truncMoments: truncMoments, mlnLogLik: mlnLogLik, mlnRanks: mlnRanks,
    powRat: powRat, luoMean: luoMean, wanSD: wanSD, weibullShapeStart: weibullShapeStart, weibullShapeStarts: weibullShapeStarts, weibullRoot: weibullRoot, METHODS: Object.keys(METHODS) };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.M2MEstmeansd = api;
})(typeof window !== "undefined" ? window : this);
