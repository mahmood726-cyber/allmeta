/* km-total-events-calibrate.js - MIT. Wrapper around AlmKmGuyot (shared/km-guyot-v1.js, GPL-2); it only calls its public API.
 *
 * Problem (measured in benchmark/beyond-r/km-reconstruction): when a paper gives only the starting N and the total number of
 * events (no at-risk table), IPDfromKM's getIPD() sets the number censored to N - events and spreads it evenly over the
 * whole curve. But patients still followed at the end of the study (administrative censoring) are not spread over the curve,
 * so the reconstructed event count is wrong (about -10% in the benchmark) although the total was supplied.
 *
 * Calibration: getIPD(prep, tot) takes the number censored as N - tot in this single-interval case. The reconstructed event
 * count falls as that number rises (fewer people at risk, fewer events for the same curve drop), so the censored number that
 * reproduces the reported events is found by integer bisection and the result is returned with the reported total met.
 * Only used for the one-row at-risk table + reported total events case; otherwise the plain Guyot result is returned.
 * reconstructCalibrated(points, risk, totEvents, maxy) -> { ipd, calibrated, achievedEvents, censoredAssumed, note }
 */
(function (root) {
  "use strict";
  function events(ipd) { var n = 0; for (var i = 0; i < ipd.length; i++) if (ipd[i].event === 1) n++; return n; }
  function reconstructCalibrated(points, risk, totEvents, maxy) {
    var G = root.AlmKmGuyot; if (!G) throw new Error("km-guyot-v1.js is not loaded");
    var base = G.reconstruct(points, risk, totEvents, maxy);
    if (!(risk && risk.length === 1 && Number.isFinite(totEvents))) return { ipd: base.ipd, calibrated: false, achievedEvents: events(base.ipd), note: "" };
    var N = risk[0].n, E = totEvents;
    if (!(E > 0 && E <= N)) return { ipd: base.ipd, calibrated: false, achievedEvents: events(base.ipd), note: "" };
    function at(c) { var r = G.reconstruct(points, risk, N - c, maxy); return { ipd: r.ipd, ev: events(r.ipd) }; }   // c = number assumed censored before the end
    function okNote(c) { return "Number censored before the end of follow-up chosen so that the reconstructed events equal the reported " + E + " (" + c + " censored)."; }
    var lo = 0, hi = Math.max(0, N - E), a = at(lo);
    if (a.ev <= E) return { ipd: a.ipd, calibrated: a.ev === E, achievedEvents: a.ev, censoredAssumed: 0, note: a.ev === E ? okNote(0) : "Even with no censoring the curve gives " + a.ev + " events, fewer than the reported " + E + "; the reported total could not be matched." };
    var b = at(hi);
    if (b.ev >= E) return { ipd: b.ipd, calibrated: b.ev === E, achievedEvents: b.ev, censoredAssumed: hi, note: b.ev === E ? okNote(hi) : "With all remaining patients censored the curve still gives " + b.ev + " events, more than the reported " + E + "." };
    var best = a, bestC = lo;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1, m = at(mid); if (Math.abs(m.ev - E) < Math.abs(best.ev - E)) { best = m; bestC = mid; } if (m.ev > E) lo = mid; else hi = mid; }
    [lo, hi].forEach(function (c) { var m = at(c); if (Math.abs(m.ev - E) < Math.abs(best.ev - E)) { best = m; bestC = c; } });
    return { ipd: best.ipd, calibrated: best.ev === E, achievedEvents: best.ev, censoredAssumed: bestC,
      note: best.ev === E ? okNote(bestC) : "Nearest reachable: " + best.ev + " events for the reported " + E + " (" + bestC + " censored assumed)." };
  }
  root.AlmKmCalibrate = { reconstructCalibrated: reconstructCalibrated };
  if (typeof module !== "undefined" && module.exports) module.exports = root.AlmKmCalibrate;
})(typeof window !== "undefined" ? window : globalThis);
