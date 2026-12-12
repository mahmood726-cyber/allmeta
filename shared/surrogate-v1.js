/* shared/surrogate-v1.js — meta-analytic trial-level surrogate validation.
 *
 * Integrated idea from the glp1-obesity-mbnma surrogate arm (extend_surrogate).
 * Is a treatment's effect on a SURROGATE outcome (e.g. weight loss, HbA1c) a
 * valid stand-in for its effect on the FINAL outcome (e.g. MACE / log-HR)?
 * Trial-level surrogacy regresses the final-outcome effects on the surrogate
 * effects across trials and reports R². Crucially it also returns the
 * ESTIMATION-ERROR-ADJUSTED R² (Daniels-Hughes / van Houwelingen: strip the
 * within-trial sampling variance off the noisy final-effect side) and refuses
 * to report it when there is too little between-trial final-effect signal to
 * estimate it stably — the failure mode a naive R² hides. Plus leave-one-out
 * robustness and a surrogate threshold effect.
 *
 * Pure + dual-mode (node-testable). Browser global: window.AlmSurrogate.
 *
 * Input: pairs [{label, s, f, seF}] — s = surrogate effect, f = final-outcome
 *        effect (e.g. log HR), seF = SE of the final effect (the noisy side).
 */
(function (global) {
  "use strict";

  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }
  function varS(a) { var m = mean(a), n = a.length; return a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (n - 1); }
  function cov(a, b) { var ma = mean(a), mb = mean(b), n = a.length, s = 0; for (var i = 0; i < n; i++) s += (a[i] - ma) * (b[i] - mb); return s / (n - 1); }
  // Exact test for a constant vector. Variances, determinants and total sums of squares computed from a constant
  // vector are rounding residue (e.g. 1e-33), not zero, so testing them against 0 does not detect degeneracy.
  function allEqual(a) { for (var i = 1; i < a.length; i++) if (a[i] !== a[0]) return false; return true; }
  function _pearson(s, f) { if (allEqual(s) || allEqual(f)) return null; var vs = varS(s), vf = varS(f); return (vs > 0 && vf > 0) ? cov(s, f) / Math.sqrt(vs * vf) : null; }

  // weighted OLS of f ~ 1 + s  (weights w); returns {a,b,cov,sigma2,wrss}
  function _wls(s, f, w) {
    if (allEqual(s)) return null;   // regression on a constant surrogate is undefined
    var n = s.length, s00 = 0, sbar = 0, fbar = 0, i;
    for (i = 0; i < n; i++) { s00 += w[i]; sbar += w[i] * s[i]; fbar += w[i] * f[i]; }
    sbar /= s00; fbar /= s00;
    var ss = 0, sf = 0;
    for (i = 0; i < n; i++) { var ds = s[i] - sbar; ss += w[i] * ds * ds; sf += w[i] * ds * (f[i] - fbar); }
    if (!(ss > 0)) return null;
    var b = sf / ss, a = fbar - b * sbar;
    var inv = [[1 / s00 + sbar * sbar / ss, -sbar / ss], [-sbar / ss, 1 / ss]];
    var wrss = 0; for (i = 0; i < n; i++) { var e = (f[i] - fbar) - b * (s[i] - sbar); wrss += w[i] * e * e; }
    var sigma2 = n > 2 ? wrss / (n - 2) : 0;
    return { a: a, b: b, cov: inv, sigma2: sigma2, wrss: wrss };
  }

  function _naiveR2(s, f, w) {
    var fit = _wls(s, f, w); if (!fit) return { r2: null, fit: null };
    var sw = w.reduce(function (x, y) { return x + y; }, 0), fbar = 0, i;
    for (i = 0; i < f.length; i++) fbar += w[i] * f[i]; fbar /= sw;
    var tot = 0; for (i = 0; i < f.length; i++) tot += w[i] * (f[i] - fbar) * (f[i] - fbar);
    return { r2: (tot > 0 && !allEqual(f)) ? 1 - fit.wrss / tot : null, fit: fit, fbar: fbar };
  }

  function analyze(input) {
    input = input || {};
    var pairs = input.pairs || [];
    if (!Array.isArray(pairs)) return { ok: false, error: "pairs must be an array" };
    for (var row = 0; row < pairs.length; row++) {
      var p = pairs[row], invalid = ["s", "f", "seF"].filter(function (key) {
        return !p || typeof p[key] !== "number" || !Number.isFinite(p[key]) || (key === "seF" && p[key] <= 0);
      });
      if (invalid.length) return { ok: false, error: "Invalid row " + (row + 1) + " (" + (p && p.label || "unlabelled") + "): " + invalid.join(", ") + " must be finite numbers; seF must be positive. No rows analysed." };
    }
    var k = pairs.length;
    if (k < 3) return { ok: false, error: "trial-level surrogacy needs ≥3 trials with (surrogate, final, SE)" };
    var s = pairs.map(function (p) { return p.s; });
    var f = pairs.map(function (p) { return p.f; });
    var seF = pairs.map(function (p) { return p.seF; });
    var w = seF.map(function (e) { return 1 / (e * e); });

    var nv = _naiveR2(s, f, w);
    var pearson = _pearson(s, f);

    // heterogeneity of the FINAL effects (is there between-trial signal at all?)
    var sw = w.reduce(function (a, b) { return a + b; }, 0), fbarW = 0, i;
    for (i = 0; i < k; i++) fbarW += w[i] * f[i]; fbarW /= sw;
    var Q = 0; for (i = 0; i < k; i++) Q += w[i] * (f[i] - fbarW) * (f[i] - fbarW);
    var dfQ = k - 1, i2 = Q > 0 ? Math.max(0, (Q - dfQ) / Q) : 0;

    // estimation-error-adjusted trial-level R² (strip within-trial variance)
    var varFobs = varS(f), withinF = mean(seF.map(function (e) { return e * e; }));
    var varFadj = varFobs - withinF;
    var degenerate = (Q <= dfQ) || (varFadj <= 0.25 * varFobs) || allEqual(s) || (varS(s) <= 0);
    var r2adj = null, adjReason = null;
    if (degenerate) {
      var reasons = [];
      if (Q <= dfQ) reasons.push("Q does not exceed its degrees of freedom");
      if (varFadj <= 0.25 * varFobs) reasons.push("adjusted final variance is no more than a quarter of observed variance");
      if (allEqual(s) || varS(s) <= 0) reasons.push("surrogate effects are constant or have no positive variance");
      adjReason = "Moment-corrected R² withheld: " + reasons.join("; ") + ". These are estimation guards, not proof that true final-effect variance is zero.";
    } else {
      var covSF = cov(s, f);
      r2adj = Math.min(covSF * covSF / (varS(s) * varFadj), 1.0);
    }

    // surrogate threshold effect: surrogate value predicting a null final effect (point)
    var ste = (nv.fit && Math.abs(nv.fit.b) > 1e-12) ? -nv.fit.a / nv.fit.b : null;

    // leave-one-out naive R²
    var loo = pairs.map(function (_, drop) {
      var ss = [], ff = [], ww = [];
      for (var j = 0; j < k; j++) if (j !== drop) { ss.push(s[j]); ff.push(f[j]); ww.push(w[j]); }
      return { left_out: pairs[drop].label || ("trial " + (drop + 1)), r2: _naiveR2(ss, ff, ww).r2 };
    });
    var looVals = loo.map(function (l) { return l.r2; }).filter(function (x) { return x != null && isFinite(x); });
    var looMin = looVals.length ? Math.min.apply(null, looVals) : null;
    var looMax = looVals.length ? Math.max.apply(null, looVals) : null;

    var verdict;
    if (degenerate) verdict = "Surrogacy is UNDETERMINED — the moment-corrected R² is withheld by its estimation guard (I² " + (i2 * 100).toFixed(0) + "%). Naive R² = " + (nv.r2 != null ? nv.r2.toFixed(2) : "—") + "; association alone does not validate a surrogate.";
    else verdict = "Adjusted trial-level R² = " + r2adj.toFixed(2) + " — descriptive association, not a clinical validation rule.";
    verdict += " Signed association: signed slope = " + (nv.fit ? nv.fit.b.toFixed(3) : "undefined") + "; Pearson r = " + (pearson != null ? pearson.toFixed(2) : "undefined") + ". Squaring covariance hides direction; leave-one-out R² does not test slope stability.";

    return {
      ok: true, k: k,
      slope: nv.fit ? nv.fit.b : null, intercept: nv.fit ? nv.fit.a : null,
      r2_naive: nv.r2, pearson: pearson,
      Q: Q, df: dfQ, i2: i2,
      r2_adj: r2adj, adj_degenerate: degenerate, adj_reason: adjReason,
      ste: ste, loo: loo, loo_min: looMin, loo_max: looMax,
      verdict: verdict
    };
  }

  var api = { analyze: analyze, _wls: _wls };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSurrogate = api;
})(typeof window !== "undefined" ? window : globalThis);
