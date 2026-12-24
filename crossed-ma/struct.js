/* crossed-ma/struct.js — random effects with a covariance structure between the levels of an
 * inner factor (outcomes, treatments, time points) inside each level of an outer factor (studies):
 *
 *   y_i = x_i' beta + u[outer(i), inner(i)] + e_i,   (u[s,1..m]) ~ N(0, G),   e ~ N(0, V)
 *
 * This is metafor::rma.mv(yi, V, random = ~ inner | outer, struct = ...) with
 *   ID    G = tau2 I                               CS   G_ab = tau2 rho
 *   DIAG  G = diag(tau2_a)                         HCS  G_ab = tau_a tau_b rho
 *   UN    G_ab = tau_a tau_b rho_ab                AR   G_ab = tau2 rho^|a-b|
 *   HAR   G_ab = tau_a tau_b rho^|a-b|             CAR  G_ab = tau2 rho^|t_a-t_b|
 * V is diagonal (the sampling variances), or has a common correlation `rhoW` between the sampling
 * errors of rows of the same outer level (metafor::vcalc(vi, cluster, obs, rho)).
 *
 * Estimation: REML or ML. Newton steps on the exact matrix-form gradient (the Hessian is the
 * central difference of that gradient), bounds tau >= 0 and -1 <= rho <= 1 (0 <= rho <= 1 for CAR)
 * held by an active set, several starting points; iterated until the gradient of every free
 * parameter vanishes (1e-10, scaled).
 *
 * Conventions taken from metafor so that the same function is maximised:
 *   - unstructured G with three or more levels is constructed as L L', optimised over L, then
 *     missing-pair correlations are replaced by zero; this replacement can make the reported G indefinite;
 *   - for the other structures G itself need not be positive definite (CS and HCS with a strongly
 *     negative correlation), only the marginal covariance V + ZGZ' must be;
 *   - DIAG, HCS, HAR, UN: the variance of a level seen in one outer level only is fixed at 0;
 *   - UN: a correlation whose two levels never occur together cannot be estimated; it is shown as 0.
 *     These fixed correlations do not remove Cholesky constraints on observed pairs. HCS/HAR fix the shared correlation
 *     at 0 for two levels with a fixed-zero variance, or when every outer block has only one row;
 *     with three or more levels, fixed-zero variances alone do not remove that parameter.
 *
 * Checked against metafor 4.8-0 and an independent exact optimum in crossed-ma/validate/.
 * Browser: window.AlmStructMa (needs shared/crossed-ma.js). Node: module.exports.
 */
(function (global) {
  "use strict";
  var C = (typeof module !== "undefined" && module.exports) ? require("../shared/crossed-ma.js") : global.AlmCrossedMa;
  var D = C._dist;
  var SPATIAL = ["SPEXP", "SPGAU", "SPLIN", "SPRAT", "SPSPH"];
  var STRUCTS = ["ID", "CS", "HCS", "DIAG", "UN", "AR", "HAR", "CAR"].concat(SPATIAL);
  var isSP = function (st) { return SPATIAL.indexOf(st) >= 0; };
  var HETERO = { HCS: true, UN: true, HAR: true };

  function fail(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }

  // ---- small dense linear algebra (row-major flat arrays) ----
  // Cholesky A = L L' in place (lower triangle). Returns log det, or NaN when A is not positive definite.
  function chol(A, n) {
    var ld = 0, i, j, k, s;
    for (j = 0; j < n; j++) {
      s = A[j * n + j];
      for (k = 0; k < j; k++) s -= A[j * n + k] * A[j * n + k];
      if (!(s > 0) || !isFinite(s)) return NaN;
      s = Math.sqrt(s); A[j * n + j] = s; ld += 2 * Math.log(s);
      for (i = j + 1; i < n; i++) {
        var t = A[i * n + j];
        for (k = 0; k < j; k++) t -= A[i * n + k] * A[j * n + k];
        A[i * n + j] = t / s;
      }
    }
    return ld;
  }
  // Inverse from the Cholesky factor (full symmetric matrix returned).
  function cholInv(L, n) {
    var Li = new Float64Array(n * n), i, j, k, s, W = new Float64Array(n * n);
    for (j = 0; j < n; j++) {
      Li[j * n + j] = 1 / L[j * n + j];
      for (i = j + 1; i < n; i++) {
        s = 0; for (k = j; k < i; k++) s -= L[i * n + k] * Li[k * n + j];
        Li[i * n + j] = s / L[i * n + i];
      }
    }
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) {
      s = 0; for (k = i; k < n; k++) s += Li[k * n + i] * Li[k * n + j];
      W[i * n + j] = s; W[j * n + i] = s;
    }
    return W;
  }
  function symInverse(A, n) {            // inverse and log det of a small symmetric positive definite matrix
    var L = Float64Array.from(A), ld = chol(L, n);
    if (ld !== ld) return null;
    return { inv: cholInv(L, n), logdet: ld };
  }

  // ---- the covariance structure: G(theta) and its derivatives ----
  // theta holds, in order, the variance parameters then the correlations. Heterogeneous structures
  // (HCS, UN, HAR) are parametrised by the standard deviations tau_a so that the log-likelihood is
  // smooth at tau_a = 0; the others by the variance tau2.
  function makeStruct(struct, m, times) {
    var nt = (struct === "DIAG" || HETERO[struct]) ? m : 1;
    var nr = struct === "ID" || struct === "DIAG" ? 0 : struct === "UN" ? m * (m - 1) / 2 : 1;
    var q = nt + nr, pairIndex = [], a, b, c = 0;
    for (a = 0; a < m; a++) { pairIndex.push([]); }
    if (struct === "UN") for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) { pairIndex[a][b] = pairIndex[b][a] = nt + c++; }
    var lag = function (i, j) { return struct === "CAR" ? Math.abs(times[i] - times[j]) : Math.abs(i - j); };
    var powr = function (r, d) { return d === 0 ? 1 : r === 0 ? 0 : Math.pow(Math.abs(r), d) * (r < 0 && d % 2 === 1 ? -1 : 1); };
    var dpowr = function (r, d) { return d === 0 ? 0 : d === 1 ? 1 : r === 0 ? (d < 1 ? Infinity : 0) : d * Math.pow(Math.abs(r), d - 1) * (r < 0 && d % 2 === 0 ? -1 : 1); };
    function corr(th, i, j) {
      if (i === j) return 1;
      if (struct === "ID" || struct === "DIAG") return 0;
      if (struct === "UN") return th[pairIndex[i][j]];
      if (struct === "CS" || struct === "HCS") return th[nt];
      return powr(th[nt], lag(i, j));
    }
    function sd(th, i) { return HETERO[struct] ? th[i] : Math.sqrt(th[struct === "DIAG" ? i : 0]); }
    function G(th) {
      var g = new Float64Array(m * m), i, j;
      for (i = 0; i < m; i++) for (j = 0; j < m; j++) {
        if (HETERO[struct]) g[i * m + j] = i === j ? th[i] * th[i] : th[i] * th[j] * corr(th, i, j);
        else if (struct === "DIAG") g[i * m + j] = i === j ? th[i] : 0;
        else g[i * m + j] = th[0] * corr(th, i, j);
      }
      return g;
    }
    function dG(th) {                    // list of q matrices
      var out = [], k, i, j, d;
      for (k = 0; k < q; k++) out.push(new Float64Array(m * m));
      for (i = 0; i < m; i++) for (j = 0; j < m; j++) {
        var r = corr(th, i, j);
        if (HETERO[struct]) {
          if (i === j) out[i][i * m + i] = 2 * th[i];
          else { out[i][i * m + j] += th[j] * r; out[j][i * m + j] += th[i] * r; }
        } else if (struct === "DIAG") { if (i === j) out[i][i * m + i] = 1; }
        else out[0][i * m + j] = r;
        if (i !== j && nr) {
          var scale = HETERO[struct] ? th[i] * th[j] : th[0];
          if (struct === "UN") out[pairIndex[i][j]][i * m + j] = scale;
          else if (struct === "CS" || struct === "HCS") out[nt][i * m + j] = scale;
          else { d = dpowr(th[nt], lag(i, j)); out[nt][i * m + j] = scale * d; }
        }
      }
      return out;
    }
    var lo = [], hi = [], kind = [], k;
    for (k = 0; k < nt; k++) { lo.push(0); hi.push(Infinity); kind.push(HETERO[struct] ? "tau" : "tau2"); }
    for (k = 0; k < nr; k++) { lo.push(struct === "CAR" ? 1e-12 : -1); hi.push(1); kind.push("rho"); }
    return { struct: struct, m: m, q: q, nt: nt, nr: nr, G: G, dG: dG, lo: lo, hi: hi, kind: kind, pairIndex: pairIndex, sd: sd, corr: corr };
  }

  // Spatial structures (rma.mv struct = SPEXP, SPGAU, SPLIN, SPRAT, SPSPH): the true effects of the rows of one
  // outer level are correlated by their distance d between "locations" (the levels of the inner term):
  //   G_ab = tau2 * f(d_ab / rho),  f = exp(-u), exp(-u^2), (1 - u)+, 1 / (1 + u^2), (1 - 3u/2 + u^3/2)+
  // theta = (tau2, rho), rho > 0 is the range. Two rows at the same location have correlation 1.
  function spatialF(struct, d, rho) {
    var u = d / rho;
    switch (struct) {
      case "SPEXP": return Math.exp(-u);
      case "SPGAU": return Math.exp(-u * u);
      case "SPLIN": return d < rho ? 1 - u : 0;
      case "SPRAT": return 1 / (1 + u * u);
      default: return d < rho ? 1 - 1.5 * u + 0.5 * u * u * u : 0;
    }
  }
  function spatialDF(struct, d, rho, rangeRight) {     // d f / d rho (right derivative at a SPLIN cutoff when requested)
    var u = d / rho;
    switch (struct) {
      case "SPEXP": return Math.exp(-u) * u / rho;
      case "SPGAU": return Math.exp(-u * u) * 2 * u * u / rho;
      case "SPLIN": return d < rho || (rangeRight && d === rho) ? u / rho : 0;
      case "SPRAT": return 2 * u * u / (rho * (1 + u * u) * (1 + u * u));
      default: return d < rho ? (1.5 * u - 1.5 * u * u * u) / rho : 0;
    }
  }
  function makeStructSP(struct, m, Dm, pairs) {
    function G(th) { var g = new Float64Array(m * m), i, j; for (i = 0; i < m; i++) for (j = 0; j < m; j++) g[i * m + j] = th[0] * (i === j ? 1 : spatialF(struct, Dm[i * m + j], th[1])); return g; }
    function dG(th, rangeRight) {
      var a = new Float64Array(m * m), b = new Float64Array(m * m), i, j;
      for (i = 0; i < m; i++) for (j = 0; j < m; j++) { a[i * m + j] = i === j ? 1 : spatialF(struct, Dm[i * m + j], th[1]); b[i * m + j] = i === j ? 0 : th[0] * spatialDF(struct, Dm[i * m + j], th[1], rangeRight); }
      return [a, b];
    }
    var pos = [], i, j;
    // Only within-outer-level distances enter the likelihood, starts, or numerical scale.
    for (i = 0; i < m; i++) for (j = i + 1; j < m; j++) if (pairs[i][j] > 0) pos.push(Dm[i * m + j]);
    pos.sort(function (a, b) { return a - b; });
    var lowPos = pos.filter(function (x) { return x > 0; });
    if (!lowPos.length) fail("The spatial range is not identifiable: there is no positive within-study distance. Use the structure ID, or the main analysis above.");
    var q25 = pos[Math.min(pos.length - 1, Math.floor(0.25 * (pos.length - 1) + 1e-9))];
    var scaleR = lowPos[Math.floor(lowPos.length / 2)];
    return { struct: struct, m: m, q: 2, nt: 1, nr: 1, G: G, dG: dG, lo: [0, 1e-9 * scaleR], hi: [Infinity, Infinity], kind: ["tau2", "range"], pairIndex: [], spatial: true, D: Dm, q25: q25, rangeScale: scaleR,
      maxDistance: lowPos[lowPos.length - 1],
      onePositiveDistance: lowPos[lowPos.length - 1] - lowPos[0] <= 1e-12 * scaleR,
      corr: function (th, a, b) { return a === b ? 1 : spatialF(struct, Dm[a * m + b], th[1]); } };
  }

  // Unstructured G = L L' on the "active" levels (those seen in at least two outer levels); theta holds the
  // lower triangle of L row by row. No bounds: every theta gives a positive semi-definite G.
  function makeStructChol(m, active) {
    var act = [], pos = [], ij = [], a, b, c;
    for (a = 0; a < m; a++) { pos.push(active[a] ? act.length : -1); if (active[a]) act.push(a); }
    var ma = act.length;
    for (a = 0; a < ma; a++) for (b = 0; b <= a; b++) ij.push([a, b]);
    var q = ij.length, at = function (i, j) { return i * (i + 1) / 2 + j; };
    function G(th) {
      var g = new Float64Array(m * m);
      for (a = 0; a < ma; a++) for (b = 0; b <= a; b++) { var s = 0; for (c = 0; c <= b; c++) s += th[at(a, c)] * th[at(b, c)]; g[act[a] * m + act[b]] = s; g[act[b] * m + act[a]] = s; }
      return g;
    }
    function dG(th) {
      var out = [];
      for (var k = 0; k < q; k++) {
        var d = new Float64Array(m * m), i = ij[k][0], j = ij[k][1];
        for (b = j; b < ma; b++) { var l = th[at(b, j)]; d[act[i] * m + act[b]] += l; d[act[b] * m + act[i]] += l; }
        out.push(d);
      }
      return out;
    }
    function fromG(Gm) {                // theta from a covariance matrix (zero pivots allowed)
      var th = new Array(q).fill(0);
      for (var j = 0; j < ma; j++) {
        var s = Gm[act[j]][act[j]]; for (c = 0; c < j; c++) s -= th[at(j, c)] * th[at(j, c)];
        if (!(s > 1e-13 * Math.max(Gm[act[j]][act[j]], 1e-300))) continue;
        th[at(j, j)] = Math.sqrt(s);
        for (var i = j + 1; i < ma; i++) { var t = Gm[act[i]][act[j]]; for (c = 0; c < j; c++) t -= th[at(i, c)] * th[at(j, c)]; th[at(i, j)] = t / th[at(j, j)]; }
      }
      return th;
    }
    var lo = [], hi = [], kind = [];
    for (var k2 = 0; k2 < q; k2++) { lo.push(-Infinity); hi.push(Infinity); kind.push("chol"); }
    return { struct: "UN", chol: true, m: m, q: q, nt: 0, nr: 0, G: G, dG: dG, lo: lo, hi: hi, kind: kind, fromG: fromG, act: act };
  }

  // ---- likelihood ----
  function makeModel(y, V, X, innerIdx, blocks, S, method) {
    var n = y.length, p = X[0].length, m = S.m, reml = method !== "ML", i, j, a, b;
    var XtX = new Float64Array(p * p);
    for (i = 0; i < n; i++) for (a = 0; a < p; a++) for (b = 0; b < p; b++) XtX[a * p + b] += X[i][a] * X[i][b];
    var xx = symInverse(XtX, p);
    if (!xx) fail("The fixed effects cannot be separated (a level without data, or two columns that carry the same information).");
    var constant = reml ? -0.5 * (n - p) * Math.log(2 * Math.PI) + 0.5 * xx.logdet : -0.5 * n * Math.log(2 * Math.PI);

    function evaluate(th, wantGrad, rangeRight) {
      var G = S.G(th), dGs = wantGrad ? S.dG(th, rangeRight) : null, q = S.q, logdet = 0, bi, k;
      var XtWX = new Float64Array(p * p), XtWy = new Float64Array(p), ytWy = 0, store = [], reliable = true;
      for (bi = 0; bi < blocks.length; bi++) {
        var rows = blocks[bi].rows, nb = rows.length, M = new Float64Array(nb * nb), Vb = blocks[bi].V;
        var normM = 0;
        for (i = 0; i < nb; i++) {
          var rowNorm = 0;
          for (j = 0; j < nb; j++) { M[i * nb + j] = Vb[i * nb + j] + G[innerIdx[rows[i]] * m + innerIdx[rows[j]]]; rowNorm += Math.abs(M[i * nb + j]); }
          normM = Math.max(normM, rowNorm);
        }
        var ld = chol(M, nb);
        if (ld !== ld) return { ll: -Infinity };
        logdet += ld;
        var W = cholInv(M, nb), WX = new Float64Array(nb * p), Wy = new Float64Array(nb);
        var normW = 0;
        for (i = 0; i < nb; i++) {
          var sy = 0, sumW = 0;
          for (j = 0; j < nb; j++) { var w = W[i * nb + j]; sumW += Math.abs(w); sy += w * y[rows[j]]; for (a = 0; a < p; a++) WX[i * p + a] += w * X[rows[j]][a]; }
          normW = Math.max(normW, sumW);
          Wy[i] = sy;
        }
        // A finite Cholesky result can still lose the small residual contrasts at huge spatial
        // variances/ranges. Require a conservative roundoff budget before using it as a CI edge.
        if (!(Number.EPSILON * nb * normM * normW < 1e-8)) reliable = false;
        for (i = 0; i < nb; i++) {
          ytWy += y[rows[i]] * Wy[i];
          for (a = 0; a < p; a++) { XtWy[a] += X[rows[i]][a] * Wy[i]; for (b = 0; b < p; b++) XtWX[a * p + b] += X[rows[i]][a] * WX[i * p + b]; }
        }
        store.push({ W: W, WX: WX, Wy: Wy });
      }
      var xi = symInverse(XtWX, p);
      if (!xi) return { ll: -Infinity };
      var vb = xi.inv, beta = new Float64Array(p), rss = ytWy;
      for (a = 0; a < p; a++) { for (b = 0; b < p; b++) beta[a] += vb[a * p + b] * XtWy[b]; }
      for (a = 0; a < p; a++) rss -= beta[a] * XtWy[a];
      var ll = constant - 0.5 * logdet - 0.5 * rss - (reml ? 0.5 * xi.logdet : 0);
      var out = { ll: ll, beta: beta, vb: vb, rss: rss, logdet: logdet, reliable: reliable };
      if (!wantGrad) return out;
      var grad = new Float64Array(q);
      for (bi = 0; bi < blocks.length; bi++) {
        var rw = blocks[bi].rows, nn = rw.length, st = store[bi], qv = new Float64Array(nn);
        for (i = 0; i < nn; i++) { var s = st.Wy[i]; for (a = 0; a < p; a++) s -= st.WX[i * p + a] * beta[a]; qv[i] = s; }
        for (k = 0; k < q; k++) {
          var dg = dGs[k], tr = 0, quad = 0, corrTr = 0;
          for (i = 0; i < nn; i++) for (j = 0; j < nn; j++) {
            var d = dg[innerIdx[rw[i]] * m + innerIdx[rw[j]]];
            if (d === 0) continue;
            tr += st.W[i * nn + j] * d; quad += qv[i] * d * qv[j];
            if (reml) { var t = 0; for (a = 0; a < p; a++) { var u = 0; for (b = 0; b < p; b++) u += vb[a * p + b] * st.WX[j * p + b]; t += st.WX[i * p + a] * u; } corrTr += d * t; }
          }
          grad[k] += -0.5 * (tr - corrTr) + 0.5 * quad;
        }
      }
      out.grad = grad;
      return out;
    }
    return { evaluate: evaluate, n: n, p: p };
  }

  // ---- projected Newton on the exact gradient ----
  function maximise(model, S, start, fixed, scale) {
    var q = S.q, lo = S.lo, hi = S.hi, k, l;
    fixed = fixed || [];
    var clamp = function (th) { return th.map(function (x, i) { return fixed[i] != null ? fixed[i] : Math.min(hi[i], Math.max(lo[i], x)); }); };
    var th = clamp(start), cur = model.evaluate(th, true), it = 0, converged = false, gmax = Infinity;
    if (cur.ll === -Infinity) return null;
    var freeSet = function (g, t) { var f = []; for (var i = 0; i < q; i++) { if (fixed[i] != null) continue; if (t[i] <= lo[i] && g[i] <= 0) continue; if (t[i] >= hi[i] && g[i] >= 0) continue; f.push(i); } return f; };
    var sc = function (i) { return S.kind[i] === "rho" ? 1 : Math.max(Math.abs(th[i]), scale[i]); };
    while (it < 300) {
      it++;
      var free = freeSet(cur.grad, th), nf = free.length;
      gmax = 0; free.forEach(function (i) { gmax = Math.max(gmax, Math.abs(cur.grad[i]) * sc(i)); });
      if (!nf || gmax < 1e-10) { converged = true; break; }
      // Hessian of the free parameters by central differences of the analytic gradient (scaled variables)
      var H = new Float64Array(nf * nf), okH = true;
      for (l = 0; l < nf && okH; l++) {
        var j = free[l], h = 1e-5 * sc(j), up = Math.min(th[j] + h, hi[j]), dn = Math.max(th[j] - h, lo[j]);
        var t1 = th.slice(), t2 = th.slice(); t1[j] = up; t2[j] = dn;
        var e1 = model.evaluate(t1, true), e2 = model.evaluate(t2, true);
        if (e1.ll === -Infinity || e2.ll === -Infinity) { okH = false; break; }
        for (k = 0; k < nf; k++) H[k * nf + l] = (e1.grad[free[k]] - e2.grad[free[k]]) / (up - dn) * sc(free[k]) * sc(j);
      }
      var gs = free.map(function (i) { return cur.grad[i] * sc(i); }), step = null;
      if (okH) {
        var lam = 0, base = 0; for (k = 0; k < nf; k++) base = Math.max(base, Math.abs(H[k * nf + k]));
        for (var tries = 0; tries < 40 && !step; tries++) {
          var A = new Float64Array(nf * nf);
          for (k = 0; k < nf; k++) for (l = 0; l < nf; l++) A[k * nf + l] = -0.5 * (H[k * nf + l] + H[l * nf + k]) + (k === l ? lam : 0);
          var inv = symInverse(A, nf);
          if (inv) { step = gs.map(function (_, r) { var s = 0; for (var c2 = 0; c2 < nf; c2++) s += inv.inv[r * nf + c2] * gs[c2]; return s; }); }
          else lam = lam === 0 ? 1e-8 * Math.max(base, 1e-8) : lam * 10;
        }
      }
      if (!step) step = gs.slice();
      var f = 1, moved = false, cand, ev;
      for (var hstep = 0; hstep < 60; hstep++) {
        cand = th.slice(); free.forEach(function (i, r) { cand[i] = th[i] + f * step[r] * sc(i); }); cand = clamp(cand);
        ev = model.evaluate(cand, true);
        if (ev.ll > cur.ll || (ev.ll >= cur.ll - 1e-13 * Math.abs(cur.ll) && hstep === 0 && gmax < 1e-6)) { moved = true; break; }
        f /= 2;
      }
      if (!moved) { converged = gmax < 1e-7; break; }
      var same = true; for (k = 0; k < q; k++) if (cand[k] !== th[k]) same = false;
      th = cand; cur = ev;
      if (same) { converged = gmax < 1e-7; break; }
    }
    return { theta: th, fit: cur, iterations: it, converged: converged, gradMax: gmax };
  }

  // ---- input -> design ----
  function isNum(s) { return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(String(s).trim()); }
  function prepare(input) {
    var y = input.yi, v = input.vi, n = y ? y.length : 0, i, j;
    var struct = input.struct || "UN", method = input.method === "ML" ? "ML" : "REML";
    if (STRUCTS.indexOf(struct) < 0) fail("Unknown covariance structure: " + struct);
    if (!n || !v || v.length !== n || !input.inner || input.inner.length !== n || !input.outer || input.outer.length !== n) fail("yi, vi, inner and outer must have the same number of rows.");
    for (i = 0; i < n; i++) {
      if (typeof y[i] !== "number" || !isFinite(y[i])) fail("Row " + (i + 1) + ": the effect size is not a number.");
      if (!(v[i] > 0) || !isFinite(v[i])) fail("Row " + (i + 1) + ": the sampling variance must be greater than 0.");
      if (input.inner[i] == null || String(input.inner[i]).trim() === "") fail("Row " + (i + 1) + ": the inner column is empty.");
      if (input.outer[i] == null || String(input.outer[i]).trim() === "") fail("Row " + (i + 1) + ": the outer column is empty.");
    }
    var innerS = input.inner.map(function (s) { return String(s).trim(); }), outerS = input.outer.map(function (s) { return String(s).trim(); });
    var spatial = isSP(struct), coordOf = null;
    if (spatial) {
      if (input.coords) {
        if (input.coords.length !== n) fail("coords must have one row of coordinates per effect size.");
        var nc = input.coords[0].length;
        if (!nc) fail("Give at least one coordinate column.");
        input.coords.forEach(function (c, r) {
          if (c.length !== nc) fail("Row " + (r + 1) + ": the number of coordinates differs from row 1.");
          c.forEach(function (x, k) { if (typeof x !== "number" || !isFinite(x)) fail("Row " + (r + 1) + ": coordinate " + (k + 1) + " is not a number."); });
        });
        innerS = input.coords.map(function (c) { return c.join(" | "); });
        coordOf = input.coords;
      } else if (!input.dist) fail("The spatial structures need coordinates (coords) or a distance matrix (dist).");
    }
    var numeric = spatial ? false : innerS.every(isNum), timeStruct = struct === "AR" || struct === "HAR" || struct === "CAR";
    if (timeStruct && !numeric) fail("For the structures AR, HAR and CAR the inner column must hold numbers (time points such as 1, 2, 3), so that their order is known.");
    var levels = [], seen = Object.create(null);
    innerS.forEach(function (s) { var key = numeric ? String(+s) : s; if (!(key in seen)) { seen[key] = true; levels.push(key); } });
    if (numeric) levels.sort(function (a, b) { return +a - +b; });
    var m = levels.length, lix = Object.create(null); levels.forEach(function (l, k) { lix[l] = k; });
    var innerIdx = innerS.map(function (s) { return lix[numeric ? String(+s) : s]; });
    if (m < 2 && struct !== "ID") fail("The inner column has one level only, so there is no covariance structure to estimate. Use the structure ID, or the main analysis above.");
    var Dsp = null;
    if (spatial) {
      Dsp = new Float64Array(m * m);
      if (input.dist) {
        var dl = input.dist.labels, dm = input.dist.matrix, dpos = Object.create(null), a0, b0;
        if (!dl || !dm || dm.length !== dl.length) fail("The distance matrix and its labels must have the same size.");
        dl.forEach(function (l, k) { var key = String(l).trim(); if (key in dpos) fail('Distance matrix: the label "' + key + '" appears twice.'); dpos[key] = k; });
        for (a0 = 0; a0 < dl.length; a0++) {
          if (!dm[a0] || dm[a0].length !== dl.length) fail("The distance matrix is not square.");
          for (b0 = 0; b0 < dl.length; b0++) { var dv = dm[a0][b0]; if (typeof dv !== "number" || !isFinite(dv) || dv < 0) fail("Distance matrix: entry (" + (a0 + 1) + ", " + (b0 + 1) + ") is not a number of at least 0."); if (a0 === b0 && dv > 1e-12) fail("Distance matrix: the distance of a location to itself must be 0 (entry (" + (a0 + 1) + ", " + (a0 + 1) + ") is " + dv + ")."); }
        }
        for (a0 = 0; a0 < dl.length; a0++) for (b0 = 0; b0 < a0; b0++) if (Math.abs(dm[a0][b0] - dm[b0][a0]) > 1e-10 * Math.max(dm[a0][b0], dm[b0][a0])) fail("The distance matrix is not symmetric (" + dl[a0] + " and " + dl[b0] + ").");
        levels.forEach(function (l) { if (!(l in dpos)) fail('Distance matrix: the location "' + l + '" of the data is not in the matrix (labels: ' + dl.slice(0, 8).join(", ") + (dl.length > 8 ? ", …" : "") + ")."); });
        for (a0 = 0; a0 < m; a0++) for (b0 = 0; b0 < m; b0++) Dsp[a0 * m + b0] = dm[dpos[levels[a0]]][dpos[levels[b0]]];
      } else {
        var meth = input.distance || "euclidean", rep = new Array(m);
        if (["euclidean", "manhattan", "maximum"].indexOf(meth) < 0) fail("Unknown distance: " + meth);
        innerIdx.forEach(function (a, r) { if (!rep[a]) rep[a] = coordOf[r]; });
        for (var a1 = 0; a1 < m; a1++) for (var b1 = 0; b1 < m; b1++) {
          var acc = 0, mx = 0;
          for (var k1 = 0; k1 < rep[a1].length; k1++) { var df = Math.abs(rep[a1][k1] - rep[b1][k1]); acc += meth === "manhattan" ? df : df * df; mx = Math.max(mx, df); }
          Dsp[a1 * m + b1] = meth === "euclidean" ? Math.sqrt(acc) : meth === "manhattan" ? acc : mx;
        }
      }
    }
    var rhoW = input.rhoW == null ? 0 : +input.rhoW;
    if (!(rhoW > -1 && rhoW < 1)) fail("The correlation between sampling errors must lie between -1 and 1.");
    var omap = Object.create(null), blocks = [];
    outerS.forEach(function (s, r) { if (omap[s] == null) { omap[s] = blocks.length; blocks.push({ name: s, rows: [] }); } blocks[omap[s]].rows.push(r); });
    blocks.forEach(function (b) {
      var nb = b.rows.length; b.V = new Float64Array(nb * nb);
      for (i = 0; i < nb; i++) for (j = 0; j < nb; j++) b.V[i * nb + j] = i === j ? v[b.rows[i]] : rhoW * Math.sqrt(v[b.rows[i]] * v[b.rows[j]]);
      if (rhoW !== 0 && nb > 1) { var t = Float64Array.from(b.V); if (chol(t, nb) !== chol(t, nb) && false) fail(""); var t2 = Float64Array.from(b.V); if (isNaN(chol(t2, nb))) fail('With a sampling-error correlation of ' + rhoW + ' the covariance matrix of "' + b.name + '" (' + nb + " rows) is not positive definite. Use a correlation nearer to 0."); }
    });
    if (spatial && blocks.every(function (b) { return b.rows.length === 1; })) fail("Every " + (input.outerName || "outer level") + " has one row only, so there is no distance between rows inside a level and the range cannot be estimated. Use the structure ID, or the main analysis above.");
    var fixed = input.fixed === "levels" && !spatial ? "levels" : "intercept", X = [], names;
    if (fixed === "levels") { names = levels.slice(); for (i = 0; i < n; i++) { var row = new Array(m).fill(0); row[innerIdx[i]] = 1; X.push(row); } }
    else { names = ["intercept"]; for (i = 0; i < n; i++) X.push([1]); }
    var p = names.length;
    var kLevel = new Array(m).fill(0), sLevel = new Array(m).fill(0), pairs = [];
    for (i = 0; i < m; i++) pairs.push(new Array(m).fill(0));
    innerIdx.forEach(function (a) { kLevel[a]++; });
    blocks.forEach(function (b) {
      var has = new Array(m).fill(false); b.rows.forEach(function (r) { has[innerIdx[r]] = true; });
      for (i = 0; i < m; i++) if (has[i]) { sLevel[i]++; for (j = 0; j < m; j++) if (has[j] && j !== i) pairs[i][j]++; }
    });
    // metafor constructs L L' before replacing missing-pair correlations with zero. Those
    // entries never enter an observed block; describe() masks them in the reported G and R.
    var S = spatial ? makeStructSP(struct, m, Dsp, pairs) : struct === "UN" && m >= 3 ? makeStructChol(m, sLevel.map(function (c) { return c >= 2; })) : makeStruct(struct, m, levels.map(Number));
    var nfix = 0; unidentified({ S: S, m: m, sLevel: sLevel, pairs: pairs, blocks: blocks }).forEach(function (v) { if (v != null) nfix++; });
    var nVc = S.q - nfix;
    // Feasibility counts only observed covariance coordinates between active levels.
    // Correlations involving fixed-zero variances still count for metafor's ICs below.
    if (S.chol) { nVc = S.act.length; for (i = 0; i < m; i++) for (j = i + 1; j < m; j++) if (sLevel[i] >= 2 && sLevel[j] >= 2 && pairs[i][j] > 0) nVc++; }
    if (n - p < nVc) fail("Too few rows: " + n + " effect sizes for " + p + " fixed effect" + (p > 1 ? "s" : "") + " and " + nVc + " variance and correlation parameters (structure " + struct + "). Choose a simpler structure.");
    if (struct === "CAR") { var mx = 0; levels.forEach(function (l) { mx = Math.max(mx, Math.abs(+l)); }); if (mx > 1e6) fail("Time values above 1,000,000 cannot be used with CAR."); }
    return { y: y, v: v, n: n, X: X, names: names, p: p, m: m, levels: levels, innerIdx: innerIdx, blocks: blocks, S: S, struct: struct, method: method, fixed: fixed, rhoW: rhoW, kLevel: kLevel, sLevel: sLevel, pairs: pairs, numeric: numeric };
  }

  function typical(v) { var s = v.slice().sort(function (a, b) { return a - b; }), h = s.length >> 1; return s.length % 2 ? s[h] : 0.5 * (s[h - 1] + s[h]); }

  // Parameters that the data cannot inform: an unstructured correlation whose two levels never occur
  // in the same outer level. They are held at 0 (as metafor does) and named in the result.
  function unidentified(P) {
    var fx = [], S = P.S, a, b;
    if (S.chol) return fx;
    if (S.struct === "DIAG" || HETERO[S.struct]) for (a = 0; a < P.m; a++) if (P.sLevel[a] === 1) fx[a] = 0;
    var free = 0;
    for (a = 0; a < P.m; a++) if (P.sLevel[a] >= 2) free++;
    if (S.struct === "UN") for (a = 0; a < P.m; a++) for (b = a + 1; b < P.m; b++) if (P.pairs[a][b] === 0 || free < 2) fx[S.pairIndex[a][b]] = 0;
    // metafor's fixed-zero-variance rule for a shared correlation applies only to two inner levels.
    // For larger HCS/HAR models it retains rho, even if only one variance can be estimated.
    if (S.struct === "HCS" || S.struct === "HAR") {
      if ((P.m === 2 && free < 2) || P.blocks.every(function (b) { return b.rows.length === 1; })) fx[S.nt] = 0;
    }
    // CS, AR, CAR: with one row in every outer level no two true effects share a level, so the correlation
    // does not enter the likelihood at all. metafor fixes it at 0 with a warning and does not count it as a
    // parameter; an optimiser left alone returns its starting value.
    if ((S.struct === "CS" || S.struct === "AR" || S.struct === "CAR") && P.blocks.every(function (b) { return b.rows.length === 1; })) fx[S.nt] = 0;
    return fx;
  }
  /* Which variance and correlation parameters do the data identify? (Decision of 24 Dec 2026: never refuse a fit
   * that metafor returns; report instead.) The likelihood sees the parameters only through V + D(theta), where
   * D = blockdiag(Z_b G Z_b'); REML sees D only through H D H, H being the projector that removes the fixed
   * effects. With D_k the derivative of D in parameter k at a generic point, the Gram matrix tr(H D_k H D_l) has
   * full rank exactly when no direction in the parameters leaves the likelihood unchanged. A zero diagonal entry
   * is a parameter the likelihood does not depend on at all; a dependent row is a parameter that cannot be told
   * apart from the others. Two more Gram matrices say what else moves along a flat direction: tr(D_k D_l) (does V
   * change? then the standard errors of the means change) and tr(D_k H D_l) (does V change by more than
   * X A X'? then the means change too). Everything is built block by block; no n x n matrix is formed.
   * Examples: all rows in one outer level with CS, a common mean and REML (G = tau2*(1-rho)*I + tau2*rho*11',
   * REML removes 11', only tau2*(1-rho) is identified); all rows in one outer level with one mean per level
   * and REML (the level indicators span Z G Z' for every G, so nothing is identified).
   * Returns null when every free parameter is identified, otherwise
   * { items: [{ index (theta index, or -1), tau2Level, pair }], absorbed, all, seAffected, meansAffected }. */
  function identification(P, fixed) {
    var S = P.S, m = P.m, n = P.n, p = P.p, reml = P.method !== "ML", k, l, i, j, a, b, bi;
    if (S.spatial) return null;                     // the spatial structures have their own checks in fit()
    var items = [], points;
    if (S.chol) {                                   // G is linear in its observed entries: use them directly
      var actOf = []; for (a = 0; a < m; a++) actOf.push(S.act.indexOf(a) >= 0);
      for (a = 0; a < m; a++) if (actOf[a]) { var e1 = new Float64Array(m * m); e1[a * m + a] = 1; items.push({ index: -1, tau2Level: a, mats: [e1] }); }
      for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) if (actOf[a] && actOf[b] && P.pairs[a][b] > 0) { var e2 = new Float64Array(m * m); e2[a * m + b] = e2[b * m + a] = 1; items.push({ index: -1, pair: [a, b], mats: [e2] }); }
    } else {
      // two generic points; a structural dependence shows at both
      points = [0.37, 0.61].map(function (r, t) { return S.kind.map(function (kd, ix) { return fixed[ix] != null ? fixed[ix] : kd === "rho" ? r : 1 + 0.13 * ix + 0.29 * t; }); });
      var dGs = points.map(function (th) { return S.dG(th); });
      for (k = 0; k < S.q; k++) if (fixed[k] == null) items.push({ index: k, mats: dGs.map(function (d) { return d[k]; }) });
    }
    var q = items.length; if (!q) return null;
    var XtX = new Float64Array(p * p);
    for (i = 0; i < n; i++) for (a = 0; a < p; a++) for (b = 0; b < p; b++) XtX[a * p + b] += P.X[i][a] * P.X[i][b];
    var C = symInverse(XtX, p).inv, worst = null;
    for (var pt = 0; pt < items[0].mats.length; pt++) {
      var raw = [], half = [], proj = [], DX = [], XDX = [];
      for (k = 0; k < q; k++) { raw.push(new Array(q).fill(0)); half.push(new Array(q).fill(0)); proj.push(new Array(q).fill(0)); DX.push(new Float64Array(n * p)); XDX.push(new Float64Array(p * p)); }
      for (bi = 0; bi < P.blocks.length; bi++) {
        var rows = P.blocks[bi].rows, nb = rows.length, blk = [];
        for (k = 0; k < q; k++) {
          var A = items[k].mats[pt], d = new Float64Array(nb * nb);
          for (i = 0; i < nb; i++) for (j = 0; j < nb; j++) d[i * nb + j] = A[P.innerIdx[rows[i]] * m + P.innerIdx[rows[j]]];
          blk.push(d);
          for (i = 0; i < nb; i++) for (a = 0; a < p; a++) { var s0 = 0; for (j = 0; j < nb; j++) s0 += d[i * nb + j] * P.X[rows[j]][a]; DX[k][rows[i] * p + a] = s0; }
        }
        for (k = 0; k < q; k++) for (l = k; l < q; l++) { var t0 = 0; for (i = 0; i < nb * nb; i++) t0 += blk[k][i] * blk[l][i]; raw[k][l] += t0; }
      }
      for (k = 0; k < q; k++) for (a = 0; a < p; a++) for (b = 0; b < p; b++) { var s1 = 0; for (i = 0; i < n; i++) s1 += P.X[i][a] * DX[k][i * p + b]; XDX[k][a * p + b] = s1; }
      for (k = 0; k < q; k++) for (l = k; l < q; l++) {
        var t1 = 0, t2 = 0;
        if (reml) {
          var M = new Float64Array(p * p);            // (D_k X)' (D_l X)
          for (i = 0; i < n; i++) for (a = 0; a < p; a++) { var da = DX[k][i * p + a]; if (da !== 0) for (b = 0; b < p; b++) M[a * p + b] += da * DX[l][i * p + b]; }
          for (a = 0; a < p; a++) for (b = 0; b < p; b++) t1 += C[a * p + b] * M[b * p + a];
          var CA = new Float64Array(p * p), CB = new Float64Array(p * p), c;
          for (a = 0; a < p; a++) for (b = 0; b < p; b++) { var sa = 0, sb = 0; for (c = 0; c < p; c++) { sa += C[a * p + c] * XDX[k][c * p + b]; sb += C[a * p + c] * XDX[l][c * p + b]; } CA[a * p + b] = sa; CB[a * p + b] = sb; }
          for (a = 0; a < p; a++) for (b = 0; b < p; b++) t2 += CA[a * p + b] * CB[b * p + a];
        }
        raw[l][k] = raw[k][l];
        half[k][l] = half[l][k] = raw[k][l] - t1;               // tr(D_k H D_l)
        proj[k][l] = proj[l][k] = raw[k][l] - 2 * t1 + t2;      // tr(H D_k H D_l)
      }
      // null pivots of a Gram matrix scaled by the unprojected sizes (Cholesky in the given order)
      var nullPivots = function (gm, order) {
        var Lc = [], nul = [], kept = [];
        order.forEach(function (jj) {
          var dj = gm[jj][jj] / raw[jj][jj];
          if (!(raw[jj][jj] > 0) || !(dj > 1e-10)) { nul.push(jj); return; }
          var row = [], rem = 1;
          for (var c2 = 0; c2 < kept.length; c2++) {
            var e0 = gm[jj][kept[c2]] / Math.sqrt(gm[jj][jj] * gm[kept[c2]][kept[c2]]);
            for (var k2 = 0; k2 < c2; k2++) e0 -= row[k2] * Lc[c2][k2];
            row.push(e0 / Lc[c2][c2]); rem -= row[c2] * row[c2];
          }
          if (!(rem > 1e-9)) { nul.push(jj); return; }
          row.push(Math.sqrt(rem)); Lc.push(row); kept.push(jj);
        });
        return nul;
      };
      var all = []; for (k = 0; k < q; k++) all.push(k);
      var nulProj = nullPivots(proj, all);
      if (!nulProj.length) return null;             // identified at a generic point: identified
      var unid = [], absorbed = [];
      all.forEach(function (jj) {
        if (!(raw[jj][jj] > 0) || !(proj[jj][jj] / raw[jj][jj] > 1e-10)) { absorbed.push(jj); unid.push(jj); return; }
        var order = all.filter(function (x) { return x !== jj; }); order.push(jj);
        if (nullPivots(proj, order).indexOf(jj) >= 0) unid.push(jj);
      });
      var rep = { items: unid.map(function (jj) { return items[jj]; }), absorbed: absorbed.length, all: unid.length === q, flat: nulProj.length,
        seAffected: nullPivots(raw, all).length < nulProj.length, meansAffected: nullPivots(half, all).length < nulProj.length };
      if (!worst || rep.items.length < worst.items.length) worst = rep;
    }
    return worst;
  }
  function starts(P, scale0) {
    var S = P.S, mean = 0, i, varY = 0;
    for (i = 0; i < P.n; i++) mean += P.y[i]; mean /= P.n;
    for (i = 0; i < P.n; i++) varY += (P.y[i] - mean) * (P.y[i] - mean); varY /= Math.max(P.n - 1, 1);
    var mv = 0; for (i = 0; i < P.n; i++) mv += P.v[i]; mv /= P.n;
    var t2 = Math.max(varY - mv, 0.1 * varY, 0.01 * scale0);
    // several correlations at the moment-based variance, and two more from a variance four times as large:
    // the likelihood of the heteroscedastic structures can have more than one local maximum
    var list = function (rhos, mult) { return rhos.map(function (r) { return { r: r, t2: t2 * mult }; }); };
    if (S.chol) return list(P.m <= 4 ? [0.5, 0, 0.9, -0.3] : [0.5, 0, 0.9], 1).concat(list([0.5, 0.9], 4)).map(function (st) {
      var Gm = []; for (i = 0; i < P.m; i++) { Gm.push([]); for (var j = 0; j < P.m; j++) Gm[i].push(i === j ? st.t2 : st.t2 * st.r); }
      return S.fromG(Gm);
    });
    if (S.spatial) {
      var r0 = S.q25 > 0 ? S.q25 : S.rangeScale, sl = [];
      [0.25, 1, 4].forEach(function (fr) { [1, 4].forEach(function (mt) { sl.push([t2 * mt, r0 * fr]); }); });
      [0.3, 1, 3].forEach(function (fr) { sl.push([t2, S.rangeScale * fr]); });
      return sl;
    }
    var all = S.struct === "CAR" ? list([0.5, 0.9, 0.1], 1).concat(list([0.5, 0.9], 4)) : S.nr ? list([0.5, 0, -0.3, 0.9], 1).concat(list([0.5, 0.9], 4)) : list([0], 1).concat(list([0], 4));
    var out = all.map(function (st) { var th = []; for (i = 0; i < S.nt; i++) th.push(S.kind[i] === "tau" ? Math.sqrt(st.t2) : st.t2); for (i = 0; i < S.nr; i++) th.push(st.r); return th; });
    return out;
  }

  function optimise(P, model, fixedIn, startList) {
    var S = P.S, typ = typical(P.v), scale = S.kind.map(function (kd) { return kd === "tau" || kd === "chol" ? Math.sqrt(typ) : kd === "tau2" ? typ : kd === "range" ? S.rangeScale : 1; });
    var fixed = unidentified(P); (fixedIn || []).forEach(function (val, i) { if (val != null) fixed[i] = val; });
    var best = null;
    (startList || starts(P, typ)).forEach(function (st) {
      var r = maximise(model, S, st, fixed, scale);
      if (!r) return;
      // a standard deviation resting at 0 can be a saddle of the tau parametrisation: try stepping off it
      for (var pass = 0; pass < 3; pass++) {
        var again = false;
        for (var i = 0; i < S.nt; i++) if (S.kind[i] === "tau" && r.theta[i] === 0 && fixed[i] == null) {
          var t = r.theta.slice(); t[i] = 0.05 * scale[i]; var e = model.evaluate(t, false);
          if (e.ll > r.fit.ll + 1e-12) { var r2 = maximise(model, S, t, fixed, scale); if (r2 && r2.fit.ll > r.fit.ll) { r = r2; again = true; } }
        }
        if (!again) break;
      }
      if (!best || r.fit.ll > best.fit.ll + 1e-11 * Math.abs(best.fit.ll) || (r.converged && !best.converged && r.fit.ll >= best.fit.ll - 1e-11 * Math.abs(best.fit.ll))) best = r;
    });
    if (!best) fail("The likelihood could not be evaluated at any starting point.");
    // Try nearby within-block cutoffs. SPLIN can have a corner maximum; SPSPH is differentiable there.
    if ((S.struct === "SPLIN" || S.struct === "SPSPH") && !(fixedIn && fixedIn[1] != null)) {
      var ds = [], seenD = Object.create(null);
      for (var ia = 0; ia < P.m; ia++) for (var ib = ia + 1; ib < P.m; ib++) { var dd = S.D[ia * P.m + ib]; if (P.pairs[ia][ib] > 0 && dd > 0 && !seenD[dd]) { seenD[dd] = true; ds.push(dd); } }
      ds.sort(function (a, b) { return a - b; });
      var rr = best.theta[1], at = 0; while (at < ds.length && ds[at] < rr) at++;
      for (var cj = Math.max(0, at - 6); cj < Math.min(ds.length, at + 6); cj++) {
        var fx2 = fixed.slice(); fx2[1] = ds[cj];
        var st2 = best.theta.slice(); st2[1] = ds[cj];
        var rk = maximise(model, S, st2, fx2, scale);
        if (!rk) continue;
        // A conditional optimum is not joint convergence: include the free range direction.
        var left = rk.fit.grad[1], right = S.struct === "SPLIN" ? model.evaluate(rk.theta, true, true).grad[1] : left;
        var rangeError = S.struct === "SPLIN" ? Math.max(0, -left, right) : Math.abs(left);
        rk.gradMax = Math.max(rk.gradMax, rangeError * Math.max(rk.theta[1], scale[1]));
        rk.converged = rk.converged && rk.gradMax < 1e-7;
        rk.atKink = S.struct === "SPLIN";
        var candidates = [rk];
        if (!rk.converged) {
          candidates.push(maximise(model, S, rk.theta, fixed, scale));
          if (S.struct === "SPLIN" && right > 0) {
            var rightStart = rk.theta.slice(), step = 1e-6 * rk.theta[1];
            if (cj + 1 < ds.length) step = Math.min(step, (ds[cj + 1] - ds[cj]) / 2);
            rightStart[1] += step;
            candidates.push(maximise(model, S, rightStart, fixed, scale));
          }
        }
        var tol = 1e-12 * Math.abs(best.fit.ll);
        candidates.forEach(function (candidate) {
          if (candidate && (candidate.fit.ll > best.fit.ll + tol || (!best.converged && candidate.converged && candidate.fit.ll >= best.fit.ll - tol))) best = candidate;
        });
      }
    }
    best.fixed = fixed; best.scale = scale;
    return best;
  }

  function describe(P, th) {              // tau2 per level (or one), rho list, G and its correlations
    var S = P.S, m = P.m, G = S.G(th), tau2 = [], rho = [], i, j;
    if (S.chol) {
      var Gc = [], Rc = [];
      for (i = 0; i < m; i++) { Gc.push([]); Rc.push([]); tau2.push(G[i * m + i]); }
      for (i = 0; i < m; i++) for (j = 0; j < m; j++) {
        var ok = i === j || (P.pairs[i][j] > 0 && tau2[i] > 0 && tau2[j] > 0);
        Rc[i].push(i === j ? 1 : ok ? Math.max(-1, Math.min(1, G[i * m + j] / Math.sqrt(tau2[i] * tau2[j]))) : 0);
        Gc[i].push(i === j ? tau2[i] : ok ? G[i * m + j] : 0);
      }
      for (i = 0; i < m; i++) for (j = i + 1; j < m; j++) rho.push(Rc[i][j]);
      return { tau2: tau2, rho: rho, G: Gc, R: Rc };
    }
    for (i = 0; i < S.nt; i++) tau2.push(S.kind[i] === "tau" ? th[i] * th[i] : th[i]);
    for (i = 0; i < S.nr; i++) rho.push(th[S.nt + i]);
    var Gm = [], R = [];
    for (i = 0; i < m; i++) { Gm.push([]); R.push([]); for (j = 0; j < m; j++) { Gm[i].push(G[i * m + j]); R[i].push(i === j ? 1 : S.corr(th, i, j)); } }
    return { tau2: tau2, rho: rho, G: Gm, R: R };
  }

  /* Plain-words warning for parameters that the data do not identify (see identification()).
   * The sentences about R's metafor are written only for the configurations that were run in metafor 4.8-0
   * (webR, R 4.5.1, 24 Dec 2026) from several starting values: all rows in one outer level with REML and
   * (a) CS with a common mean, (b) ID, CS, AR or CAR with one mean per level. */
  function describeUnidentified(P, out, marked, idn, outerName, startGiven) {
    var S = P.S, names = marked.map(function (pos) { return out.params[pos].name; });
    var plain = function (nm) { return nm.replace("tau2", "the variance tau2").replace("rho", "the correlation rho"); };
    var list = names.map(plain), listText = list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
    var one = P.blocks.length === 1 && P.method === "REML", several = names.length > 1, parts = [], inMetafor = false, advice;
    if (one && P.fixed === "levels" && idn.absorbed === idn.items.length) {
      parts.push("All rows are in one " + outerName + " and there is one mean for every level, so the means already account for every difference that these random effects could explain. Under REML the likelihood does not depend on " + listText + " at all: every value gives the same log-likelihood.");
      inMetafor = S.struct === "ID" || S.struct === "CS" || S.struct === "AR" || S.struct === "CAR";
      advice = 'Choose "one common mean" with the structure ID, or use data from more than one ' + outerName + ", for a model that the data identify.";
    } else if (one && P.fixed === "intercept" && S.struct === "CS") {
      parts.push("All rows are in one " + outerName + ", so a shift that is common to all its effects cannot be told apart from the mean. Under REML " + listText + " cannot be told apart from these data: only the product tau2 x (1 - rho) is determined, and every pair of values with that product gives the same log-likelihood.");
      inMetafor = true;
      advice = "Use the structure ID, or data from more than one " + outerName + ", for a model that the data identify.";
    } else {
      parts.push(listText.charAt(0).toUpperCase() + listText.slice(1) + (several ? " cannot be told apart from these data under " + P.method + ": the likelihood is the same along a whole line of values." : " cannot be estimated from these data under " + P.method + ": the likelihood is the same for a whole range of values."));
      advice = "Use a simpler structure or a simpler mean model for a model that the data identify.";
    }
    var what = several ? (idn.absorbed === idn.items.length ? "values" : "split") : "value";
    parts.push("The " + what + " shown " + (several ? (what === "split" ? "is" : "are") : "is") + " not " + (several && what === "values" ? "estimates: they are" : "an estimate: it is") + " where the search stopped, and " + (several && what === "values" ? "they depend" : "it depends") + " on the starting value" + (startGiven ? "" : " (here the page's own starting value)") + ".");
    if (inMetafor) parts.push("R's metafor (4.8-0) behaves the same way: run from several starting values (control = list(tau2.init = ..., rho.init = ...)) it returned a different " + (what === "values" ? "set of values" : what) + " each time with the same log-likelihood, so its printed numbers need not equal the ones here.");
    parts.push(idn.meansAffected ? "The estimated means, their standard errors, intervals and p-values change along with it, so read those with the same caution."
      : idn.seAffected ? "The estimated means do not change along with it, but their standard errors, intervals and p-values do, so those are not determined either."
      : "The estimated means and their standard errors do not depend on it.");
    parts.push("The log-likelihood, AIC and BIC are the same for all these values; the parameter count includes the unidentified parameter" + (several ? "s" : "") + ", as metafor's does.");
    parts.push(advice);
    return { params: names, indices: marked.slice(), all: idn.all, seAffected: !!idn.seAffected, meansAffected: !!idn.meansAffected, method: P.method, metaforChecked: inMetafor, message: parts.join(" ") };
  }

  function fit(input) {
    var P = prepare(input), S = P.S, n = P.n, p = P.p, m = P.m, i, j, a, b;
    // For one study with a single positive distance d, G = tau2*((1-f)*A + f*11'),
    // where A marks zero-distance pairs and f = f(d/rho). REML removes 11', leaving
    // only tau2*(1-f) identifiable, while the mean's SE still depends on tau2*f.
    // Keep logLikAt available for diagnostics, but never report inference from this ridge.
    if (S.spatial && P.method === "REML" && P.blocks.length === 1 && S.onePositiveDistance)
      fail("The spatial variance and range are not identifiable under REML: one study has only one distinct positive distance. Their likelihood ridge leaves the mean's standard error undetermined. Use a simpler covariance model or additional independent studies.");
    var model = makeModel(P.y, P.v, P.X, P.innerIdx, P.blocks, S, P.method);
    var opt = optimise(P, model, null, input.start ? [input.start] : null), th = opt.theta, e = opt.fit;
    // With one study and rho >= max(d), SPLIN gives G = tau2*11' - (tau2/rho)*D.
    // REML removes 11', so increasing tau2 and rho together preserves the likelihood
    // while changing the mean's variance. This includes the largest-distance cutoff.
    if (S.struct === "SPLIN" && P.method === "REML" && P.blocks.length === 1 && th[0] > 0 && th[1] >= S.maxDistance)
      fail("The spatial variance and range are not identifiable under REML: one study's SPLIN range reaches or exceeds the largest within-study distance. Only tau2/rho is identified; the likelihood ridge leaves the mean's standard error undetermined. Use a simpler covariance model or additional independent studies.");
    // Beyond all distances, SPSPH gives G = tau2*11' - 1.5*(tau2/rho)*D
    // + 0.5*(tau2/rho^3)*D^3 (entrywise powers). REML removes 11'. The cubic
    // correction relative to the linear term is at most (max(d)/rho)^2/3.
    // Below the covariance roundoff budget (1e-8 above), this is numerically
    // the same unbounded tau2/rho ridge as SPLIN, despite a small optimizer gradient.
    // Use a dimensionless check; a finite optimizer stop cannot determine mean precision.
    if (S.struct === "SPSPH" && P.method === "REML" && P.blocks.length === 1 && th[0] > 0 &&
        Math.pow(S.maxDistance / th[1], 2) / 3 <= 1e-8)
      fail("The single-study SPSPH REML fit is numerically indistinguishable from an unbounded variance/range ridge; the mean's standard error is undetermined. Use a simpler covariance model or additional independent studies.");
    // SPEXP has the same limit: G = tau2*11' - (tau2/rho)*D + O(tau2*D^2/rho^2).
    // The remainder relative to the linear term is at most max(d)/(2*rho).
    // Refuse both an unresolved correction and a long-range fit whose covariance
    // calculation already exceeds the roundoff budget; a small gradient there is
    // not evidence of a finite optimum. These checks use no outcome or distance units.
    if (S.struct === "SPEXP" && P.method === "REML" && P.blocks.length === 1 && th[0] > 0 &&
        th[1] > S.maxDistance && (S.maxDistance / th[1] / 2 <= 1e-8 || e.reliable === false))
      fail("The single-study SPEXP REML fit cannot reliably distinguish a finite optimum from an unbounded variance/range ridge; the mean's standard error is undetermined. Use a simpler covariance model or additional independent studies.");
    var level = input.level == null ? 0.95 : +input.level, test = input.test === "t" ? "t" : "z", ddf = Math.max(1, n - p);
    var crit = test === "t" ? D.qt(1 - (1 - level) / 2, ddf) : D.qnorm(1 - (1 - level) / 2);
    var out = { k: n, p: p, m: m, struct: P.struct, method: P.method, fixed: P.fixed, rhoW: P.rhoW, test: test, level: level, ddf: ddf, names: P.names, levels: P.levels,
      outerLevels: P.blocks.length, kLevel: P.kLevel, outerPerLevel: P.sLevel, outerPerPair: P.pairs, converged: opt.converged, atKink: !!opt.atKink, gradMax: opt.gradMax, iterations: opt.iterations, theta: th.slice() };
    out.beta = Array.from(e.beta); out.vb = []; for (a = 0; a < p; a++) { out.vb.push([]); for (b = 0; b < p; b++) out.vb[a].push(e.vb[a * p + b]); }
    out.se = out.beta.map(function (_, k) { return Math.sqrt(e.vb[k * p + k]); });
    out.statistic = out.beta.map(function (bv, k) { return bv / out.se[k]; });
    out.pval = out.statistic.map(function (s) { return test === "t" ? C._dist.ptTwo(s, ddf) : 2 * C._dist.pnormUpper(Math.abs(s)); });
    out.lower = out.beta.map(function (bv, k) { return bv - crit * out.se[k]; });
    out.upper = out.beta.map(function (bv, k) { return bv + crit * out.se[k]; });
    var wald = function (Cm) {            // (C b)' (C vb C')^-1 (C b), rows of Cm are contrasts
      var r = Cm.length, cb = Cm.map(function (row) { var s = 0; row.forEach(function (c, k) { s += c * out.beta[k]; }); return s; }), A = new Float64Array(r * r);
      for (i = 0; i < r; i++) for (j = 0; j < r; j++) { var s = 0; for (a = 0; a < p; a++) for (b = 0; b < p; b++) s += Cm[i][a] * e.vb[a * p + b] * Cm[j][b]; A[i * r + j] = s; }
      var inv = symInverse(A, r); if (!inv) return null;
      var qv = 0; for (i = 0; i < r; i++) for (j = 0; j < r; j++) qv += cb[i] * inv.inv[i * r + j] * cb[j];
      return test === "t" ? { statistic: qv / r, df: r, df2: ddf, p: C._dist.pfUpper(qv / r, r, ddf) } : { statistic: qv, df: r, p: C._dist.pchisqUpper(qv, r) };
    };
    if (P.fixed === "levels") {
      out.QM = wald(P.names.map(function (_, k) { return P.names.map(function (_2, l) { return k === l ? 1 : 0; }); }));
      if (p > 1) out.equal = wald(P.names.slice(1).map(function (_, k) { return P.names.map(function (_2, l) { return l === 0 ? -1 : l === k + 1 ? 1 : 0; }); }));
    }
    // Q test of residual heterogeneity: weights from V alone
    var S0 = makeStruct("ID", m, null), m0 = makeModel(P.y, P.v, P.X, P.innerIdx, P.blocks, S0, "ML"), e0 = m0.evaluate([0], false);
    out.QE = { statistic: e0.rss, df: n - p, p: n - p > 0 ? C._dist.pchisqUpper(e0.rss, n - p) : NaN };
    var d = describe(P, th);
    out.tau2 = d.tau2; out.rho = d.rho; out.G = d.G; out.R = d.R;
    // which parameters sit on a bound, and which the data cannot inform
    out.params = []; out.chol = !!S.chol;
    var outerName = input.outerName || "outer level", once = "held at 0: this level occurs in one " + outerName + " only (as in metafor)";
    var anyTau = d.tau2.some(function (t) { return t > 0; }), nT = d.tau2.length, hetero = nT > 1, pr = 0;
    for (i = 0; i < nT; i++) {
      var noteT = hetero && P.sLevel[i] === 1 && S.struct !== "ID" && S.struct !== "CS" && S.struct !== "AR" && S.struct !== "CAR" ? once : d.tau2[i] <= 0 ? "boundary (estimated as 0)" : "";
      out.params.push({ name: nT === 1 ? "tau2" : "tau2 (" + P.levels[i] + ")", kind: "tau2", estimate: d.tau2[i], note: noteT, index: S.chol ? -1 : i });
    }
    var rhoNote = function (val, ia, ib, k) {
      if (ia != null && P.pairs[ia][ib] === 0) return "not estimable: no " + outerName + " has both levels; shown as 0";
      if (ia == null && k != null && opt.fixed[k] != null) return "fixed at 0: a two-level variance is fixed at 0, or every outer level has one row (as in metafor)";
      if (!anyTau) return "not identified (all variances are 0)";
      if (ia != null && (d.tau2[ia] <= 0 || d.tau2[ib] <= 0)) return "not identified (a variance is 0)";
      if (S.chol) return Math.abs(val) >= 1 - 1e-9 ? "boundary (the likelihood still rises at " + (val > 0 ? "1" : "-1") + ")" : "";
      if (val >= S.hi[k] || val <= S.lo[k]) return "boundary (the likelihood still rises at " + (val >= S.hi[k] ? "1" : S.struct === "CAR" ? "0" : "-1") + ")";
      return "";
    };
    if (S.struct === "UN") { for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) { out.params.push({ name: "rho (" + P.levels[a] + ", " + P.levels[b] + ")", kind: "rho", estimate: d.rho[pr], note: rhoNote(d.rho[pr], a, b, S.nt + pr), index: S.chol ? -1 : S.nt + pr }); pr++; } }
    else if (S.spatial) out.params.push({ name: "range rho", kind: "range", estimate: d.rho[0], note: !anyTau ? "not identified (all variances are 0)" : opt.atKink ? "the likelihood has a corner here: the range equals a within-study distance" + (opt.converged ? "; the one-sided range derivatives satisfy the maximum conditions" : "; joint convergence was not established") : "", index: S.nt });
    else if (d.rho.length) out.params.push({ name: "rho", kind: "rho", estimate: d.rho[0], note: rhoNote(d.rho[0], null, null, S.nt), index: S.nt });
    // Parameters that the data do not identify (flat likelihood). The fit above is kept as it is; the result
    // carries `unidentified` and the parameters are marked, so that the page can warn. A parameter whose note
    // already says that it is not identified (a variance estimated as 0) is not reported a second time.
    out.unidentified = null;
    var idn = identification(P, opt.fixed);
    if (idn) {
      var marked = [];
      idn.items.forEach(function (it) {
        var pos = -1;
        if (it.index >= 0) out.params.forEach(function (pm, ix) { if (pm.index === it.index) pos = ix; });
        else if (it.tau2Level != null) pos = it.tau2Level;
        else { var c0 = nT; for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) { if (a === it.pair[0] && b === it.pair[1]) pos = c0; c0++; } }
        if (pos >= 0 && !/not identified|not estimable|held at 0|fixed at 0/.test(out.params[pos].note)) marked.push(pos);
      });
      if (marked.length) {
        marked.forEach(function (pos) { out.params[pos].unidentified = true; });
        out.unidentified = describeUnidentified(P, out, marked, idn, outerName, !!input.start);
      }
    }
    if (S.chol) {                       // is the estimated G on the edge of the positive semi-definite matrices?
      var piv = S.act.map(function (lv, r) { return Math.abs(th[r * (r + 1) / 2 + r]) / Math.sqrt(Math.max(d.tau2[lv], 1e-300)); });
      out.singularG = S.act.some(function (lv, r) { return d.tau2[lv] > 0 && piv[r] < 1e-6; });
    }
    // CS and HCS with a correlation below -1/(m-1): the estimated G is not a covariance matrix (metafor allows it)
    out.indefiniteG = false;
    if (!S.chol && (S.struct === "CS" || S.struct === "HCS") && d.rho.length) {
      var pos = d.tau2.filter(function (t) { return t > 0; }).length, mEff = S.struct === "CS" ? (d.tau2[0] > 0 ? m : 0) : pos;
      out.indefiniteG = mEff >= 2 && d.rho[0] < -1 / (mEff - 1) - 1e-12;
    }
    if (S.struct === "UN" || S.spatial) {
      // On positive-variance levels G and R have the same definiteness. Check R so the
      // diagnostic is independent of effect units. Treat numerical zero-variance boundaries
      // relative to the sampling-variance scale, since Cholesky fits approach zero continuously.
      // A small diagonal shift accepts singular PSD boundaries and floating-point noise.
      var active = [];
      for (a = 0; a < m; a++) if (S.spatial ? d.tau2[0] > 0 : d.tau2[a] > 1e-12 * typical(P.v)) active.push(a);
      // Spatial random effects in different studies are independent. Only each
      // observed study block must be PSD; cross-study distances never enter G's
      // contribution to the likelihood. Keep the reported UN matrix check intact.
      var checkLevels = S.spatial ? P.blocks.map(function (block) {
        return active.filter(function (lv) { return block.rows.some(function (r) { return P.innerIdx[r] === lv; }); });
      }) : [active];
      out.indefiniteG = checkLevels.some(function (levels) {
        var na = levels.length, checkR = new Float64Array(na * na);
        for (var a = 0; a < na; a++) for (var b = 0; b < na; b++) checkR[a * na + b] = d.R[levels[a]][levels[b]] + (a === b ? 1e-12 * na : 0);
        return isNaN(chol(checkR, na));
      });
    }
    // metafor counts the variance and correlation parameters that are not fixed
    var nFixed = 0; opt.fixed.forEach(function (v) { if (v != null) nFixed++; });
    var nVc = S.q - nFixed;
    if (S.chol) { nVc = S.act.length; for (a = 0; a < m; a++) for (b = a + 1; b < m; b++) if (P.pairs[a][b] > 0) nVc++; }
    var parms = p + nVc, kEff = P.method === "REML" ? n - p : n, ll = e.ll;
    out.logLik = ll; out.deviance = -2 * ll; out.AIC = -2 * ll + 2 * parms; out.BIC = -2 * ll + parms * Math.log(kEff);
    out.AICc = -2 * ll + 2 * parms * Math.max(kEff, parms + 2) / (Math.max(kEff, parms + 2) - parms - 1); out.parms = parms;

    // profile-likelihood interval of one parameter (index into out.params)
    var cut = D.qchisq(level, 1) / 2;
    function profileOK(r) { return !!r && isFinite(r.fit.ll) && !!r.converged && (!S.spatial || r.fit.reliable !== false); }
    function profLL(idx, val, warm) {     // val on the reporting scale (tau2 or rho)
      if (S.chol) return { fit: { ll: NaN } }; // reporting-scale constraints are not Cholesky coordinates
      var fx = []; fx[idx] = S.kind[idx] === "tau" ? Math.sqrt(Math.max(val, 0)) : val;
      var st = (warm || th).slice(); st[idx] = fx[idx];
      // A short-range plateau can converge below the profile maximum. Compare the
      // distance-based range starts even when the first nuisance fit converges.
      var profileStarts = [st];
      if (S.spatial && idx < S.nt) starts(P, typical(P.v)).forEach(function (s) {
        if (!profileStarts.some(function (t) { return t[S.nt] === s[S.nt]; })) {
          var s2 = st.slice(); s2[S.nt] = s[S.nt]; profileStarts.push(s2);
        }
      });
      // The fitted variances are not always a valid start at another correlation (V + G can fail to be positive
      // definite): that returned -Infinity and cut the interval short. On failure or nonconvergence, try smaller standard
      // deviations (down to 0, where G = 0 is always valid) and, when profiling a variance, correlations nearer 0.
      // Non-Cholesky UN profiles can switch correlation-sign maxima while the first fit remains finite.
      // Compare the same deterministic starts used for the main fit at every profile point.
      if (S.struct === "UN" && S.nr > 1) starts(P, typical(P.v)).forEach(function (t) { profileStarts.push(t); });
      var first; try { first = optimise(P, model, fx, profileStarts); } catch (err) { first = null; }
      if (profileOK(first)) return first;
      var best = first || { fit: { ll: -Infinity } };
      [0.5, 0.25, 0.05, 0].forEach(function (f) {
        var s2 = st.slice(); for (var i = 0; i < S.nt; i++) if (i !== idx) s2[i] = th[i] * f;
        if (idx < S.nt) for (var j = S.nt; j < th.length; j++) if (S.kind[j] === "rho") s2[j] = th[j] * f;
        var r; try { r = optimise(P, model, fx, [s2]); } catch (err) { return; }
        // A converged, reliable fit within rounding of the best likelihood replaces it (the profile must not keep a
        // worse unreliable start); tolerance matches the main optimiser's tie rule.
        var tie = 1e-11 * Math.max(1, Math.abs(best.fit.ll));
        if (!isFinite(best.fit.ll) || (profileOK(r) && r.fit.ll >= best.fit.ll - tie) || (!profileOK(best) && r.fit.ll > best.fit.ll + tie)) best = r;
      });
      return best;
    }
    Object.defineProperty(out, "profileLogLik", { enumerable: false, value: function (idx, val) {
      var r = profLL(idx, val); return r.converged && isFinite(r.fit.ll) ? r.fit.ll : NaN;
    } });
    Object.defineProperty(out, "profileInterval", { enumerable: false, value: function (idx) {
      var pmeta = out.params[idx], est = pmeta.estimate; idx = pmeta.index;
      if (idx < 0 || opt.fixed[idx] != null || /not identified|not estimable|held at 0/.test(pmeta.note)) return { lower: NaN, upper: NaN };
      var isRho = idx >= S.nt && S.kind[idx] === "rho", loB = isRho ? S.lo[idx] : (S.kind[idx] === "range" ? S.lo[idx] : 0), hiB = isRho ? 1 : Infinity;
      var failed = 0;      // unresolved profile points must never become interval edges
      var g = function (val) { var r = profLL(idx, val); if (!profileOK(r)) { failed++; return NaN; } return ll - r.fit.ll - cut; };
      var solve = function (x0, x1, f0, f1) {      // f0 < 0 at x0 (near the estimate), f1 > 0 at x1
        if (!isFinite(f0) || !isFinite(f1)) return NaN;
        for (var it2 = 0; it2 < 200; it2++) {
          var xm = 0.5 * (x0 + x1); if (xm === x0 || xm === x1) break;
          if (it2 % 2 === 0 && isFinite(f1) && f1 - f0 !== 0) { var xs = x0 - f0 * (x1 - x0) / (f1 - f0); if (xs > Math.min(x0, x1) && xs < Math.max(x0, x1)) xm = xs; }
          var fm = g(xm); if (!isFinite(fm)) return NaN;
          if (fm < 0) { x0 = xm; f0 = fm; } else { x1 = xm; f1 = fm; }
          if (Math.abs(x1 - x0) <= 1e-10 * Math.max(Math.abs(x0), isRho ? 1 : opt.scale[idx] * (S.kind[idx] === "tau" ? opt.scale[idx] : 1))) break;
        }
        var edge = 0.5 * (x0 + x1), residual = g(edge);
        if (!isFinite(residual) || Math.abs(residual) > 1e-6) { failed++; return NaN; }
        return edge;
      };
      var res = {}, f;
      // lower
      f = est > loB ? g(loB) : -1;
      res.lower = f <= 0 ? loB : solve(est, loB, -cut, f); res.lowerAtBound = f <= 0;
      // upper
      if (isRho) { f = est < hiB ? g(hiB) : -1; res.upper = f <= 0 ? hiB : solve(est, hiB, -cut, f); res.upperAtBound = f <= 0; }
      else {
        var sc2 = S.kind[idx] === "tau" ? opt.scale[idx] * opt.scale[idx] : opt.scale[idx], x = Math.max(est, 0.5 * sc2), prev = est, fp = -cut; f = -1;
        for (var grow = 0; grow < 60; grow++) { x = x * 2 + sc2; f = g(x); if (!isFinite(f) || f > 0) break; prev = x; fp = f; }
        res.upper = !isFinite(f) ? NaN : f > 0 ? solve(prev, x, fp, f) : Infinity;
      }
      if (S.kind[idx] === "range" && res.lowerAtBound) res.lower = 0;       // the range has no lower limit: the profile never reaches the cut-off
      res.unreliable = failed > 0;
      return res;
    } });
    return out;
  }

  // Log-likelihood and gradient at given tau2 / rho (reporting scale), for checks against R.
  function logLikAt(input, tau2, rho) {
    var P = prepare(input), S = P.S;
    // A reported sparse G has already had missing pairs zeroed and need not be PSD.
    // Evaluate those supplied entries directly; factorising it again would change them.
    if (S.chol && P.pairs.some(function (row, a) { return row.some(function (count, b) { return a < b && count === 0; }); })) S = makeStruct("UN", P.m, P.levels.map(Number));
    var model = makeModel(P.y, P.v, P.X, P.innerIdx, P.blocks, S, P.method);
    var th = [], i;
    if (S.chol) { var Gm = [], k = 0, a, b; for (a = 0; a < P.m; a++) { Gm.push([]); Gm[a][a] = tau2[a]; } for (a = 0; a < P.m; a++) for (b = a + 1; b < P.m; b++) { Gm[a][b] = Gm[b][a] = rho[k++] * Math.sqrt(tau2[a] * tau2[b]); } th = S.fromG(Gm); }
    else { for (i = 0; i < S.nt; i++) th.push(S.kind[i] === "tau" ? Math.sqrt(tau2[i]) : tau2[i]); for (i = 0; i < S.nr; i++) th.push(rho[i]); }
    var e = model.evaluate(th, true);
    return { logLik: e.ll, gradient: e.grad ? Array.from(e.grad) : null, theta: th, kinds: S.kind.slice() };
  }

  var api = { fit: fit, logLikAt: logLikAt, STRUCTS: STRUCTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmStructMa = api;
})(typeof window !== "undefined" ? window : globalThis);
