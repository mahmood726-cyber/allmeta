/* nma/netheat-panel.js — net heat plot (Krahn, Binder and Koenig 2013) and the design decomposition behind it,
 * as netmeta::netheat() and netmeta::decomp.design() (netmeta 3.4-0).
 *
 * Design-based model (netmeta:::nma_krahn). A design is the set of treatments compared in a study. Each two-arm
 * design contributes one row (its inverse variance estimate from the two-arm studies), each multi-arm design
 * narms - 1 rows (its first treatment against each other one; generalised least squares over its studies, with
 * the study covariance cov(a, b) = (se_a^2 + se_b^2 - se_ab^2) / 2). With V the block-diagonal covariance of these
 * direct estimates d and X their design matrix in the basic parameters:
 *   network estimates  X (X' V^-1 X)^-1 X' V^-1 d,  hat matrix H = X (X' V^-1 X)^-1 X' V^-1
 *   inconsistency of design row i:  Q_i = [(d - d_net)' V^-1]_i (d - d_net)_i
 * Detaching design j gives that design its own parameters; r_j = d minus the fit of that model (0 for the rows of
 * design j). The net heat plot colours cell (i, j) by
 *   Q_i - [r_j' V^-1]_i [r_j]_i :  the change in the inconsistency of row i when design j is detached
 * (warm: detaching j lowers the inconsistency at i; blue: it raises it), draws a grey square whose area is the
 * absolute hat-matrix element H[i, j] (how much the direct evidence of column j drives the network estimate of
 * row i), and orders rows and columns by complete-linkage clustering of the Manhattan distances between rows plus
 * those between columns (stats::hclust, including its tie rule).
 * Random effects (netheat(random = TRUE)): every variance gets tau^2 added (covariances tau^2 / 2), with tau the
 * method-of-moments estimate within designs (netmeta:::tau.within), not the tau of the network model.
 * Also: Q total = within designs + between designs, Q within each design, and Q between designs after detaching
 * each design (decomp.design).
 * Treatments are taken in sorted order and no reference is used (netmeta's reference.group = ""), so the rows
 * of a multi-arm design are its first treatment in that order against the others.
 * Browser: window.AlmNetHeat; Node: module.exports. Needs AlmNmaDisplays (displays-panel.js) for the data
 * orientation and AlmTail (shared/upper-tail.js) for p-values.
 */
(function (global) {
  "use strict";
  function disp() {
    var d = global.AlmNmaDisplays || (typeof require === "function" ? require("./displays-panel.js") : null);
    if (!d) throw new Error("nma/displays-panel.js (AlmNmaDisplays) is not loaded");
    return d;
  }
  function tail() {
    var t = global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null);
    if (!t) throw new Error("shared/upper-tail.js (AlmTail) is not loaded");
    return t;
  }
  function zeros(r, c) { var m = []; for (var i = 0; i < r; i++) { m.push(new Array(c).fill(0)); } return m; }
  // Inverse of a symmetric positive definite matrix by Gauss-Jordan with partial pivoting; null when singular.
  function inverse(A) {
    var n = A.length, M = A.map(function (r, i) { var e = new Array(n).fill(0); e[i] = 1; return r.slice().concat(e); }), i, j, k, scale = 0;
    for (i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i][i]));
    for (i = 0; i < n; i++) {
      var p = i; for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      if (!(Math.abs(M[p][i]) > 1e-11 * scale)) return null;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      var piv = M[i][i]; for (j = 0; j < 2 * n; j++) M[i][j] /= piv;
      for (k = 0; k < n; k++) if (k !== i && M[k][i] !== 0) { var f = M[k][i]; for (j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
    }
    return M.map(function (r) { return r.slice(n); });
  }
  function isPositiveDefinite(A) {
    var n = A.length, L = zeros(n, n), i, j, k;
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      var s = A[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (!(s > 0)) return false; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return true;
  }
  function quad(x, A, y) { var s = 0; for (var i = 0; i < x.length; i++) for (var j = 0; j < y.length; j++) s += x[i] * A[i][j] * y[j]; return s; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* The design-based model. rows: [{study, t1, t2, est, se}] (est = t2 - t1, as the page holds them); trts: sorted
   * treatment names; tau: added to every standard error as sqrt(se^2 + tau^2). */
  function krahn(rows, trts, tau) {
    var tau2 = (tau || 0) * (tau || 0), n = trts.length;
    if (n < 3) throw new RangeError("A design decomposition needs at least three treatments.");
    var obs = disp().prepare(rows, trts, 0).map(function (o) { return { study: o.study, i: o.i, j: o.j, TE: -o.TE, v: o.se * o.se + tau2 }; });
    var by = Object.create(null), ids = [];
    obs.forEach(function (o) { if (!by[o.study]) { by[o.study] = []; ids.push(o.study); } by[o.study].push(o); });
    ids.sort(cmp);
    // ":" unless a treatment name contains it (then netmeta's next free separator): "X:Y" + "Z" and "X" + "Y:Z" must
    // stay two designs. See sepFor() in displays-panel.js.
    var SEP = disp().sepFor(trts);
    var label = function (a, b) { return trts[a] + SEP + trts[b]; };
    var two = Object.create(null), multi = Object.create(null), studies = [];
    ids.forEach(function (id) {
      var g = by[id];
      if (g.length === 1) {
        var c = label(g[0].i, g[0].j);
        (two[c] = two[c] || { name: c, arms: [g[0].i, g[0].j], studies: [] }).studies.push({ id: id, y: [g[0].TE], V: [[g[0].v]] });
        return;
      }
      var arms = []; g.forEach(function (o) { if (arms.indexOf(o.i) < 0) arms.push(o.i); if (arms.indexOf(o.j) < 0) arms.push(o.j); });
      arms.sort(function (x, y) { return x - y; });
      var m = arms.length - 1, se2 = function (a, b) { var f = g.filter(function (o) { return o.i === Math.min(a, b) && o.j === Math.max(a, b); })[0]; if (!f) throw new RangeError("Study " + id + ": a multi-arm study needs every pair of its arms once."); return f; };
      var y = [], V = zeros(m, m), a, b;
      for (a = 0; a < m; a++) { y.push(se2(arms[0], arms[a + 1]).TE); V[a][a] = se2(arms[0], arms[a + 1]).v; }
      for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) V[a][b] = V[b][a] = (V[a][a] + V[b][b] - se2(arms[a + 1], arms[b + 1]).v) / 2;
      var name = arms.map(function (t) { return trts[t]; }).join(SEP);
      (multi[name] = multi[name] || { name: name, arms: arms, studies: [] }).studies.push({ id: id, y: y, V: V });
    });
    var designs = Object.keys(two).sort(cmp).map(function (k) { return two[k]; }).concat(Object.keys(multi).sort(cmp).map(function (k) { return multi[k]; }));
    // aggregate each design
    var rowsOut = [], blocks = [];
    designs.forEach(function (d, di) {
      var m = d.arms.length - 1, P = zeros(m, m), b = new Array(m).fill(0);
      d.studies.forEach(function (s) {
        s.Vinv = isPositiveDefinite(s.V) ? inverse(s.V) : null;
        if (!s.Vinv) throw new RangeError("Study " + s.id + ": the standard errors of its arms are not consistent with each other (covariance matrix not positive definite).");
        for (var a = 0; a < m; a++) for (var c = 0; c < m; c++) { P[a][c] += s.Vinv[a][c]; b[a] += s.Vinv[a][c] * s.y[c]; }
      });
      d.cov = inverse(P); d.P = P;
      d.te = d.cov.map(function (r) { return r.reduce(function (acc, x, c) { return acc + x * b[c]; }, 0); });
      d.first = rowsOut.length; d.index = di;
      for (var a = 0; a < m; a++) rowsOut.push({ design: d.name, d: di, comparison: label(d.arms[0], d.arms[a + 1]), a: d.arms[0], b: d.arms[a + 1], narms: d.arms.length, freq: d.studies.length, TEdir: d.te[a], seDir: Math.sqrt(d.cov[a][a]) });
      blocks.push(d);
    });
    var M = rowsOut.length, p = n - 1, V = zeros(M, M), Vinv = zeros(M, M);
    blocks.forEach(function (d) { var m = d.arms.length - 1; for (var a = 0; a < m; a++) for (var c = 0; c < m; c++) { V[d.first + a][d.first + c] = d.cov[a][c]; Vinv[d.first + a][d.first + c] = d.P[a][c]; } });
    // design matrix in the basic parameters (first treatment against each other one), netmeta's signs
    var X = rowsOut.map(function (r) { var x = new Array(p).fill(0); if (r.a > 0) x[r.a - 1] = 1; x[r.b - 1] = -1; return x; });
    return { n: n, trts: trts, tau: tau || 0, designs: designs, rows: rowsOut, V: V, Vinv: Vinv, X: X, y: rowsOut.map(function (r) { return r.TEdir; }) };
  }

  // Generalised least squares fit of y on X with weight matrix W (= V^-1): fitted values and hat matrix, or null.
  function gls(X, W, y, wantHat) {
    var M = X.length, p = X[0].length, i, j, k, XtW = zeros(p, M);
    for (j = 0; j < p; j++) for (i = 0; i < M; i++) { var s = 0; for (k = 0; k < M; k++) if (X[k][j] !== 0 && W[k][i] !== 0) s += X[k][j] * W[k][i]; XtW[j][i] = s; }
    var A = zeros(p, p);
    for (j = 0; j < p; j++) for (k = 0; k < p; k++) { var t = 0; for (i = 0; i < M; i++) t += XtW[j][i] * X[i][k]; A[j][k] = t; }
    var Ai = inverse(A); if (!Ai) return null;
    var B = zeros(p, M); // (X'WX)^-1 X'W
    for (j = 0; j < p; j++) for (i = 0; i < M; i++) { var u = 0; for (k = 0; k < p; k++) u += Ai[j][k] * XtW[k][i]; B[j][i] = u; }
    var beta = B.map(function (r) { return r.reduce(function (acc, x, c) { return acc + x * y[c]; }, 0); });
    var fit = X.map(function (x) { return x.reduce(function (acc, v, c) { return acc + v * beta[c]; }, 0); });
    var H = null;
    if (wantHat) { H = zeros(M, M); for (i = 0; i < M; i++) for (j = 0; j < M; j++) { var h = 0; for (k = 0; k < p; k++) h += X[i][k] * B[k][j]; H[i][j] = h; } }
    return { fit: fit, H: H, rank: p };
  }

  // Method-of-moments tau within designs (netmeta:::tau.within), from the model without heterogeneity.
  function tauWithin(K) {
    var Q = 0, N = 0, p = K.rows.length, tr1 = 0, tr2 = 0;
    K.designs.forEach(function (d) {
      var m = d.arms.length - 1, V0 = zeros(m, m), a, b, c, e, S = zeros(m, m);
      for (a = 0; a < m; a++) for (b = 0; b < m; b++) V0[a][b] = a === b ? 1 : 0.5;
      d.studies.forEach(function (s) {
        var r = s.y.map(function (y, i) { return y - d.te[i]; });
        Q += quad(r, s.Vinv, r); N += m;
        for (a = 0; a < m; a++) for (b = 0; b < m; b++) tr1 += s.Vinv[a][b] * V0[b][a];
        for (a = 0; a < m; a++) for (b = 0; b < m; b++) { var t = 0; for (c = 0; c < m; c++) for (e = 0; e < m; e++) t += s.Vinv[a][c] * V0[c][e] * s.Vinv[e][b]; S[a][b] += t; }
      });
      for (a = 0; a < m; a++) for (b = 0; b < m; b++) tr2 += d.cov[a][b] * S[b][a];
    });
    if (tr1 === tr2) return 0;
    return Math.sqrt(Math.max(0, (Q - N + p) / (tr1 - tr2)));
  }

  // stats::hclust(d, method = "complete") for a full distance matrix: merge order as R gives it (Murtagh's
  // nearest-neighbour algorithm and its tie rule, then the ordering of hcass2).
  function hclustOrder(D) {
    var n = D.length, i, j, k;
    if (n === 1) return { order: [0], height: [] };
    var d = D.map(function (r) { return r.slice(); }), flag = new Array(n).fill(true), nn = new Array(n).fill(-1), disnn = new Array(n).fill(Infinity);
    for (i = 0; i < n - 1; i++) { var dm = Infinity, jm = -1; for (j = i + 1; j < n; j++) if (dm > d[i][j]) { dm = d[i][j]; jm = j; } nn[i] = jm; disnn[i] = dm; }
    var ia = [], ib = [], crit = [];
    for (var ncl = n; ncl > 1; ncl--) {
      var dmin = Infinity, im = -1, jm2 = -1;
      for (i = 0; i < n - 1; i++) if (flag[i] && disnn[i] < dmin) { dmin = disnn[i]; im = i; jm2 = nn[i]; }
      var i2 = Math.min(im, jm2), j2 = Math.max(im, jm2);
      ia.push(i2); ib.push(j2); crit.push(dmin); flag[j2] = false;
      dmin = Infinity; var jj = -1;
      for (k = 0; k < n; k++) {
        if (!flag[k] || k === i2) continue;
        var x = Math.max(d[i2][k], d[j2][k]); d[i2][k] = d[k][i2] = x;
        if (i2 < k) { if (x < dmin) { dmin = x; jj = k; } }
        else if (x < disnn[k]) { disnn[k] = x; nn[k] = i2; }
      }
      disnn[i2] = dmin; nn[i2] = jj;
      for (i = 0; i < n - 1; i++) {
        if (flag[i] && (nn[i] === i2 || nn[i] === j2)) {
          var dm2 = Infinity, j3 = -1;
          for (j = i + 1; j < n; j++) if (flag[j] && d[i][j] < dm2) { dm2 = d[i][j]; j3 = j; }
          nn[i] = j3; disnn[i] = dm2;
        }
      }
    }
    // hcass2: singletons negative (1-based), clusters positive step numbers
    var iia = ia.map(function (v) { return v + 1; }), iib = ib.map(function (v) { return v + 1; });
    for (i = 0; i < n - 2; i++) { var kk = Math.min(ia[i], ib[i]) + 1; for (j = i + 1; j < n - 1; j++) { if (ia[j] + 1 === kk) iia[j] = -(i + 1); if (ib[j] + 1 === kk) iib[j] = -(i + 1); } }
    for (i = 0; i < n - 1; i++) { iia[i] = -iia[i]; iib[i] = -iib[i]; }
    for (i = 0; i < n - 1; i++) {
      if (iia[i] > 0 && iib[i] < 0) { var t = iia[i]; iia[i] = iib[i]; iib[i] = t; }
      if (iia[i] > 0 && iib[i] > 0) { var k1 = Math.min(iia[i], iib[i]), k2 = Math.max(iia[i], iib[i]); iia[i] = k1; iib[i] = k2; }
    }
    var order = [iia[n - 2], iib[n - 2]];
    for (i = n - 2; i >= 1; i--) {
      for (j = 0; j < order.length; j++) if (order[j] === i) { order.splice(j, 1, iia[i - 1], iib[i - 1]); break; }
    }
    return { order: order.map(function (v) { return -v - 1; }), merge: iia.map(function (v, q) { return [v, iib[q]]; }), height: crit };
  }

  /* Net heat plot quantities. opts: { random: bool, tau: preset tau (overrides) }. */
  function heat(rows, trts, opts) {
    opts = opts || {};
    var K0 = krahn(rows, trts, 0), tauW = tauWithin(K0);
    var tau = typeof opts.tau === "number" ? opts.tau : (opts.random ? tauW : 0);
    var K = tau > 0 ? krahn(rows, trts, tau) : K0, M = K.rows.length, i, j, k;
    var nd = K.designs.length, out = { model: opts.random ? "random" : "common", tau: tau, tauWithin: tauW, krahn: K, nDesigns: nd, available: false, reason: "" };
    var full = gls(K.X, K.Vinv, K.y, true);
    if (!full) throw new RangeError("The network is not connected, so the design-based model cannot be fitted.");
    out.TEnet = full.fit; out.H = full.H;
    var delta = K.y.map(function (y, q) { return y - full.fit[q]; });
    var Qinc = delta.map(function (dq, q) { var s = 0; for (k = 0; k < M; k++) s += delta[k] * K.Vinv[k][q]; return s * dq; });
    out.Qinc = Qinc;
    // detach each design
    var resid = zeros(M, M), singular = new Array(M).fill(false), detach = [];
    K.designs.forEach(function (d) {
      var m = d.arms.length - 1, Xb = K.X.map(function (x, q) {
        var inD = q >= d.first && q < d.first + m, e = new Array(m).fill(0);
        if (inD) { e[q - d.first] = 1; return new Array(x.length).fill(0).concat(e); }
        return x.concat(e);
      });
      var f = gls(Xb, K.Vinv, K.y, false), r = null, Qd = NaN;
      if (f) {
        r = K.y.map(function (y, q) { return q >= d.first && q < d.first + m ? 0 : y - f.fit[q]; });
        Qd = quad(r, K.Vinv, r);
      }
      for (var c = d.first; c < d.first + m; c++) { for (var q = 0; q < M; q++) resid[q][c] = r ? r[q] : NaN; if (!r) singular[c] = true; }
      detach.push({ design: d.name, Q: Qd, df: f ? M - (K.n - 1 + m) : NaN, estimable: !!f });
    });
    for (i = 0; i < M; i++) if (!singular[i]) resid[i][i] = 0;
    out.residuals = resid; out.detach = detach;
    var diff = zeros(M, M);
    for (j = 0; j < M; j++) for (i = 0; i < M; i++) {
      if (singular[j]) { diff[i][j] = NaN; continue; }
      var s = 0; for (k = 0; k < M; k++) s += resid[k][j] * K.Vinv[k][i];
      diff[i][j] = Qinc[i] - s * resid[i][j];
    }
    out.diff = diff;
    // decomposition of Q
    var Qhet = 0, Qnet = 0, dfHet = 0, nObs = 0, hetDesign = [];
    K.designs.forEach(function (d) {
      var m = d.arms.length - 1, q = 0, net = [];
      for (var a = 0; a < m; a++) net.push(full.fit[d.first + a]);
      d.studies.forEach(function (st) {
        var r1 = st.y.map(function (y, a2) { return y - d.te[a2]; }), r2 = st.y.map(function (y, a2) { return y - net[a2]; });
        q += quad(r1, st.Vinv, r1); Qnet += quad(r2, st.Vinv, r2); nObs += m;
      });
      var df = (d.studies.length - 1) * m; Qhet += q; dfHet += df;
      hetDesign.push({ design: d.name, Q: q, df: df, p: df > 0 ? tail().pchisqUpper(q, df) : NaN });
    });
    var dfNet = nObs - (K.n - 1), dfInc = dfNet - dfHet, P = function (qv, df) { return df > 0 ? tail().pchisqUpper(Math.max(qv, 0), df) : NaN; };
    out.decomp = { total: { Q: Qnet, df: dfNet, p: P(Qnet, dfNet) }, within: { Q: Qhet, df: dfHet, p: P(Qhet, dfHet) }, between: { Q: Qnet - Qhet, df: dfInc, p: P(Qnet - Qhet, dfInc) } };
    out.hetDesign = hetDesign;
    detach.forEach(function (x) { x.p = x.df > 0 && isFinite(x.Q) ? tail().pchisqUpper(x.Q, x.df) : NaN; });
    // netheat's own conditions
    if (nd <= 2) { out.reason = "Net heat plot not available: the network has only " + nd + " design" + (nd === 1 ? "" : "s") + "."; return out; }
    if (dfInc === 0) { out.reason = "Net heat plot not available: the network has no loop" + (K.designs.some(function (d) { return d.arms.length > 2; }) ? " along more than one design." : "."); return out; }
    var keep = []; for (i = 0; i < M; i++) if (!singular[i]) keep.push(i);
    if (keep.length < 2) { out.reason = "Net heat plot not available: too few designs can be detached."; return out; }
    var t1 = keep.map(function (r) { return keep.map(function (c) { return -diff[r][c]; }); }), m2 = keep.length, D = zeros(m2, m2);
    for (i = 0; i < m2; i++) for (j = i + 1; j < m2; j++) {
      var dist = 0; for (k = 0; k < m2; k++) dist += Math.abs(t1[i][k] - t1[j][k]) + Math.abs(t1[k][i] - t1[k][j]);
      D[i][j] = D[j][i] = dist;
    }
    var hc = hclustOrder(D);
    out.kept = keep; out.dropped = singular.map(function (sng, q) { return sng ? q : -1; }).filter(function (q) { return q >= 0; });
    out.order = hc.order; out.height = hc.height; out.t1 = t1;
    out.cells = hc.order.map(function (r) { return hc.order.map(function (c) { return { value: diff[keep[r]][keep[c]], hat: full.H[keep[r]][keep[c]] }; }); });
    out.labels = hc.order.map(function (r) { var q = K.rows[keep[r]]; return q.narms > 2 ? q.comparison + "_" + q.design : q.comparison; });
    out.available = true;
    return out;
  }

  // ---- drawing ----
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  // Colour for a cell value (change in inconsistency), clipped at +/- 8 as netheat does.
  function colour(v) {
    var x = Math.max(-8, Math.min(8, v)) / 8, a = Math.abs(x), ch = function (from, to) { return Math.round(from + (to - from) * a); };
    if (!(a > 0)) return "rgb(255,255,255)";
    return x > 0 ? "rgb(" + ch(255, 200) + "," + ch(255, 30) + "," + ch(255, 20) + ")" : "rgb(" + ch(255, 30) + "," + ch(255, 80) + "," + ch(255, 200) + ")";
  }
  function svg(h) {
    if (!h.available) return "";
    var m = h.cells.length, longest = h.labels.reduce(function (a, s) { return Math.max(a, s.length); }, 0);
    var cell = Math.max(16, Math.min(40, Math.floor(560 / m))), left = Math.min(330, 12 + 6.4 * longest), top = left, W = left + m * cell + 90, Ht = top + m * cell + 16, i, j, s = [];
    s.push('<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="nh-svg-title nh-svg-desc" viewBox="0 0 ' + W + " " + Ht + '" width="' + W + '" height="' + Ht + '" font-family="system-ui, sans-serif" font-size="11">');
    s.push('<title id="nh-svg-title">Net heat plot</title><desc id="nh-svg-desc">Rows and columns are designs. Colour: change in the inconsistency of the row design when the column design is detached (red: lower, blue: higher). Grey squares: size of the hat-matrix element.</desc>');
    s.push('<rect x="0" y="0" width="' + W + '" height="' + Ht + '" fill="#fff"/>');
    for (i = 0; i < m; i++) {
      s.push('<text x="' + (left - 6) + '" y="' + (top + i * cell + cell / 2 + 4) + '" text-anchor="end" fill="#111">' + esc(h.labels[i]) + "</text>");
      s.push('<text transform="translate(' + (left + i * cell + cell / 2 + 4) + "," + (top - 6) + ') rotate(-90)" fill="#111">' + esc(h.labels[i]) + "</text>");
      for (j = 0; j < m; j++) {
        var c = h.cells[i][j], x = left + j * cell, y = top + i * cell, side = cell * Math.sqrt(Math.min(1, Math.abs(c.hat))), neg = c.hat < 0;
        s.push('<rect class="nh-cell" x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" fill="' + colour(c.value) + '" stroke="#bbb" stroke-width="0.5"><title>' +
          esc("Row " + h.labels[i] + ", column " + h.labels[j] + ": change " + Number(c.value).toPrecision(4) + ", hat " + Number(c.hat).toPrecision(4)) + "</title></rect>");
        if (side > 0.5) s.push('<rect class="nh-hat" x="' + (x + (cell - side) / 2).toFixed(2) + '" y="' + (y + (cell - side) / 2).toFixed(2) + '" width="' + side.toFixed(2) + '" height="' + side.toFixed(2) +
          '" fill="' + (neg ? "none" : "#6b6b6b") + '" fill-opacity="0.55" stroke="#444" stroke-width="' + (neg ? 1 : 0.4) + '"' + (neg ? ' stroke-dasharray="2 2"' : "") + ' pointer-events="none"/>');
      }
    }
    var lx = left + m * cell + 18, lh = Math.min(160, m * cell);
    for (i = 0; i < 32; i++) s.push('<rect x="' + lx + '" y="' + (top + i * lh / 32).toFixed(2) + '" width="14" height="' + (lh / 32 + 0.5).toFixed(2) + '" fill="' + colour(8 - i * 16 / 31) + '"/>');
    s.push('<text x="' + (lx + 18) + '" y="' + (top + 9) + '" fill="#111">8 or more</text><text x="' + (lx + 18) + '" y="' + (top + lh / 2 + 4) + '" fill="#111">0</text><text x="' + (lx + 18) + '" y="' + (top + lh) + '" fill="#111">−8 or less</text>');
    s.push("</svg>");
    return s.join("");
  }

  function rString(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  function rScript(rows, opts) {
    opts = opts || {};
    var col = function (f) { return "c(" + rows.map(f).join(", ") + ")"; };
    return "library(netmeta)  # netmeta 3.4-0\n" +
      "dat <- data.frame(study = " + col(function (r) { return rString(r.study); }) + ",\n  t1 = " + col(function (r) { return rString(r.t1); }) + ",\n  t2 = " + col(function (r) { return rString(r.t2); }) +
      ",\n  est = " + col(function (r) { return r.est; }) + ",\n  se = " + col(function (r) { return r.se; }) + ")\n" +
      "# est is t2 - t1; netmeta's TE is treat1 - treat2\n" +
      'nm <- netmeta(TE = est, seTE = se, treat1 = t2, treat2 = t1, studlab = study, data = dat, reference.group = "")\n' +
      "netheat(nm, random = " + (opts.random ? "TRUE" : "FALSE") + ")\n" +
      "decomp.design(nm)\n";
  }
  function g(v) { return typeof v === "number" ? (isFinite(v) ? String(v) : "NA") : String(v); }
  function q(s) { s = String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCSV(h) {
    var out = [["section", "row", "column", "value", "hat", "df", "p"]];
    out.push(["model", h.model, "", g(h.tau), "", "", ""]);
    [["Q total", h.decomp.total], ["Q within designs", h.decomp.within], ["Q between designs", h.decomp.between]].forEach(function (x) { out.push(["decomposition", x[0], "", g(x[1].Q), "", x[1].df, g(x[1].p)]); });
    h.hetDesign.forEach(function (x) { out.push(["within design", q(x.design), "", g(x.Q), "", x.df, g(x.p)]); });
    h.detach.forEach(function (x) { out.push(["between designs after detaching", q(x.design), "", g(x.Q), "", g(x.df), g(x.p)]); });
    if (h.available) h.cells.forEach(function (r, i) { r.forEach(function (c, j) { out.push(["net heat", q(h.labels[i]), q(h.labels[j]), g(c.value), g(c.hat), "", ""]); }); });
    return out.map(function (x) { return x.join(","); }).join("\n") + "\n";
  }

  var api = { krahn: krahn, tauWithin: tauWithin, hclustOrder: hclustOrder, heat: heat, colour: colour, svg: svg, rScript: rScript, toCSV: toCSV };

  // ---- page panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-netheat");
    if (!host || host.__nhMounted) return; host.__nhMounted = true;
    host.innerHTML =
      '<h2 id="nh-title">Net heat plot and design decomposition (netmeta::netheat, decomp.design)</h2>' +
      '<p class="note" id="nh-note">Where does inconsistency sit, and which design drives it? Each row and column is a design (the set of treatments compared in a study). ' +
      "Colour shows how the inconsistency of the row design changes when the column design is detached from the network (red: it falls, so the column design is a source of that inconsistency; blue: it rises). " +
      "A grey square shows how much the direct evidence of the column design drives the network estimate of the row design. Uses the data of the page above; nothing above changes.</p>" +
      '<div class="actions" style="flex-wrap:wrap;gap:0.6rem;align-items:flex-end">' +
      '<label for="nh-model">Model <select id="nh-model"><option value="common" selected>Common effect (netheat default)</option><option value="random">Random effects, τ within designs</option></select></label>' +
      '<button type="button" id="nh-run" class="secondary">Draw net heat plot</button>' +
      '<button type="button" id="nh-csv" class="secondary" disabled>Download net heat values (CSV)</button></div>' +
      '<p id="nh-status" role="status" aria-live="polite" class="note">Not calculated.</p>' +
      '<div id="nh-out" hidden>' +
      '<div class="table-wrap"><table id="nh-decomp"><caption>Decomposition of Q (design-based model)</caption><thead><tr><th scope="col">Source</th><th scope="col">Q</th><th scope="col">df</th><th scope="col">p</th></tr></thead><tbody id="nh-decomp-body"></tbody></table></div>' +
      '<p class="note" id="nh-decomp-note"></p>' +
      '<div class="table-wrap"><table id="nh-detach"><caption>Between-designs Q after detaching one design</caption><thead><tr><th scope="col">Design detached</th><th scope="col">Q</th><th scope="col">df</th><th scope="col">p</th></tr></thead><tbody id="nh-detach-body"></tbody></table></div>' +
      '<div id="nh-plot" style="overflow-x:auto"></div><p class="note" id="nh-plot-note"></p>' +
      '<details><summary>R code that reproduces this</summary><pre style="white-space:pre-wrap;font-size:0.78rem;overflow-x:auto"><code id="nh-r"></code></pre></details></div>';
    var $ = function (id) { return doc.getElementById(id); }, last = null;
    function clear(msg) {
      last = null; $("nh-out").hidden = true; $("nh-decomp-body").innerHTML = ""; $("nh-detach-body").innerHTML = ""; $("nh-plot").innerHTML = ""; $("nh-plot-note").textContent = ""; $("nh-decomp-note").textContent = ""; $("nh-r").textContent = "";
      $("nh-csv").disabled = true; $("nh-status").textContent = msg || "Inputs changed. Draw the net heat plot again.";
    }
    function fmt(x) { return typeof x === "number" && isFinite(x) ? Number(x).toPrecision(4) : "NA"; }
    function fp(p) { return typeof p === "number" && isFinite(p) ? (p < 1e-4 ? p.toExponential(2) : p.toFixed(4)) : "NA"; }
    function tr(body, cells) { var r = doc.createElement("tr"); cells.forEach(function (c, i) { var e = doc.createElement(i ? "td" : "th"); if (!i) e.scope = "row"; e.textContent = c; r.appendChild(e); }); $(body).appendChild(r); }
    function run() {
      clear("Calculating.");
      var val = function (id) { var e = $(id); return e ? e.value : ""; }, h, base;
      try {
        if (typeof global.__almNmaCompute !== "function") throw new Error("the page's analysis is not available.");
        base = global.__almNmaCompute(val("f-data"), val("f-ref"), { tau: val("f-tau") || "DL", randomCi: val("f-ci") || "classic" });
        if (!base || !base.rows || !base.rows.length) throw new Error((base && base.error) || "the page has no usable data.");
        var trts = []; base.rows.forEach(function (r) { if (trts.indexOf(r.t1) < 0) trts.push(r.t1); if (trts.indexOf(r.t2) < 0) trts.push(r.t2); });
        trts.sort(cmp);
        h = heat(base.rows, trts, { random: $("nh-model").value === "random" });
        h.inputRows = base.rows;
      } catch (e) { $("nh-status").textContent = "Net heat plot refused: " + e.message; return; }
      // With 0 degrees of freedom Q is 0 by construction and arrives as rounding noise of either sign (netmeta
      // prints "-0.00" for it): say that there is nothing to measure instead of showing the noise.
      var NA0 = "not applicable", cells = function (x) { return x.df === 0 ? [NA0, "0", NA0] : [fmt(x.Q), String(x.df), fp(x.p)]; };
      [["Total", h.decomp.total], ["Within designs", h.decomp.within], ["Between designs", h.decomp.between]].forEach(function (x) { tr("nh-decomp-body", [x[0]].concat(cells(x[1]))); });
      h.detach.forEach(function (x) { tr("nh-detach-body", [x.design].concat(x.estimable ? cells(x) : ["not estimable (the network falls apart without it)", "", fp(x.p)])); });
      var why = [];
      if (h.decomp.between.df === 0) why.push("Between designs: 0 degrees of freedom. The network has no closed loop of designs, so there is no inconsistency between designs to measure or test (R prints Q = 0.00 with df = 0 and no p-value).");
      if (h.decomp.within.df === 0) why.push("Within designs: 0 degrees of freedom. Every design has a single study, so there is no heterogeneity within designs to measure.");
      if (h.decomp.between.df > 0 && h.detach.some(function (x) { return x.estimable && x.df === 0; })) why.push("Detaching a design marked 0 df: no closed loop is left, so nothing remains between designs to test.");
      $("nh-decomp-note").textContent = why.join(" ");
      if (h.available) {
        $("nh-plot").innerHTML = svg(h);
        $("nh-plot-note").textContent = "Rows and columns are ordered by complete-linkage clustering, as in R. Values beyond ±8 share the darkest colour. " +
          (h.dropped.length ? h.dropped.length + " design row(s) cannot be detached without disconnecting the network and are not drawn. " : "") +
          (h.model === "random" ? "Random effects: τ within designs = " + fmt(h.tau) + " (method of moments; this is not the τ of the network model above)." : "");
      } else $("nh-plot-note").textContent = h.reason;
      $("nh-r").textContent = rScript(h.inputRows, { random: h.model === "random" });
      $("nh-out").hidden = false; $("nh-csv").disabled = false; last = h;
      $("nh-status").textContent = (h.available ? "Net heat plot for " + h.cells.length + " design rows" : "Design decomposition only") + " (" + h.nDesigns + " designs, " + (h.model === "random" ? "random effects" : "common effect") + ").";
    }
    $("nh-run").addEventListener("click", run);
    $("nh-model").addEventListener("change", function () { if (last || !$("nh-out").hidden) clear(); });
    $("nh-csv").addEventListener("click", function () {
      if (!last) return;
      var blob = new Blob([toCSV(last)], { type: "text/csv" }), a = doc.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "nma-net-heat.csv"; doc.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    });
    var invalidate = function (ev) { if (ev && ev.target && ev.target.id && /^f-/.test(ev.target.id) && (last || !$("nh-out").hidden)) clear(); };
    doc.addEventListener("input", invalidate, true); doc.addEventListener("change", invalidate, true);
    // Load example, Reset, Import JSON and Load from extraction replace the data without an input event; each of
    // them re-renders or empties the page's results, so any change there makes this panel stale too.
    var league = $("league-host");
    if (league && typeof MutationObserver === "function") new MutationObserver(function () { if (last || !$("nh-out").hidden) clear(); }).observe(league, { childList: true, subtree: true });
    api.last = function () { return last; };
  }
  api.mount = mount;

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNetHeat = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
