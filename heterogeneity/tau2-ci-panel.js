/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: CompQuadForm (GPL (>= 2)); metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* heterogeneity/tau2-ci-panel.js -- confidence intervals for tau^2 (and tau, I^2, H) by four methods.
 *
 * The page's frozen output gives the tau^2 / I^2 interval by the Q-profile method only. This panel adds the other
 * intervals that R offers for a pairwise random-effects model, computed beside (never instead of) the frozen cards:
 *
 *   QP  Q-profile (Viechtbauer 2007). Numbers come from the page's own shared/heterogeneity-ci.js (AlmHetCI.qProfileCI),
 *       so they are the page's existing Q-profile CI exactly; the panel adds metafor's bound flags ("<", ">").
 *       R: meta::metagen(method.tau.ci = "QP") = metafor::confint(rma(yi, vi, method = <estimator>), type = "QP").
 *   BJ  Biggerstaff & Jackson (2008): generalised Q with weights 1/v_i, whose null distribution at a given tau^2 is a
 *       weighted sum of chi^2_1 variables (weights = eigenvalues of S P S), evaluated by Farebrother's algorithm.
 *       R: meta::metagen(method.tau.ci = "BJ") = confint(rma(yi, vi, weights = 1/vi, method = "GENQ")).
 *   J   Jackson (2013): the same with weights 1/se_i.
 *       R: meta::metagen(method.tau.ci = "J")  = confint(rma(yi, vi, weights = 1/sqrt(vi), method = "GENQ")).
 *   PL  profile likelihood for REML or ML: {tau^2 : -2 (ll(tau^2) - ll(tau^2_hat)) <= qchisq(0.95, 1)}.
 *       R: metafor::confint(rma(yi, vi, method = "REML" | "ML"), type = "PL"). meta 8.3 metagen() offers "PL" only for
 *       three-level models; for a two-level model it silently uses "QP" ("J" when method.tau = "DL").
 *
 * Edge conventions follow metafor 4.8 confint.rma.uni: the search interval is [tau2.min, tau2.max] with
 * tau2.min = min(0, tau2_hat) and tau2.max = max(100, 10 * tau2_hat); a bound at an end of that interval is flagged
 * "<" or ">" (when both bounds fall below 0 the CI is the null set, shown as "<0; <0"). The panel always reports the
 * exact Q-profile root (as the page's frozen card does); where R would stop at tau2.max it says so.
 * I^2 and H^2 limits are the metafor transforms of the tau^2 limits (I^2 = 100 tau^2 / (s^2 + tau^2), H^2 = tau^2 / s^2 + 1,
 * s^2 = Higgins-Thompson typical within-study variance). meta's own printed I^2 and H intervals use, by default
 * (method.I2 = "Q"), the Higgins & Thompson (2002) test-based interval from Q, whatever method.tau.ci is; both are shown.
 *
 * The Farebrother routine is a line-by-line port of Algorithm AS 204 (Farebrother 1984) as called by
 * CompQuadForm::farebrother() 1.4.4 (mode = 1, maxit = 1e5, eps = 1e-10), including its failure codes: when
 * the algorithm fails (ifault != 0, e.g. its leading coefficient underflows for large k), R silently uses the value
 * it returns; the panel reports the same value but marks the bound as unreliable.
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmTau2CI); the DOM panel mounts
 * only in a browser page that has #tau2ci-mount.
 */
(function (global) {
  "use strict";

  var Z975 = 1.959963984540054;          // qnorm(0.975)
  var CRIT_PL = 3.841458820694124;       // qchisq(0.95, 1)
  var DBL_EPS = 2.220446049250313e-16;

  function deps() {
    var core = global.AlmMaCore, het = global.AlmHetCI;
    if ((!core || !het) && typeof require === "function") {
      if (!core) core = require("../shared/ma-core.js");
      if (!het) het = require("../shared/heterogeneity-ci.js");
    }
    return { core: core, het: het };
  }

  // ---------------------------------------------------------------- P(chi^2_1 < z), double precision
  // Regularised lower incomplete gamma P(1/2, x) with x = z/2 (Gamma(1/2) = sqrt(pi)).
  function pchisq1(z) {
    if (!(z > 0)) return 0;
    var x = z / 2, a = 0.5, lpre = -x + a * Math.log(x) - 0.5723649429247001; // log Gamma(1/2)
    if (x < a + 1) {
      var sum = 1 / a, term = sum;
      for (var n = 1; n < 1000; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; }
      return Math.min(1, sum * Math.exp(lpre));
    }
    var b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (var i = 1; i < 1000; i++) {
      var an = -i * (i - a);
      b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-17) break;
    }
    return 1 - Math.exp(lpre) * h;
  }

  // ---------------------------------------------------------------- AS 204 (Farebrother 1984): P(sum lambda_i chi^2_{h_i}(delta_i) < c)
  // Returns {res, dnsty, ifault} exactly as the C routine "ruben" in CompQuadForm.
  function ruben(lambda, mult, delta, c, mode, maxit, eps, maxWork) {
    var n = lambda.length, i, j, m, k;
    var LNSPI2 = 0.22579135264472744; // log(sqrt(pi/2))
    var out = { res: 0, dnsty: 0, ifault: 0 };
    if (n < 1 || !(c > 0) || maxit < 1 || !(eps > 0)) { out.res = -2; out.ifault = 2; return out; }
    var tol = -200.0;
    var gamma = new Array(n), theta = new Array(n), a = [], b = [];
    var sum = lambda[0], bbeta = sum, hold, hold2, sum1;
    for (i = 1; i <= n; i++) {
      hold = lambda[i - 1];
      if (!(hold > 0) || mult[i - 1] < 1 || delta[i - 1] < 0) { out.res = -7; out.ifault = -i; return out; }
      if (bbeta > hold) bbeta = hold;
      if (sum < hold) sum = hold;
    }
    if (mode > 0) bbeta = mode * bbeta;
    else bbeta = 2 / (1 / bbeta + 1 / sum);
    k = 0; sum = 1; sum1 = 0;
    for (i = 1; i <= n; i++) {
      hold = bbeta / lambda[i - 1];
      gamma[i - 1] = 1 - hold;
      sum = sum * Math.pow(hold, mult[i - 1]);
      sum1 = sum1 + delta[i - 1];
      k = k + mult[i - 1];
      theta[i - 1] = 1;
    }
    var ao = Math.exp(0.5 * (Math.log(sum) - sum1));
    if (ao <= 0) { out.res = 0; out.dnsty = 0; out.ifault = 1; return out; }
    var z = c / bbeta, lans, dans, pans;
    if (k % 2 === 0) { i = 2; lans = -0.5 * z; dans = Math.exp(lans); pans = 1 - dans; }
    else { i = 1; lans = -0.5 * (z + Math.log(z)) - LNSPI2; dans = Math.exp(lans); pans = pchisq1(z); }
    k = k - 2;
    for (j = i; j <= k; j += 2) {
      if (lans < tol) { lans = lans + Math.log(z / j); dans = Math.exp(lans); }
      else dans = dans * z / j;
      pans = pans - dans;
    }
    var prbty = pans, dnsty = dans, eps2 = eps / ao, aoinv = 1 / ao;
    sum = aoinv - 1;
    var converged = false, work = 0;
    for (m = 1; m <= maxit; m++) {
      // Not in AS 204: an optional cap on the O(m^2) work, so a browser never spends minutes on one evaluation.
      work += n + m;
      if (maxWork && work > maxWork) { out.res = NaN; out.ifault = "work"; return out; }
      sum1 = 0;
      for (i = 1; i <= n; i++) {
        hold = theta[i - 1];
        hold2 = hold * gamma[i - 1];
        theta[i - 1] = hold2;
        sum1 = sum1 + hold2 * mult[i - 1] + m * delta[i - 1] * (hold - hold2);
      }
      sum1 = 0.5 * sum1;
      b[m - 1] = sum1;
      for (i = m - 1; i >= 1; i--) sum1 = sum1 + b[i - 1] * a[m - i - 1];
      a[m - 1] = sum1 / m;
      sum1 = a[m - 1];
      k = k + 2;
      if (lans < tol) { lans = lans + Math.log(z / k); dans = Math.exp(lans); }
      else dans = dans * z / k;
      pans = pans - dans;
      sum = sum - sum1;
      dnsty = dnsty + dans * sum1;
      sum1 = pans * sum1;
      prbty = prbty + sum1;
      if (prbty < -aoinv) { out.res = -3; out.ifault = 3; return out; }
      if (Math.abs(pans * sum) < eps2 && Math.abs(sum1) < eps2) { converged = true; break; }
    }
    var ifault = converged ? 0 : 4;
    dnsty = ao * dnsty / (bbeta + bbeta);
    prbty = ao * prbty;
    if (prbty < 0 || prbty > 1) ifault = ifault + 5;
    else if (dnsty < 0) ifault = ifault + 6;
    out.res = prbty; out.dnsty = dnsty; out.ifault = ifault;
    return out;
  }

  // CompQuadForm::farebrother(q, lambda): Qq = P(Q > q) = 1 - ruben(...)
  function farebrother(q, lambda, opts) {
    opts = opts || {};
    var r = lambda.length, h = [], d = [];
    for (var i = 0; i < r; i++) { h.push(1); d.push(0); }
    var o = ruben(lambda, h, d, q, opts.mode == null ? 1 : opts.mode, opts.maxit || 100000, opts.eps || 1e-10, opts.maxWork);
    if (o.ifault === "work") throw new RangeError("Farebrother series exceeded the work limit");
    return { Qq: 1 - o.res, ifault: o.ifault, dnsty: o.dnsty };
  }

  // ---------------------------------------------------------------- eigenvalues of S P S (generalised Q at tau^2)
  // P = A - a a' / sum(a), S = diag(sqrt(v + tau^2)). S P S = diag(dd) - u u' / s with dd_i = a_i (v_i + tau^2),
  // u_i = a_i sqrt(v_i + tau^2), s = sum(a): a rank-one downdate of a diagonal matrix. Its eigenvalues are 0 (eigenvector
  // S^-1 1), each repeated pole (multiplicity - 1), and one root of the secular equation
  // 1 - sum_j c_j / (d_j - lambda) = 0 in each gap between distinct poles. Returns the k - 1 non-null eigenvalues
  // in decreasing order (R: eigen(S %*% P %*% S, symmetric = TRUE)$values[seq_len(k - 1)]).
  function genqEigen(vi, a, tau2) {
    var k = vi.length, s = 0, i;
    for (i = 0; i < k; i++) s += a[i];
    var items = [];
    for (i = 0; i < k; i++) items.push({ d: a[i] * (vi[i] + tau2), c: a[i] * a[i] * (vi[i] + tau2) / s });
    items.sort(function (x, y) { return x.d - y.d; });
    var poles = [], wts = [], out = [];
    for (i = 0; i < k; i++) {
      if (poles.length && items[i].d === poles[poles.length - 1]) { wts[wts.length - 1] += items[i].c; out.push(items[i].d); }
      else { poles.push(items[i].d); wts.push(items[i].c); }
    }
    var n = poles.length, shifted = new Float64Array(n);
    for (var g = 0; g + 1 < n; g++) {
      var dl = poles[g], du = poles[g + 1];
      // decide which pole is nearer the root, then solve in the shifted variable mu = lambda - origin
      var mid = dl + (du - dl) / 2, fm = 1;
      for (i = 0; i < n; i++) fm -= wts[i] / (poles[i] - mid);
      var origin = fm >= 0 ? du : dl, lo, hi;
      for (i = 0; i < n; i++) shifted[i] = poles[i] - origin;
      if (fm >= 0) { lo = mid - du; hi = 0; } else { lo = 0; hi = mid - dl; }
      var mu = (lo + hi) / 2;
      for (var it = 0; it < 200; it++) {
        var f = 1, fp = 0;
        for (i = 0; i < n; i++) { var den = shifted[i] - mu; f -= wts[i] / den; fp -= wts[i] / (den * den); }
        if (f > 0) lo = mu; else if (f < 0) hi = mu; else break;
        var nm = mu - f / fp;
        if (!(nm > lo && nm < hi)) nm = lo + (hi - lo) / 2;
        if (Math.abs(nm - mu) <= 2 * DBL_EPS * Math.abs(origin + nm) || hi - lo <= 2 * DBL_EPS * Math.abs(origin + mu)) { mu = nm; break; }
        mu = nm;
      }
      out.push(origin + mu);
    }
    out.sort(function (x, y) { return y - x; });
    return out;
  }

  // ---------------------------------------------------------------- Brent root finder (R's zeroin, as used by uniroot)
  function zeroin(f, ax, bx, fa, fb, tol, maxit) {
    var a = ax, b = bx, c = a, fc = fa, iter = maxit + 1;
    if (fa === 0) return { root: a, iter: 0 };
    if (fb === 0) return { root: b, iter: 0 };
    while (iter--) {
      var prevStep = b - a, tolAct, p, q, newStep;
      if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
      tolAct = 2 * DBL_EPS * Math.abs(b) + tol / 2;
      newStep = (c - b) / 2;
      if (Math.abs(newStep) <= tolAct || fb === 0) return { root: b, iter: maxit - iter };
      if (Math.abs(prevStep) >= tolAct && Math.abs(fa) > Math.abs(fb)) {
        var t1, cb = c - b, t2;
        if (a === c) { t1 = fb / fa; p = cb * t1; q = 1 - t1; }
        else { q = fa / fc; t1 = fb / fc; t2 = fb / fa; p = t2 * (cb * q * (q - t1) - (b - a) * (t1 - 1)); q = (q - 1) * (t1 - 1) * (t2 - 1); }
        if (p > 0) q = -q; else p = -p;
        if (p < (0.75 * cb * q - Math.abs(tolAct * q) / 2) && p < Math.abs(prevStep * q / 2)) newStep = p / q;
      }
      if (Math.abs(newStep) < tolAct) newStep = newStep > 0 ? tolAct : -tolAct;
      a = b; fa = fb; b += newStep; fb = f(b);
      if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) { c = a; fc = fa; }
    }
    return { root: b, iter: -1 };
  }
  // uniroot(f, c(lower, upper)): NA (null) when the end values do not have opposite signs or do not converge.
  function uniroot(f, lower, upper, tol) {
    var fl = f(lower), fu = f(upper);
    if (!(isFinite(fl) && isFinite(fu)) || fl * fu > 0) return null;
    var r = zeroin(f, lower, upper, fl, fu, tol == null ? 0 : tol, 1000);
    return r.iter < 0 ? null : r.root;
  }

  // ---------------------------------------------------------------- helpers
  function prep(studies) {
    var yi = [], vi = [], se = [];
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i], v = s.v != null ? s.v : s.se * s.se;
      yi.push(s.est); vi.push(v); se.push(s.se != null ? s.se : Math.sqrt(v));
    }
    return { yi: yi, vi: vi, se: se, k: yi.length };
  }
  function typicalVar(vi) { // metafor x$vt (Higgins-Thompson s^2)
    var sw = 0, cross = 0, k = vi.length;
    for (var i = 0; i < k; i++) { var w = 1 / vi[i]; cross += w * sw; sw += w; }
    return (k - 1) / (2 * (cross / sw));
  }
  function genQ(yi, vi, t2) {
    var sw = 0, swy = 0, k = yi.length, i;
    for (i = 0; i < k; i++) { var w = 1 / (vi[i] + t2); sw += w; swy += w * yi[i]; }
    var mu = swy / sw, Q = 0;
    for (i = 0; i < k; i++) { var w2 = 1 / (vi[i] + t2); Q += w2 * (yi[i] - mu) * (yi[i] - mu); }
    return Q;
  }
  var ESTIMATORS = { REML: "tau2REML", ML: "tau2ML", PM: "tau2PM", EB: "tau2PM", DL: "tau2DL", HE: "tau2HE", SJ: "tau2SJ", HS: "tau2HS" };
  function tau2Hat(d, est) {
    var fn = deps().core[ESTIMATORS[est]];
    if (!fn) throw new Error("Unknown tau^2 estimator " + est);
    return fn(d.yi, d.vi);
  }
  function limitsFromTau2(r, vt) { // metafor's derived rows
    function tr(t) { return t == null || !isFinite(t) ? null : t; }
    var lb = tr(r.tau2Lo), ub = tr(r.tau2Hi);
    return {
      tauLo: lb == null || lb < 0 ? null : Math.sqrt(lb), tauHi: ub == null || ub < 0 ? null : Math.sqrt(ub),
      I2Lo: lb == null ? null : 100 * lb / (vt + lb), I2Hi: ub == null ? null : 100 * ub / (vt + ub),
      H2Lo: lb == null ? null : lb / vt + 1, H2Hi: ub == null ? null : ub / vt + 1
    };
  }

  // ---------------------------------------------------------------- QP (page numbers + metafor flags)
  function qpCI(d, studies, tau2hat) {
    var het = deps().het;
    var page = het.qProfileCI(studies);
    var df = d.k - 1;
    var critL = het.chiSqQuantile(0.025, df), critU = het.chiSqQuantile(0.975, df);
    var tmin = Math.min(0, tau2hat), tmax = Math.max(100, tau2hat * 10, tmin * 10);
    var Qmin = genQ(d.yi, d.vi, tmin), Qmax = genQ(d.yi, d.vi, tmax);
    var r = { method: "QP", tau2Lo: page.tau2Lo, tau2Hi: page.tau2Hi, lbSign: "", ubSign: "", ciNull: false,
      tau2min: tmin, tau2max: tmax, beyondMax: false, pageQP: page };
    if (Qmin < critL) { r.lbSign = "<"; r.ubSign = "<"; r.ciNull = tmin <= 0; }
    else if (Qmax > critL) { r.ubSign = ">"; r.beyondMax = true; }
    if (Qmax > critU) { r.lbSign = ">"; r.ubSign = ">"; r.beyondMax = true; }
    return r;
  }

  // ---------------------------------------------------------------- GENQ (BJ / J): metafor confint(type = "genq")
  function genqFit(d, weights) {
    var k = d.k, a = d.vi.map(function (v, i) { return weights === "BJ" ? 1 / v : 1 / d.se[i]; });
    var sa = 0, say = 0, i;
    for (i = 0; i < k; i++) { sa += a[i]; say += a[i] * d.yi[i]; }
    var ybar = say / sa, Q = 0, trP = 0, trPV = 0;
    for (i = 0; i < k; i++) {
      Q += a[i] * (d.yi[i] - ybar) * (d.yi[i] - ybar);
      trP += a[i] - a[i] * a[i] / sa;
      trPV += a[i] * d.vi[i] - a[i] * a[i] * d.vi[i] / sa;
    }
    var tau2 = Math.max(0, (Q - trPV) / trP); // rma(method = "GENQ") point estimate, truncated at tau2.min = 0
    return { a: a, Q: Q, tau2: tau2 };
  }
  // opts.maxWork caps Farebrother's work per evaluation (default 5e8 terms, about a second); past it the CI is not
  // computed (r.workLimit). R has no such cap: for very large k (here k > 1000) one evaluation can take minutes and
  // CompQuadForm then returns failure codes (ifault 1 or 4) anyway.
  function genqCI(d, weights, alpha, opts) {
    alpha = alpha == null ? 0.05 : alpha;
    opts = opts || {};
    if (opts.maxWork === undefined) opts = { maxWork: 5e8 };
    var fit = genqFit(d, weights), faults = [];
    var tmin = Math.min(0, fit.tau2), tmax = Math.max(100, fit.tau2 * 10, tmin * 10);
    function Qq(t) {
      // Q = 0 (identical estimates): P(Q(tau^2) > 0) = 1 exactly for every tau^2. AS 204 rejects c <= 0 (ifault 2, Qq = 3),
      // which would give the same null set but flag it as a Farebrother failure.
      if (!(fit.Q > 0)) return 1;
      var fb = farebrother(fit.Q, genqEigen(d.vi, fit.a, t), opts);
      if (fb.ifault !== 0) faults.push({ tau2: t, ifault: fb.ifault, Qq: fb.Qq });
      return fb.Qq;
    }
    var r = { method: weights, tau2Lo: null, tau2Hi: null, lbSign: "", ubSign: "", ciNull: false, tau2min: tmin, tau2max: tmax,
      genqTau2: fit.tau2, genqQ: fit.Q };
    var Gmax, Gmin;
    try { r = genqSearch(r); } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      r.tau2Lo = null; r.tau2Hi = null; r.lbSign = ""; r.ubSign = ""; r.ciNull = false; r.workLimit = true;
    }
    function genqSearch(r) {
    Gmax = Qq(tmax); Gmin = Qq(tmin);
    if (Gmin > 1 - alpha / 2) { r.tau2Lo = tmin; r.tau2Hi = tmin; r.lbSign = "<"; r.ubSign = "<"; if (tmin <= 0) r.ciNull = true; }
    else if (Gmax < 1 - alpha / 2) { r.tau2Hi = tmax; r.ubSign = ">"; }
    else r.tau2Hi = uniroot(function (t) { return (1 - Qq(t)) - alpha / 2; }, tmin, tmax);
    if (Gmax < alpha / 2) { r.tau2Lo = tmax; r.tau2Hi = tmax; r.lbSign = ">"; r.ubSign = ">"; }
    else if (Gmin > alpha / 2) { r.tau2Lo = tmin; if (tmin > 0) r.lbSign = "<"; }
    else r.tau2Lo = uniroot(function (t) { return Qq(t) - alpha / 2; }, tmin, tmax);
    return r;
    }
    r.faults = faults;
    // A bound is unreliable when Farebrother failed at an evaluation that could have decided it: one within a factor
    // of 2 of the bound (or at the bound itself). ifault 5 with a probability a hair outside [0, 1] is rounding in a
    // far tail (Qq ~ 0 or 1) and is not counted.
    function near(t, bnd) { return bnd != null && (bnd === 0 ? t === 0 : t >= bnd / 2 && t <= bnd * 2); }
    r.unreliable = faults.some(function (x) {
      if (x.ifault === 5 && x.Qq > -1e-6 && x.Qq < 1 + 1e-6) return false;
      return near(x.tau2, r.tau2Lo) || near(x.tau2, r.tau2Hi);
    });
    return r;
  }

  // ---------------------------------------------------------------- PL: metafor confint(type = "PL") for ML / REML
  function logLik(d, t2, restricted) {
    var k = d.k, sw = 0, swy = 0, sl = 0, i;
    for (i = 0; i < k; i++) { var v = d.vi[i] + t2, w = 1 / v; sw += w; swy += w * d.yi[i]; sl += Math.log(v); }
    var mu = swy / sw, rss = 0;
    for (i = 0; i < k; i++) rss += (d.yi[i] - mu) * (d.yi[i] - mu) / (d.vi[i] + t2);
    var ll = -0.5 * (sl + rss);
    return restricted ? ll - 0.5 * Math.log(sw) : ll;
  }
  function plCI(d, est) {
    var restricted = est === "REML", that = tau2Hat(d, est);
    var tmin = Math.min(0, that), tmax = Math.max(100, that * 10, tmin * 10), llHat = logLik(d, that, restricted);
    function obj(t) { return -2 * (logLik(d, t, restricted) - llHat) - CRIT_PL; }
    var r = { method: "PL-" + est, tau2Lo: null, tau2Hi: null, lbSign: "", ubSign: "", ciNull: false, tau2min: tmin, tau2max: tmax, tau2: that };
    var fl = obj(tmin);
    if (fl < 0) { r.tau2Lo = tmin; if (tmin > 0) r.lbSign = "<"; }
    else r.tau2Lo = uniroot(obj, tmin, that);
    var fu = obj(tmax);
    if (fu < 0) { r.tau2Hi = tmax; r.ubSign = ">"; }
    else r.tau2Hi = uniroot(obj, that, tmax);
    return r;
  }

  // ---------------------------------------------------------------- meta's Q-based (Higgins-Thompson) I^2 and H
  function metaIH(d) {
    var k = d.k, sw = 0, swy = 0, i;
    for (i = 0; i < k; i++) { var w = 1 / (d.se[i] * d.se[i]); sw += w; swy += w * d.yi[i]; }
    var m = swy / sw, Q = 0;
    for (i = 0; i < k; i++) Q += (d.yi[i] - m) * (d.yi[i] - m) / (d.se[i] * d.se[i]);
    var H = k > 1 ? Math.sqrt(Q / (k - 1)) : NaN, selogH;
    if (Q > k) selogH = k >= 2 ? 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3)) : NaN;
    else selogH = k > 2 ? Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) * (k - 2)))) : NaN;
    var te = Math.log(Math.max(H, 1));
    var Hte = Math.exp(te), Hlo = Math.max(Math.exp(te - Z975 * selogH), 1), Hhi = Math.max(Math.exp(te + Z975 * selogH), 1);
    if (isNaN(selogH)) { Hlo = NaN; Hhi = NaN; }
    function i2(h) { return (h * h - 1) / (h * h); }
    return { Q: Q, k: k, H: Hte, Hlo: Hlo, Hhi: Hhi, I2: i2(Hte), I2lo: i2(Hlo), I2hi: i2(Hhi) };
  }

  // ---------------------------------------------------------------- all methods
  var METHODS = ["QP", "BJ", "J", "PL-REML", "PL-ML"];
  function compute(studies, opts) {
    opts = opts || {};
    var est = opts.estimator || "REML", methods = opts.methods || METHODS;
    var d = prep(studies);
    if (d.k < 2) throw new Error("Need at least 2 studies.");
    var vt = typicalVar(d.vi), that = tau2Hat(d, est), ih = metaIH(d);
    var rows = methods.map(function (m) {
      var r;
      if (m === "QP") { r = qpCI(d, studies, that); r.tau2 = that; r.estimator = est; }
      else if (m === "BJ" || m === "J") { r = genqCI(d, m); r.tau2 = that; r.estimator = est; }
      else if (m === "PL-REML" || m === "PL-ML") { r = plCI(d, m.slice(3)); r.estimator = m.slice(3); }
      else throw new Error("Unknown method " + m);
      var lim = limitsFromTau2(r, vt);
      for (var key in lim) r[key] = lim[key];
      // metafor estimate column for the model in the R call (GENQ fit for BJ / J)
      var t = (m === "BJ" || m === "J") ? r.genqTau2 : r.tau2;
      r.metaforEst = { tau2: t, tau: Math.sqrt(t), I2: 100 * t / (vt + t), H2: t / vt + 1 };
      r.metaLine = m.indexOf("PL") === 0 ? "not available in meta (metagen has no PL interval for this model)" : metaLine(r, ih);
      r.rCall = rCall(m, est);
      return r;
    });
    return { k: d.k, estimator: est, vt: vt, tau2: that, metaIH: ih, rows: rows, data: d };
  }

  // ---------------------------------------------------------------- meta-style print (print.meta / cathet, default settings)
  function rround(x, dg) { var p = Math.pow(10, dg); return Math.round(x * p) / p; }
  function fixed(x, dg) { return rround(x, dg).toFixed(dg); }
  function formatPT(lab, x, dg) {
    if (x == null || isNaN(x)) return lab + " = NA";
    if (x === 0) return lab + " = 0";
    if (x < 1 / Math.pow(10, dg)) return lab + " < 0." + new Array(dg).join("0") + "1";
    return lab + " = " + fixed(x, dg);
  }
  function pasteCI(lo, hi, dg, slo, shi, unit) {
    var a = lo == null || isNaN(lo) ? "NA" : fixed(lo, dg), b = hi == null || isNaN(hi) ? "NA" : fixed(hi, dg);
    if (a === "NA" || b === "NA") return "";
    return " [" + (slo || "") + a + (unit || "") + "; " + (shi || "") + b + (unit || "") + "]";
  }
  // QP past R's search limit: R prints ">tau2.max", while tau2Lo/tau2Hi here are the exact roots. The R print gets
  // R's capped limits; the table and CSV show the exact roots without R's sign.
  function rCapped(r) {
    var o = Object.assign({}, r);
    if (r.ubSign === ">") { o.tau2Hi = r.tau2max; o.tauHi = Math.sqrt(r.tau2max); }
    if (r.lbSign === ">") { o.tau2Lo = r.tau2max; o.tauLo = Math.sqrt(r.tau2max); }
    return o;
  }
  function shown(r) { return r.beyondMax ? Object.assign({}, r, { lbSign: "", ubSign: "" }) : r; }
  function metaLine(r, ih) {
    if (r.beyondMax) r = rCapped(r);
    // print.meta drops a CI only when its unrounded bounds are both 0 (a CI of tiny non-zero bounds prints [0.0000; 0.0000]).
    var lo14 = r.tau2Lo == null ? NaN : rround(r.tau2Lo, 14), hi14 = r.tau2Hi == null ? NaN : rround(r.tau2Hi, 14);
    var t2 = r.tau2, lo = rround(lo14, 4), hi = rround(hi14, 4);
    var tlo14 = r.tauLo == null ? NaN : rround(r.tauLo, 14), thi14 = r.tauHi == null ? NaN : rround(r.tauHi, 14);
    var tlo = rround(tlo14, 4), thi = rround(thi14, 4);
    var p2ci = !(isNaN(lo) && isNaN(hi)) && !(lo14 === 0 && hi14 === 0);
    var ptci = !(isNaN(tlo) && isNaN(thi)) && !(tlo14 === 0 && thi14 === 0);
    var line1 = " " + formatPT("tau^2", t2, 4) + (p2ci ? pasteCI(lo, hi, 4, r.lbSign, r.ubSign) : "") +
      "; " + formatPT("tau", Math.sqrt(t2), 4) + (ptci ? pasteCI(tlo, thi, 4, r.lbSign, r.ubSign) : "");
    var I2 = rround(100 * ih.I2, 1), lI2 = rround(100 * ih.I2lo, 1), uI2 = rround(100 * ih.I2hi, 1);
    var pci = ((ih.Q > ih.k && ih.k >= 2) || (ih.Q <= ih.k && ih.k > 2)) && !(isNaN(lI2) || isNaN(uI2)) && lI2 !== uI2;
    var H = rround(ih.H, 2), lH = rround(ih.Hlo, 2), uH = rround(ih.Hhi, 2);
    if (!isNaN(lH) && !isNaN(uH) && lH === uH) { lH = NaN; uH = NaN; }
    var line2 = " I^2 = " + (isNaN(I2) ? "NA" : I2.toFixed(1) + "%") + (pci ? pasteCI(lI2, uI2, 1, "", "", "%") : "") +
      "; H = " + (isNaN(H) ? "NA" : H.toFixed(2)) + (pci && !isNaN(lH) && !isNaN(uH) ? pasteCI(lH, uH, 2) : "");
    return (p2ci || ptci) ? line1 + "\n" + line2 : line1 + ";" + line2;
  }

  // R calls that reproduce the page: rma() and confint() get tight controls (tol scaled to the data). Two limits of R itself
  // are stated in the script: confint() does not pass tol to uniroot() for GENQ (BJ / J), and metagen() takes none.
  var RMA_CTL = 'control = list(threshold = tol, maxiter = 10000)', CI_CTL = 'control = list(tol = tol, maxiter = 10000)';
  function rCall(m, est) {
    if (m === "QP" || m === "BJ" || m === "J")
      return 'meta::metagen(TE, seTE, method.tau = "' + est + '", method.tau.ci = "' + m + '")\n' +
        (m === "QP" ? 'confint(metafor::rma(yi = TE, sei = seTE, method = "' + est + '", ' + RMA_CTL + '), type = "QP", ' + CI_CTL + ')'
          : '# confint() ignores tol for GENQ: uniroot() default tol (.Machine$double.eps^0.25, ~1.2e-4 absolute)\n' +
            'confint(metafor::rma(yi = TE, sei = seTE, weights = ' + (m === "BJ" ? "1/seTE^2" : "1/seTE") + ', method = "GENQ"))');
    var e = m.slice(3);
    return '# meta 8.3 metagen() has no two-level "PL" (it uses "QP", or "J" when method.tau = "DL"); metafor:\n' +
      'confint(metafor::rma(yi = TE, sei = seTE, method = "' + e + '", ' + RMA_CTL + '), type = "PL", ' + CI_CTL + ')';
  }
  function rScript(studies, res) {
    var d = prep(studies);
    var head = "TE <- c(" + d.yi.map(String).join(", ") + ")\nseTE <- c(" + d.se.map(String).join(", ") + ")\n" +
      "tol <- 1e-12 * max(1, diff(range(TE))^2, max(seTE^2))\n" +
      "# meta::metagen() solves tau^2 limits with uniroot()'s default tol (.Machine$double.eps^0.25, ~1.2e-4 absolute);\n" +
      "# the page solves them to machine precision, so meta's limits can differ from the page's by up to that.\n";
    return head + res.rows.map(function (r) { return "# " + r.method + "\n" + r.rCall; }).join("\n");
  }
  function num(x) { return x == null || !isFinite(x) ? "NA" : String(x); }
  function toCSV(res) {
    var head = ["method", "estimator", "tau2", "tau2_lb_sign", "tau2_lb", "tau2_ub_sign", "tau2_ub", "tau_lb", "tau_ub",
      "I2_pct_lb_metafor", "I2_pct_ub_metafor", "H2_lb_metafor", "H2_ub_metafor", "I2_meta_Q", "I2_meta_lb", "I2_meta_ub",
      "H_meta", "H_meta_lb", "H_meta_ub", "tau2_search_max", "farebrother_faults"];
    var ih = res.metaIH;
    var lines = [head.join(",")].concat(res.rows.map(function (r) {
      r = shown(r);
      return [r.method, r.estimator, num(r.tau2), r.lbSign, num(r.tau2Lo), r.ubSign, num(r.tau2Hi), num(r.tauLo), num(r.tauHi),
        num(r.I2Lo), num(r.I2Hi), num(r.H2Lo), num(r.H2Hi), num(100 * ih.I2), num(100 * ih.I2lo), num(100 * ih.I2hi),
        num(ih.H), num(ih.Hlo), num(ih.Hhi), num(r.tau2max), r.faults ? r.faults.length : 0].join(",");
    }));
    return lines.join("\n") + "\n";
  }

  var api = { compute: compute, qpCI: qpCI, genqCI: genqCI, plCI: plCI, metaIH: metaIH, farebrother: farebrother, ruben: ruben,
    genqEigen: genqEigen, uniroot: uniroot, metaLine: metaLine, rScript: rScript, toCSV: toCSV, prep: prep, METHODS: METHODS,
    pchisq1: pchisq1 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTau2CI = api;

  // ---------------------------------------------------------------- DOM panel
  if (typeof document === "undefined") return;
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  // As on the main cards: a non-zero value that 4 decimals would show with fewer than two significant digits is followed by its scientific form.
  function f4(x, sign) { return x == null || !isFinite(x) ? "NA" : (sign || "") + x.toFixed(4) + (x !== 0 && Math.abs(x) < 0.00095 ? " (= " + x.toExponential(2) + ")" : ""); }
  function mount() {
    var host = document.getElementById("tau2ci-mount");
    if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    host.innerHTML =
      '<section class="tau2ci-panel" data-alm-noautosave aria-labelledby="tau2ci-title" style="margin-top:1rem;border-top:1px solid var(--border,#ccc);padding-top:0.6rem">' +
      '<h3 id="tau2ci-title" style="margin:0 0 0.3rem">τ² confidence intervals: four methods (QP, BJ, J, PL)</h3>' +
      '<p class="hint">Adds the Biggerstaff-Jackson, Jackson and profile-likelihood intervals that R offers beside the page\'s Q-profile CI (unchanged above). Uses the studies of the last analysis run.</p>' +
      '<fieldset><legend>Methods</legend>' +
      METHODS.map(function (m) { return '<label style="display:inline-flex;gap:0.25rem;align-items:center;margin-right:0.8rem"><input type="checkbox" class="t2ci-method" value="' + m + '" checked> ' + m + '</label>'; }).join("") +
      '</fieldset>' +
      '<label><span class="lbl">τ² point estimator (meta method.tau; sets QP/BJ/J point and search range)</span> <select id="t2ci-estimator" aria-label="tau squared point estimator for the CI panel">' +
      ["REML", "ML", "PM", "EB", "DL", "HE", "SJ", "HS"].map(function (e) { return '<option value="' + e + '">' + e + '</option>'; }).join("") +
      '</select></label> ' +
      '<button type="button" id="t2ci-run">Compute τ² CIs</button> <button type="button" id="t2ci-csv" disabled>Download CSV</button>' +
      '<div id="t2ci-status" role="status" aria-live="polite" class="hint"></div>' +
      '<div id="t2ci-out"></div></section>';
    var out = document.getElementById("t2ci-out"), status = document.getElementById("t2ci-status"), csvBtn = document.getElementById("t2ci-csv");
    var last = null;
    function clear(msg) { last = null; out.innerHTML = ""; csvBtn.disabled = true; status.textContent = msg || ""; }
    function current() {
      var stale = document.getElementById("analysis-stale");
      if (stale && !stale.hidden) return null;
      if (!window._almLastFE || !window._almLastFE()) return null;
      return window._almLastStudies ? window._almLastStudies() : null;
    }
    function run() {
      var studies = current();
      if (!studies || studies.length < 2) { clear("Run the analysis first (at least 2 valid studies)."); return; }
      var methods = Array.prototype.slice.call(host.querySelectorAll(".t2ci-method:checked")).map(function (x) { return x.value; });
      if (!methods.length) { clear("Choose at least one method."); return; }
      var est = document.getElementById("t2ci-estimator").value;
      if (est === "DL" && studies.length < 10) { clear("DerSimonian-Laird is not offered for fewer than 10 studies (as in the main analysis)."); return; }
      var res;
      try { res = compute(studies, { estimator: est, methods: methods }); }
      catch (e) { clear("Could not compute: " + (e.message || e)); return; }
      res.studies = studies.slice();
      last = res;
      var rows = res.rows.map(function (r) {
        var note = [];
        if (r.ciNull) note.push("both bounds below " + r.tau2min + ": null set");
        if (r.method === "QP" && r.beyondMax) note.push("metafor/meta search stops at τ²max = " + r.tau2max + " and print '>" + r.tau2max + "'; value shown is the exact Q-profile root");
        if (r.ubSign === ">" && r.method !== "QP") note.push("bound at search limit τ²max = " + r.tau2max);
        if (r.unreliable) note.push("Farebrother ifault " + r.faults.map(function (f) { return f.ifault; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join("/") + ": R uses this value, but it is unreliable");
        if (r.workLimit) note.push("not computed: Farebrother's series for k = " + res.k + " exceeds the panel's work limit (R's CompQuadForm takes minutes per evaluation here and returns failure codes)");
        else if (r.tau2Lo == null || r.tau2Hi == null) note.push("root search fails here (NA, as in R)");
        r = shown(r);
        var qpLo = r.tau2Lo, qpHi = r.tau2Hi;
        return '<tr data-method="' + r.method + '"><th scope="row">' + r.method + '</th><td>' + esc(r.estimator) + '</td>' +
          '<td class="t2ci-tau2">[' + f4(qpLo, r.lbSign) + ', ' + f4(qpHi, r.ubSign) + ']</td>' +
          '<td>[' + f4(r.tauLo, r.lbSign) + ', ' + f4(r.tauHi, r.ubSign) + ']</td>' +
          '<td>[' + (r.I2Lo == null ? "NA" : r.lbSign + r.I2Lo.toFixed(2)) + ', ' + (r.I2Hi == null ? "NA" : r.ubSign + r.I2Hi.toFixed(2)) + ']</td>' +
          '<td>[' + f4(r.H2Lo, r.lbSign) + ', ' + f4(r.H2Hi, r.ubSign) + ']</td>' +
          '<td><pre class="t2ci-meta" style="margin:0;white-space:pre;text-align:left">' + esc(r.metaLine) + '</pre></td>' +
          '<td>' + esc(note.join("; ")) + '</td></tr>';
      });
      out.innerHTML = '<div style="overflow-x:auto" role="region" tabindex="0" aria-label="tau squared confidence intervals by method"><table class="t2ci-table"><caption>95% CIs for τ² (k = ' + res.k + '; point τ² = ' + f4(res.tau2) + ' by ' + esc(est) +
        '). metafor <code>confint()</code> rows: τ², τ, I²(%), H² from the τ² limits. Last column: the heterogeneity lines as <code>print(meta::metagen(...))</code> shows them (its I² and H intervals are Q-based, method.I2 = "Q").</caption>' +
        '<tr><th>Method</th><th>τ² estimator</th><th>τ² 95% CI</th><th>τ CI</th><th>I² (%) CI</th><th>H² CI</th><th>meta print</th><th>Notes</th></tr>' + rows.join("") + '</table></div>' +
        '<details><summary>R call</summary><pre id="t2ci-rcall">' + esc(rScript(studies, res)) + '</pre></details>';
      csvBtn.disabled = false;
      status.textContent = "τ² CIs computed for " + res.k + " studies.";
    }
    document.getElementById("t2ci-run").addEventListener("click", function () {
      status.textContent = "Computing…";
      setTimeout(run, 0);
    });
    csvBtn.addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last)], { type: "text/csv" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tau2-ci-methods.csv";
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    // Results belong to the inputs they were computed from: any change clears them.
    host.addEventListener("change", function (e) { if (e.target.matches(".t2ci-method, #t2ci-estimator")) clear(); });
    for (var type of ["input", "change"]) document.addEventListener(type, function (e) {
      if (e.target && (e.target.id === "f-data" || e.target.id === "f-tau2")) clear(); // analysis inputs only, not the GRADE fields
    }, true);
    var stats = document.getElementById("stats-wrap");
    if (stats && window.MutationObserver) new MutationObserver(function () { clear(); }).observe(stats, { childList: true, subtree: true, characterData: true });
    window.__almTau2CILast = function () { return last; };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})(typeof window !== "undefined" ? window : globalThis);
