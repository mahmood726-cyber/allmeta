/* shared/andrews-kasy.js — Andrews & Kasy (2019) publication-probability model.
 *
 * The meta-study estimator of Andrews I, Kasy M. "Identification of and
 * correction for publication bias". Am Econ Rev 2019;109(8):2766-2794, as
 * implemented in the authors' own code (github.com/maxkasy/MetaStudiesApp,
 * metastudies_estimation() with model = "normal").
 *
 * Model. Latent studies have true effects Theta* ~ N(mu, tau^2) and estimates
 * X* | Theta* ~ N(Theta*, sigma^2). A latent study is published with
 * probability proportional to p(Z), Z = X/sigma, where p(.) is a step function
 * with jumps at the given cutoffs:
 *
 *   symmetric = true    p depends on |Z|; cutoffs are positive, ascending
 *                       (for example [1.96]); the cells are
 *                       [0, c1), [c1, c2), ..., [cK, Inf)
 *   symmetric = false   p depends on Z; cutoffs are ascending and may be
 *                       negative (for example [-1.96, 0, 1.96]); the cells are
 *                       (-Inf, c1), [c1, c2), ..., [cK, Inf)
 *
 * The last cell (the most significant, largest Z) is normally the reference, with
 * publication probability 1; the others carry relative publication
 * probabilities beta_1..beta_K. For a published study
 *
 *   log L_i = log beta_{j(i)} + log dnorm(X_i; mu, sigma_i^2 + tau^2)
 *             - log sum_m beta_m P(Z* in cell m | mu, tau, sigma_i)
 *
 * and (mu, tau, beta) are estimated by maximum likelihood. With asymmetric
 * cutoffs this is the Hedges / Vevea-Hedges step-function selection model
 * (metafor::selmodel(type = "stepfun"), weightr::weightfunct) in a different
 * parametrisation; the symmetric form ties the two tails together.
 *
 * What this module does differently from the published code, on purpose:
 *
 *   - Derivatives are exact (analytic gradient and Hessian). The published
 *     code differentiates numerically with a fixed step of 1e-6, which leaves
 *     about four to six correct digits in its standard errors.
 *   - The maximum is found by a damped Newton iteration from several starting
 *     points, and the fit reports whether the starts agree. The published code
 *     runs nlminb once from (mu, tau, beta) = (0, 1, 1).
 *   - Boundary estimates are treated as such. tau = 0, and beta = 0 for a
 *     cell that holds no study, are not interior maxima, so the sandwich
 *     formula does not apply to them: they are reported without a standard
 *     error and the other standard errors are computed with them held fixed.
 *     The published code reports a standard error of exactly 0 for tau at the
 *     boundary and an inverse-Hessian standard error for an empty cell.
 *   - For an asymmetric fit with an empty last cell and an occupied first
 *     cell, the first cell is the reference instead, by fitting mirrored data.
 *     If neither reference cell is occupied the fit is refused, instead of
 *     being run to the optimiser's iteration limit.
 *   - Cell probabilities are computed from the smaller tail, so the
 *     likelihood stays accurate (and finite) far from the data, where
 *     pnorm(b) - pnorm(a) returns 0 and the published likelihood becomes NaN.
 *   - A start whose mean runs away from the data (the likelihood of a
 *     truncated normal can increase for ever in that direction when a cell is
 *     empty) is not taken as the estimate; the finite maximum is reported and
 *     `unboundedDirection` is set. If there is no finite maximum the fit is
 *     refused.
 *
 * Standard errors: `se` are the misspecification-robust (sandwich) standard
 * errors the published code reports, n * H^-1 Cov(score) H^-1 with the
 * n/(n-1) covariance of the centred per-study scores; `seModel` are the
 * inverse-Hessian standard errors (what metafor::selmodel reports).
 *
 * Browser (window.AlmAndrewsKasy) and Node (module.exports). Pure functions.
 * Uses R's own pnorm / dnorm / qnorm from shared/copas-core.js.
 */
(function (global) {
  "use strict";

  var CC = global.AlmCopasCore;
  if (!CC && typeof require === "function") {
    try { CC = require("./copas-core.js"); } catch (e) { CC = null; }
  }
  if (!CC) throw new Error("shared/andrews-kasy.js needs shared/copas-core.js loaded first");
  var pnorm = CC.pnorm, dnorm = CC.dnorm, qnorm = CC.qnorm;
  var LOG_SQRT_2PI = 0.918938533204672741780329736406;

  function isFin(x) { return typeof x === "number" && isFinite(x); }

  // Derivatives in (mu, t), t = tau^2, s^2 = sigma^2 + t, of Phi(u) at
  // u = (c*sigma - mu)/s. An infinite c contributes nothing.
  function edge(c, sigma, mu, s2) {
    if (c === Infinity || c === -Infinity) return { u: c, m: 0, t: 0, mm: 0, mt: 0, tt: 0 };
    var s = Math.sqrt(s2), u = (c * sigma - mu) / s, f = dnorm(u);
    return {
      u: u,
      m: -f / s,
      t: -f * u / (2 * s2),
      mm: -u * f / s2,
      mt: f * (1 - u * u) / (2 * s2 * s),
      tt: f * u * (3 - u * u) / (4 * s2 * s2)
    };
  }

  // P(a < U < b) for a standard normal U, from whichever tail is the small
  // one, so that a cell far out in a tail keeps its relative accuracy
  // (pnorm(b) - pnorm(a) loses it as both approach 1).
  function between(a, b) {
    if (b <= 0) return pnorm(b) - pnorm(a);
    if (a >= 0) return pnorm(-a) - pnorm(-b);
    return 1 - pnorm(a) - pnorm(-b);
  }

  // Probability that Z* = X*/sigma falls in lo <= Z* < hi, with derivatives.
  function interval(lo, hi, sigma, mu, s2) {
    var A = edge(lo, sigma, mu, s2), B = edge(hi, sigma, mu, s2);
    return { F: between(A.u, B.u), m: B.m - A.m, t: B.t - A.t, mm: B.mm - A.mm, mt: B.mt - A.mt, tt: B.tt - A.tt };
  }
  function add(a, b) {
    return { F: a.F + b.F, m: a.m + b.m, t: a.t + b.t, mm: a.mm + b.mm, mt: a.mt + b.mt, tt: a.tt + b.tt };
  }

  // Probability of cell m (0..K) of the step function, with derivatives.
  // Asymmetric: [c_{m-1}, c_m) on Z. Symmetric: the same on |Z|, that is two
  // intervals of Z.
  function cellProb(m, cutoffs, symmetric, sigma, mu, s2) {
    var K = cutoffs.length;
    var lo = m === 0 ? (symmetric ? 0 : -Infinity) : cutoffs[m - 1];
    var hi = m === K ? Infinity : cutoffs[m];
    var P = interval(lo, hi, sigma, mu, s2);
    return symmetric ? add(P, interval(-hi, -lo, sigma, mu, s2)) : P;
  }

  function cellOf(z, cutoffs, symmetric) {
    var T = symmetric ? Math.abs(z) : z, m = 0;
    while (m < cutoffs.length && !(T < cutoffs[m])) m++;
    return m;
  }

  /* Per-study log-likelihood with gradient and Hessian in the natural
   * parameters theta = (mu, t = tau^2, beta_1..beta_K). `want` = 0 values
   * only, 1 adds per-study scores, 2 adds the summed Hessian.
   * Returns { ll, logL[], score[][], H[][] } (log-likelihood, not negated). */
  function evaluate(X, sigma, cells, cutoffs, symmetric, mu, t, beta, want) {
    var n = X.length, K = cutoffs.length, np = 2 + K, i, m, a, b;
    var logL = new Array(n), score = want >= 1 ? [] : null, H = null, ll = 0;
    if (want >= 2) { H = []; for (a = 0; a < np; a++) H.push(new Array(np).fill(0)); }
    for (i = 0; i < n; i++) {
      var s2 = sigma[i] * sigma[i] + t, r = X[i] - mu, j = cells[i];
      var bj = j < K ? beta[j] : 1;
      var N = 0, g = want >= 1 ? new Array(np).fill(0) : null;
      var Nmm = 0, Nmt = 0, Ntt = 0;
      var Pm = want >= 2 ? new Array(K + 1) : null;
      for (m = 0; m <= K; m++) {
        var P = cellProb(m, cutoffs, symmetric, sigma[i], mu, s2), bm = m < K ? beta[m] : 1;
        N += bm * P.F;
        if (want >= 1) {
          g[0] += bm * P.m; g[1] += bm * P.t;
          if (m < K) g[2 + m] = P.F;
        }
        if (want >= 2) { Nmm += bm * P.mm; Nmt += bm * P.mt; Ntt += bm * P.tt; Pm[m] = P; }
      }
      var lphi = -LOG_SQRT_2PI - 0.5 * Math.log(s2) - r * r / (2 * s2);
      // a normaliser that underflows to 0 cannot be evaluated: not a number, never +Inf
      logL[i] = N > 0 ? Math.log(bj) + lphi - Math.log(N) : NaN;
      ll += logL[i];
      if (want >= 1) {
        var sc = new Array(np);
        sc[0] = r / s2 - g[0] / N;
        sc[1] = -1 / (2 * s2) + r * r / (2 * s2 * s2) - g[1] / N;
        for (m = 0; m < K; m++) sc[2 + m] = (m === j ? 1 / beta[m] : 0) - g[2 + m] / N;
        score.push(sc);
      }
      if (want >= 2) {
        // second derivatives of log N: N_ab/N - N_a N_b / N^2
        var N2 = []; for (a = 0; a < np; a++) N2.push(new Array(np).fill(0));
        N2[0][0] = Nmm; N2[0][1] = N2[1][0] = Nmt; N2[1][1] = Ntt;
        for (m = 0; m < K; m++) {
          N2[0][2 + m] = N2[2 + m][0] = Pm[m].m;
          N2[1][2 + m] = N2[2 + m][1] = Pm[m].t;
        }
        for (a = 0; a < np; a++) for (b = 0; b < np; b++)
          H[a][b] -= N2[a][b] / N - g[a] * g[b] / (N * N);
        H[0][0] += -1 / s2;
        H[0][1] += -r / (s2 * s2); H[1][0] += -r / (s2 * s2);
        H[1][1] += 1 / (2 * s2 * s2) - r * r / (s2 * s2 * s2);
        if (j < K) H[2 + j][2 + j] += -1 / (beta[j] * beta[j]);
      }
    }
    return { ll: ll, logL: logL, score: score, H: H };
  }

  // Cholesky solve of a symmetric positive definite system; null if not PD.
  function cholesky(A) {
    var n = A.length, L = [], i, j, k, sum;
    for (i = 0; i < n; i++) {
      L.push(new Array(n).fill(0));
      for (j = 0; j <= i; j++) {
        sum = A[i][j];
        for (k = 0; k < j; k++) sum -= L[i][k] * L[j][k];
        if (i === j) { if (!(sum > 0) || !isFin(sum)) return null; L[i][i] = Math.sqrt(sum); }
        else L[i][j] = sum / L[j][j];
      }
    }
    return L;
  }
  function cholSolve(L, b) {
    var n = L.length, y = new Array(n), x = new Array(n), i, k, s;
    for (i = 0; i < n; i++) { s = b[i]; for (k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (i = n - 1; i >= 0; i--) { s = y[i]; for (k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
    return x;
  }
  function cholInverse(L) {
    var n = L.length, inv = [], j, e;
    for (j = 0; j < n; j++) inv.push(new Array(n));
    for (j = 0; j < n; j++) {
      e = new Array(n).fill(0); e[j] = 1;
      var col = cholSolve(L, e);
      for (var i = 0; i < n; i++) inv[i][j] = col[i];
    }
    return inv;
  }

  /* Maximise the log-likelihood from one start. Works on
   * x = (mu, t, log beta_free...) with t >= 0 handled as an active bound;
   * `fixed0[m]` marks cells with no study, whose beta is exactly 0.
   * Damped Newton with a Levenberg ridge and backtracking. */
  function climb(X, sigma, cells, cutoffs, symmetric, start, fixed0) {
    var K = cutoffs.length, m, it, a, b;
    var mu = start.mu, t = Math.max(0, start.t), beta = start.beta.slice();
    for (m = 0; m < K; m++) if (fixed0[m]) beta[m] = 0;
    var freeB = []; for (m = 0; m < K; m++) if (!fixed0[m]) freeB.push(m);
    function value(mu_, t_, beta_) {
      var v = evaluate(X, sigma, cells, cutoffs, symmetric, mu_, t_, beta_, 0).ll;
      return isFin(v) ? v : -Infinity;
    }
    var cur = value(mu, t, beta), converged = false, iters = 0, gmax = Infinity;
    for (it = 0; it < 500; it++) {
      iters = it + 1;
      var ev = evaluate(X, sigma, cells, cutoffs, symmetric, mu, t, beta, 2);
      // total gradient in natural parameters
      var g = new Array(2 + K).fill(0);
      for (var i = 0; i < X.length; i++) for (a = 0; a < 2 + K; a++) g[a] += ev.score[i][a];
      // free coordinates: mu, t (unless at the bound and pushed outwards), log beta
      var tFree = !(t === 0 && g[1] <= 0);
      var idx = [0]; if (tFree) idx.push(1);
      for (m = 0; m < freeB.length; m++) idx.push(2 + freeB[m]);
      var nf = idx.length, gx = new Array(nf), Hx = [];
      // chain rule to log beta: d/dlambda = beta d/dbeta
      var scale = idx.map(function (p) { return p >= 2 ? beta[p - 2] : 1; });
      for (a = 0; a < nf; a++) gx[a] = g[idx[a]] * scale[a];
      for (a = 0; a < nf; a++) {
        Hx.push(new Array(nf));
        for (b = 0; b < nf; b++) {
          Hx[a][b] = -ev.H[idx[a]][idx[b]] * scale[a] * scale[b];
          if (a === b && idx[a] >= 2) Hx[a][b] -= gx[a];      // -(beta * dl/dbeta)
        }
      }
      gmax = 0; for (a = 0; a < nf; a++) gmax = Math.max(gmax, Math.abs(gx[a]));
      if (gmax === 0) { converged = true; break; }
      var ridge = 0, step = null, L;
      for (var tries = 0; tries < 60; tries++) {
        var A = Hx.map(function (row, ia) { return row.map(function (v, ib) { return ia === ib ? v + ridge : v; }); });
        L = cholesky(A);
        if (L) { step = cholSolve(L, gx); break; }
        ridge = ridge === 0 ? 1e-6 * (1 + Math.abs(Hx[0][0])) : ridge * 10;
      }
      if (!step) break;
      // Newton decrement: twice the gain a full step is expected to give. It
      // does not depend on the units of the effect, unlike the gradient.
      var dec = 0; for (a = 0; a < nf; a++) dec += gx[a] * step[a];
      if (ridge === 0 && dec < 1e-13) { converged = true; break; }
      var lam = 1, improved = false;
      for (var bt = 0; bt < 60; bt++) {
        var mu1 = mu + lam * step[0], t1 = t, beta1 = beta.slice(), p = 1;
        if (tFree) { t1 = Math.max(0, t + lam * step[1]); p = 2; }
        for (m = 0; m < freeB.length; m++) {
          var d = lam * step[p + m];
          beta1[freeB[m]] = beta[freeB[m]] * Math.exp(Math.max(-30, Math.min(30, d)));
        }
        var v1 = value(mu1, t1, beta1);
        if (v1 > cur) { mu = mu1; t = t1; beta = beta1; cur = v1; improved = true; break; }
        lam /= 2;
      }
      // no representable improvement left along the Newton direction
      if (!improved) { converged = ridge === 0 && dec < 1e-9; break; }
    }
    return { mu: mu, t: t, beta: beta, ll: cur, converged: converged, iterations: iters };
  }

  function sandwich(X, sigma, cells, cutoffs, symmetric, mu, t, beta, fixed0) {
    var n = X.length, K = cutoffs.length, a, b, i, c;
    var ev = evaluate(X, sigma, cells, cutoffs, symmetric, mu, t, beta, 2);
    var free = [0]; if (t > 0) free.push(1);
    for (var m = 0; m < K; m++) if (!fixed0[m]) free.push(2 + m);
    var nf = free.length;
    var A = free.map(function (p) { return free.map(function (q) { return -ev.H[p][q]; }); });
    var L = cholesky(A);
    var out = { free: free, model: null, robust: null, hessian: A };
    if (!L) return out;
    var Ainv = cholInverse(L);
    var mean = new Array(nf).fill(0);
    for (i = 0; i < n; i++) for (a = 0; a < nf; a++) mean[a] += ev.score[i][free[a]] / n;
    var S = []; for (a = 0; a < nf; a++) S.push(new Array(nf).fill(0));
    for (i = 0; i < n; i++) for (a = 0; a < nf; a++) for (b = 0; b < nf; b++)
      S[a][b] += (ev.score[i][free[a]] - mean[a]) * (ev.score[i][free[b]] - mean[b]);
    var f = n / (n - 1);
    var R = []; for (a = 0; a < nf; a++) R.push(new Array(nf).fill(0));
    for (a = 0; a < nf; a++) for (b = 0; b < nf; b++) {
      var s = 0;
      for (c = 0; c < nf; c++) for (var d = 0; d < nf; d++) s += Ainv[a][c] * S[c][d] * Ainv[d][b];
      R[a][b] = f * s;
    }
    // (mu, t, beta) -> (mu, tau, beta): d tau = dt / (2 tau)
    var jac = free.map(function (p) { return p === 1 ? 1 / (2 * Math.sqrt(t)) : 1; });
    function toTau(M) { return M.map(function (row, ia) { return row.map(function (v, ib) { return v * jac[ia] * jac[ib]; }); }); }
    out.model = toTau(Ainv); out.robust = toTau(R);
    return out;
  }

  function unadjustedML(X, sigma) {
    var cells = X.map(function () { return 0; });
    var w = sigma.map(function (s) { return 1 / (s * s); });
    var sw = 0, swx = 0, i; for (i = 0; i < X.length; i++) { sw += w[i]; swx += w[i] * X[i]; }
    var mean = 0; for (i = 0; i < X.length; i++) mean += X[i] / X.length;
    var v = 0; for (i = 0; i < X.length; i++) v += (X[i] - mean) * (X[i] - mean) / X.length;
    var best = null;
    [{ mu: swx / sw, t: 0, beta: [] }, { mu: mean, t: v, beta: [] }].forEach(function (st) {
      var f = climb(X, sigma, cells, [], false, st, []);
      if (!best || f.ll > best.ll) best = f;
    });
    return best;
  }

  /**
   * Cutoffs on the Z scale from two-sided p-value thresholds, as the published
   * app builds them: symmetric -> the positive critical values, ascending;
   * asymmetric -> c(-rev(z), 0, z).
   */
  function cutoffsFromP(pvalues, symmetric) {
    var z = pvalues.map(function (p) { return -qnorm(p / 2); }).sort(function (a, b) { return a - b; });
    z = z.filter(function (v, i) { return i === 0 || v !== z[i - 1]; });
    if (symmetric) return z;
    return z.slice().reverse().map(function (v) { return -v; }).concat([0], z);
  }

  /**
   * Fit the model. X = estimates, sigma = their standard errors.
   * opts: { cutoffs: [..] (Z scale, ascending), symmetric: boolean, level: 0.95 }.
   * Returns { refused, reason } or the fit.
   */
  function fit(X, sigma, opts) {
    opts = opts || {};
    var symmetric = opts.symmetric !== false;
    var level = opts.level === undefined ? 0.95 : opts.level;
    var n = X.length, i, m;
    if (!Array.isArray(X) || !Array.isArray(sigma) || sigma.length !== n)
      return { refused: true, reason: "The estimates and standard errors must be two lists of the same length." };
    for (i = 0; i < n; i++) {
      if (!isFin(X[i]) || !isFin(sigma[i]) || !(sigma[i] > 0))
        return { refused: true, reason: "Study " + (i + 1) + " needs a finite estimate and a standard error above 0." };
    }
    var cutoffs = (opts.cutoffs || [1.959963984540054]).slice();
    if (!cutoffs.length) return { refused: true, reason: "At least one cutoff is needed." };
    for (m = 0; m < cutoffs.length; m++) {
      if (!isFin(cutoffs[m])) return { refused: true, reason: "Every cutoff must be a finite number." };
      if (m > 0 && !(cutoffs[m] > cutoffs[m - 1])) return { refused: true, reason: "The cutoffs must be strictly increasing." };
      if (symmetric && !(cutoffs[m] > 0)) return { refused: true, reason: "With a symmetric publication probability every cutoff must be above 0." };
    }
    var K = cutoffs.length;
    if (n < K + 3)
      return { refused: true, reason: "The model has " + (K + 2) + " parameters; at least " + (K + 3) + " studies are needed and " + n + " were given." };
    // opts._cells: internal, the cell of each study when fit() calls itself on the mirrored data (below).
    var cells = opts._cells || X.map(function (x, ix) { return cellOf(x / sigma[ix], cutoffs, symmetric); });
    var counts = new Array(K + 1).fill(0); cells.forEach(function (c) { counts[c]++; });
    // Publication depending on the sign of z, no study in the top cell but some in the bottom one (the
    // significant results are all negative). The model is the same model under z -> -z, with the
    // bottom cell as the reference, so fit that and report it on the scale of the data as entered.
    if (!symmetric && counts[K] === 0 && counts[0] > 0 && !opts._cells)
      return mirroredFit(X, sigma, cutoffs, cells, level);
    if (counts[K] === 0)
      return { refused: true, counts: counts,
        reason: "No study falls in the reference cell (the most significant one), so the relative publication probabilities have no finite maximum-likelihood estimate. Use a lower cutoff." };
    if (counts[K] === n)
      return { refused: true, counts: counts,
        reason: "Every study falls in the reference cell, so nothing identifies the publication probability of the other cells. Use a higher cutoff." };
    var fixed0 = counts.slice(0, K).map(function (c) { return c === 0; });

    var un = unadjustedML(X, sigma);
    var ones = new Array(K).fill(1);
    var mean = 0; for (i = 0; i < n; i++) mean += X[i] / n;
    var varX = 0; for (i = 0; i < n; i++) varX += (X[i] - mean) * (X[i] - mean) / n;
    var starts = [
      { mu: un.mu, t: un.t, beta: ones },                         // unadjusted ML
      { mu: 0, t: 1, beta: ones },                                // the published code's start
      { mu: mean, t: varX, beta: ones },
      { mu: un.mu / 2, t: Math.max(un.t, varX / 4), beta: ones.map(function () { return 0.2; }) },
      { mu: 0, t: Math.max(un.t, varX), beta: ones.map(function () { return 0.05; }) },
      { mu: un.mu, t: 0, beta: ones.map(function () { return 3; }) }
    ];
    var fits = starts.map(function (st) { return climb(X, sigma, cells, cutoffs, symmetric, st, fixed0); });
    // A start that runs away. When a cell holds no study the model is a
    // truncated normal, and a truncated normal can always be imitated by one
    // whose mean is far outside the data with a very large spread: the
    // likelihood then creeps upwards for ever as mu goes to +-infinity and has
    // no maximum in that direction. Such a start is not an estimate. It is
    // recognised by not converging, or by ending with the mean further from
    // every observed estimate than ten times the spread of the data.
    var minX = Math.min.apply(null, X), maxX = Math.max.apply(null, X);
    var reach = 10 * (maxX - minX + Math.max.apply(null, sigma));
    function ranAway(f) { return !f.converged || !isFin(f.ll) || f.mu < minX - reach || f.mu > maxX + reach; }
    var best = null, runaway = null;
    fits.forEach(function (f) {
      if (ranAway(f)) { if (isFin(f.ll) && (!runaway || f.ll > runaway.ll)) runaway = f; return; }
      if (!best || f.ll > best.ll) best = f;
    });
    if (!best)
      return { refused: true, counts: counts,
        reason: "The likelihood has no finite maximum for these data: it keeps increasing as the mean moves away from the data. This happens when the studies cannot tell selection from a shifted, widely spread distribution of effects, usually because a cell holds no study." };
    var distinct = 0;
    fits.forEach(function (f) { if (!ranAway(f) && best.ll - f.ll > 1e-6) distinct++; });
    var unbounded = !!(runaway && runaway.ll > best.ll + 1e-6);

    var tau = Math.sqrt(best.t);
    var sw = sandwich(X, sigma, cells, cutoffs, symmetric, best.mu, best.t, best.beta, fixed0);
    var np = 2 + K, se = new Array(np).fill(NaN), seModel = new Array(np).fill(NaN);
    if (sw.robust) sw.free.forEach(function (p, a) {
      se[p] = Math.sqrt(sw.robust[a][a]); seModel[p] = Math.sqrt(sw.model[a][a]);
    });
    var z = qnorm(1 - (1 - level) / 2);
    var boundary = [];
    if (best.t === 0) boundary.push("tau");
    for (m = 0; m < K; m++) if (fixed0[m]) boundary.push("beta" + (m + 1));

    var labels = [];
    for (m = 0; m <= K; m++) {
      var lo = m === 0 ? (symmetric ? 0 : -Infinity) : cutoffs[m - 1];
      var hi = m === K ? Infinity : cutoffs[m];
      labels.push({ lower: lo, upper: hi });
    }
    // Test of no selection (every relative publication probability equal to 1): one
    // degree of freedom per cell beside the reference. A cell without studies, whose
    // probability is estimated at 0, counts as well: the value tested, 1, is not on
    // the boundary, so the reference distribution keeps all K degrees of freedom
    // (as metafor::selmodel has it). Counting only the interior estimates made the
    // p-value too small whenever a cell was empty.
    var estimated = K;
    var lrt = 2 * (best.ll - un.ll);
    return {
      refused: false, method: "andrews-kasy", model: "normal",
      referenceCell: K, mirrored: false,
      symmetric: symmetric, cutoffs: cutoffs, level: level, k: n,
      mu: best.mu, tau: tau, tau2: best.t, beta: best.beta.concat([1]),
      se: { mu: se[0], tau: se[1], beta: se.slice(2).concat([NaN]) },
      seModel: { mu: seModel[0], tau: seModel[1], beta: seModel.slice(2).concat([NaN]) },
      ci: [best.mu - z * se[0], best.mu + z * se[0]],
      cells: labels.map(function (l, ix) {
        return { lower: l.lower, upper: l.upper, studies: counts[ix],
                 beta: ix < K ? best.beta[ix] : 1,
                 se: ix < K ? se[2 + ix] : NaN,
                 reference: ix === K, boundary: ix < K && fixed0[ix] };
      }),
      logLik: best.ll, converged: best.converged, iterations: best.iterations,
      boundary: boundary, otherMaxima: distinct, unboundedDirection: unbounded,
      startLogLik: fits.map(function (f) { return f.ll; }),
      vcov: sw.robust, vcovModel: sw.model, vcovOrder: sw.free.map(function (p) { return p === 0 ? "mu" : p === 1 ? "tau" : "beta" + (p - 1); }),
      unadjusted: { mu: un.mu, tau: Math.sqrt(un.t), logLik: un.ll },
      lrt: { statistic: lrt, df: estimated, p: estimated > 0 ? pchisqUpper(Math.max(0, lrt), estimated) : NaN }
    };
  }

  /* The asymmetric fit when the reference has to be the BOTTOM cell. Fits (-X, cutoffs reversed and
   * negated), with each study kept in the mirror image of its own cell (so a z exactly on a cutoff stays
   * where cellOf() put it), and maps every result back: the mean and its covariances change sign, the
   * cells come back in the order of the cutoffs as given, and the reference is cells[0]. */
  function mirroredFit(X, sigma, cutoffs, cells, level) {
    var K = cutoffs.length;
    var f = fit(X.map(function (x) { return -x; }), sigma, {
      cutoffs: cutoffs.slice().reverse().map(function (c) { return c === 0 ? 0 : -c; }),
      symmetric: false, level: level, _cells: cells.map(function (c) { return K - c; })
    });
    if (f.refused) {
      if (f.counts) f.counts = f.counts.slice().reverse();
      return f;
    }
    function rev(a) { return a.slice().reverse(); }
    function name(nm) { var q = /^beta(\d+)$/.exec(nm); return q ? "beta" + (K - (Number(q[1]) - 1) + 1) : nm; }
    function flip(M) {
      if (!M) return M;
      return M.map(function (row, a) {
        return row.map(function (v, b) { return ((f.vcovOrder[a] === "mu") !== (f.vcovOrder[b] === "mu")) ? -v : v; });
      });
    }
    var out = {};
    for (var key in f) out[key] = f[key];
    out.cutoffs = cutoffs.slice();
    out.mu = -f.mu; out.ci = [-f.ci[1], -f.ci[0]];
    out.beta = rev(f.beta);
    out.se = { mu: f.se.mu, tau: f.se.tau, beta: rev(f.se.beta) };
    out.seModel = { mu: f.seModel.mu, tau: f.seModel.tau, beta: rev(f.seModel.beta) };
    out.cells = rev(f.cells).map(function (cell, c) {
      var o = {}; for (var k2 in cell) o[k2] = cell[k2];
      o.lower = c === 0 ? -Infinity : cutoffs[c - 1]; o.upper = c === K ? Infinity : cutoffs[c];
      return o;
    });
    out.boundary = f.boundary.map(name);
    out.vcov = flip(f.vcov); out.vcovModel = flip(f.vcovModel); out.vcovOrder = f.vcovOrder.map(name);
    out.unadjusted = { mu: -f.unadjusted.mu, tau: f.unadjusted.tau, logLik: f.unadjusted.logLik };
    out.referenceCell = 0; out.mirrored = true;
    return out;
  }

  // Upper tail of chi-square, integer df (closed forms; no subtraction from 1).
  function pchisqUpper(x, df) {
    if (!(x > 0)) return 1;
    var k, term, sum;
    if (df % 2 === 0) {
      term = 1; sum = 1;
      for (k = 1; k < df / 2; k++) { term *= (x / 2) / k; sum += term; }
      return Math.exp(-x / 2) * sum;
    }
    var q = 2 * pnorm(-Math.sqrt(x));
    term = Math.sqrt(2 * x / Math.PI) * Math.exp(-x / 2); sum = 0;
    for (k = 1; k <= (df - 1) / 2; k++) { sum += term; term *= x / (2 * k + 1); }
    return q + sum;
  }

  /** Log-likelihood (sum and per study) at given parameters; beta without the reference 1. */
  function logLik(X, sigma, opts, mu, tau, beta) {
    var symmetric = opts.symmetric !== false, cutoffs = opts.cutoffs;
    var cells = X.map(function (x, ix) { return cellOf(x / sigma[ix], cutoffs, symmetric); });
    return evaluate(X, sigma, cells, cutoffs, symmetric, mu, tau * tau, beta, 2);
  }

  var api = { fit: fit, cutoffsFromP: cutoffsFromP, logLik: logLik, cellOf: cellOf, pchisqUpper: pchisqUpper };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmAndrewsKasy = api;
})(typeof window !== "undefined" ? window : globalThis);
