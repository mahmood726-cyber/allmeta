/* shared/nmi-sensitivity.js — target-value sensitivity and extrapolation warning for Network Meta-Interpolation.
 *
 * The authors' R scripts (Harari et al. 2023, NMI_Functions.R) evaluate the network at ONE target effect-modifier value.
 * Which treatment looks best can depend on that value, and the target is itself an estimate of the population the
 * decision is about. This module adds, on top of the unchanged shared/nmi.js (every number comes from AlmNMI.fit):
 *   curve(studies, opts)      the interpolated effects and CIs at a grid of target values (each grid point IS a direct
 *                             AlmNMI.fit call, nothing is re-derived), the treatments' effects against the reference,
 *                             and the best treatment at each point;
 *   tipping(studies, opts)    the target values at which the best treatment changes, found by bisection on the identity of
 *                             the best treatment (no linearity is assumed: the network estimate is not linear in x*,
 *                             because the interpolated SEs, hence the weights, change with x*);
 *   extrapolation(studies, x) whether x lies outside the range of study-level modifier values, by how much, and in what
 *                             share of the observed range; plus the studies whose own two levels do not bracket x.
 * One effect modifier only (a vector target would need a surface, not a curve). Studies are given as for AlmNMI.fit with a
 * design: { study, t1, t2, X:[[x],...], TE:[...], se:[...] } and opts.points = "subgroups".
 *
 * CLAIM. A capability the reference scripts do not offer, not parity with any R implementation: no R was run for it. The
 * curve is checked against direct AlmNMI.fit calls (exact), the tipping value against an independent root-finder, and the
 * extrapolation warning against a seeded simulation (tests/b10_nmi_sensitivity.test.cjs; validation/b10-nmi-sensitivity).
 *
 * WHAT THE WARNING MEANS. The interval at a target outside the observed range assumes each study's modifier-effect line
 * continues straight beyond its data. If it does, the interval stays valid and only widens; if it bends, the interval is too
 * narrow, more so the further out (see RESULTS.md). The warning flags the dependence on that assumption; it does not
 * measure the bias.
 *
 * Pure, dependency-free numerics; browser (window.AlmNMISens) and Node.
 */
(function (global) {
  "use strict";
  var NMI = (typeof global !== "undefined" && global.AlmNMI) ? global.AlmNMI
    : (typeof require === "function" ? require("./nmi.js") : null);

  function fail(msg) { return { ok: false, error: msg }; }
  function checkStudies(studies) {
    if (!Array.isArray(studies) || !studies.length) return "No studies.";
    for (var i = 0; i < studies.length; i++) {
      var s = studies[i];
      if (!s || !s.X || !s.X.length) return "Study " + (s && s.study) + ": the sensitivity view needs each study's modifier values (a design X).";
      for (var j = 0; j < s.X.length; j++) if (s.X[j].length !== 1) return "The sensitivity curve is defined for one effect modifier (study " + s.study + " has " + s.X[j].length + ").";
    }
    return null;
  }

  // Range of the study-level modifier values: every design point of every study.
  function observedRange(studies) {
    var lo = Infinity, hi = -Infinity;
    studies.forEach(function (s) { s.X.forEach(function (r) { var v = r[0]; if (v < lo) lo = v; if (v > hi) hi = v; }); });
    return { lo: lo, hi: hi, width: hi - lo };
  }
  function pctText(p) { return (p < 10 ? p.toFixed(1) : p.toFixed(0)) + "%"; }

  /**
   * extrapolation(studies, x) -> { outside, side ("below"|"above"|null), distance, pctOfRange, lo, hi,
   *   studiesOutside:[labels whose own levels do not bracket x], nStudiesOutside, message (null when inside) }.
   * outside: x < lo or x > hi of the pooled range of all studies' modifier values (the boundary itself is observed).
   * pctOfRange: the distance beyond the nearest end as a percentage of the observed width (0 inside; null if the width is 0).
   */
  function extrapolation(studies, x) {
    var r = observedRange(studies), side = x < r.lo ? "below" : x > r.hi ? "above" : null;
    var dist = side === "below" ? r.lo - x : side === "above" ? x - r.hi : 0;
    var pct = r.width > 0 ? 100 * dist / r.width : (dist === 0 ? 0 : null);
    var outs = [];
    studies.forEach(function (s) {
      var a = Infinity, b = -Infinity;
      s.X.forEach(function (row) { if (row[0] < a) a = row[0]; if (row[0] > b) b = row[0]; });
      if (x < a || x > b) outs.push(s.study);
    });
    var msg = null;
    if (side) {
      msg = r.width > 0
        ? "The target value " + x + " is outside the range of modifier values the studies observed (" + +r.lo.toPrecision(6) + " to " + +r.hi.toPrecision(6) + "), by " + +dist.toPrecision(6) + " (" + pctText(pct) + " of that range). The result there is an extrapolation: it assumes every study's effect line continues straight, and its interval does not allow for the line bending, so it is too narrow if it does."
        : "The target value " + x + " differs from the single modifier value every study reports (" + r.lo + "): there is no spread to judge the extrapolation by, and the result assumes no effect modification beyond it.";
    }
    return { outside: !!side, side: side, distance: dist, pctOfRange: pct, lo: r.lo, hi: r.hi,
      studiesOutside: outs, nStudiesOutside: outs.length, message: msg };
  }

  function fitAt(studies, x, o) {
    return NMI.fit(studies, [x], { ref: o.ref, model: o.model, cov: o.cov, alpha: o.alpha, rho: o.rho, points: o.points || "subgroups" });
  }
  function dOf(fit, t) { return t === fit.refTreat ? 0 : fit.d[fit.nonref.indexOf(t)]; }
  // Effects against the reference with their CI, and the best treatment (largest effect, or smallest if lowerIsBetter).
  function vsRef(fit, alpha, lowerIsBetter) {
    var z = NMI._qnorm(1 - alpha / 2), rows = [], best = null, bv = null;
    fit.treatments.forEach(function (t) {
      var est, se;
      if (t === fit.refTreat) { est = 0; se = 0; }
      else { var i = fit.nonref.indexOf(t); est = fit.d[i]; se = Math.sqrt(Math.max(0, fit.cov[i][i])); }
      rows.push({ treat: t, est: est, se: se, lo: est - z * se, hi: est + z * se });
      var score = lowerIsBetter ? -est : est;
      if (best === null || score > bv) { best = t; bv = score; }
    });
    return { rows: rows, leader: best };
  }
  function norm(o) {
    o = o || {};
    return { ref: o.ref, model: o.model || "fe", cov: o.cov || "independent", alpha: o.alpha != null ? o.alpha : 0.05, rho: o.rho,
      points: o.points || "subgroups", lowerIsBetter: !!o.lowerIsBetter };
  }

  /**
   * curve(studies, { from, to, steps, ref, model, cov, alpha, lowerIsBetter }) ->
   *   { ok, range:{from,to}, observed:{lo,hi,width}, points:[{ x, ok, error?, contrasts (= AlmNMI.fit's, same objects' values),
   *     vsRef:[{treat,est,se,lo,hi}], leader, extrapolation }] }.
   * Defaults: from/to = the observed range widened by half its width on each side; steps = 60.
   */
  function curve(studies, opts) {
    var bad = checkStudies(studies); if (bad) return fail(bad);
    var o = norm(opts), obs = observedRange(studies), half = obs.width > 0 ? obs.width / 2 : 0.5;
    var from = opts && opts.from != null ? opts.from : obs.lo - half, to = opts && opts.to != null ? opts.to : obs.hi + half;
    var steps = opts && opts.steps != null ? opts.steps : 60;
    if (!isFinite(from) || !isFinite(to) || !(from < to)) return fail("The range of target values must have from < to.");
    if (!(steps >= 1) || steps !== Math.floor(steps) || steps > 5000) return fail("The number of steps must be a whole number from 1 to 5000.");
    if (o.ref) {   // the engine would silently replace a reference that is not in the table: refuse instead
      var names = {}; studies.forEach(function (s) { names[s.t1] = 1; names[s.t2] = 1; });
      if (!names[o.ref]) return fail("Reference \u201c" + o.ref + "\u201d is not a treatment of the table.");
    }
    var pts = [], firstErr = null, anyOk = false;
    for (var i = 0; i <= steps; i++) {
      var x = i === steps ? to : from + (to - from) * i / steps;
      var f = fitAt(studies, x, o), p = { x: x, ok: !!f.ok, extrapolation: extrapolation(studies, x) };
      if (f.ok) {
        var v = vsRef(f, o.alpha, o.lowerIsBetter);
        p.contrasts = f.contrasts; p.vsRef = v.rows; p.leader = v.leader; p.tau2 = f.tau2; anyOk = true;
      } else { p.error = f.error; if (!firstErr) firstErr = f.error; }
      pts.push(p);
    }
    if (!anyOk) return fail(firstErr || "The network could not be fitted at any target value.");
    return { ok: true, range: { from: from, to: to }, observed: obs, points: pts, ref: o.ref, lowerIsBetter: o.lowerIsBetter, alpha: o.alpha };
  }

  /**
   * tipping(studies, opts) -> { ok, tips:[{ x, from, to, bracket:[x_i, x_i+1], gap }], leaderAtFrom, leaderAtTo, extrapolated }.
   * Scans the grid (opts.steps, default 200) for a change of the best treatment, then bisects each change on the identity of
   * the best treatment to 1e-12 of the range (<= 200 halvings). A tip is the target value where `from` stops being best and
   * `to` takes over; gap is the difference of their effects there (about 0). Two changes inside one grid cell are not seen:
   * raise steps. extrapolated: the tip lies outside the observed range.
   */
  function tipping(studies, opts) {
    var c = curve(studies, Object.assign({ steps: 200 }, opts || {}));
    if (!c.ok) return c;
    var o = norm(opts), ok = c.points.filter(function (p) { return p.ok; }), tips = [];
    function leaderOf(x) { var f = fitAt(studies, x, o); return f.ok ? { f: f, leader: vsRef(f, o.alpha, o.lowerIsBetter).leader } : null; }
    for (var i = 1; i < ok.length; i++) {
      var a = ok[i - 1], b = ok[i];
      if (a.leader === b.leader) continue;
      var lo = a.x, hi = b.x, tol = 1e-12 * Math.max(1, Math.abs(c.range.to - c.range.from)), it = 0, broke = false;
      while (hi - lo > tol && it++ < 200) {
        var m = 0.5 * (lo + hi), r = leaderOf(m);
        if (!r) { broke = true; break; }
        if (r.leader === a.leader) lo = m; else hi = m;
      }
      if (broke) continue;
      var rt = leaderOf(hi), lt = leaderOf(lo), x = 0.5 * (lo + hi);
      tips.push({ x: x, from: a.leader, to: rt ? rt.leader : b.leader, bracket: [a.x, b.x],
        gap: lt && rt ? dOf(lt.f, a.leader) - dOf(lt.f, rt.leader) : null,
        extrapolated: extrapolation(studies, x).outside });
    }
    return { ok: true, tips: tips, leaderAtFrom: ok[0].leader, leaderAtTo: ok[ok.length - 1].leader, range: c.range, observed: c.observed };
  }

  var api = { observedRange: observedRange, extrapolation: extrapolation, curve: curve, tipping: tipping };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNMISens = api;
})(typeof window !== "undefined" ? window : globalThis);
