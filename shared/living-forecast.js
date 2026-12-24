/* shared/living-forecast.js — "Will the next trial change this meta-analysis?"
 *
 * Predictive probability that a meta-analysis UPDATED with one anticipated new trial is significant (or crosses a
 * decision threshold), the "flip contour" (the smallest new effect that flips the decision, for each precision of
 * the new trial) and the number of average-sized new trials needed to flip it.
 *
 * LITERATURE (checked 2026-12 against PubMed/Crossref; full text read for Roloff 2013, abstract only for Sutton 2007):
 *   Sutton AJ, Cooper NJ, Jones DR, Lambert PC, Thompson JR, Abrams KR. Evidence-based sample size calculations based
 *   upon updated meta-analysis. Stat Med 2007;26(12):2479-2500. doi:10.1002/sim.2704. Bayesian (MCMC) framework; the
 *   power of a new trial is judged on the updated meta-analysis and "the prior expectation of the power is averaged over
 *   the prior distribution for the unknown true treatment effect". Same idea as the probability here (an
 *   assurance / predictive-power quantity); different machinery: they use MCMC with the full random-effects model, we use a
 *   closed-form plug-in with a flat prior on mu and fixed tau2. Their criteria and the "series of new trials" extension
 *   are broader than what is implemented here.
 *   Roloff V, Higgins JPT, Sutton AJ. Planning future studies based on the conditional power of a meta-analysis.
 *   Stat Med 2013;32(1):11-24. doi:10.1002/sim.5524. FREQUENTIST conditional power to detect a PRESPECIFIED effect
 *   (mu = delta) given the existing data, closed-form for m equal-sized new studies; it is NOT a posterior-predictive
 *   probability and does not average over uncertainty in the true effect (the paper itself contrasts its approach
 *   with Sutton et al.'s assurance-based one). It supports the "new trials can fail to move a heterogeneous
 *   random-effects pool" message and the updated-pool significance condition, not our probability.
 *   Related: Sutton AJ, Cooper NJ, Jones DR. Evidence synthesis as the key to more coherent and efficient research.
 *   BMC Med Res Methodol 2009;9:29. doi:10.1186/1471-2288-9-29 (new trials can have very low power to change an
 *   existing meta-analysis, especially with between-study heterogeneity).
 * The formulas below are derived here from the model and are checked numerically and by simulation; they are not
 * copied from those papers.
 *
 * MODEL (tau2 treated as known, flat prior on mu):
 *   y_i = mu + u_i + e_i,  u_i ~ N(0, tau2),  e_i ~ N(0, v_i).
 *   Current pool: mu_hat, se, W = 1/se^2.  mu | data ~ N(mu_hat, se^2).
 *   New trial: true effect theta ~ N(mu, tau2), observed y = theta + e, e ~ N(0, v), so
 *       y | data ~ N(mu_hat, se^2 + tau2 + v)          (predictive law)
 *   Updated random-effects pool with tau2 held fixed, w = 1/(v + tau2):
 *       mu' = (W mu_hat + w y)/(W + w),   se'^2 = 1/(W + w)          (exact identity)
 *   Significance (|mu' - m0| / se' >= c, c = z_{1-alpha/2}) holds iff
 *       y >= y_above = m0 + (c sqrt(W+w) - W (mu_hat - m0))/w   or   y <= y_below = m0 + (-c sqrt(W+w) - W (mu_hat - m0))/w
 *   so  P = 1 - Phi((y_above - mu_hat)/sd) + Phi((y_below - mu_hat)/sd),  sd = sqrt(se^2 + tau2 + v).
 *   Threshold T: mu' < T iff y < y_cross = T + (T - mu_hat) W / w   (mu' > T iff y > y_cross).
 *   Flip contour: y_cross(v) as a function of the new trial's variance v.
 *   m identical new trials all observing effect y_a: mu_m = (W mu_hat + m w y_a)/(W + m w); m* = smallest m at
 *   which the decision differs from the current one.
 *
 * LIMITS (also returned in `approximation`): tau2, mu_hat and se are plug-in values (their estimation error is not
 * propagated), tau2 is held fixed when the new trial is added (the page's pooling re-estimates it), Wald (normal)
 * interval, one new trial with a normal effect, and the probability is conditional on the current data being a
 * correct description of the true mean. The simulation in validation/b11-update-forecast quantifies the plug-in error.
 */
(function (global) {
  "use strict";
  if (typeof global.AlmMaCore === "undefined" && typeof require === "function") { try { require("./ma-core.js"); } catch (e) { /* page loads it */ } }
  if (typeof global.AlmSequentialMA === "undefined" && typeof require === "function") { try { require("./sequential-ma.js"); } catch (e) { /* page loads it */ } }

  var APPROXIMATION = "Plug-in forecast: the current mu, SE and tau2 are treated as known, and tau2 is held fixed when the new trial is added " +
    "(re-estimating it can move the updated result). Wald intervals; one new trial with a normal effect. Treat the probability as guidance.";

  function pnorm(x) { return global.AlmSequentialMA._pnorm(x); }
  function qnorm(p) { return global.AlmMaCore._qnorm(p); }
  function num(x) { return typeof x === "number" && isFinite(x); }

  function checkFit(fit) {
    if (!fit || !num(fit.mu)) throw new Error("fit.mu must be a finite number");
    if (!(num(fit.se) && fit.se > 0)) throw new Error("fit.se must be a finite number > 0");
    if (!(num(fit.tau2) && fit.tau2 >= 0)) throw new Error("fit.tau2 must be a finite number >= 0");
  }

  function median(a) {
    var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  }
  // The variance of an "average-sized" trial: the median of the study variances (robust to one huge trial).
  function typicalVariance(vi) {
    if (!Array.isArray(vi) || !vi.length || !vi.every(function (v) { return num(v) && v > 0; })) throw new Error("typicalVariance needs positive variances");
    return median(vi);
  }

  // Variance of the new trial from one of: { v }, { se }, { n, unitVar } (variance of one participant on the effect
  // scale, so v = unitVar / n), { sizeMultiple } (m times the information of the typical existing trial; needs typicalVi).
  function newTrialVariance(nt, typicalVi) {
    nt = nt || {};
    var v = null;
    if (nt.v != null) v = Number(nt.v);
    else if (nt.se != null) v = Number(nt.se) * Number(nt.se);
    else if (nt.n != null && nt.unitVar != null) v = Number(nt.unitVar) / Number(nt.n);
    else if (nt.sizeMultiple != null) {
      if (!typicalVi) throw new Error("sizeMultiple needs the existing study variances (typicalVi)");
      v = (Array.isArray(typicalVi) ? typicalVariance(typicalVi) : Number(typicalVi)) / Number(nt.sizeMultiple);
    }
    if (!(num(v) && v > 0)) throw new Error("new trial needs a positive variance: give v, se, n with unitVar, or sizeMultiple");
    return v;
  }

  // Exact update of a fixed-tau2 random-effects pool by one study.
  function updatedPool(fit, y, v) {
    checkFit(fit);
    var W = 1 / (fit.se * fit.se), w = 1 / (v + fit.tau2);
    return { mu: (W * fit.mu + w * y) / (W + w), se: Math.sqrt(1 / (W + w)) };
  }
  // ... and by m identical studies (same y, same variance).
  function updatedPoolMany(fit, y, v, m) {
    checkFit(fit);
    var W = 1 / (fit.se * fit.se), w = m / (v + fit.tau2);
    return { mu: (W * fit.mu + w * y) / (W + w), se: Math.sqrt(1 / (W + w)) };
  }

  function normDecision(dec) {
    dec = dec || { type: "significance" };
    var out = { type: dec.type || "significance" };
    if (out.type === "significance") {
      out.alpha = dec.alpha == null ? 0.05 : Number(dec.alpha);
      if (!(out.alpha > 0 && out.alpha < 1)) throw new Error("alpha must be in (0, 1)");
      out.nullValue = dec.nullValue == null ? 0 : Number(dec.nullValue);
      if (!num(out.nullValue)) throw new Error("nullValue must be a number");
      out.crit = qnorm(1 - out.alpha / 2);
    } else if (out.type === "threshold") {
      if (!num(dec.threshold)) throw new Error("threshold decision needs a numeric threshold");
      out.threshold = Number(dec.threshold);
      if (dec.side != null && dec.side !== "above" && dec.side !== "below") throw new Error("side must be 'above' or 'below'");
      out.side = dec.side || null;
    } else throw new Error("decision type must be 'significance' or 'threshold'");
    return out;
  }

  // Does the pooled result (mu, se) satisfy the decision event?  significance: |mu - m0|/se >= c.  threshold: mu below/above T.
  function eventHolds(dec, mu, se) {
    if (dec.type === "significance") return Math.abs(mu - dec.nullValue) / se >= dec.crit;
    return dec.side === "below" ? mu < dec.threshold : mu > dec.threshold;
  }

  function forecast(fit, newTrial, decision, ctx) {
    checkFit(fit);
    var dec = normDecision(decision);
    var v = newTrialVariance(newTrial, ctx && ctx.typicalVi);
    var W = 1 / (fit.se * fit.se), w = 1 / (v + fit.tau2), sd = Math.sqrt(fit.se * fit.se + fit.tau2 + v);
    var out = { fit: { mu: fit.mu, se: fit.se, tau2: fit.tau2, k: fit.k == null ? null : fit.k }, v_new: v, se_new: Math.sqrt(v),
      predictive: { mean: fit.mu, sd: sd }, decision: dec, approximation: APPROXIMATION };
    if (dec.type === "significance") {
      var d = fit.mu - dec.nullValue, root = Math.sqrt(W + w);
      out.crit = dec.crit;
      out.y_above = dec.nullValue + (dec.crit * root - W * d) / w;
      out.y_below = dec.nullValue + (-dec.crit * root - W * d) / w;
      out.p_above = 1 - pnorm((out.y_above - fit.mu) / sd);
      out.p_below = pnorm((out.y_below - fit.mu) / sd);
      out.p_event = out.p_above + out.p_below;
      out.currently_significant = Math.abs(d) / fit.se >= dec.crit;
      out.p_flip = out.currently_significant ? 1 - out.p_event : out.p_event;
      var up = Math.abs(out.y_above - fit.mu) <= Math.abs(out.y_below - fit.mu);
      if (out.currently_significant) { up = d > 0; out.flips_when = up ? "new effect below y_cross" : "new effect above y_cross"; }
      else out.flips_when = up ? "new effect above y_cross" : "new effect below y_cross";
      out.y_cross = up ? out.y_above : out.y_below;
      out.y_other = up ? out.y_below : out.y_above;
      out.event = "updated pooled estimate is significant (|z| >= " + dec.crit.toFixed(3) + ")";
    } else {
      out.current_side = fit.mu < dec.threshold ? "below" : "above";
      var side = dec.side || (out.current_side === "above" ? "below" : "above");
      dec.side = side;
      out.y_cross = dec.threshold + (dec.threshold - fit.mu) * W / w;
      var pBelow = pnorm((out.y_cross - fit.mu) / sd);
      out.p_event = side === "below" ? pBelow : 1 - pBelow;
      out.p_flip = out.current_side === "above" ? pBelow : 1 - pBelow;
      out.flips_when = out.current_side === "above" ? "new effect below y_cross" : "new effect above y_cross";
      out.event = "updated pooled estimate is " + side + " " + dec.threshold;
    }
    return out;
  }

  // For each new-trial SE: the effect that moves the updated pool exactly onto the decision boundary, and the
  // probability that the new trial flips the decision.
  function flipContour(fit, seNews, decision) {
    checkFit(fit);
    return seNews.map(function (se) {
      var f = forecast(fit, { se: se }, decision);
      return { se_new: se, v_new: se * se, y_cross: f.y_cross, y_other: f.y_other == null ? null : f.y_other, delta: f.y_cross - fit.mu,
        flips_when: f.flips_when, p_flip: f.p_flip, p_event: f.p_event };
    });
  }
  function defaultContourSEs(typicalVar) {
    return [0.25, 0.5, 1, 2, 4, 8].map(function (m) { return Math.sqrt(typicalVar / m); });
  }

  // Number of identical new trials (each with variance v, each observing effect assumedEffect) needed before the
  // decision differs from the current one. Default assumed effect: the null value (significance) or the current
  // estimate mirrored about the threshold (threshold).
  function trialsToFlip(fit, newTrial, decision, opts, ctx) {
    checkFit(fit);
    opts = opts || {};
    var dec = normDecision(decision), v = newTrialVariance(newTrial, ctx && ctx.typicalVi);
    var maxM = opts.maxTrials > 0 ? Math.floor(opts.maxTrials) : 1000;
    var currentSide = null;
    if (dec.type === "threshold") { currentSide = fit.mu < dec.threshold ? "below" : "above"; dec.side = currentSide === "above" ? "below" : "above"; }
    var ya = opts.assumedEffect != null ? Number(opts.assumedEffect)
      : (dec.type === "significance" ? dec.nullValue : 2 * dec.threshold - fit.mu);
    if (!num(ya)) throw new Error("assumedEffect must be a number");
    var start = eventHolds(dec, fit.mu, fit.se);
    var found = null, u;
    for (var m = 1; m <= maxM; m++) {
      u = updatedPoolMany(fit, ya, v, m);
      if (eventHolds(dec, u.mu, u.se) !== start) { found = m; break; }
    }
    return { m: found, assumed_effect: ya, v_new: v, se_new: Math.sqrt(v), max_searched: maxM, start_event: start,
      mu_at_m: found ? u.mu : null, se_at_m: found ? u.se : null,
      message: found ? "Flips after " + found + " new trial(s), each of variance " + v.toPrecision(3) + " and observed effect " + ya.toPrecision(3) + "."
        : "No flip within " + maxM + " such trials: the decision stays the same if every new trial observes " + ya.toPrecision(3) + "." };
  }

  // Convenience: pool with AlmMaCore (default Paule-Mandel, the page's house estimator) and forecast.
  function fromStudies(yi, vi, opts) {
    var r = global.AlmMaCore.pool(yi, vi, { method: (opts && opts.method) || "PM" });
    return { mu: r.mu, se: r.se, tau2: r.tau2, k: yi.length, method: r.method };
  }
  function forecastFromStudies(yi, vi, newTrial, decision, opts) {
    var fit = fromStudies(yi, vi, opts);
    return forecast(fit, newTrial, decision, { typicalVi: vi });
  }

  var api = {
    forecast: forecast, flipContour: flipContour, trialsToFlip: trialsToFlip,
    updatedPool: updatedPool, updatedPoolMany: updatedPoolMany, newTrialVariance: newTrialVariance,
    typicalVariance: typicalVariance, defaultContourSEs: defaultContourSEs,
    fromStudies: fromStudies, forecastFromStudies: forecastFromStudies, APPROXIMATION: APPROXIMATION,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmLivingForecast = api;
})(typeof window !== "undefined" ? window : globalThis);
