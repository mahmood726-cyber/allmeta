/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: netmeta 3.4-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* nma/displays-panel.js: four displays of the network on this page, as R netmeta 3.4 gives them.
 *
 *  1. Forest plot of every treatment against the reference        forest(netmeta)
 *  2. Rank probabilities, cumulative ranks, SUCRA, mean rank      rankogram(netmeta)
 *  3. Contribution of each direct comparison to each estimate     netcontrib(netmeta), methods "shortestpath"
 *                                                                 (Papakonstantinou 2018) and "randomwalk" (Davies 2022),
 *                                                                 from the aggregate hat matrix hatmatrix.aggr()
 *  4. Comparison-adjusted funnel plot with small-study tests      funnel(netmeta, order = ), metabias()
 *
 * The network estimates themselves come from shared/nma-multiarm-v1.js (AlmNmaMultiarm), already checked against
 * netmeta; this file adds only what the displays need, each read from the netmeta 3.4 sources:
 *
 *  - Adjusted weights of multi-arm studies (netmeta multiarm()): with r the pairwise variances of a study (plus tau^2
 *    in the random effects model), Lt = -C R C / 2 (C the centring matrix), L its pseudo-inverse, weight of pair
 *    (i, j) = -L[i][j]; weights below 0.1% of the study's total and negative are set to 0.
 *  - Aggregate hat matrix (hatmatrix.aggr): W = summed adjusted weights per direct comparison, L = B' W B,
 *    H = B_full L+ B' W; row "A:B" holds the flow of evidence through every direct comparison for A against B.
 *  - shortestpath: R walks igraph's first breadth-first shortest path through the flow graph of a row, takes the
 *    smallest flow on it, credits it equally to the path's edges and removes exhausted edges, until no path is left.
 *    The same walk is done here (vertices in igraph's order of first appearance, out-edges by target), so tied
 *    shortest paths are resolved as in R.
 *  - randomwalk: R enumerates every simple path of the transition graph and credits each edge with
 *    (path probability) / (path length). The graph is acyclic (evidence flows down a potential), so the same sums are
 *    computed here by counting over (vertex, path length) instead of listing paths: identical numbers, and no
 *    blow-up on large networks (R needs hours on a 22-treatment network).
 *  - rankogram: netmeta draws independent normal values, one per treatment, with mean the effect against the first
 *    treatment and variances from the least-squares split of the pairwise variances (ginv(compMatrix) %*% diag(Cov)),
 *    and tabulates their ranks over nsim draws. Mode "netmeta" gives the exact probabilities of that model by
 *    numerical integration (the limit of R's simulation, with no simulation error). Mode "mvn" ranks draws from the
 *    multivariate normal distribution of the estimates with their full covariance (seeded), as the page's
 *    "probability of being best" does; netmeta's independence model ignores those covariances.
 *  - funnel: every study comparison is turned so that the treatment earlier in the given order comes first, and its
 *    effect is centred at the direct pooled estimate of its comparison (TE.direct, inverse variance with the network
 *    tau^2 in the random effects model). Tests on the centred effects as meta metabias(): Egger (weighted linear
 *    regression on the standard error), Begg-Mazumdar (rank correlation) and Thompson-Sharp (regression with additive
 *    between-study variance, DerSimonian-Laird). R gives them for 10 or more comparisons (k.min); here from 3, flagged.
 *    Begg under the common effect model: the page centres at the exact mean 0 (see funnel()); R's value depends on
 *    rounding noise whenever a comparison has a single study.
 *
 * Directions: this page's estimate is treatment2 - treatment1; matrices here are "row treatment minus column
 * treatment", as the page's league table and as netmeta's TE.random[row, column].
 * Browser: window.AlmNmaDisplays. Node: module.exports (needs globalThis.AlmNmaMultiarm).
 */
(function (global) {
  "use strict";
  var EPS = 2.220446049250313e-16, Z975 = 1.959963984540054;
  var finite = function (x) { return typeof x === "number" && isFinite(x); };
  function engine() {
    var E = global.AlmNmaMultiarm;
    if (!E) throw new Error("shared/nma-multiarm-v1.js (AlmNmaMultiarm) is not loaded.");
    return E;
  }
  function zeros(r, c) { var M = new Array(r); for (var i = 0; i < r; i++) M[i] = new Array(c).fill(0); return M; }
  // netmeta invmat(): pseudo-inverse of a Laplacian, solve(X - J/n) + J/n.
  // The Laplacian carries the unit of the data (weights 1 / SE^2, or variances for a multi-arm study), while J/n does
  // not: taken as it stands, X - J/n loses the weights (SEs above about 1e4: Senn2013 in units 1e5 times larger gave
  // contributions wrong by 0.4) or loses J/n (SEs below about 1e-6) and is refused as singular beyond that. So the
  // matrix is first divided by a power of two near its largest diagonal entry (exact in floating point) and the
  // pseudo-inverse is multiplied back: pinv(L) = pinv(L / c) / c. The result no longer depends on the outcome unit.
  function laplacianPinv(L) {
    var n = L.length, A = zeros(n, n), i, j, m = 0;
    for (i = 0; i < n; i++) if (Math.abs(L[i][i]) > m) m = Math.abs(L[i][i]);
    if (!(m > 0) || !isFinite(m)) throw new RangeError("The network is disconnected or its weights are degenerate.");
    var c = Math.pow(2, Math.round(Math.log(m) / Math.LN2));
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) A[i][j] = L[i][j] / c - 1 / n;
    var inv = engine()._invert(A);
    if (!inv) throw new RangeError("The network is disconnected or its weights are degenerate.");
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) inv[i][j] = (inv[i][j] + 1 / n) / c;
    return inv;
  }
  /* Separator between treatment names in a comparison or design label. ":" unless a treatment name contains it:
   * "X:Y" + "Z" and "X" + "Y:Z" would both read "X:Y:Z" and two different comparisons or designs would become one.
   * Then the first of netmeta's alternatives (its sep.trts rule: "-", "_", "/", "+", ".", "|", "*") that is in no
   * name is used, so a label always reads back as one list of treatments. If every one is used, the analysis is refused. */
  var SEPS = [":", "-", "_", "/", "+", ".", "|", "*"];
  function sepFor(trts) {
    for (var s = 0; s < SEPS.length; s++) if (!trts.some(function (t) { return String(t).indexOf(SEPS[s]) >= 0; })) return SEPS[s];
    throw new RangeError("Treatment names use every separator character (: - _ / + . | *), so comparison and design labels would be ambiguous. Rename a treatment so that at least one of these characters is free.");
  }
  var pairLabel = function (trts, i, j, sep) { return trts[i] + (sep || sepFor(trts)) + trts[j]; };

  // ---- data as netmeta holds it ----
  /* rows: [{study, t1, t2, est, se}] (est = t2 - t1). trts: sorted treatment names. tau2: 0 for the common effect model.
   * Returns the comparisons turned as netmeta turns them (treat1 before treat2 in trts, TE = treat1 - treat2), with
   * the adjusted weight of each (multi-arm studies reduced as netmeta multiarm()). */
  function prepare(rows, trts, tau2) {
    var pos = Object.create(null); trts.forEach(function (t, i) { pos[t] = i; });
    var obs = rows.map(function (r, k) {
      // netmeta call: treat1 = t2, treat2 = t1, TE = est
      var a = pos[r.t2], b = pos[r.t1], te = r.est;
      if (a === undefined || b === undefined) throw new RangeError("Row " + (k + 1) + ": unknown treatment.");
      if (a > b) { var s = a; a = b; b = s; te = -te; }
      return { row: k, study: String(r.study), i: a, j: b, TE: te, se: r.se, w: NaN };
    });
    var by = Object.create(null), order = [];
    obs.forEach(function (o) { if (!by[o.study]) { by[o.study] = []; order.push(o.study); } by[o.study].push(o); });
    order.forEach(function (id) {
      var g = by[id];
      if (g.length === 1) { g[0].w = 1 / (g[0].se * g[0].se + tau2); return; }
      var arms = []; g.forEach(function (o) { if (arms.indexOf(o.i) < 0) arms.push(o.i); if (arms.indexOf(o.j) < 0) arms.push(o.j); });
      arms.sort(function (x, y) { return x - y; });
      var k = arms.length;
      if (g.length !== k * (k - 1) / 2) throw new RangeError("Study " + id + ": a multi-arm study needs every pair of its arms once.");
      var R = zeros(k, k);
      g.forEach(function (o) { var a = arms.indexOf(o.i), b = arms.indexOf(o.j), v = o.se * o.se + tau2; R[a][b] = v; R[b][a] = v; });
      // Lt = -C R C / 2, C = I - J/k
      var rm = R.map(function (row) { return row.reduce(function (s, x) { return s + x; }, 0) / k; }), gm = rm.reduce(function (s, x) { return s + x; }, 0) / k;
      var Lt = zeros(k, k), a, b;
      for (a = 0; a < k; a++) for (b = 0; b < k; b++) Lt[a][b] = -0.5 * (R[a][b] - rm[a] - rm[b] + gm);
      var L = laplacianPinv(Lt), W = zeros(k, k), tot = 0;
      for (a = 0; a < k; a++) for (b = 0; b < k; b++) if (a !== b) W[a][b] = -L[a][b];
      for (a = 1; a < k; a++) for (b = 0; b < a; b++) tot += Math.abs(W[a][b]);
      for (a = 0; a < k; a++) for (b = 0; b < k; b++) if (W[a][b] < 0 && Math.abs(W[a][b]) / tot < 0.001) W[a][b] = 0;
      g.forEach(function (o) { o.w = W[arms.indexOf(o.i)][arms.indexOf(o.j)]; });
    });
    obs.forEach(function (o) { o.seAdj = o.w > 0 ? Math.sqrt(1 / o.w) : NaN; });
    return obs;
  }

  /* Aggregate hat matrix (netmeta hatmatrix.aggr, type "long"): rows every pair of treatments, columns the direct
   * comparisons, both in netmeta's order (first treatment, then second). */
  function hatMatrix(obs, trts) {
    var n = trts.length, W = zeros(n, n), has = zeros(n, n), i, j;
    obs.forEach(function (o) { W[o.i][o.j] += o.w; has[o.i][o.j] = 1; });
    var direct = [], all = [];
    for (i = 0; i < n - 1; i++) for (j = i + 1; j < n; j++) { all.push([i, j]); if (has[i][j]) direct.push([i, j]); }
    var L = zeros(n, n);
    direct.forEach(function (d) { var w = W[d[0]][d[1]]; L[d[0]][d[0]] += w; L[d[1]][d[1]] += w; L[d[0]][d[1]] -= w; L[d[1]][d[0]] -= w; });
    var Lp = laplacianPinv(L);
    // rounding noise to exact zero, relative to the largest entry (an absolute 10 * EPS erased the whole matrix once
    // the weights reached about 1e15, i.e. SEs of about 3e-8)
    var lpMax = 0;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (Math.abs(Lp[i][j]) > lpMax) lpMax = Math.abs(Lp[i][j]);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (Math.abs(Lp[i][j]) < 10 * EPS * lpMax) Lp[i][j] = 0;
    var H = all.map(function (p) {
      return direct.map(function (d) { return (Lp[p[0]][d[0]] - Lp[p[0]][d[1]] - Lp[p[1]][d[0]] + Lp[p[1]][d[1]]) * W[d[0]][d[1]]; });
    });
    return { trts: trts, all: all, direct: direct, H: H, W: W, Lplus: Lp,
      rows: all.map(function (p) { return pairLabel(trts, p[0], p[1]); }), cols: direct.map(function (p) { return pairLabel(trts, p[0], p[1]); }) };
  }

  // ---- contribution matrix ----
  // netcontrib(method = "shortestpath"): one row of the hat matrix.
  function shortestPathRow(hat, r) {
    var direct = hat.direct, m = direct.length, source = hat.all[r][0], target = hat.all[r][1];
    // Directed flow graph: comparison c runs first -> second when its flow is positive, else second -> first.
    var edges = [], vid = Object.create(null), nv = 0, c;
    var id = function (t) { if (vid[t] === undefined) vid[t] = nv++; return vid[t]; };
    for (c = 0; c < m; c++) {
      var h = hat.H[r][c], from = h > 0 ? direct[c][0] : direct[c][1], to = h > 0 ? direct[c][1] : direct[c][0];
      edges.push({ from: id(from), to: id(to), flow: Math.abs(h), label: c, alive: true });   // igraph ids: first appearance, from before to
    }
    var weights = new Array(m).fill(0);
    if (vid[source] === undefined || vid[target] === undefined) return weights;
    var s = vid[source], t = vid[target];
    for (;;) {
      // igraph breadth-first search: out-edges of a vertex by target id, then by edge id; first discovery wins.
      var out = []; for (c = 0; c < nv; c++) out.push([]);
      edges.forEach(function (e, k) { if (e.alive) out[e.from].push(k); });
      out.forEach(function (list) { list.sort(function (a, b) { return edges[a].to - edges[b].to || a - b; }); });
      var parent = new Array(nv).fill(-1), seen = new Array(nv).fill(false), queue = [s], qi = 0, found = false;
      seen[s] = true;
      while (qi < queue.length && !found) {
        var act = queue[qi++], list = out[act];
        for (c = 0; c < list.length; c++) {
          var e = edges[list[c]];
          if (seen[e.to]) continue;
          seen[e.to] = true; parent[e.to] = list[c]; queue.push(e.to);
          if (e.to === t) { found = true; break; }
        }
      }
      if (!found) break;
      var path = [], v = t;
      while (v !== s) { path.push(parent[v]); v = edges[parent[v]].from; }
      var flow = Infinity;
      path.forEach(function (k) { if (edges[k].flow < flow) flow = edges[k].flow; });
      path.forEach(function (k) {
        var e2 = edges[k];
        e2.flow -= flow; weights[e2.label] += flow / path.length;
        if (e2.flow === 0) e2.alive = false;
      });
    }
    return weights.map(function (w) { return Math.abs(w) < 10 * EPS ? 0 : w; });
  }

  // netcontrib(method = "randomwalk"): one row; the sums over all simple paths, computed without listing the paths.
  function randomWalkRow(hat, r) {
    var n = hat.trts.length, t1 = hat.all[r][0], t2 = hat.all[r][1], Q = zeros(n, n), i, j, l;
    hat.direct.forEach(function (d, c) { var h = hat.H[r][c]; if (h > 0) Q[d[0]][d[1]] = h; else if (h < 0) Q[d[1]][d[0]] = -h; });
    var P = zeros(n, n);
    for (i = 0; i < n; i++) {
      var sum = 0; for (j = 0; j < n; j++) sum += Q[i][j];
      // ginv(diag(rowSums)): a zero row sum stays zero
      if (Math.abs(sum) > 0) for (j = 0; j < n; j++) P[i][j] = Q[i][j] / sum;
    }
    for (j = 0; j < n; j++) P[t2][j] = 0;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (Math.abs(P[i][j]) < 1000 * EPS) P[i][j] = 0;
    // Topological order (the flow graph is acyclic).
    var indeg = new Array(n).fill(0), order = [], stack = [];
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (P[i][j] > 0) indeg[j]++;
    for (i = 0; i < n; i++) if (indeg[i] === 0) stack.push(i);
    while (stack.length) { var u = stack.pop(); order.push(u); for (j = 0; j < n; j++) if (P[u][j] > 0 && --indeg[j] === 0) stack.push(j); }
    if (order.length !== n) throw new RangeError("The evidence flow of " + hat.rows[r] + " has a cycle; the random walk contributions cannot be computed.");
    // F[v][l]: probability of reaching v from t1 in exactly l steps; G[v][l]: of reaching t2 from v in exactly l steps.
    var F = zeros(n, n), G = zeros(n, n);
    F[t1][0] = 1; G[t2][0] = 1;
    order.forEach(function (u2) { for (var b = 0; b < n; b++) if (P[u2][b] > 0) for (l = 0; l < n - 1; l++) if (F[u2][l] !== 0) F[b][l + 1] += F[u2][l] * P[u2][b]; });
    order.slice().reverse().forEach(function (u3) { if (u3 === t2) return; for (var b = 0; b < n; b++) if (P[u3][b] > 0) for (l = 0; l < n - 1; l++) if (G[b][l] !== 0) G[u3][l + 1] += P[u3][b] * G[b][l]; });
    var R = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if (!(P[i][j] > 0)) continue;
      var acc = 0;
      for (var l1 = 0; l1 < n; l1++) { if (F[i][l1] === 0) continue; for (var l2 = 0; l1 + l2 + 1 < n + 1 && l2 < n; l2++) if (G[j][l2] !== 0) acc += F[i][l1] * P[i][j] * G[j][l2] / (l1 + l2 + 1); }
      R[i][j] = acc;
    }
    return hat.all.map(function (p) { var w = Math.max(R[p[0]][p[1]], R[p[1]][p[0]]); return Math.abs(w) < 10 * EPS ? 0 : w; });
  }

  /* Contribution matrix. method "shortestpath": rows all pairs, columns the direct comparisons. "randomwalk": columns
   * the comparisons with a non-zero contribution somewhere (as netmeta drops empty columns). */
  function contribution(hat, method) {
    method = method || "shortestpath";
    var rows = hat.rows, w, cols;
    if (method === "shortestpath") { w = hat.all.map(function (_, r) { return shortestPathRow(hat, r); }); cols = hat.cols.slice(); }
    else if (method === "randomwalk") {
      var full = hat.all.map(function (_, r) { return randomWalkRow(hat, r); });
      var keep = hat.all.map(function (_, c) { var s = 0; full.forEach(function (row) { s += row[c]; }); return s > 0; });
      cols = rows.filter(function (_, c) { return keep[c]; });
      w = full.map(function (row) { return row.filter(function (_, c) { return keep[c]; }); });
    } else throw new RangeError("Unknown contribution method " + method + ".");
    return { method: method, rows: rows, cols: cols, w: w };
  }

  // ---- rank probabilities ----
  var GL = (function () { // 24-point Gauss-Legendre on [-1, 1], by Newton iteration on the Legendre polynomial
    var n = 24, x = [], w = [];
    for (var i = 0; i < n; i++) {
      var z = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), pp = 1;
      for (var it = 0; it < 100; it++) {
        var p1 = 1, p2 = 0;
        for (var j = 1; j <= n; j++) { var p3 = p2; p2 = p1; p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j; }
        pp = n * (z * p1 - p2) / (z * z - 1);
        var dz = p1 / pp; z -= dz;
        if (Math.abs(dz) < 1e-16) break;
      }
      x.push(z); w.push(2 / ((1 - z * z) * pp * pp));
    }
    return { x: x, w: w };
  })();
  var pnormLower = function (z) { var D = engine()._dist; return z < 0 ? D.pnormUpper(-z) : 1 - D.pnormUpper(z); };
  // netmeta's per-treatment variances: ginv(compMatrix) %*% (variances of all pairwise estimates)
  function independentVariances(V) {
    var n = V.length, S = new Array(n).fill(0), T = 0, i, j;
    if (n === 2) return [V[0][1] / 2, V[0][1] / 2];
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (i !== j) { S[i] += V[i][j]; if (i < j) T += V[i][j]; }
    return S.map(function (s) { return (s - T / (n - 1)) / (n - 2); });
  }
  /* Exact rank probabilities of independent normal variables: P[i][r] = P(treatment i has rank r + 1), rank 1 the
   * smallest value. P(rank) = integral of the density of i times P(exactly r of the others lie below). */
  function exactRanks(theta, v) {
    // Ranks do not depend on the outcome unit; the integration below has absolute step limits, so it is run on the
    // values divided by the largest standard deviation (in units of 1e-12 every step was skipped and the mean ranks
    // came out wrong by more than 1).
    var unit = Math.sqrt(v.reduce(function (m, x) { return Math.max(m, x); }, 0));
    if (unit > 0 && isFinite(unit)) { theta = theta.map(function (x) { return x / unit; }); v = v.map(function (x) { return x / unit / unit; }); }
    var n = theta.length, sd = v.map(Math.sqrt), out = zeros(n, n), K = [-9, -6, -3, -1, 0, 1, 3, 6, 9];
    // A treatment with variance 0 (the hub of a star network) sits at its mean: others are below it or not.
    var below = function (o, x) { return sd[o] > 0 ? pnormLower((x - theta[o]) / sd[o]) : x > theta[o] ? 1 : x < theta[o] ? 0 : 0.5; };
    var others = function (i, x) {
      var d = [1];
      for (var o = 0; o < n; o++) {
        if (o === i) continue;
        var q = below(o, x), nd = new Array(d.length + 1).fill(0);
        for (var t = 0; t < d.length; t++) { nd[t] += d[t] * (1 - q); nd[t + 1] += d[t] * q; }
        d = nd;
      }
      return d;
    };
    for (var i = 0; i < n; i++) {
      if (!(sd[i] > 0)) { out[i] = others(i, theta[i]); continue; }
      var lo = theta[i] - 12 * sd[i], hi = theta[i] + 12 * sd[i], cuts = [lo, hi];
      for (var j = 0; j < n; j++) K.forEach(function (c) { var x = theta[j] + c * sd[j]; if (x > lo && x < hi) cuts.push(x); });
      cuts.sort(function (a, b) { return a - b; });
      for (var c = 0; c + 1 < cuts.length; c++) {
        var a = cuts[c], b = cuts[c + 1];
        if (b - a < 1e-14 * Math.max(1, Math.abs(a))) continue;
        for (var g = 0; g < GL.x.length; g++) {
          var x = (a + b) / 2 + (b - a) / 2 * GL.x[g], zi = (x - theta[i]) / sd[i];
          var dens = Math.exp(-0.5 * zi * zi) / (sd[i] * Math.sqrt(2 * Math.PI)) * GL.w[g] * (b - a) / 2;
          if (dens === 0) continue;
          var d = others(i, x);
          for (var r = 0; r < n; r++) out[i][r] += dens * d[r];
        }
      }
    }
    return out;
  }
  // xoshiro128** seeded by splitmix32; standard normals by the polar method.
  function rng(seed) {
    var h = seed >>> 0;
    var sm = function () { h = (h + 0x9e3779b9) >>> 0; var z = h; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return (z ^ (z >>> 16)) >>> 0; };
    var s = [sm(), sm(), sm(), sm()];
    var next = function () {
      var r = Math.imul(s[1], 5); r = ((r << 7) | (r >>> 25)) >>> 0; r = Math.imul(r, 9) >>> 0;
      var t = s[1] << 9; s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = ((s[3] << 11) | (s[3] >>> 21)) >>> 0;
      return r;
    };
    var unif = function () { return (next() + 0.5) / 4294967296; }, spare = null;
    return { unif: unif, norm: function () {
      if (spare !== null) { var k = spare; spare = null; return k; }
      for (;;) { var u = 2 * unif() - 1, v2 = 2 * unif() - 1, q = u * u + v2 * v2; if (q > 0 && q < 1) { var f = Math.sqrt(-2 * Math.log(q) / q); spare = v2 * f; return u * f; } }
    } };
  }
  /* Rank probabilities from draws of the multivariate normal distribution of the estimates.
   * d, cov: effects of the non-reference treatments against the reference and their covariance; refIndex: position of
   * the reference among all treatments (its value is 0 in every draw). */
  function mvnRanks(d, cov, refIndex, nsim, seed) {
    var m = d.length, n = m + 1, C = zeros(m, m), i, j, k;
    // Cholesky with a zero pivot allowed (a singular covariance still gives valid draws)
    for (i = 0; i < m; i++) for (j = 0; j <= i; j++) {
      var s = cov[i][j]; for (k = 0; k < j; k++) s -= C[i][k] * C[j][k];
      if (i === j) { if (s < -1e-10 * Math.max(1, Math.abs(cov[i][i]))) throw new RangeError("The covariance matrix of the estimates is not positive semi-definite."); C[i][i] = s > 0 ? Math.sqrt(s) : 0; }
      else C[i][j] = C[j][j] > 0 ? s / C[j][j] : 0;
    }
    var R = rng(seed === undefined ? 20261215 : seed), counts = zeros(n, n), z = new Array(m), x = new Array(n), idx = new Array(n);
    for (var it = 0; it < nsim; it++) {
      for (i = 0; i < m; i++) z[i] = R.norm();
      var p = 0;
      for (i = 0; i < n; i++) {
        if (i === refIndex) { x[i] = 0; continue; }
        var val = d[p]; for (k = 0; k <= p; k++) val += C[p][k] * z[k];
        x[i] = val; p++;
      }
      for (i = 0; i < n; i++) idx[i] = i;
      idx.sort(function (a, b) { return x[a] - x[b]; });
      for (i = 0; i < n; i++) counts[idx[i]][i]++;
    }
    return counts.map(function (row) { return row.map(function (c) { return c / nsim; }); });
  }
  // rankogram() summaries. P: rank probabilities with rank 1 = best.
  function rankSummary(P) {
    var n = P.length;
    return P.map(function (row) {
      var cum = [], s = 0, sucra = 0, mean = 0, med = null;
      row.forEach(function (p, r) { s += p; cum.push(s); mean += (r + 1) * p; if (r < n - 1) sucra += s; if (med === null && s >= 0.5) med = r + 1; });
      return { prob: row, cum: cum, sucra: n > 1 ? sucra / (n - 1) : null, meanRank: mean, medianRank: med };
    });
  }
  /* Rank probabilities of a fitted network.
   *   TE, seTE: n x n matrices (row minus column) of the model; smallValues "desirable" | "undesirable";
   *   mode "netmeta" (exact, independence model) or "mvn" (needs fit = AlmNmaMultiarm.fit(...) of the same model). */
  function rankogram(trts, TE, seTE, opts) {
    opts = opts || {};
    if (opts.smallValues != null && opts.smallValues !== "desirable" && opts.smallValues !== "undesirable") throw new RangeError("Unknown smallValues " + JSON.stringify(opts.smallValues) + " (desirable or undesirable).");
    var n = trts.length, sign = opts.smallValues === "undesirable" ? -1 : 1, mode = opts.mode || "netmeta", P, note = null;
    if (mode === "netmeta") {
      var V = TE.map(function (_, i) { return TE.map(function (_2, j) { return seTE[i][j] * seTE[i][j]; }); });
      var v = independentVariances(V), theta = trts.map(function (_, i) { return sign * TE[i][0]; });
      // In a star network the hub's variance is 0 exactly and arrives as rounding noise of either sign; netmeta
      // draws it as 0 (mvtnorm::rmvnorm), so rankogram() works there. More than one such treatment, or a variance
      // that is really negative, means the independence model does not fit the network.
      var vmax = v.reduce(function (m, x) { return Math.max(m, Math.abs(x)); }, 0);
      v = v.map(function (x) { return Math.abs(x) <= 1e-9 * vmax ? 0 : x; });
      if (v.some(function (x) { return x < 0; }) || v.filter(function (x) { return x === 0; }).length > 1) throw new RangeError("netmeta's rankogram model gives a treatment a variance that is not positive on this network; use the multivariate normal mode.");
      P = exactRanks(theta, v);
      return { mode: mode, trts: trts, theta: trts.map(function (_, i) { return TE[i][0]; }), variance: v, rows: rankSummary(P), nsim: null };
    }
    if (mode !== "mvn") throw new RangeError("Unknown rank mode " + mode + ".");
    var fit = opts.fit;
    if (!fit || !fit.ok) throw new RangeError("The multivariate normal mode needs the fitted model.");
    var order = fit.nonref.map(function (t) { return trts.indexOf(t); }), refIndex = trts.indexOf(fit.refTreat);
    // draws in the order of trts: permute d and cov to increasing treatment position
    var perm = order.map(function (p, k) { return [p, k]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return x[1]; });
    var d = perm.map(function (k) { return sign * fit.d[k]; }), cov = perm.map(function (a) { return perm.map(function (b) { return fit.cov[a][b]; }); });
    var nsim = opts.nsim || 100000;
    P = mvnRanks(d, cov, refIndex, nsim, opts.seed);
    return { mode: mode, trts: trts, rows: rankSummary(P), nsim: nsim, seed: opts.seed === undefined ? 20261215 : opts.seed, note: note };
  }

  // ---- comparison-adjusted funnel ----
  var D = function () { return engine()._dist; };
  function egger(y, se) { // lm(y ~ se, weights = 1 / se^2): meta metabias(method.bias = "Egger")
    var k = y.length, sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0, i;
    for (i = 0; i < k; i++) { var w = 1 / (se[i] * se[i]); sw += w; swx += w * se[i]; swy += w * y[i]; swxx += w * se[i] * se[i]; swxy += w * se[i] * y[i]; }
    var den = sw * swxx - swx * swx, slope = (sw * swxy - swx * swy) / den, int = (swy - slope * swx) / sw, rss = 0;
    for (i = 0; i < k; i++) { var e = y[i] - int - slope * se[i]; rss += e * e / (se[i] * se[i]); }
    var s2 = rss / (k - 2), seSlope = Math.sqrt(s2 * sw / den), t = slope / seSlope;
    return { statistic: t, df: k - 2, p: 2 * D().ptUpper(Math.abs(t), k - 2), slope: slope, seSlope: seSlope, intercept: int, tau: Math.sqrt(s2) };
  }
  function thompson(y, se) { // rma(yi, sei, mods = ~ sei, method = "DL", test = "t"): metabias(method.bias = "Thompson")
    var k = y.length, i, fitW = function (t2) {
      var sw = 0, swx = 0, swy = 0, swxx = 0, swxy = 0, sww = 0, swwx = 0, swwxx = 0;
      for (i = 0; i < k; i++) { var w = 1 / (se[i] * se[i] + t2); sw += w; swx += w * se[i]; swy += w * y[i]; swxx += w * se[i] * se[i]; swxy += w * se[i] * y[i]; sww += w * w; swwx += w * w * se[i]; swwxx += w * w * se[i] * se[i]; }
      var den = sw * swxx - swx * swx, slope = (sw * swxy - swx * swy) / den, int = (swy - slope * swx) / sw, Q = 0;
      for (i = 0; i < k; i++) { var e = y[i] - int - slope * se[i]; Q += e * e / (se[i] * se[i] + t2); }
      // trace(P) = sum(w) - trace((X'WX)^-1 X'W^2X)
      var tr = sw - (swxx * sww - 2 * swx * swwx + sw * swwxx) / den;
      return { slope: slope, int: int, Q: Q, tr: tr, seSlope: Math.sqrt(sw / den) };
    };
    var f0 = fitW(0), tau2 = Math.max(0, (f0.Q - (k - 2)) / f0.tr), f1 = fitW(tau2), t = f1.slope / f1.seSlope;
    return { statistic: t, df: k - 2, p: 2 * D().ptUpper(Math.abs(t), k - 2), slope: f1.slope, seSlope: f1.seSlope, intercept: f1.int, tau: Math.sqrt(tau2) };
  }
  // meta kentau(): rank correlation of the standardised effect with the variance. centre: the common effect estimate
  // when it is known exactly (see funnel()); otherwise the inverse-variance mean, as metabias() computes it.
  function begg(y, se, centre) {
    var k = y.length, sw = 0, swy = 0, i, j;
    for (i = 0; i < k; i++) { sw += 1 / (se[i] * se[i]); swy += y[i] / (se[i] * se[i]); }
    var mu = centre === undefined ? swy / sw : centre, x = y.map(function (v, a) { return (v - mu) / Math.sqrt(se[a] * se[a] - 1 / sw); }), v2 = se.map(function (s) { return s * s; }), S = 0;
    for (i = 0; i < k - 1; i++) for (j = i + 1; j < k; j++) S += Math.sign(x[j] - x[i]) * Math.sign(v2[j] - v2[i]);
    var ties = function (a) { var c = Object.create(null); a.forEach(function (q) { c[q] = (c[q] || 0) + 1; }); return Object.keys(c).map(function (q) { return c[q]; }); };
    var t = ties(x), u = ties(v2), sum = function (a, f) { return a.reduce(function (s, q) { return s + f(q); }, 0); };
    var seKs = Math.sqrt((k * (k - 1) * (2 * k + 5) - sum(t, function (q) { return q * (q - 1) * (2 * q + 5); }) - sum(u, function (q) { return q * (q - 1) * (2 * q + 5); })) / 18 +
      sum(t, function (q) { return q * (q - 1) * (q - 2); }) * sum(u, function (q) { return q * (q - 1) * (q - 2); }) / (9 * k * (k - 1) * (k - 2)) +
      sum(t, function (q) { return q * (q - 1); }) * sum(u, function (q) { return q * (q - 1); }) / (2 * k * (k - 1)));
    var z = S / seKs;
    return { statistic: z, df: null, p: 2 * D().pnormUpper(Math.abs(z)), ks: S, seKs: seKs };
  }
  /* Comparison-adjusted funnel plot data (netmeta funnel.netmeta with a full order of the treatments).
   *   obs: prepare(rows, trts, 0) (the unadjusted standard errors are used); order: all treatments, in the order that
   *   defines the direction of every comparison; tau2: the network tau^2 for the random effects model, 0 for common. */
  function funnel(obs, trts, order, tau2) {
    var n = trts.length, rank = trts.map(function (t) { var p = order.indexOf(t); if (p < 0) throw new RangeError("The order must list every treatment; " + t + " is missing."); return p; });
    if (order.length !== n || order.some(function (t) { return trts.indexOf(t) < 0; })) throw new RangeError("The order must list each of the " + n + " treatments once.");
    // direct pooled estimates in netmeta's orientation (i before j in trts)
    var sw = zeros(n, n), swy = zeros(n, n);
    obs.forEach(function (o) { var w = 1 / (o.se * o.se + (tau2 || 0)); sw[o.i][o.j] += w; swy[o.i][o.j] += w * o.TE; });
    var pts = obs.map(function (o, k) {
      var direct = swy[o.i][o.j] / sw[o.i][o.j], a = o.i, b = o.j, te = o.TE;
      if (rank[a] > rank[b]) { a = o.j; b = o.i; te = -te; direct = -direct; }
      return { k: k, study: o.study, treat1: trts[a], treat2: trts[b], r1: rank[a], r2: rank[b], TE: te, TEdirect: direct, TEadj: te - direct, seTE: o.se };
    });
    pts.sort(function (p, q) { return p.r1 - q.r1 || p.r2 - q.r2 || p.k - q.k; });
    var y = pts.map(function (p) { return p.TEadj; }), se = pts.map(function (p) { return p.seTE; }), k = pts.length, tests = { egger: null, begg: null, thompson: null }, why = null;
    var distinct = se.some(function (s) { return s !== se[0]; });
    if (k < 3) why = "fewer than 3 comparisons";
    else if (!distinct) why = "all comparisons have the same standard error";
    else {
      // The centred effects have inverse-variance mean exactly 0 under the common effect model (each comparison is
      // centred at its own inverse-variance mean). metabias() recomputes that mean in floating point and gets about
      // 1e-17 with a sign that depends on rounding; every comparison with a single study has centred effect exactly
      // 0, and the sign of that noise then decides the rank of all of them, so R's Begg statistic is not reproducible
      // there. The page uses the exact mean 0 (tied values are handled by the tie-corrected variance).
      var exactCentre = !(tau2 > 0);
      tests = { egger: egger(y, se), begg: exactCentre ? begg(y, se, 0) : begg(y, se), thompson: thompson(y, se) };
    }
    var sep = sepFor(trts), comps = []; pts.forEach(function (p) { var c = p.treat1 + sep + p.treat2; if (comps.indexOf(c) < 0) comps.push(c); p.comparison = c; });
    return { order: order.slice(), points: pts, comparisons: comps, k: k, tests: tests, testsNote: why, belowKmin: k < 10,
      beggExactCentre: !!tests.begg && !(tau2 > 0) && y.some(function (v) { return v === 0; }) };
  }

  // ---- forest against the reference ----
  /* a: AlmNmaMultiarm.analyse(...) result; model "common" | "random"; ref: reference treatment;
   * sort "name" | "effect" | "pscore" (best first). Effects are treatment minus reference. */
  function forest(a, model, ref, sort) {
    var L = model === "random" ? a.random : a.common, r = a.treatments.indexOf(ref);
    if (r < 0) throw new RangeError("Unknown reference treatment " + ref + ".");
    var ps = model === "random" ? a.pscore.random : a.pscore.common;
    var rows = a.treatments.map(function (t, i) {
      return { treatment: t, est: L.TE[i][r], se: L.seTE[i][r], lo: L.lower[i][r], hi: L.upper[i][r], p: L.pval[i][r],
        piLo: model === "random" && a.predict ? a.predict.lower[i][r] : null, piHi: model === "random" && a.predict ? a.predict.upper[i][r] : null, pscore: ps[i] };
    }).filter(function (x) { return x.treatment !== ref; });
    if (sort === "effect") rows.sort(function (x, y) { return x.est - y.est; });
    else if (sort === "pscore") rows.sort(function (x, y) { return y.pscore - x.pscore; });
    return { ref: ref, model: model, rows: rows };
  }

  // ---- everything for the page ----
  /* rows: the page's parsed contrasts; opts: { ref, model "common"|"random", method, likelihood, randomCi, smallValues,
   *   contribution "shortestpath"|"randomwalk", rankMode "netmeta"|"mvn", nsim, seed, order [..], forestSort } */
  function analyse(rows, opts) {
    opts = opts || {};
    var E = engine(), eo = { ref: opts.ref || undefined, randomCi: opts.randomCi || "classic", smallValues: opts.smallValues || "desirable", method: opts.method || "DL" };
    if (opts.likelihood) eo.likelihood = opts.likelihood;
    var a = E.analyse(rows, eo);
    if (!a.ok) throw new RangeError(a.error || "The network could not be analysed.");
    var model = opts.model === "random" ? "random" : "common", trts = a.treatments, ref = opts.ref && trts.indexOf(opts.ref) >= 0 ? opts.ref : trts[0];
    var tau2 = model === "random" && a.tau2 !== null ? a.tau2 : 0, L = model === "random" ? a.random : a.common;
    var obs = prepare(rows, trts, tau2), hat = hatMatrix(obs, trts);
    var out = { analysis: a, model: model, ref: ref, trts: trts, tau2: tau2, obs: obs, hat: hat };
    out.forest = forest(a, model, ref, opts.forestSort || "name");
    out.contribution = contribution(hat, opts.contribution || "shortestpath");
    var rankOpts = { smallValues: eo.smallValues, mode: opts.rankMode || "netmeta", nsim: opts.nsim, seed: opts.seed };
    if (rankOpts.mode === "mvn") {
      var fo = { ref: ref, model: model === "random" ? "re" : "fe" };
      if (model === "random") { fo.method = eo.method; if (opts.likelihood) fo.likelihood = opts.likelihood; }
      rankOpts.fit = E.fit(rows, fo);
    }
    try { out.rank = rankogram(trts, L.TE, L.seTE, rankOpts); out.rankError = null; }
    catch (e) { out.rank = null; out.rankError = e.message; }
    out.pscore = model === "random" ? a.pscore.random : a.pscore.common;
    var order = opts.order && opts.order.length ? opts.order : trts;
    out.funnel = funnel(prepare(rows, trts, 0), trts, order, tau2);
    return out;
  }

  var api = { prepare: prepare, hatMatrix: hatMatrix, contribution: contribution, shortestPathRow: shortestPathRow, randomWalkRow: randomWalkRow,
    sepFor: sepFor, independentVariances: independentVariances, exactRanks: exactRanks, mvnRanks: mvnRanks, rankSummary: rankSummary, rankogram: rankogram,
    funnel: funnel, egger: egger, begg: begg, thompson: thompson, forest: forest, analyse: analyse, _rng: rng, Z975: Z975 };

  // ---- drawings and exports ----
  var esc = function (x) { return String(x).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var f1 = function (v) { return v.toFixed(1); };
  function ticks(lo, hi, want) {
    var span = hi - lo; if (!(span > 0)) return [lo];
    var step = Math.pow(10, Math.floor(Math.log10(span / want))), err = span / want / step;
    step *= err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1;
    var out = [], t = Math.ceil(lo / step - 1e-9) * step;
    for (; t <= hi + step * 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
    return out;
  }
  var num = function (x) { var a = Math.abs(x); return a !== 0 && (a < 1e-3 || a >= 1e5) ? x.toExponential(1) : String(Number(x.toPrecision(3))); };
  var COLOURS = ["#1f4fbf", "#c62828", "#2e7d32", "#6a1b9a", "#ef6c00", "#00838f", "#5d4037", "#ad1457", "#455a64", "#9e9d24"];

  /* Extra decimals when the smallest standard error is below 0.01, as in the tables of the page (smallUnitDigits). */
  function moreDigits(ses) {
    var e = Math.floor(Math.log10(Math.min.apply(null, ses)));
    return isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;
  }
  /* Forest plot against the reference. opts: { exp, title, moreDigits } */
  function forestSvg(fo, opts) {
    opts = opts || {};
    var wide = 20 * (opts.moreDigits || 0);   // room for the longer numbers
    var rows = fo.rows, rh = 24, W = 760 + wide, lw = 190, tw = 190 + wide, m = { t: 34, b: 44 }, pw = W - lw - tw - 20, H = m.t + rows.length * rh + m.b;
    var lo = 0, hi = 0;
    rows.forEach(function (r) { [r.lo, r.hi, r.piLo, r.piHi].forEach(function (v) { if (finite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); });
    var pad = (hi - lo || 1) * 0.04; lo -= pad; hi += pad;
    var X = function (v) { return lw + 10 + (v - lo) / (hi - lo) * pw; };
    var more = opts.moreDigits || 0;   // effects in small units: see moreDigits()
    var show = function (v) { return opts.exp ? Math.exp(v).toFixed(2 + more) : v.toFixed(3 + more); };
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="ndForestTitle ndForestDesc" font-family="system-ui, sans-serif" font-size="12">'];
    o.push('<title id="ndForestTitle">' + esc(opts.title || "Forest plot against " + fo.ref) + "</title>");
    o.push('<desc id="ndForestDesc">' + esc("Each treatment against " + fo.ref + ", " + fo.model + " effects model, with 95% confidence intervals" + (rows.some(function (r) { return r.piLo !== null; }) ? " and prediction intervals" : "") + ". The table below gives the numbers.") + "</desc>");
    o.push('<rect width="' + W + '" height="' + H + '" fill="#fff"/>');
    o.push('<text x="4" y="16" font-weight="600" fill="#000">Treatment</text><text x="' + (W - 4) + '" y="16" text-anchor="end" font-weight="600" fill="#000">' + (opts.exp ? "exp(effect)" : "Effect") + " vs " + esc(fo.ref) + " (95% CI)</text>");
    o.push('<line x1="' + f1(X(0)) + '" x2="' + f1(X(0)) + '" y1="' + (m.t - 8) + '" y2="' + (H - m.b) + '" stroke="#000" stroke-width="1"/>');
    rows.forEach(function (r, i) {
      var y = m.t + i * rh + rh / 2;
      o.push('<text x="4" y="' + (y + 4) + '" fill="#000">' + esc(r.treatment.length > 28 ? r.treatment.slice(0, 27) + "…" : r.treatment) + "</text>");
      if (r.piLo !== null) o.push('<line class="nd-pi" x1="' + f1(X(r.piLo)) + '" x2="' + f1(X(r.piHi)) + '" y1="' + (y + 5) + '" y2="' + (y + 5) + '" stroke="#c62828" stroke-width="2" stroke-dasharray="4 2"/>');
      o.push('<line class="nd-ci" x1="' + f1(X(r.lo)) + '" x2="' + f1(X(r.hi)) + '" y1="' + y + '" y2="' + y + '" stroke="#000" stroke-width="1.5"/>');
      o.push('<rect class="nd-est" x="' + f1(X(r.est) - 4) + '" y="' + (y - 4) + '" width="8" height="8" fill="#1f4fbf"/>');
      o.push('<text x="' + (W - 4) + '" y="' + (y + 4) + '" text-anchor="end" fill="#000">' + show(r.est) + " (" + show(r.lo) + " to " + show(r.hi) + ")</text>");
    });
    var ay = H - m.b + 4;
    o.push('<line x1="' + (lw + 10) + '" x2="' + (lw + 10 + pw) + '" y1="' + ay + '" y2="' + ay + '" stroke="#000"/>');
    ticks(lo, hi, 5).forEach(function (t) {
      o.push('<line x1="' + f1(X(t)) + '" x2="' + f1(X(t)) + '" y1="' + ay + '" y2="' + (ay + 5) + '" stroke="#000"/>');
      o.push('<text x="' + f1(X(t)) + '" y="' + (ay + 18) + '" text-anchor="middle" fill="#000">' + num(opts.exp ? Math.exp(t) : t) + "</text>");
    });
    if (rows.some(function (r) { return r.piLo !== null; })) o.push('<line x1="4" x2="34" y1="' + (H - 8) + '" y2="' + (H - 8) + '" stroke="#c62828" stroke-width="2" stroke-dasharray="4 2"/><text x="40" y="' + (H - 4) + '" fill="#000">95% prediction interval</text>');
    o.push("</svg>");
    return o.join("");
  }

  /* Rankogram: one small bar chart per treatment (probability of each rank). */
  function rankSvg(rk) {
    var n = rk.trts.length, cols = Math.min(n, 4), cw = 186, ch = 118, rowsN = Math.ceil(n / cols), W = cols * cw + 8, H = rowsN * ch + 8;
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="ndRankTitle ndRankDesc" font-family="system-ui, sans-serif" font-size="10">'];
    o.push('<title id="ndRankTitle">Rankogram</title><desc id="ndRankDesc">Probability of each rank (1 = best) for each of ' + n + " treatments. The table below gives the numbers.</desc>");
    o.push('<rect width="' + W + '" height="' + H + '" fill="#fff"/>');
    rk.rows.forEach(function (row, i) {
      var x0 = 8 + (i % cols) * cw + 22, y0 = 8 + Math.floor(i / cols) * ch + 18, pw = cw - 34, ph = ch - 44, bw = pw / n;
      o.push('<text x="' + (x0 - 18) + '" y="' + (y0 - 6) + '" font-size="11" font-weight="600" fill="#000">' + esc(rk.trts[i].length > 26 ? rk.trts[i].slice(0, 25) + "…" : rk.trts[i]) + "</text>");
      o.push('<line x1="' + x0 + '" x2="' + x0 + '" y1="' + y0 + '" y2="' + (y0 + ph) + '" stroke="#000"/><line x1="' + x0 + '" x2="' + (x0 + pw) + '" y1="' + (y0 + ph) + '" y2="' + (y0 + ph) + '" stroke="#000"/>');
      [0, 0.5, 1].forEach(function (t) { o.push('<text x="' + (x0 - 3) + '" y="' + f1(y0 + ph - t * ph + 3) + '" text-anchor="end" fill="#000">' + t + "</text>"); });
      row.prob.forEach(function (p, r) {
        o.push('<rect class="nd-rankbar" x="' + f1(x0 + r * bw + 0.5) + '" y="' + f1(y0 + ph - p * ph) + '" width="' + f1(Math.max(bw - 1, 0.5)) + '" height="' + f1(p * ph) + '" fill="#1f4fbf"/>');
        if (n <= 12 || r === 0 || r === n - 1) o.push('<text x="' + f1(x0 + (r + 0.5) * bw) + '" y="' + (y0 + ph + 10) + '" text-anchor="middle" fill="#000">' + (r + 1) + "</text>");
      });
    });
    o.push("</svg>");
    return o.join("");
  }

  /* Comparison-adjusted funnel plot. */
  function funnelSvg(fu, opts) {
    opts = opts || {};
    var W = 760, H = 430, m = { l: 62, r: 20, t: 16, b: 46 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var seMax = 0, xa = 0;
    fu.points.forEach(function (p) { seMax = Math.max(seMax, p.seTE); xa = Math.max(xa, Math.abs(p.TEadj)); });
    seMax *= 1.05; xa = Math.max(xa, Z975 * seMax) * 1.05;
    var X = function (v) { return m.l + (v + xa) / (2 * xa) * pw; }, Y = function (s) { return m.t + s / seMax * ph; };
    var o = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-labelledby="ndFunnelTitle ndFunnelDesc" font-family="system-ui, sans-serif" font-size="12">'];
    o.push('<title id="ndFunnelTitle">Comparison-adjusted funnel plot</title><desc id="ndFunnelDesc">' + esc(fu.k + " study comparisons: effect centred at the direct estimate of its comparison against its standard error. The table below lists the comparisons and the tests.") + "</desc>");
    o.push('<rect width="' + W + '" height="' + H + '" fill="#fff"/>');
    o.push('<path d="M' + f1(X(0)) + " " + f1(Y(0)) + "L" + f1(X(-Z975 * seMax)) + " " + f1(Y(seMax)) + "L" + f1(X(Z975 * seMax)) + " " + f1(Y(seMax)) + 'Z" fill="#eef2f7" stroke="#667" stroke-dasharray="4 3"/>');
    o.push('<line x1="' + f1(X(0)) + '" x2="' + f1(X(0)) + '" y1="' + m.t + '" y2="' + (m.t + ph) + '" stroke="#000"/>');
    fu.points.forEach(function (p) {
      var c = fu.comparisons.indexOf(p.comparison), col = COLOURS[c % COLOURS.length], x = X(p.TEadj), y = Y(p.seTE), shape = Math.floor(c / COLOURS.length) % 3;
      if (shape === 0) o.push('<circle class="nd-pt" cx="' + f1(x) + '" cy="' + f1(y) + '" r="4" fill="none" stroke="' + col + '" stroke-width="1.6"/>');
      else if (shape === 1) o.push('<rect class="nd-pt" x="' + f1(x - 3.5) + '" y="' + f1(y - 3.5) + '" width="7" height="7" fill="none" stroke="' + col + '" stroke-width="1.6"/>');
      else o.push('<path class="nd-pt" d="M' + f1(x) + " " + f1(y - 4.5) + "L" + f1(x + 4.5) + " " + f1(y + 3.5) + "L" + f1(x - 4.5) + " " + f1(y + 3.5) + 'Z" fill="none" stroke="' + col + '" stroke-width="1.6"/>');
    });
    o.push('<rect x="' + m.l + '" y="' + m.t + '" width="' + pw + '" height="' + ph + '" fill="none" stroke="#000"/>');
    ticks(-xa, xa, 7).forEach(function (t) { o.push('<line x1="' + f1(X(t)) + '" x2="' + f1(X(t)) + '" y1="' + (m.t + ph) + '" y2="' + (m.t + ph + 5) + '" stroke="#000"/><text x="' + f1(X(t)) + '" y="' + (m.t + ph + 18) + '" text-anchor="middle" fill="#000">' + num(t) + "</text>"); });
    ticks(0, seMax, 5).forEach(function (t) { o.push('<line x1="' + (m.l - 5) + '" x2="' + m.l + '" y1="' + f1(Y(t)) + '" y2="' + f1(Y(t)) + '" stroke="#000"/><text x="' + (m.l - 8) + '" y="' + f1(Y(t) + 4) + '" text-anchor="end" fill="#000">' + num(t) + "</text>"); });
    o.push('<text x="' + (m.l + pw / 2) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#000">Effect centred at the comparison-specific (direct) estimate</text>');
    o.push('<text transform="translate(16,' + (m.t + ph / 2) + ') rotate(-90)" text-anchor="middle" fill="#000">Standard error</text>');
    o.push("</svg>");
    return o.join("");
  }

  var rStr = function (x) { return '"' + String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'; };
  /* R script reproducing the displays. opts as analyse() plus tauChoice (the page's f-tau value). */
  function rScript(rows, opts) {
    opts = opts || {};
    var vec = function (a, f) { return "c(" + a.map(f).join(", ") + ")"; }, n = function (x) { return String(Number(x)); };
    var random = opts.model === "random", L = ["library(netmeta)",
      "# One row per comparison. The page's estimate is treatment2 - treatment1; netmeta's TE is treat1 - treat2.",
      "studlab <- " + vec(rows, function (r) { return rStr(r.study); }),
      "treat1  <- " + vec(rows, function (r) { return rStr(r.t2); }),
      "treat2  <- " + vec(rows, function (r) { return rStr(r.t1); }),
      "TE      <- " + vec(rows, function (r) { return n(r.est); }),
      "seTE    <- " + vec(rows, function (r) { return n(r.se); }),
      "nm <- netmeta(TE, seTE, treat1, treat2, studlab, common = " + (random ? "FALSE" : "TRUE") + ", random = " + (random ? "TRUE" : "FALSE") + ", method.tau = " + rStr(opts.method || "DL") +
        ",\n              reference.group = " + rStr(opts.ref) + ", small.values = " + rStr(opts.smallValues || "desirable") + (opts.randomCi === "t-dist" ? ', method.random.ci = "T"' : "") + ")"];
    if (random && opts.likelihood === "exact") L.push("# The page was set to the full multi-arm likelihood for tau^2; netmeta reproduces that only from pairwise() arm data.");
    L.push("forest(nm, reference.group = " + rStr(opts.ref) + (opts.forestSort === "effect" ? ", sortvar = TE" : opts.forestSort === "pscore" ? ", sortvar = -Pscore" : "") + ")");
    var trts = {}; rows.forEach(function (r) { trts["$" + r.t1] = trts["$" + r.t2] = 1; });
    if (Object.keys(trts).length === 2) L.push("print(netrank(nm))   # rankogram() stops when there are only two treatments; the P-score is then the probability of ranking first");
    else L.push("set.seed(1)", "rk <- rankogram(nm, nsim = 100000)   # simulation; the page gives " + (opts.rankMode === "mvn" ? "draws from the multivariate normal distribution instead (see the note on the page)" : "the exact probabilities this converges to"),
      "print(rk); plot(rk)");
    if (rows.length === 1) L.push("# One study: its comparison takes 100% of its evidence from itself (netcontrib() stops in R with a single row).");
    else L.push("nc <- netcontrib(nm, method = " + rStr(opts.contribution || "shortestpath") + ")", "print(nc, digits = 4)");
    L.push("ord <- " + vec(opts.order || [], rStr), "funnel(nm, order = ord, pooled = " + rStr(random ? "random" : "common") + ', method.bias = c("Egger", "Begg", "Thompson"))');
    return L.join("\n") + "\n";
  }
  function toCSV(res) {
    var cell = function (x) { var t = x == null ? "" : String(x); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === "-" && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var Hd = ["section", "row", "column", "value", "lower", "upper", "extra"], rows = [Hd], add = function (a) { rows.push(a); };
    add(["settings", "model", "", res.model]); add(["settings", "reference", "", res.ref]); add(["settings", "tau2", "", res.tau2]);
    add(["settings", "contribution method", "", res.contribution.method]);
    if (res.rank) add(["settings", "rank probabilities", "", res.rank.mode === "netmeta" ? "netmeta model (independent normals), exact" : "multivariate normal, " + res.rank.nsim + " draws, seed " + res.rank.seed]);
    res.forest.rows.forEach(function (r) { add(["forest", r.treatment, res.ref, r.est, r.lo, r.hi, r.piLo === null ? "" : "PI " + r.piLo + " to " + r.piHi]); });
    if (res.rank) res.rank.rows.forEach(function (r, i) {
      r.prob.forEach(function (p, k) { add(["rank probability", res.trts[i], k + 1, p, "", "", "cumulative " + r.cum[k]]); });
      add(["rank summary", res.trts[i], "SUCRA", r.sucra, "", "", "mean rank " + r.meanRank + "; median rank " + r.medianRank]);
    });
    res.contribution.w.forEach(function (row, i) { row.forEach(function (w, j) { add(["contribution", res.contribution.rows[i], res.contribution.cols[j], w]); }); });
    res.funnel.points.forEach(function (p) { add(["funnel", p.study, p.comparison, p.TEadj, "", "", "TE " + p.TE + "; direct " + p.TEdirect + "; SE " + p.seTE]); });
    ["egger", "begg", "thompson"].forEach(function (t) { var x = res.funnel.tests[t]; if (x) add(["funnel test", t, "", x.statistic, "", "", "df " + (x.df === null ? "" : x.df) + "; p " + x.p]); });
    return rows.map(function (r) { while (r.length < Hd.length) r.push(""); return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  }
  api.forestSvg = forestSvg; api.rankSvg = rankSvg; api.funnelSvg = funnelSvg; api.rScript = rScript; api.toCSV = toCSV;

  // ---- panel ----
  function mount() {
    var host = document.getElementById("alm-nmadisp");
    if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    host.innerHTML =
      '<h2 id="nd-title">Forest, rank probabilities, contributions and comparison-adjusted funnel</h2>' +
      '<p class="hint" id="nd-note">Opt-in displays of the analysis above, as R netmeta 3.4 gives them: <code>forest()</code> against the reference, <code>rankogram()</code>, ' +
      '<code>netcontrib()</code> and <code>funnel(order = )</code> with <code>metabias()</code> tests. They use the model, reference, &tau;&sup2; estimator and ranking direction chosen above; nothing above changes. ' +
      'Rank probabilities: netmeta simulates independent normal values per treatment; the first option gives the exact probabilities of that model (what R&rsquo;s simulation converges to), ' +
      'the second ranks draws from the multivariate normal distribution of the estimates with their covariances (seeded). ' +
      'Funnel: every comparison is turned so that the treatment earlier in the order comes first (for example oldest or control first), and its effect is centred at the direct estimate of its comparison.</p>' +
      '<div class="nd-controls">' +
      '<label for="nd-sort">Forest order</label><select id="nd-sort"><option value="name">Treatment name</option><option value="effect">Effect, smallest first</option><option value="pscore">P-score, best first</option></select>' +
      '<label for="nd-rank">Rank probabilities</label><select id="nd-rank"><option value="netmeta">netmeta model, exact (no simulation error)</option><option value="mvn">Multivariate normal with covariances, 100,000 seeded draws</option></select>' +
      '<label for="nd-contrib">Contribution method (netcontrib)</label><select id="nd-contrib"><option value="shortestpath">Shortest path (netmeta default; Papakonstantinou 2018)</option><option value="randomwalk">Random walk (Davies 2022)</option></select>' +
      '<label for="nd-order">Funnel: order of treatments, one per line (empty: alphabetical)</label><textarea id="nd-order" rows="4" spellcheck="false" aria-describedby="nd-note"></textarea>' +
      '</div>' +
      '<div class="actions"><button type="button" id="nd-run">Compute displays</button> <button type="button" id="nd-csv" disabled>Download CSV</button></div>' +
      '<p id="nd-status" role="status" aria-live="polite">Not computed.</p>' +
      '<div id="nd-out" hidden>' +
      '<h3>Forest plot against the reference</h3><div id="nd-forest" style="overflow-x:auto"></div>' +
      '<h3>Rank probabilities</h3><p id="nd-rank-note" class="hint"></p><div id="nd-rankplot" style="overflow-x:auto"></div>' +
      '<div style="overflow-x:auto"><table id="nd-ranktable" class="het"><caption>Probability of each rank (1 = best), SUCRA, mean and median rank; P-score from the analysis above for comparison</caption><thead></thead><tbody></tbody></table></div>' +
      '<h3>Contribution matrix</h3><p id="nd-contrib-note" class="hint"></p>' +
      '<div style="overflow:auto;max-height:28rem"><table id="nd-contribtable" class="het"><caption>Per cent of each network estimate (row) that comes from each direct comparison (column); rows add to 100</caption><thead></thead><tbody></tbody></table></div>' +
      '<h3>Comparison-adjusted funnel plot</h3><div id="nd-funnel" style="overflow-x:auto"></div><p id="nd-funnel-key" class="hint"></p>' +
      '<div style="overflow-x:auto"><table id="nd-tests" class="het"><caption>Tests for small-study effects on the centred effects, as meta metabias()</caption><thead><tr><th scope="col">Test</th><th scope="col">Statistic</th><th scope="col">df</th><th scope="col">p-value</th></tr></thead><tbody></tbody></table></div>' +
      '<p id="nd-tests-note" class="hint"></p>' +
      '<p id="nd-r-label">R code for these displays (data as parsed by the page):</p><pre id="nd-r" role="region" tabindex="0" aria-labelledby="nd-r-label" style="white-space:pre-wrap;word-break:break-all;max-height:14rem;overflow:auto"></pre>' +
      '</div>';
    var el = function (id) { return document.getElementById(id); }, state = null;
    var status = el("nd-status"), out = el("nd-out");
    function invalidate(why) {
      state = null; out.hidden = true; el("nd-csv").disabled = true;
      ["nd-forest", "nd-rankplot", "nd-funnel"].forEach(function (id) { el(id).replaceChildren(); });
      ["nd-ranktable", "nd-contribtable"].forEach(function (id) { el(id).tHead.replaceChildren(); el(id).tBodies[0].replaceChildren(); });
      el("nd-tests").tBodies[0].replaceChildren(); el("nd-r").textContent = "";
      status.textContent = why;
    }
    var changed = "Inputs changed. Compute the displays again.";
    ["nd-sort", "nd-rank", "nd-contrib", "nd-order"].forEach(function (id) { el(id).addEventListener(id === "nd-order" ? "input" : "change", function () { if (state) invalidate(changed); }); });
    // Any edit of the page's own inputs, and any re-render of its results, makes these displays stale.
    document.addEventListener("input", function (e) { if (state && e.target && /^f-/.test(e.target.id || "")) invalidate(changed); });
    document.addEventListener("change", function (e) { if (state && e.target && /^f-/.test(e.target.id || "")) invalidate(changed); });
    var league = el("league-host");
    if (league) new MutationObserver(function () { if (state) invalidate(changed); }).observe(league, { childList: true, subtree: true });
    var cellRow = function (tbody, head, cells) {
      var tr = document.createElement("tr"), th = document.createElement("th"); th.scope = "row"; th.textContent = head; tr.appendChild(th);
      cells.forEach(function (c) { var td = document.createElement("td"); td.textContent = c; tr.appendChild(td); });
      tbody.appendChild(tr); return tr;
    };
    var headRow = function (table, cells) { var tr = document.createElement("tr"); cells.forEach(function (c) { var th = document.createElement("th"); th.scope = "col"; th.textContent = c; tr.appendChild(th); }); table.tHead.appendChild(tr); };
    var pv = function (p) { return !finite(p) ? "n/a" : p < 1e-4 ? "< 0.0001" : p.toFixed(4); };
    el("nd-run").addEventListener("click", function () {
      invalidate("Running.");
      try {
        var stale = el("analysis-stale");
        if (stale && !stale.hidden) throw new RangeError("the results above are out of date: press Run analysis first.");
        var val = function (id) { return el(id) ? el(id).value : ""; };
        if (typeof window.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
        var tauChoice = val("f-tau") || "DL", base = window.__almNmaCompute(val("f-data"), val("f-ref"), { tau: tauChoice, randomCi: val("f-ci") || "classic" });
        if (base.error) throw new RangeError(base.error);
        var method = tauChoice.replace(/-exact$/, ""), trts = base.treatments;
        var typed = val("nd-order").split(/[\n,]/).map(function (t) { return t.trim(); }).filter(Boolean);
        var opts = { ref: base.ref, model: val("f-model") === "re" ? "random" : "common", method: method === "REML" || method === "ML" ? method : "DL",
          randomCi: val("f-ci") || "classic", smallValues: val("f-dir") || "desirable", contribution: val("nd-contrib"), rankMode: val("nd-rank"), forestSort: val("nd-sort"),
          order: typed.length ? typed : trts.slice() };
        if (opts.method !== "DL") opts.likelihood = /-exact$/.test(tauChoice) ? "exact" : "netmeta";
        var res = analyse(base.rows, opts), ex = val("f-scale") === "exp";
        el("nd-forest").innerHTML = forestSvg(res.forest, { exp: ex, moreDigits: moreDigits(res.funnel.points.map(function (p) { return p.seTE; })) });   // labels escaped in forestSvg
        // rank probabilities
        var rt = el("nd-ranktable");
        if (res.rank) {
          el("nd-rankplot").innerHTML = rankSvg(res.rank);
          el("nd-rank-note").textContent = res.rank.mode === "netmeta"
            ? "Exact probabilities of netmeta's rankogram model (independent normal values, variances from the least-squares split of the pairwise variances). rankogram() in R gives these up to simulation error."
            : "Draws from the multivariate normal distribution of the estimates (" + res.rank.nsim + " draws, seed " + res.rank.seed + "). netmeta's rankogram() ignores the covariances, so its numbers differ.";
          headRow(rt, ["Treatment"].concat(trts.map(function (_, r) { return "Rank " + (r + 1); }), ["SUCRA", "Mean rank", "Median rank", "P-score"]));
          res.rank.rows.forEach(function (r, i) { cellRow(rt.tBodies[0], res.trts[i], r.prob.map(function (p) { return p.toFixed(3); }).concat([r.sucra.toFixed(4), r.meanRank.toFixed(2), String(r.medianRank), res.pscore[i] === null ? "n/a" : res.pscore[i].toFixed(4)])); });
        } else el("nd-rank-note").textContent = "Rank probabilities not available: " + res.rankError;
        // contributions
        var ct = el("nd-contribtable"), C = res.contribution;
        headRow(ct, ["Estimate"].concat(C.cols));
        C.w.forEach(function (row, i) { cellRow(ct.tBodies[0], C.rows[i], row.map(function (w) { return w === 0 ? "0" : (100 * w).toFixed(1); })); });
        el("nd-contrib-note").textContent = (C.method === "shortestpath" ? "Shortest path method: the evidence flow of each estimate is split along shortest paths, as netcontrib(method = \"shortestpath\")."
          : "Random walk method, as netcontrib(method = \"randomwalk\"). Computed without listing every path, so it also runs on large networks.") +
          " Comparisons are written first:second in alphabetical order. " + (res.model === "random" ? "Random effects weights (tau squared " + res.tau2.toPrecision(4) + ")." : "Common effect weights.");
        // funnel
        var fu = res.funnel;
        el("nd-funnel").innerHTML = funnelSvg(fu);
        el("nd-funnel-key").textContent = fu.k + " comparisons in " + fu.comparisons.length + " direct comparisons (one colour and shape each; listed in the CSV). Order used: " + fu.order.join(", ") + ".";
        var tb = el("nd-tests").tBodies[0];
        [["egger", "Egger (weighted regression on the standard error)"], ["begg", "Begg-Mazumdar (rank correlation)"], ["thompson", "Thompson-Sharp (additive between-study variance)"]].forEach(function (t) {
          var x = fu.tests[t[0]]; cellRow(tb, t[1], x ? [x.statistic.toFixed(4), x.df === null ? "" : String(x.df), pv(x.p)] : ["n/a", "", "n/a"]);
        });
        el("nd-tests-note").textContent = fu.testsNote ? "Tests not computed: " + fu.testsNote + "."
          : (fu.belowKmin ? "Fewer than 10 comparisons: R (metabias, k.min = 10) does not report these tests; they have little power here. " : "") +
            (fu.beggExactCentre ? "Begg-Mazumdar: comparisons with a single study have a centred effect of exactly 0. R ranks them by the sign of a rounding error in the mean (about 1e-17), so its statistic for this network is not reproducible; the page centres at the exact mean 0 and treats them as tied." : "");
        var ropts = Object.assign({}, opts); el("nd-r").textContent = rScript(base.rows, ropts);
        state = res; out.hidden = false; el("nd-csv").disabled = false;
        status.textContent = "Computed for " + trts.length + " treatments and " + base.rows.length + " comparisons (" + (res.model === "random" ? "random effects" : "common effect") + " model, reference " + res.ref + ").";
      } catch (error) {
        invalidate("Displays refused: " + error.message);
      }
    });
    el("nd-csv").addEventListener("click", function () {
      if (!state) return;
      var url = URL.createObjectURL(new Blob([toCSV(state)], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = "nma-displays.csv"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
  }
  if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount(); }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNmaDisplays = api;
})(typeof window !== "undefined" ? window : globalThis);
