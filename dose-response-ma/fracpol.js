/* Fractional polynomial dose-response meta-analysis (Royston and Altman 1994; dosresmeta::fracpol, fpgrid).
 *
 * AlmFracPol.grid(powers, degree)      power sets: degree 1 (one power), 2 (pairs p1 <= p2) or "both"
 * AlmFracPol.search(studies, opts)     fits every power set by the one-stage approach and ranks them (quick fits;
 *                                        opts.polish = "multistart" polishes every one)
 * AlmFracPol.fit(studies, powers, opts) one fit, carried to a maximum of the log-likelihood. Default: the quick fit
 *                                        (six starts; the maximum it reports can be a local one). opts.polish =
 *                                        "multistart": many more starts, several times slower (the polished fit).
 * AlmFracPol.checkFit(studies, quick, opts) the polished fit of one quick fit and the log-likelihood gap between them
 * AlmFracPol.rCode(...), AlmFracPol.csv(...)
 *
 * The estimation is shared/dose-response.js (fitDR with model "fp"): dose terms are
 * ((dose + shift) / scale)^p (log for p = 0; a repeated power gives x^p and x^p log x), measured from
 * each study's reference dose. Left blank, shift and scale are derived as dosresmeta::fracpol derives them.
 *
 * Ranking uses the one-stage likelihood of the reported log relative risks (maximum likelihood or
 * fixed effect): only that likelihood is on the same scale for every power set. The restricted
 * likelihood and the two-stage likelihood change with the scale of the dose terms and cannot rank powers.
 */
(function (global) {
  "use strict";
  var DR = global.AlmDoseResponse || (typeof require === "function" ? require("../shared/dose-response.js") : null);
  var POWERS = [-2, -1, -0.5, 0, 0.5, 1, 2, 3];

  function pchisqUpper(x, df) { return DR._internal.pchisqUpper(x, df); }

  function cleanPowers(powers) {
    var p = (powers && powers.length ? powers : POWERS).map(Number);
    if (!p.every(Number.isFinite)) throw new Error("Powers: every power must be a number.");
    p = p.filter(function (v, i) { return p.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    if (p.length > 12) throw new Error("Powers: at most 12 different powers.");
    return p;
  }
  // fpgrid order: first power ascending, then second power ascending.
  function grid(powers, degree) {
    var p = cleanPowers(powers), g = [];
    if (degree === 1 || degree === "1" || degree === "both") p.forEach(function (a) { g.push([a]); });
    if (degree === 2 || degree === "2" || degree === "both" || degree == null) p.forEach(function (a) { p.forEach(function (b) { if (a <= b) g.push([a, b]); }); });
    return g;
  }
  function label(pw) { return pw.length === 1 ? "FP1(" + pw[0] + ")" : "FP2(" + pw[0] + ", " + pw[1] + ")"; }

  function fit(studies, powers, opts) {
    opts = opts || {};
    return DR.fitDR(studies, { model: "fp", powers: powers, shift: opts.shift, scale: opts.scale, covariance: opts.covariance || "gl",
      proc: opts.proc || "1stage", method: opts.method || "reml", polish: opts.polish === "multistart" || opts.polish === "check" ? opts.polish : opts.polish !== false });
  }

  // A higher maximum counts as found when the polished log-likelihood exceeds the quick one by more than this.
  var GAP_TOL = 1e-4;
  // The cheap check of the panel, for ONE quick fit (the reported curve): the same fit from eleven starts
  // (polish: "check", about the cost of three quick fits). Returns {ok, fit, gap (check minus quick log-likelihood),
  // higher (gap > GAP_TOL)}. Nothing is replaced here; "no higher maximum found" is not a proof that there is none.
  function checkFit(studies, quick, opts) {
    opts = opts || {};
    if (!quick || !quick.ok || !quick.Psi) return { ok: false, reason: "no random-effects fit to check" };
    var p = fit(studies, quick.powers, { shift: opts.shift, scale: opts.scale, covariance: opts.covariance, proc: opts.proc || "1stage", method: opts.method || "reml", polish: "check" });
    if (!p.ok) return { ok: false, reason: p.error };
    var gap = p.logLik - quick.logLik;
    return { ok: true, fit: p, gap: gap, higher: gap > GAP_TOL, tol: GAP_TOL };
  }
  function fitLabel(f) { return !f || !f.Psi ? "" : f.polish === "multistart" ? "polished fit (multistart, " + f.polishStarts + " starts)" : f.polish === "check" ? "fit from " + f.polishStarts + " starts (the check for a higher maximum)" : "quick fit (six starts, can be a local maximum)"; }

  // opts: {powers, degree ("1" | "2" | "both"), rank ("ml" | "fixed"), covariance, shift, scale, polish ("multistart" | omitted)}
  function search(studies, opts) {
    opts = opts || {};
    var rank = opts.rank || "ml", degree = opts.degree || "both";
    if (rank !== "ml" && rank !== "fixed") throw new Error("Ranking: use maximum likelihood or fixed effect.");
    var sets = grid(opts.powers, degree), models = [], shift = null, scale = null, firstError = null, excluded = [];
    sets.forEach(function (pw) {
      var r = fit(studies, pw, { shift: opts.shift, scale: opts.scale, covariance: opts.covariance, proc: "1stage", method: rank, polish: opts.polish === "multistart" ? "multistart" : undefined });
      if (!r.ok) { if (!firstError) firstError = r.error; models.push({ powers: pw, label: label(pw), ok: false, error: r.error }); return; }
      shift = r.shift; scale = r.scale; excluded = r.excluded;
      var npar = pw.length + (rank === "ml" ? pw.length * (pw.length + 1) / 2 : 0);
      models.push({ powers: pw, label: label(pw), ok: true, degree: pw.length, logLik: r.logLik, deviance: -2 * r.logLik, npar: npar, aic: -2 * r.logLik + 2 * npar,
        coef: r.coef, se: r.coef.map(function (_, i) { return Math.sqrt(r.vcov[i][i]); }), Psi: r.Psi, grad: r.grad, unstable: typeof r.grad === "number" && r.grad > 1e-6, k: r.k, nobs: r.nobs });
    });
    var okm = models.filter(function (m) { return m.ok; });
    if (!okm.length) return { ok: false, error: firstError || "no fractional polynomial could be fitted", models: models };
    var by = function (key) { return function (a, b) { return a[key] - b[key]; }; };
    var best1 = okm.filter(function (m) { return m.degree === 1; }).sort(by("deviance"))[0] || null;
    var best2 = okm.filter(function (m) { return m.degree === 2; }).sort(by("deviance"))[0] || null;
    var linear = okm.filter(function (m) { return m.degree === 1 && m.powers[0] === 1; })[0] || null;
    var ranked = okm.slice().sort(function (a, b) { return (a.aic - b.aic) || (a.deviance - b.deviance); });
    var best = ranked[0];
    ranked.forEach(function (m, i) { m.rank = i + 1; m.dAic = m.aic - best.aic; });
    // Deviance differences of the closed test of Royston and Altman; p-values only for the fixed-effect
    // likelihood, where the reference distributions (chi-squared with 3, 2 and 1 df) are the usual ones.
    var tests = [];
    function addTest(name, small, big, df) {
      if (!small || !big) return;
      var d = small.deviance - big.deviance;
      tests.push({ name: name, chi2: d, df: df, p: rank === "fixed" ? pchisqUpper(Math.max(d, 0), df) : null });
    }
    addTest("Best FP2 against a straight line", linear, best2, 3);
    addTest("Best FP2 against the best FP1", best1, best2, 2);
    addTest("Best FP1 against a straight line", linear, best1, 1);
    return { ok: true, rank: rank, degree: degree, polish: rank === "fixed" ? null : (opts.polish === "multistart" ? "multistart" : "quick"), covariance: opts.covariance || "gl", shift: shift, scale: scale, models: models, ranked: ranked,
      best: best, bestFP1: best1, bestFP2: best2, linear: linear, tests: tests, excluded: excluded, failed: models.filter(function (m) { return !m.ok; }) };
  }

  function rNum(x) { return String(+x); }
  function rCode(studies, s, chosen, method, doses, xref) {
    var L = [], rows = [];
    studies.forEach(function (st) { st.rows.forEach(function (r) { rows.push([JSON.stringify(String(st.id)), JSON.stringify(r.type), rNum(r.dose), rNum(r.cases), rNum(r.n), rNum(r.logrr || 0), (r.se == null || !(r.se > 0)) ? "NA" : rNum(r.se)]); }); });
    var col = function (j) { return rows.map(function (r) { return r[j]; }).join(", "); };
    L.push("# Fractional polynomial dose-response meta-analysis, as fitted on the Ahmadmeta dose-response-ma page");
    L.push("library(dosresmeta)");
    L.push("d <- data.frame(id = c(" + col(0) + "),\n  type = c(" + col(1) + "),\n  dose = c(" + col(2) + "),\n  cases = c(" + col(3) + "),\n  n = c(" + col(4) + "),\n  logrr = c(" + col(5) + "),\n  se = c(" + col(6) + "), stringsAsFactors = FALSE)");
    L.push("d$id <- factor(d$id, levels = unique(d$id))");
    L.push("shift <- " + rNum(s.shift) + "; scale <- " + rNum(s.scale) + "   # always pass both: predict() recomputes the defaults from newdata");
    L.push("fp1 <- function(x, p) { z <- (x + shift) / scale; if (p == 0) log(z) else z^p }");
    L.push("fitfp <- function(p, method) {");
    L.push("  f <- if (length(p) == 1) logrr ~ fp1(dose, p) else logrr ~ fracpol(dose, p = p, shift = shift, scale = scale)");
    L.push("  environment(f) <- environment()");
    L.push("  dosresmeta(f, id = id, type = type, se = se, cases = cases, n = n, data = d, covariance = \"" + s.covariance + "\", proc = \"1stage\", method = method)");
    L.push("}");
    L.push("pw <- c(" + s.models.map(function (m) { return m.powers; }).reduce(function (a, p) { p.forEach(function (v) { if (a.indexOf(v) < 0) a.push(v); }); return a; }, []).sort(function (a, b) { return a - b; }).join(", ") + ")");
    L.push("sets <- c(" + (s.degree !== "2" ? "as.list(pw)" : "list()") + ", " + (s.degree !== "1" ? "split(as.matrix(fpgrid(pw)), seq(nrow(fpgrid(pw))))" : "list()") + ")");
    L.push("# rank by the one-stage " + (s.rank === "ml" ? "maximum likelihood" : "fixed-effect") + " deviance (not REML: restricted likelihoods of different dose terms are not comparable)");
    L.push("fits <- lapply(sets, fitfp, method = \"" + s.rank + "\")");
    L.push("tab <- data.frame(powers = sapply(sets, paste, collapse = \", \"), deviance = -2 * sapply(fits, function(f) as.numeric(logLik(f))), AIC = sapply(fits, AIC))");
    L.push("tab[order(tab$AIC), ]   # dosresmeta stops its one-stage search after 100 evaluations, often before the maximum (e.g. milk_mort powers -0.5, 3, ML: logLik -27.01 against 21.85 at the maximum; its log-likelihood is lower by 48.863560 and its deviance is higher by 97.727120); the page continues to a maximum (its quick fit from six starts can end at a local one; its multistart polish searches further), so the deviances and the AIC ranking can differ from this table, and the page value is the better one");
    L.push("best <- fitfp(c(" + chosen.join(", ") + "), \"" + method + "\")");
    L.push("summary(best)");
    var dd = [xref].concat(doses.filter(function (v) { return v !== xref; }));
    L.push("predict(best, data.frame(dose = c(" + dd.map(rNum).join(", ") + ")), xref_pos = 1, expo = TRUE)   # first dose is the reference");
    return L.join("\n") + "\n";
  }

  function csvCell(v) { if (v == null || (typeof v === "number" && !isFinite(v))) return ""; var t = String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }
  function csv(s, final, preds) {
    var out = [["section", "rank", "model", "power1", "power2", "deviance", "AIC", "AIC_minus_best", "coef1", "se1", "coef2", "se2"].join(",")];
    s.ranked.forEach(function (m) { out.push(["ranking (" + (s.rank === "ml" ? "one-stage ML" : "one-stage fixed effect") + ")", m.rank, m.label, m.powers[0], m.powers.length > 1 ? m.powers[1] : "", m.deviance, m.aic, m.dAic, m.coef[0], m.se[0], m.coef.length > 1 ? m.coef[1] : "", m.se.length > 1 ? m.se[1] : ""].map(csvCell).join(",")); });
    s.failed.forEach(function (m) { out.push(["not fitted", "", m.label, m.powers[0], m.powers.length > 1 ? m.powers[1] : "", m.error].map(csvCell).join(",")); });
    out.push(""); out.push(["setting", "value"].join(","));
    out.push("shift," + csvCell(s.shift)); out.push("scale," + csvCell(s.scale)); out.push("covariance," + csvCell(s.covariance));
    if (final && final.ok) {
      out.push("selected model," + csvCell(label(final.powers))); out.push("estimation," + csvCell("one-stage " + final.method));
      if (fitLabel(final)) out.push("fit," + csvCell(fitLabel(final)));
      if (s.polish) out.push("fits used for ranking," + csvCell(s.polish === "multistart" ? "polished (multistart)" : "quick (six starts each, can be local maxima)"));
      out.push(""); out.push("term,estimate,se");
      final.coef.forEach(function (b, i) { out.push([final.names[i], b, Math.sqrt(final.vcov[i][i])].map(csvCell).join(",")); });
    }
    if (preds && preds.length) { out.push(""); out.push("dose,RR,RR_lower,RR_upper,logRR,se"); preds.forEach(function (p) { out.push([p.dose, p.rr, p.rrLo, p.rrHi, p.logRR, p.se].map(csvCell).join(",")); }); }
    return out.join("\n") + "\n";
  }

  var api = { POWERS: POWERS, GAP_TOL: GAP_TOL, grid: grid, label: label, fit: fit, checkFit: checkFit, fitLabel: fitLabel, search: search, rCode: rCode, csv: csv };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmFracPol = api;
})(typeof window !== "undefined" ? window : globalThis);
