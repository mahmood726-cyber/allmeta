/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: R itself (GPL-2-or-later), the normal distribution function pnorm_both().
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* shared/robma-psma.js - RoBMA-PSMA publication-bias ensemble, computed deterministically.
 *
 * The 36-model robust Bayesian meta-analysis ensemble of Bartos, Maier, Quintana & Wagenmakers (2022,
 * Adv Methods Pract Psychol Sci 5(3), doi:10.1177/25152459221109259) and Maier, Bartos & Wagenmakers
 * (2023, Psychol Methods 28(1):107-122, doi:10.1037/met0000405): every combination of
 *   effect        : absent (mu = 0)  | present, mu ~ Normal(0, 1)
 *   heterogeneity : absent (tau = 0) | present, tau ~ InvGamma(shape 1, scale 0.15)
 *   publication bias : absent | one of six weight functions | PET | PEESE
 * with the published default priors on the Cohen's d scale:
 *   weight functions (selection on the p-value of y/se, cumulative unit-Dirichlet prior on the weights,
 *   omega = 1 in the most significant interval and non-increasing after it):
 *     two-sided (.05), two-sided (.05, .10), one-sided (.05), one-sided (.025, .05),
 *     one-sided (.05, .5), one-sided (.025, .05, .5)
 *   PET   : y_i ~ N(mu + b*se_i,   se_i^2 + tau^2), b ~ Cauchy+(0, 1)
 *   PEESE : y_i ~ N(mu + g*se_i^2, se_i^2 + tau^2), g ~ Cauchy+(0, 5)
 *   prior model probabilities: effect 1/2, heterogeneity 1/2, bias 1/2 split 1/4 over the six weight
 *   functions (1/24 each) and 1/4 over PET and PEESE (1/8 each).
 * Weight-function likelihood (random-effects selection model, Vevea & Hedges 1995):
 *   f(y_i) = omega_{j(i)} phi(y_i; mu, se_i^2 + tau^2) / A_i,  A_i = sum_j omega_j P(y in interval j).
 *
 * MARGINAL LIKELIHOODS ARE COMPUTED WITHOUT MCMC OR BRIDGE SAMPLING. Each model's parameters are mapped to
 * an unconstrained space (tau = e^eta, b = e^beta, omega by a stick-breaking logistic map); mu is integrated
 * in closed form where the model is conditionally normal in mu (no-bias, PET, PEESE) and numerically
 * otherwise; the remaining integral is computed by adaptive Gauss-Hermite quadrature (AGHQ) centred at the
 * posterior mode and scaled by the Cholesky factor of the inverse Hessian. Each model is integrated at two
 * quadrature levels and the absolute difference of the two log marginal likelihoods is reported as that
 * model's error ESTIMATE (not a proven bound). An inclusion log Bayes factor is a difference of two
 * log-sum-exps, each 1-Lipschitz in the max-norm, so its error is at most 2 * max(model error) when every
 * per-model error is within its estimate. Models whose estimate exceeds 0.05 on the log scale are refused.
 *
 * This is NOT the RoBMA R package: RoBMA fits by MCMC (JAGS) with bridge sampling. Here the same models
 * and priors are integrated deterministically; results were validated against an independent R adaptive
 * cubature reference (robma/tests/oracle-psma.R). The same models and priors were compared with the RoBMA
 * package once (robma/README.md, "One comparison with the RoBMA package").
 * Effects must be on the Cohen's d scale (the priors are d-scale priors); RoBMA's own default rescaling
 * through Fisher's z is not reproduced.
 */
(function (global) {
  "use strict";
  var LN2PI = Math.log(2 * Math.PI);

  /* ---------------------------------------------------------------- normal distribution */
  // R's pnorm_both() (W. J. Cody 1969 rational Chebyshev approximations), as in shared/copas-core.js,
  // extended to return the log of the smaller tail so far tails do not underflow.
  var PN_A = [2.2352520354606839287, 161.02823106855587881, 1067.6894854603709582, 18154.981253343561249, 0.065682337918207449113];
  var PN_B = [47.20258190468824187, 976.09855173777669322, 10260.932208618978205, 45507.789335026729956];
  var PN_C = [0.39894151208813466764, 8.8831497943883759412, 93.506656132177855979, 597.27027639480026226,
    2494.5375852903726711, 6848.1904505362823326, 11602.651437647350124, 9842.7148383839780218, 1.0765576773720192317e-8];
  var PN_D = [22.266688044328115691, 235.38790178262499861, 1519.377599407554805, 6485.558298266760755,
    18615.571640885098091, 34900.952721145977266, 38912.003286093271411, 19685.429676859990727];
  var PN_P = [0.21589853405795699, 0.1274011611602473639, 0.022235277870649807, 0.001421619193227893466,
    2.9112874951168792e-5, 0.02307344176494017303];
  var PN_Q = [1.28426009614491121, 0.468238212480865118, 0.0659881378689285515, 0.00378239633202758244, 7.29751555083966205e-5];
  var M_SQRT_32 = 5.656854249492380195206754896838, M_1_SQRT_2PI = 0.398942280401432677939946059934;
  var TRUNC = Math.trunc || function (v) { return v < 0 ? Math.ceil(v) : Math.floor(v); };

  function _central(x) {               // |x| <= 0.67448975: Phi(x) = 0.5 + temp
    var xsq = x * x, xnum = PN_A[4] * xsq, xden = xsq, i;
    if (Math.abs(x) <= 1.1102230246251565e-16) return 0.5;
    for (i = 0; i < 3; ++i) { xnum = (xnum + PN_A[i]) * xsq; xden = (xden + PN_B[i]) * xsq; }
    return 0.5 + x * (xnum + PN_A[3]) / (xden + PN_B[3]);
  }
  function _logSmallTail(y) {          // y = |x| > 0.67448975: log Phi(-y)
    var xnum, xden, temp, i, xsq;
    if (y <= M_SQRT_32) {
      xnum = PN_C[8] * y; xden = y;
      for (i = 0; i < 7; ++i) { xnum = (xnum + PN_C[i]) * y; xden = (xden + PN_D[i]) * y; }
      temp = (xnum + PN_C[7]) / (xden + PN_D[7]);
    } else {
      xsq = 1 / (y * y); xnum = PN_P[5] * xsq; xden = xsq;
      for (i = 0; i < 4; ++i) { xnum = (xnum + PN_P[i]) * xsq; xden = (xden + PN_Q[i]) * xsq; }
      temp = xsq * (xnum + PN_P[4]) / (xden + PN_Q[4]);
      temp = (M_1_SQRT_2PI - temp) / y;
    }
    var xs = TRUNC(y * 16) / 16, del = (y - xs) * (y + xs);
    return -xs * xs / 2 - del / 2 + Math.log(temp);
  }
  function pnorm(x) {
    if (x !== x) return NaN;
    if (x === Infinity) return 1; if (x === -Infinity) return 0;
    var y = Math.abs(x);
    if (y <= 0.67448975) return _central(x);
    var t = Math.exp(_logSmallTail(y));
    return x > 0 ? 1 - t : t;
  }
  function logPhi(x) {
    if (x !== x) return NaN;
    if (x === Infinity) return 0; if (x === -Infinity) return -Infinity;
    var y = Math.abs(x);
    if (y <= 0.67448975) return Math.log(_central(x));
    var lt = _logSmallTail(y);
    return x < 0 ? lt : Math.log1p(-Math.exp(lt));
  }
  // Inverse normal: Acklam's approximation polished by two Newton steps on the Cody pnorm.
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p === 0.5) return 0;
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    var b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    var c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    var d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    var q, r, x;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    for (var it = 0; it < 2; it++) { var e = pnorm(x) - p, dens = Math.exp(-0.5 * x * x - 0.5 * LN2PI); x -= e / dens; }
    return x;
  }

  function _lse(a) {
    var m = -Infinity, i; for (i = 0; i < a.length; i++) if (a[i] > m) m = a[i];
    if (!isFinite(m)) return m;
    var s = 0; for (i = 0; i < a.length; i++) s += Math.exp(a[i] - m);
    return m + Math.log(s);
  }
  function _softplus(x) { return x > 0 ? x + Math.log1p(Math.exp(-x)) : Math.log1p(Math.exp(x)); }

  /* ---------------------------------------------------------------- model specification */
  // Published RoBMA-PSMA defaults (Cohen's d scale). steps are p-value cut-points, ascending.
  var WEIGHT_FUNCTIONS = [
    { id: "wf2s.05", label: "two-sided (.05)", sides: 2, steps: [0.05] },
    { id: "wf2s.05.10", label: "two-sided (.05, .10)", sides: 2, steps: [0.05, 0.10] },
    { id: "wf1s.05", label: "one-sided (.05)", sides: 1, steps: [0.05] },
    { id: "wf1s.025.05", label: "one-sided (.025, .05)", sides: 1, steps: [0.025, 0.05] },
    { id: "wf1s.05.5", label: "one-sided (.05, .5)", sides: 1, steps: [0.05, 0.5] },
    { id: "wf1s.025.05.5", label: "one-sided (.025, .05, .5)", sides: 1, steps: [0.025, 0.05, 0.5] }
  ];
  var DEFAULT_PRIORS = { muSD: 1, tauScale: 0.15, petScale: 1, peeseScale: 5 };   // tau prior shape is fixed at 1
  // z-thresholds for a weight function: one-sided p = 1 - Phi(z); two-sided p = 2(1 - Phi(|z|)).
  function _thresholds(wf) {
    return wf.steps.map(function (s) { return qnorm(1 - (wf.sides === 2 ? s / 2 : s)); });
  }
  // interval index (0 = most significant) of each study under a weight function
  function intervalIndex(yi, sei, wf) {
    var t = _thresholds(wf);
    return yi.map(function (y, i) {
      var z = y / sei[i]; if (wf.sides === 2) z = Math.abs(z);
      // p <= cut-point  <=>  z >= threshold: a p-value exactly at a cut-point belongs to (lo, hi], as in metafor
      var j = 0; while (j < t.length && !(z >= t[j])) j++;
      return j;
    });
  }
  function intervalCounts(yi, sei, wf) {
    var n = []; for (var j = 0; j <= wf.steps.length; j++) n.push(0);
    intervalIndex(yi, sei, wf).forEach(function (j) { n[j]++; });
    return n;
  }

  function buildModels() {
    var biases = [{ id: "none", label: "none", kind: "none", prior: 1 / 2 }];
    WEIGHT_FUNCTIONS.forEach(function (wf) { biases.push({ id: wf.id, label: "weight function " + wf.label, kind: "wf", wf: wf, prior: 1 / 24 }); });
    biases.push({ id: "PET", label: "PET", kind: "PET", prior: 1 / 8 });
    biases.push({ id: "PEESE", label: "PEESE", kind: "PEESE", prior: 1 / 8 });
    var out = [];
    [0, 1].forEach(function (e) { [0, 1].forEach(function (h) { biases.forEach(function (b) {
      out.push({ effect: e, hetero: h, bias: b.id, biasLabel: b.label, kind: b.kind, wf: b.wf || null, prior: 0.5 * 0.5 * b.prior });
    }); }); });
    return out;
  }

  /* ---------------------------------------------------------------- log densities */
  function _logNormal(x, sd) { return -0.5 * LN2PI - Math.log(sd) - 0.5 * (x / sd) * (x / sd); }
  function _logInvGamma(t, shape, scale) { return shape * Math.log(scale) - _lgamma(shape) - (shape + 1) * Math.log(t) - scale / t; }
  function _logCauchyPlus(x, scale) { return Math.log(2 / (Math.PI * scale)) - Math.log1p((x / scale) * (x / scale)); }
  var LC = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function _lgamma(z) {
    if (z === 1 || z === 2) return 0;
    if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - _lgamma(1 - z);
    z -= 1; var x = LC[0]; for (var i = 1; i < 9; i++) x += LC[i] / (z + i);
    var t = z + 7.5; return 0.9189385332046728 + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }

  // log integral over mu ~ N(0, muSD^2) of prod phi(r_i; mu, s2_i), with the posterior mean and variance of mu.
  // Residuals are taken about the most precise study to avoid cancellation (as in shared/robma.js).
  function _muIntegrated(r, s2, muSD) {
    var k = r.length, A0 = 1 / (muSD * muSD), A = A0, B = 0, i, w, ir = 0, wr = -Infinity;
    for (i = 0; i < k; i++) { w = 1 / s2[i]; if (w > wr) { wr = w; ir = i; } }
    var yr = r[ir];
    for (i = 0; i < k; i++) { w = 1 / s2[i]; A += w; B += w * (r[i] - yr); }
    B += A0 * (0 - yr);
    var d = B / A, m = yr + d, zm = ((0 - yr) - d) / muSD, q = zm * zm, c = 0;
    for (i = 0; i < k; i++) { var sd = Math.sqrt(s2[i]), z = ((r[i] - yr) - d) / sd; q += z * z; c += Math.log(sd); }
    return { l: -c - 0.5 * k * LN2PI - 0.5 * Math.log(muSD * muSD * A) - 0.5 * q, m: m, v: 1 / A };
  }

  // Phi(a) - Phi(b), a >= b, without cancellation: use upper tails when both arguments are positive.
  function _pdiff(a, b) { return b > 0 ? pnorm(-b) - pnorm(-a) : pnorm(a) - pnorm(b); }
  // P(observation in interval j) for a weight function, j = 0 the most significant (thresholds c_0 > c_1 > ...).
  function _intervalProbs(mu, s, se, thr, sides) {
    var J = thr.length + 1, P = new Array(J), m, cHi, cLo;
    for (m = 0; m < J; m++) {
      cHi = m === 0 ? Infinity : se * thr[m - 1];          // upper end of |z| / z for interval m
      cLo = m === J - 1 ? (sides === 2 ? 0 : -Infinity) : se * thr[m];
      if (sides === 2) {
        // c_lo < |Y| < c_hi: (c_lo, c_hi) and (-c_hi, -c_lo)
        P[m] = _pdiff((cHi - mu) / s, (cLo - mu) / s) + _pdiff((-cLo - mu) / s, (-cHi - mu) / s);
        if (m === J - 1) P[m] = _pdiff((cHi - mu) / s, (-cHi - mu) / s);
      } else P[m] = _pdiff((cHi - mu) / s, (cLo - mu) / s);
    }
    return P;
  }

  // Log-likelihood of a weight-function model at (mu, tau2, logOmega[]), logOmega[0] = 0.
  // A_i = omega_last + sum_m (omega_m - omega_{m+1}) S_m with S_m = P(z beyond threshold m): every term is
  // non-negative when omega is non-increasing, so no cancellation (the Bayesian models). For general
  // positive omega (ML fits) the interval probabilities are summed directly.
  function _logLikWF(yi, vi, sei, idx, thr, sides, mu, tau2, logOmega) {
    var k = yi.length, J = thr.length + 1, ll = 0, i, m;
    var om = logOmega.map(Math.exp), mono = true, S = new Array(J);
    for (m = 0; m + 1 < J; m++) if (om[m + 1] > om[m]) { mono = false; break; }
    for (i = 0; i < k; i++) {
      var s2 = vi[i] + tau2, s = Math.sqrt(s2), dy = yi[i] - mu;
      ll += logOmega[idx[i]] - 0.5 * LN2PI - Math.log(s) - 0.5 * dy * dy / s2;
      for (m = 0; m < J - 1; m++) {
        var c = sei[i] * thr[m];
        S[m] = sides === 2 ? pnorm((mu - c) / s) + pnorm((-c - mu) / s) : pnorm((mu - c) / s);
      }
      var A;
      if (mono) { A = om[J - 1]; for (m = 0; m < J - 1; m++) A += (om[m] - om[m + 1]) * S[m]; }
      else {
        // interval probabilities straight from normal tails, never as 1 - S or S[m] - S[m-1]: those cancel to 0
        // for small s, and a huge weight times a lost probability gave logLik +388 instead of -2112 (Codex #800)
        var P = _intervalProbs(mu, s, sei[i], thr, sides);
        A = 0; for (m = 0; m < J; m++) A += om[m] * P[m];
      }
      if (!(A > 0)) return -Infinity;
      ll -= Math.log(A);
    }
    return ll;
  }
  function logLikWF(yi, sei, wf, mu, tau2, omega) {
    var vi = sei.map(function (s) { return s * s; });
    return _logLikWF(yi, vi, sei, intervalIndex(yi, sei, wf), _thresholds(wf), wf.sides, mu, tau2, omega.map(Math.log));
  }

  /* ---------------------------------------------------------------- optimisation */
  function _grad(f, x, f0) {
    var g = [], d = x.length;
    for (var i = 0; i < d; i++) {
      var h = 1e-5 * Math.max(1, Math.abs(x[i])), xp = x.slice(), xm = x.slice();
      xp[i] += h; xm[i] -= h; g.push((f(xp) - f(xm)) / (2 * h));
    }
    return g;
  }
  function _hess(f, x, f0) {
    var d = x.length, H = [], i, j;
    for (i = 0; i < d; i++) H.push(new Array(d));
    var h = x.map(function (v) { return 1e-3 * Math.max(1, Math.abs(v)); });
    for (i = 0; i < d; i++) {
      var xp = x.slice(), xm = x.slice(); xp[i] += h[i]; xm[i] -= h[i];
      H[i][i] = (f(xp) - 2 * f0 + f(xm)) / (h[i] * h[i]);
      for (j = 0; j < i; j++) {
        var a = x.slice(), b = x.slice(), c = x.slice(), e = x.slice();
        a[i] += h[i]; a[j] += h[j]; b[i] += h[i]; b[j] -= h[j]; c[i] -= h[i]; c[j] += h[j]; e[i] -= h[i]; e[j] -= h[j];
        H[i][j] = H[j][i] = (f(a) - f(b) - f(c) + f(e)) / (4 * h[i] * h[j]);
      }
    }
    return H;
  }
  function _chol(A) {                  // lower Cholesky; null when not positive definite
    var n = A.length, L = [], i, j, k;
    for (i = 0; i < n; i++) L.push(new Array(n).fill(0));
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      var s = A[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function _cholSolve(L, b) {
    var n = L.length, y = new Array(n), x = new Array(n), i, k;
    for (i = 0; i < n; i++) { var s = b[i]; for (k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (i = n - 1; i >= 0; i--) { var t = y[i]; for (k = i + 1; k < n; k++) t -= L[k][i] * x[k]; x[i] = t / L[i][i]; }
    return x;
  }
  function _inverse(A) {
    var L = _chol(A); if (!L) return null;
    var n = A.length, inv = [];
    for (var j = 0; j < n; j++) { var e = new Array(n).fill(0); e[j] = 1; inv.push(_cholSolve(L, e)); }
    return inv;                         // symmetric, so column j = row j
  }
  // Levenberg-Marquardt-damped Newton ascent on f; returns {x, f, ok}.
  function maximize(f, x0, opts) {
    opts = opts || {};
    var x = x0.slice(), fx = f(x), lam = 1e-3, d = x.length, it, ok = false;
    if (!isFinite(fx)) return { x: x, f: fx, ok: false };
    for (it = 0; it < (opts.maxIt || 300); it++) {
      var g = _grad(f, x, fx), H = _hess(f, x, fx), gmax = 0, i, j;
      for (i = 0; i < d; i++) gmax = Math.max(gmax, Math.abs(g[i]));
      if (gmax < (opts.gtol || 1e-7)) { ok = true; break; }
      var improved = false;
      for (var tries = 0; tries < 30; tries++) {
        var A = [];
        for (i = 0; i < d; i++) { A.push([]); for (j = 0; j < d; j++) A[i].push(-H[i][j] + (i === j ? lam * Math.max(Math.abs(H[i][i]), 1e-6) : 0)); }
        var L = _chol(A), step;
        if (L) step = _cholSolve(L, g);
        if (!L || !step.every(isFinite)) { lam *= 10; continue; }
        var xn = x.map(function (v, q) { return v + step[q]; }), fn = f(xn);
        if (isFinite(fn) && fn >= fx) {
          var smax = 0; for (i = 0; i < d; i++) smax = Math.max(smax, Math.abs(step[i]));
          var gain = fn - fx; x = xn; fx = fn; lam = Math.max(lam / 10, 1e-12); improved = true;
          if (smax < 1e-10 || gain < 1e-14) { ok = gmax < 1e-4; it = Infinity; }
          break;
        }
        lam *= 10;
      }
      if (!improved) { ok = gmax < 1e-4; break; }
    }
    return { x: x, f: fx, ok: ok };
  }

  /* ---------------------------------------------------------------- Gauss-Hermite quadrature */
  var _ghCache = {};
  function gaussHermite(n) {           // nodes/weights for weight exp(-z^2) (Numerical Recipes gauher)
    if (_ghCache[n]) return _ghCache[n];
    var x = new Array(n), w = new Array(n), m = (n + 1) >> 1, z = 0, pp = 0, PIM4 = 0.7511255444649425, i, j;
    for (i = 0; i < m; i++) {
      if (i === 0) z = Math.sqrt(2 * n + 1) - 1.85575 * Math.pow(2 * n + 1, -0.16667);
      else if (i === 1) z -= 1.14 * Math.pow(n, 0.426) / z;
      else if (i === 2) z = 1.86 * z - 0.86 * x[0];
      else if (i === 3) z = 1.91 * z - 0.91 * x[1];
      else z = 2 * z - x[i - 2];
      for (var its = 0; its < 200; its++) {
        var p1 = PIM4, p2 = 0, p3;
        for (j = 0; j < n; j++) { p3 = p2; p2 = p1; p1 = z * Math.sqrt(2 / (j + 1)) * p2 - Math.sqrt(j / (j + 1)) * p3; }
        pp = Math.sqrt(2 * n) * p2;
        var z1 = z; z = z1 - p1 / pp;
        if (Math.abs(z - z1) <= 1e-15 * Math.max(1, Math.abs(z))) break;
      }
      x[i] = z; x[n - 1 - i] = -z; w[i] = w[n - 1 - i] = 2 / (pp * pp);
    }
    var out = { x: x, lw: w.map(Math.log) };
    _ghCache[n] = out;
    return out;
  }
  // Quadrature levels (nodes per dimension) by dimension: [coarse, fine]; the fine level is reported.
  var LEVELS = { 1: [21, 41], 2: [11, 17], 3: [9, 13], 4: [7, 11], 5: [7, 11] };
  var PRUNE = 32;
  var INFLATE = 1;                      // drop nodes whose GH weight is below e^-32 of the largest

  // AGHQ on an integrand given on the log scale. Returns log integral and the integrand-weighted means of
  // each function in moments(x) -> array.
  function _aghqAt(logf, mode, L, logDetL, n, moments) {
    var d = mode.length, gh = gaussHermite(n), terms = [], mvals = [], z = new Array(d), lwMax = 0, i;
    var lw0 = gh.lw[(n - 1) >> 1]; for (i = 0; i < n; i++) if (gh.lw[i] > lw0) lw0 = gh.lw[i];
    lwMax = d * lw0;
    var SQ2 = Math.SQRT2;
    (function rec(level, lwSum, zz) {
      if (level === d) {
        var x = mode.slice(), q, r;
        for (q = 0; q < d; q++) { var s = 0; for (r = 0; r <= q; r++) s += L[q][r] * z[r]; x[q] += SQ2 * s; }
        var lf = logf(x);
        if (lf === -Infinity) return;
        terms.push(lwSum + zz + lf);
        if (moments) mvals.push(moments(x));
        return;
      }
      for (var a = 0; a < n; a++) {
        var nl = lwSum + gh.lw[a];
        if (nl < lwMax - PRUNE) continue;
        z[level] = gh.x[a];
        rec(level + 1, nl, zz + gh.x[a] * gh.x[a]);
      }
    })(0, 0, 0);
    var lz = _lse(terms), out = { log: logDetL + 0.5 * d * Math.LN2 + lz, nodes: terms.length };
    if (moments && terms.length) {
      var nm = mvals[0].length, acc = new Array(nm).fill(0);
      for (i = 0; i < terms.length; i++) { var wgt = Math.exp(terms[i] - lz); for (var j = 0; j < nm; j++) acc[j] += wgt * mvals[i][j]; }
      out.moments = acc;
    }
    return out;
  }
  function integrate(logf, x0, moments, levels, single) {
    var d = x0.length;
    if (d === 0) { var v = logf([]); return { log: v, err: 0, moments: moments ? moments([]) : null, ok: isFinite(v), mode: [] }; }
    var opt = maximize(logf, x0);
    if (!isFinite(opt.f)) return { ok: false, reason: "posterior mode not found" };
    var H = _hess(logf, opt.x, opt.f), negH = H.map(function (r) { return r.map(function (v) { return -v; }); });
    var S = _inverse(negH);
    var L = S && _chol(S.map(function (row) { return row.map(function (v) { return v * INFLATE * INFLATE; }); }));
    if (!L) return { ok: false, reason: "Hessian at the posterior mode is not negative definite" };
    var logDetL = 0; for (var i = 0; i < d; i++) logDetL += Math.log(L[i][i]);
    var lv = levels || LEVELS[d] || LEVELS[5];
    var hi = _aghqAt(logf, opt.x, L, logDetL, lv[1], moments);
    var err = single ? 0 : Math.abs(hi.log - _aghqAt(logf, opt.x, L, logDetL, lv[0], null).log);
    return { log: hi.log, err: err, moments: hi.moments || null, ok: isFinite(hi.log) && isFinite(err),
      mode: opt.x, modeConverged: opt.ok, nodes: hi.nodes };
  }

  /* ---------------------------------------------------------------- per-model integrands */
  // Every prior is mapped to a standard normal: theta = F^{-1}(Phi(zeta)) with F the prior CDF, so the
  // integrand in zeta is phi(zeta) * likelihood. Where the data are uninformative the integrand is then
  // exactly Gaussian, which is what Gauss-Hermite quadrature integrates best.
  //   mu    = muSD * zeta                               (Normal(0, muSD))
  //   tau   = scale / (-log Phi(zeta))                  (InvGamma(1, scale): F(t) = exp(-scale / t))
  //   b     = s * tan(pi/2 * Phi(zeta))                 (Cauchy+(0, s): F(b) = (2/pi) atan(b / s))
  //   omega : omega_1 = 1, omega_{m+1} = omega_m * u_m with u_m ~ Beta(J - m, 1) independent, which is the
  //           cumulative unit-Dirichlet prior (uniform on 1 >= omega_2 >= ... >= omega_J >= 0);
  //           u_m = Phi(zeta)^(1 / (J - m)).
  function _lphi(z) { return -0.5 * LN2PI - 0.5 * z * z; }
  function _tauFromZ(z, scale) { return scale / (-logPhi(z)); }
  function _halfCauchyFromZ(z, s) { return z < 0 ? s * Math.tan(0.5 * Math.PI * pnorm(z)) : s / Math.tan(0.5 * Math.PI * pnorm(-z)); }
  function _modelIntegrand(model, yi, sei, vi, pr) {
    var k = yi.length, e = model.effect, h = model.hetero, x0 = [], wf = model.wf;
    var wmean = 0, wsum = 0; for (var i = 0; i < k; i++) { wmean += yi[i] / vi[i]; wsum += 1 / vi[i]; } wmean /= wsum;
    if (model.kind === "none" || model.kind === "PET" || model.kind === "PEESE") {
      var reg = model.kind === "PET" ? sei : model.kind === "PEESE" ? vi : null;
      var bScale = model.kind === "PET" ? pr.petScale : pr.peeseScale;
      if (h) x0.push(0);
      if (reg) x0.push(0);
      var r = new Array(k), s2 = new Array(k);
      var core = function (x) {
        var p = 0, tau2 = 0, lp = 0, b = 0, j;
        if (h) { var zt = x[p++], tau = _tauFromZ(zt, pr.tauScale); tau2 = tau * tau; lp += _lphi(zt); }
        if (reg) { var zb = x[p++]; b = _halfCauchyFromZ(zb, bScale); lp += _lphi(zb); }
        for (j = 0; j < k; j++) { r[j] = yi[j] - (reg ? b * reg[j] : 0); s2[j] = vi[j] + tau2; }
        if (!(isFinite(tau2) && isFinite(b))) return { l: -Infinity, m1: 0, m2: 0 };
        if (e) { var mi = _muIntegrated(r, s2, pr.muSD); return { l: lp + mi.l, m1: mi.m, m2: mi.v + mi.m * mi.m }; }
        var ll = 0; for (j = 0; j < k; j++) ll += -0.5 * LN2PI - 0.5 * Math.log(s2[j]) - 0.5 * r[j] * r[j] / s2[j];
        return { l: lp + ll, m1: 0, m2: 0 };
      };
      return { x0: x0, outerIdx: x0.length ? 0 : -1, logf: function (x) { return core(x).l; }, moments: function (x) { var c = core(x); return [c.m1, c.m2]; } };
    }
    // weight-function model: x = [zeta_mu?, zeta_tau?, zeta_1 .. zeta_{J-1}]
    var thr = _thresholds(wf), idx = intervalIndex(yi, sei, wf), J = thr.length + 1;
    if (e) x0.push(wmean / pr.muSD);
    if (h) x0.push(0);
    for (var q = 1; q < J; q++) x0.push(0);
    var logOm = new Array(J);
    var wfLogf = function (x) {
      var p = 0, mu = 0, tau2 = 0, lp = 0;
      if (e) { var zm = x[p++]; mu = pr.muSD * zm; lp += _lphi(zm); }
      if (h) { var zt = x[p++], tau = _tauFromZ(zt, pr.tauScale); tau2 = tau * tau; lp += _lphi(zt); if (!isFinite(tau2)) return -Infinity; }
      logOm[0] = 0;
      for (var m = 1; m < J; m++) { var zo = x[p++]; lp += _lphi(zo); logOm[m] = logOm[m - 1] + logPhi(zo) / (J - m); }
      return lp + _logLikWF(yi, vi, sei, idx, thr, wf.sides, mu, tau2, logOm);
    };
    return {
      x0: x0, outerIdx: h ? (e ? 1 : 0) : (e ? 1 : 0), logf: wfLogf,
      moments: function (x) { var mu = e ? pr.muSD * x[0] : 0; return [mu, mu * mu]; }
    };
  }
  /* ---------------------------------------------------------------- models with heterogeneity */
  // The joint Gaussian approximation is weakest along tau, so models with heterogeneity are integrated in two
  // stages: an outer trapezoid rule over the normal score z of tau (the integrand is smooth and decays on both
  // sides; the trapezoid rule converges spectrally for such functions), and at each z an inner integral over the
  // other parameters by AGHQ (or in closed form). The outer step h starts at the curvature scale and is
  // halved until two successive rules agree within OUTER_TOL on the log scale (at most OUTER_HALVINGS times).
  // Error estimate = |log T_h - log T_{h/2}| (last halving) + the inner coarse-vs-fine difference at the centre.
  var OUTER_TOL = 1e-4, OUTER_HALVINGS = 4, OUTER_DROP = 18;
  var NEST_MAX_INNER = 2;            // inner remainders of up to 2 dimensions are themselves nested trapezoids
  var INNER_LEVELS = { 1: [21, 41], 2: [9, 13], 3: [7, 11], 4: [7, 9] };
  // 1-D Newton ascent with central differences and step halving (cheaper than maximize() for the many inner calls).
  function _max1d(f, x0) {
    var x = x0[0], fx = f([x]), h = 1e-4, it;
    if (!isFinite(fx)) { var o = maximize(f, x0); return o; }
    for (it = 0; it < 100; it++) {
      var fp = f([x + h]), fm = f([x - h]), g = (fp - fm) / (2 * h), H = (fp - 2 * fx + fm) / (h * h);
      var step = (H < 0 && isFinite(H)) ? -g / H : (g > 0 ? 1 : -1);
      if (step > 2) step = 2; if (step < -2) step = -2;
      var fn = f([x + step]), tries = 0;
      while (!(fn >= fx) && tries++ < 40) { step /= 2; fn = f([x + step]); }
      if (!(fn >= fx)) break;
      x += step; fx = fn;
      if (Math.abs(step) < 1e-9) break;
    }
    return { x: [x], f: fx, ok: true };
  }
  function integrateModel(spec, levels) {
    var inLv = (levels && levels.inner) || INNER_LEVELS;
    return _nested(spec.logf, spec.x0, spec.moments, spec.outerIdx, (levels && levels[spec.x0.length]) || null, inLv);
  }
  // Outer trapezoid over coordinate oi (none: oi < 0 -> plain AGHQ); inner over the other coordinates:
  // nothing (1-D), a nested 1-D trapezoid (2-D), or AGHQ (3-D and more).
  function _nested(logf, x0, moments, oi, lv, inLv) {
    var d = x0.length;
    if (d === 0 || oi < 0) return integrate(logf, x0, moments, lv);
    var dIn = d - 1;
    function full(z, xr) { var x = xr.slice(0, oi); x.push(z); return x.concat(xr.slice(oi)); }
    var jm = d === 1 ? _max1d(logf, x0) : maximize(logf, x0);
    if (!isFinite(jm.f)) return { ok: false, reason: "posterior mode not found" };
    var warm = jm.x.filter(function (_, j) { return j !== oi; }), z0 = jm.x[oi];
    function inner(z, single) {
      var lf = function (xr) { return logf(full(z, xr)); };
      var mo = moments ? function (xr) { return moments(full(z, xr)); } : null, r;
      if (dIn === 0) { var v = lf([]); r = { log: v, err: 0, moments: mo ? mo([]) : null, ok: v === v, mode: [] }; if (v === -Infinity) r.ok = true; }
      else if (dIn <= NEST_MAX_INNER) r = _nested(lf, warm, mo, 0, null, inLv);
      else r = integrate(lf, warm, mo, inLv[dIn] || null, single);
      if (r.ok && r.mode && r.mode.length && r.log > -Infinity) warm = r.mode;
      return r.ok ? r : { log: -Infinity, moments: null, ok: false, reason: r.reason };
    }
    var centre = inner(z0, false);
    if (!centre.ok || !isFinite(centre.log)) return { ok: false, reason: centre.reason || "inner integral failed at the posterior mode" };
    var cache = {}; cache[z0] = centre;
    function G(z) { if (!(z in cache)) cache[z] = inner(z, true); return cache[z]; }
    var dz = 0.05, curv = (2 * centre.log - G(z0 + dz).log - G(z0 - dz).log) / (dz * dz);
    var s = (curv > 0 && isFinite(curv)) ? 1 / Math.sqrt(curv) : 1; s = Math.min(Math.max(s, 1e-3), 1);
    var h = s, gmax = centre.log, lo = 0, hi = 0, j, g;
    for (j = 1; j < 4000; j++) { g = G(z0 + j * h).log; if (g > gmax) gmax = g; hi = j; if (!(g >= gmax - OUTER_DROP)) break; }
    for (j = 1; j < 4000; j++) { g = G(z0 - j * h).log; if (g > gmax) gmax = g; lo = -j; if (!(g >= gmax - OUTER_DROP)) break; }
    function rule(step, sub) {          // trapezoid over z0 + i*step for i in [lo*sub, hi*sub]
      var terms = [], m1 = 0, m2 = 0, i;
      for (i = lo * sub; i <= hi * sub; i++) terms.push(G(z0 + i * step).log);
      var lz = _lse(terms);
      for (i = lo * sub; i <= hi * sub; i++) { var r = G(z0 + i * step), w = Math.exp(r.log - lz); if (w > 0 && r.moments) { m1 += w * r.moments[0]; m2 += w * r.moments[1]; } }
      return { log: lz + Math.log(step), m: [m1, m2] };
    }
    var prev = rule(h, 1), cur = prev, sub = 1, outerErr = Infinity;
    for (var it = 0; it < OUTER_HALVINGS; it++) {
      sub *= 2; cur = rule(h / sub, sub); outerErr = Math.abs(cur.log - prev.log);
      if (outerErr < OUTER_TOL) break;
      prev = cur;
    }
    var err = outerErr + (centre.err || 0);
    return { log: cur.log, err: err, moments: cur.m, ok: isFinite(cur.log) && isFinite(err), mode: jm.x, nodes: Object.keys(cache).length };
  }
  /* ---------------------------------------------------------------- the ensemble */
  var MAX_ERR = 0.05;
  // psmaStart / psmaStep / psmaFinish compute the ensemble one model at a time (the page uses them to stay
  // responsive and to cancel when the data change); psma() runs the three in one go. Results are identical.
  function psmaStart(yi, sei, opts) {
    opts = opts || {};
    if (!Array.isArray(yi) || !Array.isArray(sei) || yi.length !== sei.length) throw new Error("yi and sei must be arrays of equal length");
    var k = yi.length;
    if (k < 3) throw new Error("the publication-bias ensemble needs at least 3 studies (k = " + k + ")");
    for (var i = 0; i < k; i++) {
      if (!(typeof yi[i] === "number" && isFinite(yi[i]))) throw new Error("effect " + (i + 1) + " is not a finite number");
      if (!(typeof sei[i] === "number" && isFinite(sei[i]) && sei[i] > 0)) throw new Error("SE " + (i + 1) + " must be finite and positive");
      var v = sei[i] * sei[i]; if (!(isFinite(v) && v > 0 && isFinite(1 / v))) throw new Error("SE " + (i + 1) + " is outside the supported numerical range");
    }
    var pr = {}; Object.keys(DEFAULT_PRIORS).forEach(function (key) { pr[key] = opts[key] != null ? opts[key] : DEFAULT_PRIORS[key]; });
    return { yi: yi.slice(), sei: sei.slice(), vi: sei.map(function (s) { return s * s; }), k: k, pr: pr, opts: opts,
      models: buildModels(), next: 0, failed: [] };
  }
  function psmaStep(st) {
    var mdl = st.models[st.next++];
    var spec = _modelIntegrand(mdl, st.yi, st.sei, st.vi, st.pr);
    var nEval = 0, lf0 = spec.logf; spec.logf = function (x) { nEval++; return lf0(x); };
    var t0 = Date.now(), r = integrateModel(spec, st.opts.levels || null); mdl.ms = Date.now() - t0; mdl.evals = nEval;
    mdl.dim = spec.x0.length;
    if (!r.ok) { mdl.logML = NaN; mdl.err = NaN; st.failed.push(mdl.bias + "/effect " + mdl.effect + "/hetero " + mdl.hetero + ": " + (r.reason || "non-finite")); }
    else {
      mdl.logML = r.log; mdl.err = r.err; mdl.nodes = r.nodes || 0; mdl.muMean = r.moments ? r.moments[0] : 0; mdl.muSecond = r.moments ? r.moments[1] : 0;
      if (r.err > MAX_ERR) st.failed.push(mdl.bias + "/effect " + mdl.effect + "/hetero " + mdl.hetero + ": quadrature error estimate " + r.err.toExponential(2) + " exceeds " + MAX_ERR);
    }
    return st.next < st.models.length;
  }
  function psmaFinish(st) {
    var models = st.models, k = st.k, pr = st.pr;
    if (st.next < models.length) throw new Error("ensemble not complete");
    if (st.failed.length) { var er = new Error("not computed: " + st.failed.join("; ")); er.models = models; throw er; }    var lp = models.map(function (m) { return m.logML + Math.log(m.prior); }), lZ = _lse(lp);
    models.forEach(function (m, j) { m.postProb = Math.exp(lp[j] - lZ); m.logPost = lp[j] - lZ; });
    function inclusion(pred) {
      var a = [], b = [], pa = 0, pb = 0;
      models.forEach(function (m, j) { if (pred(m)) { a.push(lp[j]); pa += m.prior; } else { b.push(lp[j]); pb += m.prior; } });
      var logBf = _lse(a) - _lse(b) - (Math.log(pa) - Math.log(pb));
      return { prior: pa, post: Math.exp(_lse(a) - lZ), logBf: logBf, bf: Math.exp(logBf) };
    }
    var inc = {
      effect: inclusion(function (m) { return m.effect === 1; }),
      hetero: inclusion(function (m) { return m.hetero === 1; }),
      bias: inclusion(function (m) { return m.kind !== "none"; })
    };
    var mu1 = 0, mu2 = 0, c1 = 0, c2 = 0, pe = 0, maxErr = 0;
    models.forEach(function (m) {
      mu1 += m.postProb * m.muMean; mu2 += m.postProb * m.muSecond; maxErr = Math.max(maxErr, m.err);
      if (m.effect) { c1 += m.postProb * m.muMean; c2 += m.postProb * m.muSecond; pe += m.postProb; }
    });
    return {
      k: k, priors: pr, models: models, inclusion: inc,
      muMA: mu1, muSD: Math.sqrt(Math.max(0, mu2 - mu1 * mu1)),
      muCond: pe > 0 ? c1 / pe : NaN, muCondSD: pe > 0 ? Math.sqrt(Math.max(0, c2 / pe - (c1 / pe) * (c1 / pe))) : NaN,
      maxErr: maxErr, logBfErrBound: 2 * maxErr
    };
  }
  function psma(yi, sei, opts) {
    var st = psmaStart(yi, sei, opts);
    while (psmaStep(st)) { /* next model */ }
    return psmaFinish(st);
  }

  /* ---------------------------------------------------------------- frequentist ML checks */
  // ML fit of a step-function selection model (metafor::selmodel type = "stepfun" convention: omega_1 = 1,
  // other weights free and positive; tau2 >= 0). Refuses when an interval holds no observed p-value: the
  // weight of that interval then has its likelihood supremum at the boundary 0 and no finite MLE exists.
  function stepML(yi, sei, wf) {
    var counts = intervalCounts(yi, sei, wf), J = counts.length;
    var empty = []; counts.forEach(function (c, j) { if (c === 0) empty.push(j); });
    if (empty.length) {
      var lab = function (j) { var lo = j === 0 ? 0 : wf.steps[j - 1], hi = j === J - 1 ? 1 : wf.steps[j]; return "(" + lo + ", " + hi + "]"; };
      return { refused: true, counts: counts, reason: "no observed " + (wf.sides === 2 ? "two" : "one") + "-sided p-value in interval " + empty.map(lab).join(", ") + ": its selection weight is not identified (the likelihood increases toward weight 0, so no finite MLE exists)" };
    }
    // Fit in units of the median standard error and map back: starts and optimiser tolerances are absolute, so in raw
    // units the same data on a small scale missed the best optimum (Codex #800).
    var idx = intervalIndex(yi, sei, wf), ss = sei.slice().sort(function (a, b) { return a - b; }), unit = ss[Math.floor(ss.length / 2)];
    yi = yi.map(function (y) { return y / unit; }); sei = sei.map(function (s) { return s / unit; });
    var vi = sei.map(function (s) { return s * s; }), thr = _thresholds(wf);
    var wmean = 0, wsum = 0; for (var i = 0; i < yi.length; i++) { wmean += yi[i] / vi[i]; wsum += 1 / vi[i]; } wmean /= wsum;
    function llFree(x, withTau) {         // x = [mu, (eta), logdelta_2..]
      var p = 0, mu = x[p++], tau2 = withTau ? Math.exp(2 * x[p++]) : 0, lo = [0];
      for (var m = 1; m < J; m++) lo.push(x[p++]);
      return _logLikWF(yi, vi, sei, idx, thr, wf.sides, mu, tau2, lo);
    }
    // Several starts (mu, tau, log-weights): the likelihood can have local maxima, and one start missed a better
    // admissible fit (Codex #800). Only converged candidates are compared; the best of them is reported.
    var ys = yi.slice().sort(function (a, b) { return a - b; }), sdY = 0;
    for (i = 0; i < yi.length; i++) sdY += (yi[i] - wmean) * (yi[i] - wmean); sdY = Math.sqrt(sdY / Math.max(1, yi.length - 1));
    var muStarts = [wmean, ys[0], ys[ys.length - 1], ys[Math.floor(ys.length / 2)], 0];
    var tauStarts = [0.1, Math.max(sdY, 1e-3), 0.01 + 0.5 * sdY], dStarts = [0, -1, -3];
    var cands = [];
    muStarts.forEach(function (mu0) { dStarts.forEach(function (d0) {
      var base = [mu0]; for (var m = 1; m < J; m++) base.push(d0);
      var fe = maximize(function (x) { return llFree(x, false); }, base);
      if (fe.ok) cands.push({ f: fe.f, mu: fe.x[0], tau2: 0, ld: fe.x.slice(1) });
      tauStarts.forEach(function (t0) {
        var re = maximize(function (x) { return llFree(x, true); }, [mu0, Math.log(t0)].concat(base.slice(1)));
        if (re.ok) cands.push({ f: re.f, mu: re.x[0], tau2: Math.exp(2 * re.x[1]), ld: re.x.slice(2) });
      });
    }); });
    if (!cands.length) return { refused: true, counts: counts, reason: "the likelihood maximisation did not converge from any start" };
    var best = cands.reduce(function (a, b) { return b.f > a.f + 1e-12 ? b : a; });
    var tau2 = best.tau2 > 1e-12 ? best.tau2 : 0;
    var delta = [1]; for (var mm = 0; mm < J - 1; mm++) delta.push(Math.exp(best.ld[mm]));
    return { refused: false, counts: counts, mu: best.mu * unit, tau2: tau2 * unit * unit, delta: delta, logLik: best.f - yi.length * Math.log(unit), converged: true, starts: cands.length };
  }
  // Fixed-effect PET / PEESE fitted by maximising the normal likelihood y_i ~ N(b0 + b1 x_i, se_i^2) with
  // x = se (PET) or se^2 (PEESE): its maximiser is the classic weighted least-squares fit.
  function regML(yi, sei, type) {
    var x = type === "PEESE" ? sei.map(function (s) { return s * s; }) : sei.slice();
    var f = function (b) { var ll = 0; for (var i = 0; i < yi.length; i++) { var r = yi[i] - b[0] - b[1] * x[i]; ll += -0.5 * LN2PI - Math.log(sei[i]) - 0.5 * r * r / (sei[i] * sei[i]); } return ll; };
    var o = maximize(f, [0, 0], { gtol: 1e-9 });
    return { b0: o.x[0], b1: o.x[1], logLik: o.f, converged: o.ok };
  }

  var api = {
    psma: psma, psmaStart: psmaStart, psmaStep: psmaStep, psmaFinish: psmaFinish, stepML: stepML, regML: regML, logLikWF: logLikWF, buildModels: buildModels,
    intervalCounts: intervalCounts, intervalIndex: intervalIndex,
    WEIGHT_FUNCTIONS: WEIGHT_FUNCTIONS, DEFAULT_PRIORS: DEFAULT_PRIORS, LEVELS: LEVELS, MAX_ERR: MAX_ERR,
    _pnorm: pnorm, _logPhi: logPhi, _qnorm: qnorm, _gaussHermite: gaussHermite, _integrate: integrate,
    _maximize: maximize, _muIntegrated: _muIntegrated, _integrateModel: integrateModel
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRoBMAPSMA = api;
})(typeof window !== "undefined" ? window : globalThis);
