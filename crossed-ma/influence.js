/* crossed-ma/influence.js: leave-one-cluster-out influence for the crossed / multilevel model (any number of
 * random-intercept terms, optional moderators), as metafor does it:
 *   res <- rma.mv(yi, vi, mods = ~ ..., random = list(~ 1 | a, ~ 1 | b), data = dat)
 *   cooks.distance(res, cluster = dat$cl)    refits without each cluster, variance components re-estimated
 *   dfbetas(res, cluster = dat$cl)           (b - b(-i)) / sqrt(diag(vb*)), vb* = vcov of the FULL data with the
 *                                            variance components fixed at their leave-one-out values
 * Cook's distance of cluster i is (b - b(-i))' vb^-1 (b - b(-i)) with vb the full-data vcov.
 * Known-correlation matrices (input.R) are not supported here. Needs shared/crossed-ma.js. */
(function (global) {
  "use strict";
  var C = (typeof module !== "undefined" && module.exports) ? require("../shared/crossed-ma.js") : global.AlmCrossedMa;
  var finite = Number.isFinite;
  function fail(m) { var e = new Error(m); e.refusal = true; throw e; }

  function subset(input, keep) {
    var pick = function (a) { return keep.map(function (i) { return a[i]; }); }, out = { yi: pick(input.yi), vi: pick(input.vi), columns: {}, terms: input.terms, method: input.method || "REML", test: "z", level: 0.95, profile: false };
    Object.keys(input.columns).forEach(function (c) { out.columns[c] = pick(input.columns[c]); });
    if (input.mods) { out.mods = {}; Object.keys(input.mods).forEach(function (m) { out.mods[m] = pick(input.mods[m]); }); }
    return out;
  }
  function chol(A, n) {
    var L = new Float64Array(n * n);
    for (var i = 0; i < n; i++) for (var j = 0; j <= i; j++) {
      var s = A[i * n + j]; for (var k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      if (i === j) { if (!(s > 0)) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j];
    }
    return L;
  }
  function solveL(L, n, b) { var x = new Float64Array(n); for (var i = 0; i < n; i++) { var s = b[i]; for (var k = 0; k < i; k++) s -= L[i * n + k] * x[k]; x[i] = s / L[i * n + i]; } return x; }
  // vcov of the GLS coefficients in all rows with the variance components fixed: (X' V^-1 X)^-1
  function fixedVcov(input, sigma2) {
    var n = input.yi.length, terms = C.expandTerms(input.terms), mods = input.mods ? Object.keys(input.mods) : [], p = mods.length + 1, i, j, a, b;
    var V = new Float64Array(n * n);
    for (i = 0; i < n; i++) V[i * n + i] = input.vi[i];
    terms.forEach(function (t, k) {
      var key = []; for (i = 0; i < n; i++) key.push(t.cols.map(function (c) { return String(input.columns[c][i]); }).join("\u0000"));
      for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (key[i] === key[j]) V[i * n + j] += sigma2[k];
    });
    var L = chol(V, n); if (!L) return null;
    var X = []; for (i = 0; i < n; i++) X.push([1].concat(mods.map(function (m) { return input.mods[m][i]; })));
    var cols = []; for (a = 0; a < p; a++) cols.push(solveL(L, n, X.map(function (r) { return r[a]; })));
    var M = new Float64Array(p * p); for (a = 0; a < p; a++) for (b = 0; b < p; b++) { var s = 0; for (i = 0; i < n; i++) s += cols[a][i] * cols[b][i]; M[a * p + b] = s; }
    var Lm = chol(M, p); if (!Lm) return null;
    var inv = []; for (a = 0; a < p; a++) { var e = new Float64Array(p); e[a] = 1; var y = solveL(Lm, p, e), x = new Float64Array(p);
      for (i = p - 1; i >= 0; i--) { var t = y[i]; for (var k = i + 1; k < p; k++) t -= Lm[k * p + i] * x[k]; x[i] = t / Lm[i * p + i]; } inv.push(x); }
    return inv;
  }
  function influence(input, clusterCol) {
    if (input.R) fail("Leave-one-cluster-out is not available with known correlation matrices.");
    if (!input.columns[clusterCol]) fail('There is no column "' + clusterCol + '".');
    var n = input.yi.length, cl = input.columns[clusterCol].map(String), ids = [];
    cl.forEach(function (c) { if (ids.indexOf(c) < 0) ids.push(c); });
    if (ids.length < 3) fail("Leave-one-cluster-out needs at least 3 clusters.");
    var full = C.fit(Object.assign({}, input, { profile: false, test: "z" })), p = full.p, vb = full.vcov;
    var Vb = full.vcov.map(function (r) { return r.slice(); }), Lv = null;
    var rows = ids.map(function (id) {
      var keep = []; for (var i = 0; i < n; i++) if (cl[i] !== id) keep.push(i);
      var f; try { f = C.fit(subset(input, keep)); } catch (e) { return { cluster: id, k: n - keep.length, error: e.message }; }
      var d = full.beta.map(function (b, a) { return b - f.beta[a]; });
      // Cook: d' vb^-1 d
      var M = new Float64Array(p * p); for (var a = 0; a < p; a++) for (var b = 0; b < p; b++) M[a * p + b] = vb[a][b];
      var L = chol(M, p), cook = NaN; if (L) { var y = solveL(L, p, d), s = 0; for (var q = 0; q < p; q++) s += y[q] * y[q]; cook = s; }
      var fv = fixedVcov(input, f.sigma2), dfb = d.map(function (x, a2) { return fv ? x / Math.sqrt(fv[a2][a2]) : NaN; });
      return { cluster: id, k: n - keep.length, beta: f.beta, delta: d, cook: cook, dfbetas: dfb, sigma2: f.sigma2, converged: f.converged };
    });
    return { full: full, names: full.names, rows: rows };
  }
  function csv(r) {
    var q = function (s) { var t = String(s); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; }, n = function (v) { return finite(v) ? String(v) : ""; };
    var h = ["cluster", "effects", "cooks_distance"].concat(r.names.map(function (m) { return "dfbetas_" + m; }), ["note"]);
    var L = [h.map(q).join(",")];
    r.rows.forEach(function (x) { L.push([q(x.cluster), x.k, n(x.cook)].concat(r.names.map(function (m, a) { return x.dfbetas ? n(x.dfbetas[a]) : ""; }), [q(x.error || (x.converged === false ? "the optimiser did not converge" : ""))]).join(",")); });
    return L.join("\n");
  }
  var api = { influence: influence, csv: csv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCrossedInfluence = api;
})(typeof window !== "undefined" ? window : globalThis);
