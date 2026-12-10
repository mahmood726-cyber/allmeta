/*
 * shared/gsd-sample-size.js — sample size (or events) for a group-sequential design, as gsDesign does it.
 *
 * gsDesign sizes a design in two steps: a fixed-design sample size n.fix from the endpoint
 * (nNormal, nBinomial, nEvents), then gsDesign(n.fix = n.fix, ...) scales the group-sequential design to it:
 * n.I (cumulative sample size or events at each look), maximum n.I[K], and expected sample size en under
 * theta = 0 and theta = delta. This module does both, reusing the verified boundary engine shared/gsdesign.js
 * (AlmGSDesign.design, which reproduces gsDesign's numerical method) for the second step.
 *
 * Fixed-design formulas (gsDesign 3.x reference manual), with z_a = qnorm(1 - alpha) for the ONE-SIDED alpha
 * (two-sided designs: alpha / 2 per side, as gsDesign's test.type = 2) and z_b = qnorm(1 - beta):
 *   nNormal   total N = (z_a + z_b)^2 (1 + r)(sd^2 + sd2^2 / r) / delta1^2,
 *             r = n_experimental / n_control, sd = control SD, sd2 = experimental SD (default sd).
 *   nBinomial total N = ((z_a s0 + z_b s1) / (p1 - p2))^2   (superiority: delta0 = 0, scale = "Difference"),
 *             s0^2 = pbar (1 - pbar)(1 + r)^2 / r with pbar = (p1 + r p2) / (1 + r)  (variance under H0: p1 = p2),
 *             s1^2 = (1 + r)(p1 (1 - p1) + p2 (1 - p2) / r),  r = n_2 / n_1.
 *   nEvents   events  = (z_a + z_b)^2 (1 + r)^2 / (r log(hr)^2)  (Schoenfeld 1981; hr0 = 1), r = n_exp / n_control.
 * Not covered: non-inferiority margins (delta0, hr0), risk-ratio / odds-ratio scales, and nSurv (accrual,
 * follow-up, dropout -> subjects from events).
 */
(function (global) {
  "use strict";
  var G = global.AlmGSDesign || (typeof require === "function" ? require("./gsdesign.js") : null);

  function qU(p) { return -G.qnormLower(p); }      // qnorm(1 - p)
  function fin(x) { return typeof x === "number" && Number.isFinite(x); }
  function need(ok, msg) { if (!ok) throw new Error(msg); }
  function checkAB(alpha, beta) {
    need(fin(alpha) && alpha > 0 && alpha < 0.5, "alpha must be in (0, 0.5)");
    need(fin(beta) && beta > 0 && beta < 1 - alpha, "beta must be in (0, 1 - alpha)");
  }
  function checkRatio(r) { need(fin(r) && r > 0, "allocation ratio must be a number above 0"); }

  // alpha: ONE-SIDED level (per side for two-sided designs).
  function nNormal(o) {
    checkAB(o.alpha, o.beta); checkRatio(o.ratio);
    var sd2 = o.sd2 == null ? o.sd : o.sd2;
    need(fin(o.delta1) && o.delta1 !== 0, "the difference in means must be a non-zero number");
    need(fin(o.sd) && o.sd > 0 && fin(sd2) && sd2 > 0, "standard deviations must be numbers above 0");
    var z = qU(o.alpha) + qU(o.beta), r = o.ratio;
    return z * z * (1 + r) * (o.sd * o.sd + sd2 * sd2 / r) / (o.delta1 * o.delta1);
  }
  function nBinomial(o) {
    checkAB(o.alpha, o.beta); checkRatio(o.ratio);
    var p1 = o.p1, p2 = o.p2, r = o.ratio;
    need(fin(p1) && p1 > 0 && p1 < 1 && fin(p2) && p2 > 0 && p2 < 1, "event rates must be strictly between 0 and 1");
    need(p1 !== p2, "the two event rates must differ (superiority design)");
    var pbar = (p1 + r * p2) / (1 + r);
    var s0 = Math.sqrt(pbar * (1 - pbar) * (1 + r) * (1 + r) / r);
    var s1 = Math.sqrt((1 + r) * (p1 * (1 - p1) + p2 * (1 - p2) / r));
    var q = (qU(o.alpha) * s0 + qU(o.beta) * s1) / (p1 - p2);
    return q * q;
  }
  function nEvents(o) {
    checkAB(o.alpha, o.beta); checkRatio(o.ratio);
    need(fin(o.hr) && o.hr > 0 && o.hr !== 1, "the hazard ratio must be a number above 0 and not 1");
    var z = qU(o.alpha) + qU(o.beta), r = o.ratio, l = Math.log(o.hr);
    return z * z * (1 + r) * (1 + r) / (r * l * l);
  }
  var FIXED = { means: nNormal, binary: nBinomial, survival: nEvents };

  /*
   * size(designOpts, endpoint): designOpts are the gsdesign page's AlmGSDesign.boundaries options
   * ({ alpha (total if twoSided), infoFracs, spend, param, twoSided, futility, futSpend, futParam, binding, beta });
   * endpoint: { type: "means"|"binary"|"survival", ratio, delta1, sd, sd2 | p1, p2 | hr }.
   * Returns { unit, nFix, nI[], nMax, en: [E N | theta=0, E N | theta=delta], inflation, testType,
   *           perArm: [[n_group1, n_group2] per look] (means/binary; null for survival), design }.
   */
  function size(designOpts, endpoint) {
    need(G, "the boundary engine shared/gsdesign.js is not loaded");
    var o = designOpts || {}, e = endpoint || {};
    var fx = FIXED[e.type];
    need(fx, "unknown endpoint: " + e.type);
    var twoSided = !!o.twoSided, alpha1 = twoSided ? o.alpha / 2 : o.alpha, beta = o.beta != null ? o.beta : 0.1;
    var par = { alpha: alpha1, beta: beta, ratio: e.ratio == null ? 1 : e.ratio,
      delta1: e.delta1, sd: e.sd, sd2: e.sd2, p1: e.p1, p2: e.p2, hr: e.hr };
    var nFix = fx(par);
    need(fin(nFix) && nFix > 0, "the fixed-design sample size could not be computed");
    // The page's boundaries (n.fix = 1), multiplied by n.fix. The design is proportional to n.fix; solving it on the
    // n.fix scale left the root search an absolute tolerance, which is nothing like 1e-6 relative for a tiny n.fix.
    var rows = G.boundaries(Object.assign({}, o, { nFix: 1 })), d = rows.design;
    var nI = d.nI.map(function (v) { return v * nFix; }), en = d.en.map(function (v) { return v * nFix; }), K = nI.length, r = par.ratio;
    need(nI.every(fin) && en.every(fin), "the group-sequential sample size could not be computed for this design");
    var perArm = e.type === "survival" ? null : nI.map(function (n) { return [n / (1 + r), n * r / (1 + r)]; });
    return { unit: e.type === "survival" ? "events" : "subjects", endpoint: e.type, ratio: r,
      nFix: nFix, nI: nI, nMax: nI[K - 1], en: en, inflation: d.inflation, testType: d.testType,
      perArm: perArm, design: d, rows: rows };
  }

  var api = { nNormal: nNormal, nBinomial: nBinomial, nEvents: nEvents, size: size };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmGSDSampleSize = api;
})(typeof window !== "undefined" ? window : globalThis);
