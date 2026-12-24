/* shared/anytime-valid.js - anytime-valid (always-valid) inference for a cumulative meta-analysis.
 *
 * Problem: a meta-analysis is looked at every time a trial is added. A 5% test repeated at every look rejects a true
 * null far more often than 5%. Trial sequential analysis (shared/sequential-ma.js) fixes this with alpha-spending
 * boundaries, which are valid only if the information schedule (how much information there is at each look, and the
 * planned total) does not depend on the data. This module gives a rule that stays valid when you look after every
 * trial and decide to stop or continue for any reason, at a price in power (see benchmark/beyond-r/anytime-valid).
 *
 * Method (normal mixture, Robbins 1970; closed form in Howard, Ramdas, McAuliffe, Sekhon, Ann Stat 2021;49:1055-1080,
 * eq. 14 [arXiv:1810.08240]; the Gaussian case of the e-value / safe-testing framework of Grunwald, de Heide, Koolen
 * [arXiv:1906.07801], applied to meta-analysis as ALL-IN, ter Schure et al.): with cumulative pooled estimate
 * est_k and information V_k = 1 / se_k^2 (common-effect, known variances), score S_k = V_k (est_k - theta0) is a
 * Gaussian martingale in "time" V_k under theta = theta0. Mixing over theta ~ N(theta0, 1/rho) gives the e-value
 *     E_k = sqrt(rho / (V_k + rho)) * exp( S_k^2 / (2 (V_k + rho)) ),
 * a nonnegative martingale with mean 1 under H0, so by Ville's inequality P(E_k >= 1/alpha for some k) <= alpha.
 * Inverting gives the confidence sequence  est_k +/- u(V_k) / V_k,  u(v) = sqrt((v + rho) ln((v + rho) / (alpha^2 rho))),
 * which covers theta at ALL looks simultaneously with probability >= 1 - alpha.
 *
 * rho (from the planned information) must be fixed before the first look. Re-tuning it to the information in hand turns the rule into a
 * constant |z| > 3.04 test, which has no time-uniform guarantee (simulated type I error 6% at 2000 equal looks, 2% at 30).
 *
 * Assumptions (stated on the page): increments are independent normal with known variance (a common-effect model with the
 * trial variances taken as known). With between-trial variance tau2 the increments' variances are v_i + tau2: valid if
 * tau2 is fixed in advance, NOT if it is estimated from the same data. The rule does not make a random-effects
 * meta-analysis with estimated tau2 anytime-valid.
 */
(function (global) {
  "use strict";
  function qnorm(p) { var S = global.AlmSequentialMA || (typeof require !== "undefined" ? require("./sequential-ma.js") : null); return S._qnorm(p); }

  // Lambert W on the branch -1 for x in [-1/e, 0): solve w e^w = x with w <= -1 (Halley iteration).
  function lambertWm1(x) {
    if (!(x >= -Math.exp(-1) && x < 0)) throw new RangeError("lambertWm1 needs -1/e <= x < 0");
    var w = x < -0.25 ? -1 - Math.sqrt(2 * (1 + Math.E * x)) : Math.log(-x) - Math.log(-Math.log(-x));
    for (var i = 0; i < 100; i++) {
      var ew = Math.exp(w), f = w * ew - x, d = ew * (w + 1) - (w + 2) * f / (2 * (w + 1));
      var step = f / d; w -= step; if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(w))) break;
    }
    return w;
  }
  // rho that makes the boundary tightest at information vStar (Howard et al. 2021, eq. 16): rho = v / (-W_-1(-alpha^2/e) - 1)
  function rhoFor(vStar, alpha) {
    if (!(vStar > 0)) throw new RangeError("planned information must be > 0");
    if (!(alpha > 0 && alpha < 1)) throw new RangeError("alpha must be in (0, 1)");
    return vStar / (-lambertWm1(-alpha * alpha / Math.E) - 1);
  }
  function halfWidth(V, rho, alpha) { return Math.sqrt((V + rho) * Math.log((V + rho) / (alpha * alpha * rho))) / V; }
  function logE(est, V, rho, theta0) { var S = V * (est - (theta0 || 0)); return 0.5 * Math.log(rho / (V + rho)) + S * S / (2 * (V + rho)); }

  // looks: [{est, se}] cumulative common-effect estimate and SE after each look (in order). opts: alpha, rho | plannedInfo, theta0.
  function sequence(looks, opts) {
    opts = opts || {}; var alpha = opts.alpha === undefined ? 0.05 : opts.alpha, theta0 = opts.theta0 || 0;
    if (!Array.isArray(looks) || !looks.length) throw new Error("looks must be a non-empty array");
    looks.forEach(function (l, i) { if (!isFinite(l.est) || !(l.se > 0) || !isFinite(l.se)) throw new Error("look " + (i + 1) + " needs a finite estimate and a positive SE"); });
    var rho = opts.rho !== undefined ? opts.rho : rhoFor(opts.plannedInfo !== undefined ? opts.plannedInfo : 1 / (looks[looks.length - 1].se * looks[looks.length - 1].se), alpha);
    if (!(rho > 0)) throw new RangeError("rho must be > 0");
    var maxLogE = -Infinity, firstReject = null, out = [];
    looks.forEach(function (l, i) {
      var V = 1 / (l.se * l.se), hw = halfWidth(V, rho, alpha), le = logE(l.est, V, rho, theta0);
      maxLogE = Math.max(maxLogE, le);
      var reject = le >= Math.log(1 / alpha); if (reject && firstReject === null) firstReject = i;
      out.push({ k: i + 1, information: V, est: l.est, lo: l.est - hw, hi: l.est + hw, e: Math.exp(le), logE: le,
        anytimeP: Math.min(1, Math.exp(-maxLogE)), reject: reject });
    });
    return { alpha: alpha, rho: rho, theta0: theta0, looks: out, firstReject: firstReject };
  }
  // cumulative common-effect pool of trial estimates, optional fixed tau2: rows [{y, v}] -> [{est, se}]
  function cumulative(rows, tau2) {
    var sw = 0, swy = 0, t2 = tau2 || 0;
    return rows.map(function (r) { var w = 1 / (r.v + t2); sw += w; swy += w * r.y; return { est: swy / sw, se: Math.sqrt(1 / sw) }; });
  }
  var api = { rhoFor: rhoFor, halfWidth: halfWidth, logE: logE, sequence: sequence, cumulative: cumulative, _lambertWm1: lambertWm1 };
  global.AlmAnytime = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
