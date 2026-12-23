/* AlmPothSubsets: ranking certainty for a network meta-analysis fit, after Wigle et al. (Stat Med 2025; arXiv 2501.11596).
 * From the league table of a fit (estimates TE[i][j] = i minus j and their p-values) it builds netrank's pairwise
 * probabilities W[i][j] = P(i better than j) (p/2 on the worse side, 1 - p/2 on the better side), then:
 *   scores(W, idx)       P-scores of the treatments in idx, competing only with each other (paper Eq 10; full set = Eq 6)
 *   poth(scores)         12(m-1)/(m+1) * mean((P - 0.5)^2)   (Eq 5 / Eq 11)
 *   leaveOneOut(W)       rPOTH(j) = POTH - POTH without treatment j   (Eq 12)
 *   cumulative(W)        cPOTH_k = POTH of the k best treatments, k = 2..n   (section 2.5.2)
 * Pure functions; the full-set P-scores equal AlmNmaMultiarm's (tested). Full-set POTH is also in shared/poth.js (validated
 * against the CRAN poth package); this file adds the subset forms and the W construction. */
(function (global) {
  "use strict";
  function pairProbs(L, smallBetter) {
    var n = L.TE.length, W = [];
    for (var i = 0; i < n; i++) { W.push([]); for (var j = 0; j < n; j++) {
      if (i === j) { W[i].push(null); continue; }
      var te = L.TE[i][j], p = L.pval[i][j], better = smallBetter ? te < 0 : te > 0;
      W[i].push(te === 0 ? 0.5 : better ? 1 - p / 2 : p / 2);
    } }
    return W;
  }
  function scores(W, idx) {
    idx = idx || W.map(function (_, i) { return i; });
    var m = idx.length; if (m < 2) return null;
    return idx.map(function (i) { var s = 0; idx.forEach(function (j) { if (j !== i) s += W[i][j]; }); return s / (m - 1); });
  }
  function poth(sc) {
    if (!sc || sc.length < 2) return null; var m = sc.length, s = 0;
    for (var i = 0; i < m; i++) s += (sc[i] - 0.5) * (sc[i] - 0.5);
    return 12 * (m - 1) / (m + 1) * (s / m);
  }
  function pothOf(W, idx) { return poth(scores(W, idx)); }
  function leaveOneOut(W) {
    var n = W.length, all = pothOf(W), out = [];
    if (n < 3) return null;
    for (var j = 0; j < n; j++) { var idx = []; for (var i = 0; i < n; i++) if (i !== j) idx.push(i); var sub = pothOf(W, idx); out.push({ index: j, pothWithout: sub, residual: all - sub }); }
    return out;
  }
  function cumulative(W) {
    var n = W.length, sc = scores(W), order = sc.map(function (s, i) { return i; }).sort(function (a, b) { return sc[b] - sc[a]; }), out = [];
    for (var k = 2; k <= n; k++) { var idx = order.slice(0, k); out.push({ k: k, treatments: idx, cpoth: pothOf(W, idx) }); }
    return out;
  }
  var api = { pairProbs: pairProbs, scores: scores, poth: poth, pothOf: pothOf, leaveOneOut: leaveOneOut, cumulative: cumulative };
  global.AlmPothSubsets = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
