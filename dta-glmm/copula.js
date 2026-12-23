/* Copula mixed model for diagnostic test accuracy (Nikoloulopoulos 2015, Stat Med 34:3842;
 * R package CopulaREMADA, functions CopulaREMADA.beta and CopulaREMADA.norm).
 *
 *   TP_i ~ Binomial(TP_i + FN_i, Se_i),  TN_i ~ Binomial(TN_i + FP_i, Sp_i),
 *   (Se_i, Sp_i) ~ bivariate distribution with Beta or logit-normal margins and a copula.
 *
 * Likelihood for paired outcomes: the same 15 x 15 Gauss-Legendre rule on the unit square as the R package
 * (nodes of statmod::gauss.quad.prob(15, "uniform")), copula conditional quantiles and tau-to-parameter
 * maps of the package (Gaussian, Clayton 0/90/180/270 degrees, Frank), with Frank's conditional
 * quantile evaluated using log-sum-exp to avoid cancellation at strong dependence. Fitting: the package's start
 * values with out-of-range beta variance factors reset to 0.8 inside (0, 1),
 * then deterministic starts varying both marginal means, dispersion and Kendall tau,
 * followed by Nelder-Mead restarts to a 1e-10 change in the objective. These are local searches,
 * not a guarantee of a global optimum. R uses nlm (a quasi-Newton
 * method) from the unadjusted start; nlm can stop early (its code is not 1), so agreement is checked at the
 * optimum and the log-likelihood at fixed parameters, which does not depend on the optimiser.
 * One-outcome rows use only their observed margin: exact beta-binomial or 15-node
 * logit-normal quadrature, independent of the copula and its dependence parameter.
 */
(function (root) {
  'use strict';
  var LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
  // Resource/precision guard for fitting, not a change to negLogLik's domain.
  var MIN_BETA_GAMMA = 1e-4;

  function legendre01(n) {            // Gauss-Legendre nodes and weights on (0, 1), weights sum to 1
    var x = [], w = [], i, j, z, pp, p1, p2, p3;
    for (i = 0; i < n; i++) {
      z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5));
      for (j = 0; j < 100; j++) {
        p1 = 1; p2 = 0;
        for (var k = 1; k <= n; k++) { p3 = p2; p2 = p1; p1 = ((2 * k - 1) * z * p2 - (k - 1) * p3) / k; }
        pp = n * (z * p1 - p2) / (z * z - 1);
        var dz = p1 / pp; z -= dz;
        if (Math.abs(dz) < 1e-16) break;
      }
      x.push((1 - z) / 2); w.push(1 / ((1 - z * z) * pp * pp));
    }
    var idx = x.map(function (v, k) { return k; }).sort(function (a, b) { return x[a] - x[b]; });
    return { nodes: idx.map(function (k) { return x[k]; }), w: idx.map(function (k) { return w[k]; }) };
  }

  function lgamma(x) {
    var c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = c[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += c[i] / (x + i);
    return LOG_SQRT_2PI + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function lchoose(n, k) { return lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1); }

  function betacf(x, a, b) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, aa, del, h;
    if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; h = d;
    for (m = 1; m <= 500; m++) {
      var m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function pbetaLB(x, a, b, lb) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lb + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(x, a, b) / a : 1 - bt * betacf(1 - x, b, a) / b;
  }
  function pbeta(x, a, b) { return pbetaLB(x, a, b, lgamma(a + b) - lgamma(a) - lgamma(b)); }
  function qbeta(p, a, b) {          // safeguarded Newton in log(x), including very small tails
    if (p <= 0) return 0; if (p >= 1) return 1;
    var lb = lgamma(a + b) - lgamma(a) - lgamma(b);
    // Solve for the smaller coordinate, x or 1-x. The probability median
    // need not be near x = 0.5 for skewed beta distributions. Reflecting
    // solely by p can leave a tiny root as a subtraction of almost equals.
    var reflect = p > pbetaLB(0.5, a, b, lb);
    // Keep the smaller probability without subtracting it from one. When
    // coordinate reflection and probability reflection differ, solve using
    // the survival probability instead of a rounded almost-one CDF target.
    var upper = reflect ? p <= 0.5 : p > 0.5, target = Math.min(p, 1 - p);
    if (reflect) { var tmp = a; a = b; b = tmp; p = 1 - p; }
    var lo = Math.log(Number.MIN_VALUE), hi = Math.log(0.5);
    if (pbetaLB(Number.MIN_VALUE, a, b, lb) >= p) return reflect ? 1 : 0;
    // Leading lower-tail term: I_x(a,b) ~ x^a / (a B(a,b)).
    var t = Math.max(lo, Math.min(hi, (Math.log(p) + Math.log(a) - lb) / a));
    // For concentrated interior distributions the mean is a much closer
    // initial value than the small-x asymptote, avoiding costly CDF iterations.
    if (a > 1 && b > 1) t = Math.min(hi, Math.log(a / (a + b)));
    for (var i = 0; i < 100; i++) {
      var x = Math.exp(t), y = -Math.expm1(t);
      // Evaluate CDF and survival residuals in log coordinates too, keeping
      // precision when x is subnormal or the complementary probability is tiny.
      var logbt = lb + a * t + b * Math.log(y), fx;
      if (x < (a + 1) / (a + b + 2)) {
        var logcdf = logbt + Math.log(betacf(x, a, b) / a);
        fx = upper ? target + Math.expm1(logcdf) : Math.exp(logcdf) - target;
      } else {
        var logsf = logbt + Math.log(betacf(y, b, a) / b);
        fx = upper ? target - Math.exp(logsf) : -Math.expm1(logsf) - target;
      }
      if (Math.abs(fx) <= 1e-14 * target) return reflect ? -Math.expm1(t) : x;
      if (fx < 0) lo = t; else hi = t;
      var derivative = Math.exp(lb + a * t + (b - 1) * Math.log(y));
      var tn = t - fx / derivative;
      if (!(tn > lo && tn < hi)) tn = 0.5 * (lo + hi);
      // Adjacent representable log values bracket the root; unlike an
      // iteration cap, this is a precision-based stopping condition.
      if (hi - lo <= 4 * Number.EPSILON * Math.abs(t)) return reflect ? -Math.expm1(t) : x;
      t = tn;
    }
    throw new Error('Beta quantile did not converge; no likelihood was returned.');
  }
  function pnorm(x) {                 // series for |x| < 5, continued fraction beyond (absolute error ~1e-16)
    var a = Math.abs(x), phi = Math.exp(-a * a / 2) / Math.sqrt(2 * Math.PI), r;
    if (a > 38) return x < 0 ? 0 : 1;
    if (a < 5) {
      var term = a, sum = a;
      for (var k = 1; k < 400; k++) { term *= a * a / (2 * k + 1); sum += term; if (term < 1e-17 * sum) break; }
      r = 0.5 + phi * sum;                 // P(Z <= a)
      return x < 0 ? 1 - r : r;
    }
    var f = 0; for (var n = 120; n >= 1; n--) f = n / (a + f);
    var q = phi / (a + f);                 // P(Z > a)
    return x < 0 ? q : 1 - q;
  }
  function qnorm(p) {
    if (!(p > 0)) return -Infinity; if (!(p < 1)) return Infinity;
    var q = p - 0.5, r, v;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    r = q < 0 ? p : 1 - p; r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      v = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r + 1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r + 4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r + 0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r + 2.05319162663775882187) * r + 1);
    } else {
      r -= 5;
      v = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r + 0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r + 5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r + 7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r + 0.59983220655588793769) * r + 1);
    }
    return q < 0 ? -v : v;
  }

  // ---- copulas: conditional quantile q(p | u; theta) and Kendall's tau -> theta ----
  function qcondcln(p, u, c) { if (c === 0) return p; var eta = -c / (1 + c), t = Math.pow(p, eta) - 1; t = t * Math.pow(u, -c) + 1; return Math.pow(t, -1 / c); }
  function qcondfrk(p, u, c) {
    if (c === 0 || p === 0 || p === 1) return p;
    // exp(-c*v) = (exp(-c) + et) / (1 + et). Computing it as
    // 1 - (1 - exp(-c))/(1 + et) loses digits well before it rounds to zero.
    // Near independence use expm1/log1p; otherwise evaluate both sums in logs.
    var logEt = -c * u + Math.log1p(-p) - Math.log(p);
    if (Math.abs(c) < 1) return -Math.log1p(Math.expm1(-c) / (1 + Math.exp(logEt))) / c;
    var logAdd = function (a, b) { return Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b))); };
    return (logAdd(0, logEt) - logAdd(-c, logEt)) / c;
  }
  var GL64 = legendre01(64);
  function debyeTau(x) {             // Kendall's tau of the Frank copula with parameter x > 0
    var s = 0, f = function (t) { return t < 1e-8 ? 1 - t / 2 : t / Math.expm1(t); };
    for (var i = 0; i < 64; i++) s += GL64.w[i] * x * f(GL64.nodes[i] * x);
    return 1 - 4 / x + 4 / (x * x) * s;
  }
  function tau2parFrk(tau) {
    if (tau === 0) return 0;
    var a = 1; if (tau < 0) { a = -1; tau = -tau; }
    var lo = 1e-9, hi = 500;
    if (!(debyeTau(hi) > tau)) return a * hi;
    for (var i = 0; i < 200; i++) { var m = 0.5 * (lo + hi); if (debyeTau(m) < tau) lo = m; else hi = m; if (hi - lo < 1e-14) break; }
    return a * 0.5 * (lo + hi);
  }
  var FAMILIES = {
    bvn: { label: 'Gaussian', q: function (p, u, c) { return pnorm(Math.sqrt(1 - c * c) * qnorm(p) + c * qnorm(u)); }, par: function (t) { return Math.sin(Math.PI * t / 2); }, tau: [-0.95, 0.95] },
    cln: { label: 'Clayton', q: qcondcln, par: function (t) { return 2 * t / (1 - t); }, tau: [0, 0.95] },
    cln90: { label: 'Clayton rotated 90 degrees', q: function (p, u, c) { return qcondcln(p, 1 - u, -c); }, par: function (t) { return 2 * t / (1 + t); }, tau: [-0.95, 0] },
    cln180: { label: 'Clayton rotated 180 degrees', q: function (p, u, c) { return 1 - qcondcln(1 - p, 1 - u, c); }, par: function (t) { return 2 * t / (1 - t); }, tau: [0, 0.95] },
    cln270: { label: 'Clayton rotated 270 degrees', q: function (p, u, c) { return 1 - qcondcln(1 - p, u, -c); }, par: function (t) { return 2 * t / (1 + t); }, tau: [-0.95, 0] },
    frk: { label: 'Frank', q: qcondfrk, par: tau2parFrk, tau: [-0.95, 0.95] }
  };

  var GL = legendre01(15);

  function check(d) {
    ['TP', 'FN', 'FP', 'TN'].forEach(function (c) { if (!Array.isArray(d[c])) throw new Error('data.' + c + ' must be an array.'); });
    var n = d.TP.length;
    if (['FN', 'FP', 'TN'].some(function (c) { return d[c].length !== n; })) throw new Error('TP, FN, FP and TN arrays must have the same length.');
    if (n < 3) throw new Error('At least 3 studies are needed.');
    for (var i = 0; i < n; i++) ['TP', 'FN', 'FP', 'TN'].forEach(function (c) { var v = d[c][i]; if (!(v >= 0) || Math.floor(v) !== v) throw new Error('Study ' + (i + 1) + ': ' + c + ' must be a whole number of 0 or more.'); });
    return n;
  }
  // negative log-likelihood (R: loglik.beta / loglik.norm). 1e10 outside the parameter space, as in R.
  function negLogLik(margin, family, par, d, rule) {
    var F = FAMILIES[family], g = rule || GL, nq = g.nodes.length, p = [par[0], par[1]], tau = par[4], i, j, k;
    if (p[0] <= 0 || p[0] >= 1 || p[1] <= 0 || p[1] >= 1) return 1e10;
    if (tau < -0.95 || tau >= 0.95) return 1e10;
    var X1 = new Array(nq), X2 = new Array(nq * nq), X2m = new Array(nq), th = F.par(tau);
    if (margin === 'beta') {
      var gg = [par[2], par[3]];
      if (gg[0] <= 0 || gg[0] >= 1 || gg[1] <= 0 || gg[1] >= 1) return 1e10;
      var a = [p[0] / gg[0] - p[0], p[1] / gg[1] - p[1]], b = [(1 - p[0]) * (1 - gg[0]) / gg[0], (1 - p[1]) * (1 - gg[1]) / gg[1]];
      for (j = 0; j < nq; j++) X1[j] = qbeta(g.nodes[j], a[0], b[0]);
      for (i = 0; i < nq; i++) for (j = 0; j < nq; j++) X2[i * nq + j] = qbeta(F.q(g.nodes[i], g.nodes[j], th), a[1], b[1]);
    } else {
      var si = [par[2], par[3]];
      if (si[0] <= 0 || si[1] <= 0) return 1e10;
      var mu = [Math.log(p[0] / (1 - p[0])), Math.log(p[1] / (1 - p[1]))], ex = function (x) { var t = Math.exp(x); return t / (1 + t); };
      for (j = 0; j < nq; j++) X1[j] = ex(mu[0] + si[0] * qnorm(g.nodes[j]));
      for (j = 0; j < nq; j++) X2m[j] = ex(mu[1] + si[1] * qnorm(g.nodes[j]));
      for (i = 0; i < nq; i++) for (j = 0; j < nq; j++) X2[i * nq + j] = ex(mu[1] + si[1] * qnorm(F.q(g.nodes[i], g.nodes[j], th)));
    }
    var N = d.TP.length, total = 0;
    var lb = function (x, n, pp) { // log binomial pmf term without the constant (added below)
      return (x === 0 ? 0 : x * Math.log(pp)) + (n - x === 0 ? 0 : (n - x) * Math.log1p(-pp));
    };
    var l1 = new Array(nq), l2 = new Array(nq * nq);
    for (k = 0; k < N; k++) {
      var n1 = d.TP[k] + d.FN[k], n2 = d.TN[k] + d.FP[k], c0 = lchoose(n1, d.TP[k]) + lchoose(n2, d.TN[k]);
      if (n1 === 0 || n2 === 0) {
        if (n1 === 0 && n2 === 0) continue;
        // Integrating the unobserved outcome leaves a univariate marginal.
        // A finite bivariate rule can spuriously make this depend on tau.
        var side = n1 === 0 ? 1 : 0, nx = side === 1 ? n2 : n1, x = side === 1 ? d.TN[k] : d.TP[k];
        if (margin === 'beta') {
          total += lchoose(nx, x) + lgamma(x + a[side]) + lgamma(nx - x + b[side]) - lgamma(nx + a[side] + b[side])
            - lgamma(a[side]) - lgamma(b[side]) + lgamma(a[side] + b[side]);
        } else {
          var marginal = side === 1 ? X2m : X1, terms = new Array(nq), peak = -Infinity;
          for (j = 0; j < nq; j++) { terms[j] = Math.log(g.w[j]) + lb(x, nx, marginal[j]); peak = Math.max(peak, terms[j]); }
          var sum = 0; for (j = 0; j < nq; j++) sum += Math.exp(terms[j] - peak);
          total += lchoose(nx, x) + peak + Math.log(sum);
        }
        continue;
      }
      for (j = 0; j < nq; j++) l1[j] = lb(d.TP[k], n1, X1[j]);
      for (i = 0; i < nq * nq; i++) l2[i] = lb(d.TN[k], n2, X2[i]);
      var m = -Infinity, vals = new Array(nq * nq);
      for (i = 0; i < nq; i++) for (j = 0; j < nq; j++) { var v = Math.log(g.w[i]) + Math.log(g.w[j]) + l1[j] + l2[i * nq + j]; vals[i * nq + j] = v; if (v > m) m = v; }
      var s = 0; for (i = 0; i < vals.length; i++) s += Math.exp(vals[i] - m);
      total += c0 + m + Math.log(s);
    }
    return -total;
  }

  function kendallTauB(x, y) {
    var n = x.length, c = 0, dd = 0, tx = 0, ty = 0;
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      var a = Math.sign(x[i] - x[j]), b = Math.sign(y[i] - y[j]);
      if (a !== 0 && b !== 0) { if (a === b) c++; else dd++; }
      if (a !== 0) tx++; if (b !== 0) ty++;
    }
    return (c - dd) / Math.sqrt(tx * ty);
  }
  function mean(a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }
  function variance(a) { var m = mean(a); return a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1); }
  function startValues(margin, d) {
    var n = d.TP.length, i, z1 = [], z2 = [];
    if (margin === 'beta') {
      for (i = 0; i < n; i++) { z1.push(d.TP[i] + d.FN[i] > 0 ? d.TP[i] / (d.TP[i] + d.FN[i]) : NaN); z2.push(d.TN[i] + d.FP[i] > 0 ? d.TN[i] / (d.TN[i] + d.FP[i]) : NaN); }
      // studies that report one group only contribute to that group's mean and variance, and to Kendall tau where both exist
      var f1 = z1.filter(Number.isFinite), f2 = z2.filter(Number.isFinite), both1 = [], both2 = [];
      for (i = 0; i < n; i++) if (Number.isFinite(z1[i]) && Number.isFinite(z2[i])) { both1.push(z1[i]); both2.push(z2[i]); }
      var p = [mean(f1), mean(f2)], s2 = [variance(f1), variance(f2)];
      // Sample variance can exceed p * (1 - p). Move invalid factors away from
      // gamma = 1; this adjusts only the start, not the fitted parameter range.
      var gamma = s2.map(function (v, j) { var g = v / p[j] / (1 - p[j]); return g >= 1 ? 0.8 : g; });
      return p.concat(gamma, [both1.length >= 3 ? kendallTauB(both1, both2) : 0]);
    }
    var l1 = [], l2 = [];
    for (i = 0; i < n; i++) {
      var tp = d.TP[i] + 0.5 * (d.TP[i] === 0), fn = d.FN[i] + 0.5 * (d.FN[i] === 0), fp = d.FP[i] + 0.5 * (d.FP[i] === 0), tn = d.TN[i] + 0.5 * (d.TN[i] === 0);
      z1.push(tp / (tp + fn)); z2.push(tn / (tn + fp)); l1.push(Math.log(z1[i] / (1 - z1[i]))); l2.push(Math.log(z2[i] / (1 - z2[i])));
    }
    return [mean(z1), mean(z2), Math.sqrt(variance(l1)), Math.sqrt(variance(l2)), kendallTauB(l1, l2)];
  }

  function nelderMead(f, x0, step, tol, maxit) {
    var n = x0.length, S = [x0.slice()], i, j;
    for (i = 0; i < n; i++) { var x = x0.slice(); x[i] += step[i]; S.push(x); }
    var F = S.map(f);
    for (var it = 0; it < maxit; it++) {
      var ord = S.map(function (s, k) { return k; }).sort(function (a, b) { return F[a] - F[b]; });
      S = ord.map(function (k) { return S[k]; }); F = ord.map(function (k) { return F[k]; });
      if (Math.abs(F[n] - F[0]) < tol && it > 20) break;
      var c = new Array(n).fill(0);
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += S[i][j] / n;
      var xr = c.map(function (v, j) { return v + (v - S[n][j]); }), fr = f(xr);
      if (fr < F[0]) {
        var xe = c.map(function (v, j) { return v + 2 * (v - S[n][j]); }), fe = f(xe);
        if (fe < fr) { S[n] = xe; F[n] = fe; } else { S[n] = xr; F[n] = fr; }
      } else if (fr < F[n - 1]) { S[n] = xr; F[n] = fr; }
      else {
        var xc = fr < F[n] ? c.map(function (v, j) { return v + 0.5 * (xr[j] - v); }) : c.map(function (v, j) { return v + 0.5 * (S[n][j] - v); }), fc = f(xc);
        if (fc < Math.min(fr, F[n])) { S[n] = xc; F[n] = fc; }
        else for (i = 1; i <= n; i++) { S[i] = S[i].map(function (v, j) { return S[0][j] + 0.5 * (v - S[0][j]); }); F[i] = f(S[i]); }
      }
    }
    var b = 0; for (i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: S[b], f: F[b] };
  }

  function hessian(f, x) {            // central differences, relative step as nlm's default scale
    var n = x.length, H = [], h = x.map(function (v) { return 1e-4 * Math.max(Math.abs(v), 0.1); }), i, j, f0 = f(x);
    for (i = 0; i < n; i++) { H.push(new Array(n).fill(0)); }
    for (i = 0; i < n; i++) for (j = i; j < n; j++) {
      var v;
      if (i === j) { var a = x.slice(), b = x.slice(); a[i] += h[i]; b[i] -= h[i]; v = (f(a) - 2 * f0 + f(b)) / (h[i] * h[i]); }
      else {
        var pp = x.slice(), pm = x.slice(), mp = x.slice(), mm = x.slice();
        pp[i] += h[i]; pp[j] += h[j]; pm[i] += h[i]; pm[j] -= h[j]; mp[i] -= h[i]; mp[j] += h[j]; mm[i] -= h[i]; mm[j] -= h[j];
        v = (f(pp) - f(pm) - f(mp) + f(mm)) / (4 * h[i] * h[j]);
      }
      H[i][j] = H[j][i] = v;
    }
    return H;
  }
  function invert(M) {
    var n = M.length, A = M.map(function (r, i) { return r.concat(Array.from({ length: n }, function (_, j) { return i === j ? 1 : 0; })); }), i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i; for (k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[piv][i])) piv = k;
      if (Math.abs(A[piv][i]) < 1e-14) return null;
      var t = A[i]; A[i] = A[piv]; A[piv] = t;
      var d = A[i][i]; for (j = 0; j < 2 * n; j++) A[i][j] /= d;
      for (k = 0; k < n; k++) if (k !== i) { var m = A[k][i]; for (j = 0; j < 2 * n; j++) A[k][j] -= m * A[i][j]; }
    }
    return A.map(function (r) { return r.slice(n); });
  }

  var QUADRATURE_TIMEOUT = { quadratureTimeout: true };
  // Bounded local accuracy check, not a refit or a guarantee of a global optimum.
  // Compare both likelihood and curvature: a stable likelihood alone does not validate SEs.
  function checkQuadrature(margin, family, data, par, nll, H, se, deadline) {
    var result = { nodes: 15, checkedNodes: 15, converged: false, nllDifference: null };
    var sizes = [30, 60];
    try { for (var k = 0; k < sizes.length; k++) {
      var g = legendre01(sizes[k]);
      var f = function (x) { if (performance.now() >= deadline) throw QUADRATURE_TIMEOUT; return negLogLik(margin, family, x, data, g); };
      result.checkedNodes = sizes[k];
      result.nllDifference = Math.abs(f(par) - nll);
      if (!(result.nllDifference < 1e-5)) return result;
      var refinedH = hessian(f, par), V = invert(refinedH);
      if (!refinedH.every(function (row, i) { return row.every(function (z, j) {
        return Number.isFinite(z) && Math.abs(z - H[i][j]) < 1e-3 * Math.max(1, Math.sqrt(Math.abs(refinedH[i][i] * refinedH[j][j])));
      }); })) return result;
      if (se && !se.every(function (s, i) {
        var refinedSE = V && V[i][i] > 0 ? Math.sqrt(V[i][i]) : null;
        return s != null && Number.isFinite(s) && refinedSE != null && Number.isFinite(refinedSE) && Math.abs(s - refinedSE) < 1e-6 + 0.005 * Math.abs(refinedSE);
      })) return result;
    }
    result.converged = true;
    } catch (e) { if (e !== QUADRATURE_TIMEOUT) throw e; result.timedOut = true; }   // out of time: keep the fit, withhold the uncertainty
    return result;
  }

  function fit(data, margin, family, options) {
    var maxTimeMs = options && options.maxTimeMs !== undefined ? options.maxTimeMs : 30000;
    if (!(Number.isFinite(maxTimeMs) && maxTimeMs > 0)) throw new Error('maxTimeMs must be positive and finite.');
    var deadline = performance.now() + maxTimeMs;
    if (margin !== 'beta' && margin !== 'norm') throw new Error('margin must be "beta" or "norm".');
    if (!FAMILIES[family]) throw new Error('family must be one of ' + Object.keys(FAMILIES).join(', ') + '.');
    var n = check(data);
    if (!data.TP.some(function (tp, i) { return tp + data.FN[i] > 0 && data.TN[i] + data.FP[i] > 0; }))
      throw new Error('The copula model could not be fitted: dependence is not identifiable because no study observes both outcomes.');
    var start = startValues(margin, data);
    if (!start.every(Number.isFinite)) throw new Error('Starting values could not be computed: sensitivity or specificity shows no variation between studies, or too few studies report each group. Check the data; constant observed proportions can prevent initialization with either margin.');
    var f = function (x) {
      if (performance.now() >= deadline) throw new Error('Copula fit exceeded its time limit; no estimates were returned.');
      // Near zero gamma, beta shapes grow without bound. The log-gamma
      // subtraction and continued fraction become ill-conditioned and expensive.
      // Skip costly trial points, allowing other starts to reach an interior
      // solution. A final optimum at this guard is refused below, not reported
      // as a fit of the original model.
      if (margin === 'beta' && x.slice(0, 4).every(function (v) { return v > 0 && v < 1; }) &&
          x[4] >= -0.95 && x[4] < 0.95 && Math.min(x[2], x[3]) < MIN_BETA_GAMMA) return 1e10;
      var v = negLogLik(margin, family, x, data);
      if (performance.now() >= deadline) throw new Error('Copula fit exceeded its time limit; no estimates were returned.');
      return Number.isFinite(v) ? v : 1e10;
    };
    // starts: the package's, and the package's with Kendall tau moved to the inside of the copula's range
    // (nlm starts at a Kendall tau that the copula cannot have for rotated Clayton and fails there)
    var T = FAMILIES[family].tau, mid = T[0] === 0 ? 0.3 : T[1] === 0 ? -0.3 : 0.2;
    var taus = [start[4], mid, T[0] + 0.01, T[1] - 0.01], starts = taus.map(function (t) { return start.slice(0, 4).concat([t]); }), best = null;
    // Changing tau alone can send every simplex to the same marginal basin.
    // Retain those starts and also explore centered means and lower dispersion.
    // Scale beta mean shifts by dispersion so near-degenerate margins do not
    // waste their evaluation budget starting far outside their narrow basin.
    // Cross marginal alternatives with the empirical and interior tau starts;
    // the original starts already cover both tau limits. Keep the search bounded.
    taus.slice(0, 2).forEach(function (t) {
      var centered = start.slice(0, 4);
      for (var j = 0; j < 2; j++) centered[j] += (0.5 - centered[j]) * (margin === 'beta' ? start[j + 2] : 1) / 2;
      starts.push(centered.concat([t]));
      starts.push([start[0], start[1], start[2] / 2, start[3] / 2, t]);
    });
    var stepOf = function (st, ft) { return st.map(function (v, i) { return i === 4 ? ft * 2.5 : Math.max(ft * Math.abs(v), ft / 2); }); };
    starts.forEach(function (st) {                      // phase 1: a quick Nelder-Mead from every start
      var b = nelderMead(f, st, stepOf(st, 0.02), 1e-8, 800);
      if (!best || b.f < best.f) best = b;
    });
    for (var r = 0, prev = Infinity; r < 8 && prev - best.f > 1e-10; r++) {   // phase 2: restarts from the best
      prev = best.f;
      var nb = nelderMead(f, best.x, stepOf(best.x, 0.01), 1e-11, 1500);
      if (nb.f < best.f) best = nb;
    }
    if (!(best.f < 1e9)) throw new Error(margin === 'beta' ? 'The beta-margin model could not be fitted: sensitivity or specificity shows no variation between studies (for example no false positives in any study), so the beta variance is not estimable. Use logit-normal margins.' : 'The model could not be fitted to these data.');
    if (margin === 'beta' && Math.min(best.x[2], best.x[3]) <= 1.01 * MIN_BETA_GAMMA)
      throw new Error('Copula fit reached the near-zero beta variance numerical boundary (1e-4). No estimates were returned.');
    var H = hessian(f, best.x), V = invert(H);
    var se = V ? V.map(function (row, i) { return row[i] > 0 ? Math.sqrt(row[i]) : null; }) : null;
    var par = best.x, T2 = FAMILIES[family].tau;
    var signMismatch = par[4] < T2[0] - 1e-9 || par[4] > T2[1] + 1e-9;      // a tau this copula family is not built for (R allows it)
    var atLimit = par[4] <= -0.95 + 1e-3 || par[4] >= 0.95 - 1e-3 || par[0] < 1e-3 || par[0] > 1 - 1e-3 || par[1] < 1e-3 || par[1] > 1 - 1e-3 ||
      (margin === 'beta' ? [par[2], par[3]].some(function (g) { return g < 1e-3 || g > 1 - 1e-3; }) : [par[2], par[3]].some(function (g) { return g < 1e-3; })) ||
      (se || []).some(function (x) { return x != null && x < 1e-6; });
    if (atLimit) se = null;                                                      // Hessian SEs are meaningless at a limit of the parameter space
    var quadrature = checkQuadrature(margin, family, data, par, best.f, H, se, deadline), warning = null;
    var seRule15 = se;                                   // the package's own 15-node Hessian SEs, kept for the parity checks only
    if (!quadrature.converged) {
      se = null; H = null;
      warning = quadrature.timedOut
        ? 'The quadrature check ran out of time. Estimates and log-likelihood are approximate; standard errors and information criteria are withheld.'
        : 'Quadrature did not stabilize under refinement. Estimates and log-likelihood are approximate; standard errors and information criteria are withheld. Refit with finer quadrature before inference or AIC comparison.';
    }
    var names = margin === 'beta' ? ['mean sensitivity', 'mean specificity', 'gamma sensitivity', 'gamma specificity', 'Kendall tau'] : ['median sensitivity', 'median specificity', 'sigma logit sensitivity', 'sigma logit specificity', 'Kendall tau'];
    return { margin: margin, family: family, k: n, par: par, names: names, negLogLik: best.f, logLik: -best.f, AIC: quadrature.converged ? 2 * best.f + 10 : null, BIC: quadrature.converged ? 2 * best.f + 5 * Math.log(n) : null, se: se, atLimit: atLimit, signMismatch: signMismatch, hessian: H, quadrature: quadrature, seRule15: seRule15, warning: warning, copulaParameter: FAMILIES[family].par(par[4]) };
  }

  var api = { fit: fit, negLogLik: negLogLik, FAMILIES: FAMILIES, legendre01: legendre01, qbeta: qbeta, pbeta: pbeta, qnorm: qnorm, pnorm: pnorm, tau2parFrk: tau2parFrk, startValues: startValues, kendallTauB: kendallTauB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DtaCopula = api;
})(typeof window !== 'undefined' ? window : globalThis);
