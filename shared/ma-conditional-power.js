/* Conditional power of a meta-analysis: the probability that the pooled result is significant after m further
 * trials are added, given the trials already in hand, under random-effects heterogeneity.
 *
 * Model (Roloff, Higgins, Sutton, Stat Med 2013, doi 10.1002/sim.5469): known tau2, weights w = 1/(v + tau2).
 * Existing trials contribute S_old = sum(w*y) and W_old = sum(w), both fixed (already observed). Each new trial j has
 * y_j ~ N(theta, v_j + tau2), so S_new = sum(w_j*y_j) ~ N(theta*W_new, W_new), W_new = sum(w_j).
 * Z_final = (S_old + S_new) / sqrt(W_old + W_new), so the power is a normal tail probability in closed form.
 * tau2 is taken as known (the current estimate by default, supplied by the caller); re-estimating it after the new
 * trials arrive is NOT modelled: that is what benchmark/beyond-r/cp-meta measures against metafor.
 * No dependencies other than the normal CDF/quantile in shared/sequential-ma.js. */
(function (global) {
  "use strict";
  var seq = (typeof require === "function" && typeof module !== "undefined") ? require("./sequential-ma.js") : global.AlmSequentialMA;
  var pnorm = seq._pnorm, pnormUpper = seq._pnormUpper, qnorm = seq._qnorm;

  function bad(m) { throw new Error("conditionalPowerMA: " + m); }
  function check(o) {
    if (!o || !Array.isArray(o.yi) || !Array.isArray(o.vi) || o.yi.length !== o.vi.length || !o.yi.length) bad("yi and vi must be equal-length non-empty arrays");
    for (var i = 0; i < o.yi.length; i++) {
      if (!(typeof o.yi[i] === "number" && isFinite(o.yi[i]))) bad("yi[" + i + "] is not a finite number");
      if (!(typeof o.vi[i] === "number" && isFinite(o.vi[i]) && o.vi[i] > 0)) bad("vi[" + i + "] must be > 0");
    }
    if (!(typeof o.tau2 === "number" && isFinite(o.tau2) && o.tau2 >= 0)) bad("tau2 must be a finite number >= 0");
    if (!(typeof o.theta === "number" && isFinite(o.theta))) bad("theta (the effect assumed for the new trials) must be a finite number");
    if (!Array.isArray(o.newVi)) bad("newVi must be an array of the within-trial variances of the planned trials");
    for (var j = 0; j < o.newVi.length; j++) if (!(typeof o.newVi[j] === "number" && isFinite(o.newVi[j]) && o.newVi[j] > 0)) bad("newVi[" + j + "] must be > 0");
  }

  // opts: {yi, vi, tau2, theta, newVi, alpha = 0.05, sided = 2}
  function conditionalPowerMA(o) {
    check(o);
    var alpha = o.alpha === undefined ? 0.05 : o.alpha, sided = o.sided === undefined ? 2 : o.sided;
    if (!(alpha > 0 && alpha < 1)) bad("alpha must be in (0,1)");
    if (sided !== 1 && sided !== 2) bad("sided must be 1 or 2");
    var So = 0, Wo = 0, i;
    for (i = 0; i < o.yi.length; i++) { var w = 1 / (o.vi[i] + o.tau2); So += w * o.yi[i]; Wo += w; }
    var Wn = 0;
    for (i = 0; i < o.newVi.length; i++) Wn += 1 / (o.newVi[i] + o.tau2);
    var zc = qnorm(1 - alpha / sided), zNow = So / Math.sqrt(Wo);
    var sigNow = sided === 2 ? Math.abs(zNow) >= zc : zNow >= zc;
    var power;
    if (Wn === 0) power = sigNow ? 1 : 0;
    else {
      var W = Wo + Wn, mean = (So + o.theta * Wn) / Math.sqrt(W), sd = Math.sqrt(Wn / W);
      power = pnormUpper((zc - mean) / sd);                    // P(Z_final >= zc)
      if (sided === 2) power += pnorm((-zc - mean) / sd);        // + P(Z_final <= -zc)
    }
    return { power: power, nNew: o.newVi.length, zNow: zNow, significantNow: sigNow, zCritical: zc,
      pooledNow: So / Wo, seNow: 1 / Math.sqrt(Wo), tau2: o.tau2, infoOld: Wo, infoNew: Wn,
      assumption: "tau2 known and held fixed; theta = " + o.theta };
  }

  // Smallest number n of identical new trials (within-trial variance newV) whose conditional power reaches target.
  function trialsNeeded(o) {
    var target = o.target === undefined ? 0.8 : o.target, max = o.maxTrials || 1000;
    if (!(target > 0 && target < 1)) bad("target must be in (0,1)");
    var base = {};
    for (var k in o) base[k] = o[k];
    for (var n = 0; n <= max; n++) {
      base.newVi = new Array(n).fill(o.newV);
      var r = conditionalPowerMA(base);
      if (r.power >= target) return { n: n, power: r.power, reached: true };
    }
    // Heterogeneity caps the information a new trial can add: with tau2 > 0 power may never reach the target.
    base.newVi = new Array(max).fill(o.newV);
    return { n: max, power: conditionalPowerMA(base).power, reached: false };
  }

  var api = { conditionalPowerMA: conditionalPowerMA, trialsNeeded: trialsNeeded };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMaConditionalPower = api;
})(typeof window !== "undefined" ? window : globalThis);
