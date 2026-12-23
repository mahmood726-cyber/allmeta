/* shared/overlap-pooling.js — overlap-aware pooling for umbrella reviews (B9, beyond-R).
 *
 * Reviews that share primary studies are not independent, so pooling their estimates as if they were
 * (the "naive" pool) reports a confidence interval that is too narrow. Given the study x review
 * citation sets (the same input as shared/umbrella-overlap-v1.js, which this module reuses for parsing
 * and set validation) it computes:
 *
 *   naive      inverse-variance (fixed-effect) pool of the review estimates, treated as independent
 *   unique     (needs primary-study effects) every unique primary study pooled ONCE, inverse-variance
 *   glsExact   (needs primary-study effects) GLS pool of the review estimates with the exact covariance
 *              cov(i,j) = sum over shared studies k of w_k / (W_i W_j)   [w_k = 1/v_k, W_i = sum of w_k in review i]
 *              which is exact when review i is itself the inverse-variance pool of its studies
 *   glsApprox  (review-level estimates only) GLS with an approximated covariance
 *              cov(i,j) = |S_ij| / sqrt(n_i n_j) * se_i * se_j
 *              i.e. each shared study is assumed to carry equal weight inside its review (an
 *              equal-study-variance approximation); the correlation matrix is the cosine similarity of
 *              the reviews' study sets, so the covariance is positive semi-definite.
 *
 * False-precision factor = naive CI width / adjusted CI width (< 1: the naive interval is too narrow).
 * Fixed-effect model, normal (z) intervals: no between-study heterogeneity, no Knapp-Hartung. See
 * validation/b9-overlap-pooling/RESULTS.md for the coverage simulation and limits.
 * Dual-mode: browser global AlmOverlapPooling; Node require().
 */
(function (global) {
  "use strict";
  var Z = 1.959963984540054;
  var RIDGE = 1e-9; // relative ridge so GLS stays solvable when reviews share all studies (singular covariance)

  function engine() {
    if (typeof module !== "undefined" && module.exports) return require("./umbrella-overlap-v1.js");
    return global.AlmUmbrellaOverlap;
  }
  function ci(mu, se) { return { mu: mu, se: se, lo: mu - Z * se, hi: mu + Z * se, width: 2 * Z * se }; }

  function ivPool(est, se) {
    var sw = 0, swy = 0;
    for (var i = 0; i < est.length; i++) { var w = 1 / (se[i] * se[i]); sw += w; swy += w * est[i]; }
    return ci(swy / sw, Math.sqrt(1 / sw));
  }

  // Solve A x = b by Gaussian elimination with partial pivoting (A is copied).
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var p = i; for (k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
      var t = M[i]; M[i] = M[p]; M[p] = t;
      if (!(Math.abs(M[i][i]) > 0)) throw new Error("singular covariance");
      for (k = i + 1; k < n; k++) { var f = M[k][i] / M[i][i]; for (j = i; j <= n; j++) M[k][j] -= f * M[i][j]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i][n]; for (j = i + 1; j < n; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; }
    return x;
  }

  // GLS estimate of a common mean: mu = 1'S^-1 y / 1'S^-1 1, var = 1/(1'S^-1 1).
  function gls(est, S) {
    var n = est.length, tr = 0, i;
    for (i = 0; i < n; i++) tr += S[i][i];
    var eps = RIDGE * tr / n, A = S.map(function (r, a) { return r.map(function (v, b) { return a === b ? v + eps : v; }); });
    var x = solve(A, est.map(function () { return 1; })), den = 0, num = 0;
    for (i = 0; i < n; i++) { den += x[i]; num += x[i] * est[i]; }
    var r = ci(num / den, Math.sqrt(1 / den)); r.weights = x.map(function (v) { return v / den; });
    return r;
  }

  function idSet(ids) { var s = Object.create(null); ids.forEach(function (id) { id = String(id).trim(); if (id) s[id] = true; }); return s; }

  function analyse(input) {
    input = input || {};
    var E = engine(), reviews = input.reviews || [], ov = E.overlap(reviews);
    if (!ov.ok) return { ok: false, error: ov.error };
    var c = reviews.length, sets = reviews.map(function (r) { return idSet(r.study_ids); }), i, j, k;
    var n = sets.map(function (s) { return Object.keys(s).length; });
    var effects = input.effects, hasEff = effects && Object.keys(effects).length > 0;
    var out = { ok: true, overlap: ov, labels: ov.labels, mode: hasEff ? "study-level" : "review-level" };

    function shared(a, b) { var m = []; for (var id in sets[a]) if (sets[b][id]) m.push(id); return m; }

    var est, se;
    if (hasEff) {
      var missing = [], all = Object.keys(ov.frequency);
      all.forEach(function (id) {
        var e = effects[id];
        if (!e || !isFinite(e.y) || !(isFinite(e.se) && e.se > 0)) missing.push(id);
      });
      if (missing.length) return { ok: false, error: "study effects (effect, SE > 0) missing or invalid for: " + missing.slice(0, 8).join(", ") + (missing.length > 8 ? " …(+" + (missing.length - 8) + ")" : "") };
      out.reviewEst = sets.map(function (s) {
        var ids = Object.keys(s); return ivPool(ids.map(function (id) { return effects[id].y; }), ids.map(function (id) { return effects[id].se; }));
      });
      est = out.reviewEst.map(function (r) { return r.mu; }); se = out.reviewEst.map(function (r) { return r.se; });
      var W = out.reviewEst.map(function (r) { return 1 / (r.se * r.se); });
      out.cov = [];
      for (i = 0; i < c; i++) { out.cov[i] = []; for (j = 0; j < c; j++) {
        var sw = 0; shared(i, j).forEach(function (id) { sw += 1 / (effects[id].se * effects[id].se); });
        out.cov[i][j] = sw / (W[i] * W[j]);
      } }
      var ids = Object.keys(ov.frequency);
      out.unique = ivPool(ids.map(function (id) { return effects[id].y; }), ids.map(function (id) { return effects[id].se; }));
      out.glsExact = gls(est, out.cov);
    } else {
      var given = input.estimates;
      if (!given || !given.length) return { ok: false, error: "give either primary-study effects or one pooled estimate (effect, SE) per review" };
      if (given.length !== c) return { ok: false, error: "need one estimate per review: got " + given.length + " for " + c + " reviews" };
      for (i = 0; i < c; i++) if (!isFinite(given[i].est) || !(isFinite(given[i].se) && given[i].se > 0)) return { ok: false, error: "review " + (i + 1) + ": estimate must be finite and SE > 0" };
      est = given.map(function (g) { return g.est; }); se = given.map(function (g) { return g.se; });
      out.reviewEst = est.map(function (m, a) { return ci(m, se[a]); });
    }
    // approximate (review-level) covariance from set overlap only
    out.covApprox = [];
    for (i = 0; i < c; i++) { out.covApprox[i] = []; for (j = 0; j < c; j++)
      out.covApprox[i][j] = i === j ? se[i] * se[i] : shared(i, j).length / Math.sqrt(n[i] * n[j]) * se[i] * se[j]; }
    if (!hasEff) out.cov = out.covApprox;
    out.glsApprox = gls(est, out.covApprox);
    out.naive = ivPool(est, se);
    out.fpf = {};
    ["unique", "glsExact", "glsApprox"].forEach(function (k2) { if (out[k2]) out.fpf[k2] = out.naive.width / out[k2].width; });
    return out;
  }

  function splitFields(ln) { return ln.split(/[,;\t]/).map(function (s) { return s.trim(); }); }
  // "studyId, effect, se" per line; # comments skipped. Returns {effects, errors}.
  function parseEffects(text) {
    var effects = Object.create(null), errors = [];
    String(text || "").split(/\r?\n/).forEach(function (ln, ix) {
      ln = ln.trim(); if (!ln || ln[0] === "#") return;
      var f = splitFields(ln), y = Number(f[1]), s = Number(f[2]);
      if (f.length !== 3 || !f[0] || f[1] === "" || f[2] === "" || !isFinite(y) || !(isFinite(s) && s > 0)) { errors.push("line " + (ix + 1) + ": expected study id, effect, SE > 0"); return; }
      effects[f[0]] = { y: y, se: s };
    });
    return { effects: effects, errors: errors };
  }
  // "Review label: estimate, se" per line. Returns array of {label, est, se} (NaN where unparsable).
  function parseEstimates(text) {
    var out = [];
    String(text || "").split(/\r?\n/).forEach(function (ln) {
      ln = ln.trim(); if (!ln || ln[0] === "#") return;
      var idx = ln.indexOf(":"), label = idx >= 0 ? ln.slice(0, idx).trim() : "", f = splitFields(idx >= 0 ? ln.slice(idx + 1) : ln);
      out.push({ label: label, est: f[0] === "" || f[0] == null ? NaN : Number(f[0]), se: f[1] === "" || f[1] == null ? NaN : Number(f[1]) });
    });
    return out;
  }

  var api = { analyse: analyse, ivPool: ivPool, gls: gls, solve: solve, parseEffects: parseEffects, parseEstimates: parseEstimates, Z: Z };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmOverlapPooling = api;
})(typeof window !== "undefined" ? window : globalThis);
