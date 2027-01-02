/* km-reconstructor/km-envelope.js -- outer interval for the area under a plotted Kaplan-Meier curve (RMST), and for the difference
 * of two arms, from a stated reading tolerance of the digitised points.
 *
 * Idea (method note: synthesis-global/methods/km-rmst-uncertainty, v0.1 protocol, 1 Jan 2027): each digitised point (x, y) is read
 * to within +-dx in time and +-dy in survival, so the true curve S (non-increasing, 0..1, S(0) = 1) passes through the box
 * [x-dx, x+dx] x [y-dy, y+dy]. Then S(t) >= y-dy for t < x-dx and S(t) <= y+dy for t > x+dx, for every point. Integrating the
 * highest lower bound and the lowest upper bound over [0, H] brackets the area of the true plotted curve. For arm 2 minus arm 1:
 * [lowerArea2 - upperArea1, upperArea2 - lowerArea1].
 *
 * What it is NOT: a confidence interval (no sampling error), a bound on the RMST of the reconstructed pseudo-patients, or
 * tighter than the reading tolerance allows. It does not use the at-risk table, so it is wider than a reconstruction. It is
 * correct only if the tolerance you give really covers your reading error (axis calibration included).
 * Refused: a horizon beyond the last digitised time (no extrapolation), points that cannot lie on one non-increasing curve
 * within the tolerance, negative or non-finite inputs.
 *
 * Pure and dual mode. Browser global: window.AlmKmEnvelope.
 */
(function (root) {
  "use strict";
  function clean(points) {
    if (!Array.isArray(points) || points.length < 2) return null;
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (!p || !isFinite(p.t) || !isFinite(p.s) || p.t < 0 || p.s < 0 || p.s > 1) return null;
    }
    return points;
  }
  // points: [{t, s}] with s on the 0..1 scale. tolT, tolS >= 0. H > 0.
  function area(points, tolT, tolS, H) {
    if (!clean(points)) return { ok: false, error: "the curve needs at least 2 points with time >= 0 and survival between 0 and 1" };
    if (!(isFinite(tolT) && tolT >= 0) || !(isFinite(tolS) && tolS >= 0)) return { ok: false, error: "the reading tolerances must be numbers of 0 or more" };
    if (!(isFinite(H) && H > 0)) return { ok: false, error: "the horizon must be a positive number" };
    var top = points.reduce(function (m, p) { return Math.max(m, p.t); }, 0);
    if (H > top) return { ok: false, error: "the horizon (" + H + ") is beyond the last digitised time (" + top + "): the curve is not read there" };
    // the curve starts at (0, 1) exactly; digitised points are boxes
    var boxes = [[0, 1, 0, 0]].concat(points.map(function (p) { return [p.t, p.s, tolT, tolS]; }));
    var cuts = [0, H];
    boxes.forEach(function (b) { [b[0] - b[2], b[0] + b[2]].forEach(function (x) { if (x > 0 && x < H) cuts.push(x); }); });
    cuts.sort(function (a, b) { return a - b; });
    var lo = 0, hi = 0;
    for (var i = 1; i < cuts.length; i++) {
      var dt = cuts[i] - cuts[i - 1]; if (!(dt > 0)) continue;
      var t = (cuts[i] + cuts[i - 1]) / 2, L = 0, U = 1;
      for (var j = 0; j < boxes.length; j++) {
        var b = boxes[j];
        if (t < b[0] - b[2]) L = Math.max(L, Math.max(0, b[1] - b[3]));
        if (t > b[0] + b[2]) U = Math.min(U, Math.min(1, b[1] + b[3]));
      }
      if (L > U + 1e-12) return { ok: false, error: "the points cannot lie on one non-increasing curve within these tolerances (around time " + (Math.round(t * 1e6) / 1e6) + "): check the digitising or the tolerances" };
      lo += L * dt; hi += U * dt;
    }
    return { ok: true, lower: lo, upper: hi, tau: H };
  }
  function difference(points1, points2, tolT, tolS, H) {
    var a = area(points1, tolT, tolS, H), b = area(points2, tolT, tolS, H);
    if (!a.ok) return { ok: false, error: "arm 1: " + a.error };
    if (!b.ok) return { ok: false, error: "arm 2: " + b.error };
    var lo = b.lower - a.upper, hi = b.upper - a.lower;
    return { ok: true, tau: H, arm1: a, arm2: b, lower: lo, upper: hi, width: hi - lo,
      direction: lo > 0 ? "arm 2 longer" : hi < 0 ? "arm 1 longer" : "not fixed" };
  }
  var api = { area: area, difference: difference };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.AlmKmEnvelope = api;
})(typeof window !== "undefined" ? window : globalThis);
