/* km-reconstructor/rmst-diff.js -- difference in restricted mean survival time (RMST) between two arms of individual data.
 *
 * RMST(tau) = area under the Kaplan-Meier curve to tau, with Greenwood-type variance: the numbers of survRM2::rmst2.
 * Two 95% intervals for arm 2 minus arm 1:
 *  - usual: difference +- 1.96 SE, as survRM2 prints. Known to be too short in small samples.
 *  - small-sample: each arm's interval is built for the share q = RMST / tau on the complementary log-log scale, log(-log q)
 *    (one of the transformations of Chen et al., BMC Med Res Methodol 2025, doi:10.1186/s12874-025-02563-9; they give tests of
 *    equality, not an interval for the difference). The two arm intervals are combined by the MOVER rule (Donner and Zou 2012):
 *    lower = d - sqrt((m2 - l2)^2 + (u1 - m1)^2), upper = d + sqrt((u2 - m2)^2 + (m1 - l1)^2).
 * Refused when an arm has no event before tau: its variance estimate is 0 and any such interval would be too short.
 *
 * Pure and dual mode. Browser global: window.AlmKmRmst.
 */
(function (root) {
  "use strict";
  var Z = 1.959963984540054;

  // ipd: [{time, event}]. tau must not exceed the largest observed time.
  function rmst(ipd, tau) {
    var d = ipd.slice().sort(function (a, b) { return a.time - b.time; }), n = d.length, S = 1, last = 0, area = 0, steps = [], i = 0, ev = 0;
    while (i < n && d[i].time <= tau) {
      var t = d[i].time, e = 0, m = 0, Y = n - i;
      while (i < n && d[i].time === t) { if (d[i].event === 1) e++; m++; i++; }
      if (!e) continue;
      area += S * (t - last); S *= 1 - e / Y; last = t; ev += e;
      steps.push({ upto: area, h: Y > e ? e / (Y * (Y - e)) : 0 });   // survRM2 also uses 0 when everyone at risk has the event
    }
    area += S * (tau - last);
    var v = 0; steps.forEach(function (s) { var r = area - s.upto; v += r * r * s.h; });
    return { rmst: area, se: Math.sqrt(v), n: n, events: ev, survAtTau: S };
  }
  // Interval for one arm on a transformed scale of q = RMST / tau: "cloglog" or "asin" (arcsine square root).
  function armInterval(a, tau, how) {
    var q = a.rmst / tau, s = a.se / tau;
    if (how === "asin") { var x = Math.asin(Math.sqrt(q)), w = Z * s / (2 * Math.sqrt(q * (1 - q))), f = function (z) { var y = Math.sin(Math.min(Math.PI / 2, Math.max(0, z))); return tau * y * y; }; return [f(x - w), f(x + w)]; }
    var c = Math.exp(Z * s / (q * -Math.log(q))); return [tau * Math.pow(q, c), tau * Math.pow(q, 1 / c)];
  }
  function mover(a1, a2, i1, i2) {
    var d = a2.rmst - a1.rmst, h = function (x, y) { return Math.sqrt(x * x + y * y); };
    return [d - h(a2.rmst - i2[0], i1[1] - a1.rmst), d + h(i2[1] - a2.rmst, a1.rmst - i1[0])];
  }
  function maxTau(arm1, arm2) {
    var m = function (a) { return a.reduce(function (t, r) { return Math.max(t, r.time); }, 0); }; return Math.min(m(arm1), m(arm2));
  }
  function difference(arm1, arm2, tau, how) {
    var bad = function (a) { return !Array.isArray(a) || a.length < 2 || !a.every(function (r) { return r && isFinite(r.time) && r.time >= 0 && (r.event === 0 || r.event === 1); }); };
    if (bad(arm1) || bad(arm2)) return { ok: false, error: "both arms need at least 2 patients with a time and an event status" };
    var top = maxTau(arm1, arm2);
    if (typeof tau !== "number" || !(tau > 0) || !isFinite(tau)) return { ok: false, error: "the horizon must be a positive number" };
    if (tau > top) return { ok: false, error: "the horizon must not exceed " + top + ", the shorter of the two arms' last observed times" };
    var a1 = rmst(arm1, tau), a2 = rmst(arm2, tau), d = a2.rmst - a1.rmst, se = Math.sqrt(a1.se * a1.se + a2.se * a2.se);
    var out = { ok: true, tau: tau, arm1: a1, arm2: a2, diff: d, se: se, wald: [d - Z * se, d + Z * se], ci: null };
    if (!(a1.se > 0) || !(a2.se > 0)) { out.refused = "an arm has no usable event before the horizon"; out.wald = null; return out; }
    out.ci1 = armInterval(a1, tau, how); out.ci2 = armInterval(a2, tau, how); out.ci = mover(a1, a2, out.ci1, out.ci2);
    return out;
  }
  var api = { rmst: rmst, difference: difference, maxTau: maxTau };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AlmKmRmst = api;
})(typeof window !== "undefined" ? window : globalThis);
