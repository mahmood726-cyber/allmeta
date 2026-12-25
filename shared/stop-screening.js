/* shared/stop-screening.js — "When can I stop screening?" for relevance-ranked screening.
 *
 * Quantile / hypergeometric stopping rule in the spirit of Callaghan & Müller-Hansen 2020
 * (Syst Rev 9:273, "Statistical stopping criteria for automated screening in systematic reviews").
 * Written from the published idea, NOT checked against the paper text or the `buscarR` code
 * (no network when written); only the formulation below is claimed.
 *
 * Formulation (exact):
 *   N records, screened in ranked order; n screened, r relevant among them; recall = r / K,
 *   K = total relevant (unknown). Target recall T (default 0.95).
 *   H0: recall < T  <=>  K >= Kmin := floor(r / T) + 1.
 *   Take the most recent w screened records (the "window", default 50) with rW relevant, and let
 *   rB = r - rW. Records in the window plus the unscreened remainder form an urn of size
 *   M = N - (n - w). Under H0 that urn holds at least Kurn = Kmin - rB relevant records.
 *   Treat the window as a simple random draw of w from the urn:
 *       p = P( Hypergeometric(M, Kurn, w) <= rW ).
 *   p is non-increasing in Kurn, so Kmin is the least-favourable H0 point. Stop when p < alpha
 *   (alpha = 1 - confidence, default 0.05). Reported "confidence" = 1 - p.
 *   Caveat built into the model: "window is a random draw" is conservative only if the ranker puts
 *   relevant records earlier than later (window density >= remainder density). It is a frequentist
 *   test applied repeatedly while screening, so the guarantee is for the pre-planned look schedule
 *   only if validated by simulation — see validation/b9-stop-screening/RESULTS.md.
 *   Not a posterior probability.
 *
 * Also: consecutiveIrrelevant() — the common "stop after m irrelevant in a row" heuristic, for comparison.
 * Pure, UMD. Browser global: window.AlmStopScreening.
 */
(function (global) {
  "use strict";

  var LF = [0, 0]; // log-factorial table, extended on demand (exact running sum of logs)
  function lf(n) { for (var i = LF.length; i <= n; i++) LF.push(LF[i - 1] + Math.log(i)); return LF[n]; }
  function logChoose(n, k) { return (k < 0 || k > n) ? -Infinity : lf(n) - lf(k) - lf(n - k); }

  // P(X <= q), X ~ Hypergeometric: K successes, B failures in the urn, k draws.
  function phyper(q, K, B, k) {
    var M = K + B, lo = Math.max(0, k - B), hi = Math.min(k, K);
    if (q >= hi) return 1;
    if (q < lo) return 0;
    var denom = logChoose(M, k), s = 0;
    for (var x = lo; x <= q; x++) s += Math.exp(logChoose(K, x) + logChoose(B, k - x) - denom);
    return s > 1 ? 1 : s;
  }

  function check(o) {
    var labels = o.labels || [], N = o.N, i;
    for (i = 0; i < labels.length; i++) if (labels[i] !== 0 && labels[i] !== 1) throw new Error("labels must be 0/1");
    if (!(N >= labels.length) || N < 1 || N !== Math.floor(N)) throw new Error("N must be an integer >= number screened");
    var target = o.target == null ? 0.95 : o.target, conf = o.confidence == null ? 0.95 : o.confidence;
    if (!(target > 0 && target < 1)) throw new Error("target must be in (0,1)");
    if (!(conf > 0 && conf < 1)) throw new Error("confidence must be in (0,1)");
    return { labels: labels, N: N, target: target, conf: conf };
  }

  // One test at the current position. o: {labels (0/1 in screening order), N, target, confidence, window}
  function stopTest(o) {
    var c = check(o), labels = c.labels, N = c.N, n = labels.length, r = 0, i;
    for (i = 0; i < n; i++) r += labels[i];
    var alpha = 1 - c.conf;
    var res = { n: n, N: N, r: r, target: c.target, confidence: 0, p: 1, stop: false, saved: N - n, window: 0, rWindow: 0, kMin: null, urn: null, urnRelevantH0: null, alpha: alpha };
    if (n >= N) { res.confidence = 1; res.p = 0; res.stop = true; res.saved = 0; return res; }
    if (r < 1) return res;
    var w = Math.max(1, Math.min(n, o.window == null ? 50 : Math.floor(o.window)));
    var rW = 0; for (i = n - w; i < n; i++) rW += labels[i];
    var kMin = Math.floor(r / c.target) + 1, kUrn = kMin - (r - rW), M = N - (n - w);
    res.window = w; res.rWindow = rW; res.kMin = kMin; res.urn = M; res.urnRelevantH0 = kUrn;
    if (kUrn <= rW) return res;            // window alone already holds >= kUrn relevant: H0 not rejectable
    if (kUrn > M) return res;              // impossible under H0 only if urn too small; cannot reject
    var p = phyper(rW, kUrn, M - kUrn, w);
    res.p = p; res.confidence = 1 - p; res.stop = p < alpha;
    return res;
  }

  // Sweep the look schedule (every `step` records from `minScreened`) and return the first stop, or null.
  function firstStop(labels, o) {
    o = o || {}; var step = o.step || 10, start = o.minScreened || step, N = o.N;
    for (var n = start; n <= labels.length; n += step) {
      var t = stopTest({ labels: labels.slice(0, n), N: N, target: o.target, confidence: o.confidence, window: o.window });
      if (t.stop) return t;
    }
    return null;
  }

  function consecutiveIrrelevant(labels, m) {
    var run = 0;
    for (var i = labels.length - 1; i >= 0 && labels[i] === 0; i--) run++;
    return { run: run, m: m, stop: run >= m };
  }

  var api = { phyper: phyper, logChoose: logChoose, stopTest: stopTest, firstStop: firstStop, consecutiveIrrelevant: consecutiveIrrelevant };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmStopScreening = api;
})(typeof window !== "undefined" ? window : globalThis);
