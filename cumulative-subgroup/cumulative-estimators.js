/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: meta 8.3-0 (GPL (>= 2)); metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* cumulative-subgroup/cumulative-estimators.js: cumulative meta-analysis under any tau^2 estimator.
 *
 * Ports, step by step (studies 1..i in the chosen order, each step a full refit), of
 *   meta 8.3     metacum(metagen(TE, seTE, method.tau = m, method.random.ci = "classic" | "HK",
 *                                prediction = TRUE, common = FALSE), sortvar = year)
 *   metafor 4.8  cumul(rma(yi, vi, method = m, test = "z" | "knha"), order = year)
 * The page's own cumulative view (Paule-Mandel, Wald z, t(k-1) prediction interval) is not changed;
 * it equals this module with method "PM", ci "classic" (except tau^2 at k = 1, shown there as 0).
 *
 * Edge rules, read from the R sources:
 *  - k = 1: meta metagen switches HK to "classic" and returns tau^2, I^2 and the prediction interval as NA;
 *    metafor rma.uni sets test = "z" ("since k=1") and returns tau^2 = 0, I^2 = 0, Q = 0, Qp = 1.
 *    Here: z interval, tau^2 / I^2 / PI not available (meta), Q = 0 on 0 df.
 *  - HK at k >= 2: se = sqrt(q / sum w), q = sum w (y - mu)^2 / (k - 1), t(k - 1); no ad hoc floor
 *    (meta adhoc.hakn.ci = "" and metafor test = "knha" defaults).
 *  - Prediction interval: meta 8.3 default method.predict = "V": TE.random -/+ t(k - 1) * sqrt(seTE.classic^2 + tau^2),
 *    for k >= 2 (the classic SE even under HK). metafor predict() differs (z, or the knha SE) and is not shown.
 *  - I^2: meta reports the Q-based (Q - df) / Q; metafor reports tau^2 / (tau^2 + s^2) (s^2 the typical
 *    within-study variance). Both are given; they coincide for DL.
 *  - EE (tau^2 = 0): meta metagen(common = TRUE, random = FALSE) + metacum(pooled = "common"); metafor method = "EE".
 *    Wald only (meta offers no Hartung-Knapp common-effect interval); no prediction interval.
 * Browser: window.AlmCumulativeEstimators. Node: module.exports (needs globalThis.AlmMaCore).
 */
(function (global) {
  "use strict";
  var METHODS = ["REML", "DL", "PM", "ML", "HE", "SJ", "HS", "EB", "EE"];
  var Z975 = 1.959963984540054;
  var finite = function (x) { return typeof x === "number" && isFinite(x); };

  // ---- special functions ----
  var LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1; var a = LANCZOS[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularized upper incomplete gamma Q(a, x).
  function gammaQ(a, x) {
    if (!(x > 0)) return 1;
    var lead = -x + a * Math.log(x) - lgamma(a), i;
    if (x < a + 1) {
      var sum = 1 / a, term = sum, n = a;
      for (i = 0; i < 100000; i++) { n += 1; term *= x / n; sum += term; if (Math.abs(term) < Math.abs(sum) * 1e-17) break; }
      return 1 - sum * Math.exp(lead);
    }
    var tiny = 1e-300, b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
    for (i = 1; i < 100000; i++) {
      var an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
      c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return Math.exp(lead) * h;
  }
  function chi2Upper(q, df) { return gammaQ(df / 2, q / 2); }
  // Two-sided normal p-value, 2 * pnorm(-|z|) = Q(1/2, z^2/2), accurate in the far tail.
  function pNorm2(z) { return gammaQ(0.5, z * z / 2); }
  function betacf(a, b, x) {
    var tiny = 1e-300, c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; var h = d;
    for (var m = 1; m < 100000; m++) {
      var m2 = 2 * m, an = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      an = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + an * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
      var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  // I_x(a, b), with y = 1 - x supplied separately (no cancellation).
  function ibeta(a, b, x, y) {
    if (x <= 0) return 0; if (y <= 0) return 1;
    var lf = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(y);
    if (x < (a + 1) / (a + b + 2)) return Math.exp(lf) * betacf(a, b, x) / a;
    return 1 - Math.exp(lf) * betacf(b, a, y) / b;
  }
  // Two-sided t p-value, P(|T| > t).
  function pT2(t, df) { if (t !== t) return NaN; if (!isFinite(t)) return 0; var den = df + t * t; return ibeta(df / 2, 0.5, df / den, t * t / den); }
  // Upper 2.5% quantile of t(df), by bisection to the last bit.
  function qt975(df) {
    var lo = 0, hi = 1;
    while (pT2(hi, df) > 0.05) { hi *= 2; if (hi > 1e300) return NaN; }
    for (var i = 0; i < 2000; i++) { var m = (lo + hi) / 2; if (m <= lo || m >= hi) break; if (pT2(m, df) > 0.05) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  function core() {
    var C = global.AlmMaCore;
    if (!C) throw new Error("shared/ma-core.js (AlmMaCore) is not loaded.");
    return C;
  }
  // tau^2 of one cumulative step, by the audited intercept-only estimators of shared/ma-core.js
  // (EB is the Paule-Mandel root there, as in metafor; EE is 0).
  function tau2Of(y, v, method) {
    if (method === "EE" || y.length < 2) return 0;
    var C = core(), f = method === "EB" ? C.tau2PM : C["tau2" + method];
    if (typeof f !== "function") throw new RangeError("Unknown tau squared estimator " + method + ".");
    var t = f(y, v);
    if (!(finite(t) && t >= 0)) throw new RangeError(method + " tau squared could not be estimated.");
    return t;
  }

  // ML and REML: the local maxima of the (restricted) profile log-likelihood over tau^2 >= 0, for the note below.
  // shared/ma-core.js returns the highest one. R's Fisher scoring (rma.uni; meta calls it) climbs from its default
  // start to the nearest, which can be the lower one: for the first six dat.bcg trials by year, ML has maxima at
  // tau^2 = 0 (logLik -3.554, R's answer from its default start) and 0.0596 (logLik -3.369, the panel's; R gives it
  // with control = list(tau2.init = 0.0596)). Such a step is flagged (lik_maxima > 1) and rCode() restarts R there.
  // Score sign: sum w^2 r^2 - sum w (ML) or - (sum w - sum w^2 / sum w) (REML); a maximum is a + to - change, or the
  // boundary 0 when the score is nonpositive there and negative to its right beyond roundoff.
  // Log grid of 400 points from 1e-14 to 1 times the upper bound.
  function likelihoodMaxima(y, v, restricted) {
    var k = y.length, i;
    if (k < 2) return [];
    // The profile is translation invariant. Center before averaging to avoid cancellation
    // in y - mu when effects share a large offset relative to their differences.
    var centered = y.map(function (x) { return x - y[0]; });
    var score = function (t) {
      var sw = 0, swy = 0, sw2 = 0, a = 0, w;
      for (i = 0; i < k; i++) { w = 1 / (v[i] + t); sw += w; swy += w * centered[i]; sw2 += w * w; }
      var mu = swy / sw;
      for (i = 0; i < k; i++) { w = 1 / (v[i] + t); a += w * w * (centered[i] - mu) * (centered[i] - mu); }
      var penalty = restricted ? sw - sw2 / sw : sw;
      var value = a - penalty;
      // Do not classify cancellation noise as a sign change. Scale with the terms
      // being subtracted (and summation length), not with the units of tau^2.
      return Math.abs(value) <= 16 * Number.EPSILON * k * (a + sw) ? 0 : value;
    };
    var ymin = Math.min.apply(null, y), ymax = Math.max.apply(null, y), vmax = Math.max.apply(null, v);
    var hi = 10 * ((ymax - ymin) * (ymax - ymin) + vmax), out = [], prev = 0, sPrev = score(0), n = 400;
    if (!(finite(hi) && finite(sPrev))) return [];
    // Resolve a stationary boundary using the first nonzero score beyond roundoff.
    // Ignore zero-score grid points instead of treating them as extra maxima.
    var boundaryChecked = false;
    for (var j = 0; j <= n; j++) {
      var t = hi * Math.pow(10, -14 * (1 - j / n)), sc = score(t);
      if (!finite(sc) || sc === 0) continue;
      if (!boundaryChecked) { if (sPrev <= 0 && sc < 0) out.push(0); boundaryChecked = true; }
      if (sPrev > 0 && sc < 0) {
        var lo = prev, up = t;
        for (var b = 0; b < 200; b++) { var m = (lo + up) / 2; if (m <= lo || m >= up) break; if (score(m) > 0) lo = m; else up = m; }
        out.push((lo + up) / 2);
      }
      prev = t; sPrev = sc;
    }
    return out;
  }

  // One step: the pooled estimate of studies y, v (k = y.length >= 1).
  function step(y, v, method, ci) {
    var k = y.length, df = k - 1, re = method !== "EE", i;
    var t2 = tau2Of(y, v, method);
    var sw = 0, swy = 0, sw0 = 0, sw0y = 0, sw0sq = 0;
    for (i = 0; i < k; i++) {
      var w = 1 / (v[i] + t2), w0 = 1 / v[i];
      sw += w; swy += w * y[i]; sw0 += w0; sw0y += w0 * y[i]; sw0sq += w0 * w0;
    }
    if (!(finite(sw0 * sw0) && finite(sw0sq))) throw new RangeError("Inverse-variance weights exceed the supported numerical range.");
    var mu = swy / sw, mu0 = sw0y / sw0, seClassic = Math.sqrt(1 / sw), Q = 0, Qg = 0;
    for (i = 0; i < k; i++) { Q += (y[i] - mu0) * (y[i] - mu0) / v[i]; Qg += (y[i] - mu) * (y[i] - mu) / (v[i] + t2); }
    if (k === 1) Q = Qg = 0; // exactly, as R (no rounding residue from y - mu)
    var hk = ci === "HK" && re && k >= 2;
    var se = hk ? Math.sqrt(Qg / df / sw) : seClassic;
    var crit = hk ? qt975(df) : Z975, stat = mu / se;
    var out = {
      k: k, est: mu, se: se, ci_lo: mu - crit * se, ci_hi: mu + crit * se,
      stat: stat, dist: hk ? "t" : "z", df: hk ? df : null, p: hk ? pT2(Math.abs(stat), df) : pNorm2(stat),
      tau2: re ? (k >= 2 ? t2 : null) : 0,
      I2: k >= 2 ? (Q > df ? 100 * (Q - df) / Q : 0) : null,
      I2_tau2: null,
      Q: Q, Q_df: df, Q_p: k >= 2 ? chi2Upper(Q, df) : null,
      pi_lo: null, pi_hi: null, pi_df: null,
      lik_maxima: method === "ML" || method === "REML" ? (k >= 2 ? Math.max(1, likelihoodMaxima(y, v, method === "REML").length) : null) : null
    };
    if (re && k >= 2) {
      // sw0^2 - sum w0^2 = sum_i w0_i * (sum of the other weights), built from prefix and suffix sums so it does
      // not cancel when one weight dominates (Codex #879: SE 1e-9 next to SE 1 gave s2 = Inf and I^2 0, not 75).
      var cross = 0, pre = 0, suf = [], acc = 0, j;
      for (j = k - 1; j >= 0; j--) { suf[j] = acc; acc += 1 / v[j]; }
      for (j = 0; j < k; j++) { var wj = 1 / v[j]; cross += wj * (pre + suf[j]); pre += wj; }
      var s2 = df * sw0 / cross;
      out.I2_tau2 = 100 * t2 / (t2 + s2);
      var tq = qt975(df), sp = Math.sqrt(seClassic * seClassic + t2);
      out.pi_lo = mu - tq * sp; out.pi_hi = mu + tq * sp; out.pi_df = df;
    } else if (!re && k >= 2) {
      out.I2_tau2 = out.I2; // metafor's EE fit reports the Q-based I^2
    }
    return out;
  }

  // The order of entry: "row" (as entered) or "year" (ascending; ties keep row order, as R's order()).
  function ordering(studies, order) {
    var idx = studies.map(function (_, i) { return i; });
    if (order === "row") return idx;
    if (order !== "year") throw new RangeError("Unknown order " + order + ".");
    var bad = studies.findIndex(function (s) { return !finite(s.year); });
    if (bad >= 0) throw new RangeError("Ordering by year needs a year on every row (row " + (bad + 1) + " has none).");
    return idx.sort(function (a, b) { return studies[a].year - studies[b].year || a - b; });
  }

  function analyze(studies, opts) {
    opts = opts || {};
    var method = opts.method || "REML", ci = opts.ci || "classic", order = opts.order || "row";
    if (METHODS.indexOf(method) < 0) throw new RangeError("Unknown tau squared estimator " + method + ".");
    if (ci !== "classic" && ci !== "HK") throw new RangeError("Unknown interval method " + ci + ".");
    if (method === "EE" && ci === "HK") throw new RangeError("Hartung-Knapp needs a random-effects model; choose Wald (z) with EE.");
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError("A cumulative meta-analysis needs at least 2 studies.");
    studies.forEach(function (s, i) {
      if (!finite(s.yi) || !finite(s.vi) || !(s.vi > 0)) throw new RangeError("Row " + (i + 1) + ": the estimate and a positive variance are required.");
    });
    var ix = ordering(studies, order), y = [], v = [], steps = [];
    ix.forEach(function (j, n) {
      y.push(studies[j].yi); v.push(studies[j].vi);
      var s = step(y, v, method, ci);
      steps.push(Object.assign({ step: n + 1, row: j + 1, label: studies[j].label == null ? "" : String(studies[j].label),
        year: finite(studies[j].year) ? studies[j].year : null }, s));
    });
    return { method: method, ci: ci, order: order, k: studies.length, steps: steps };
  }

  function rCode(studies, opts) {
    var method = opts.method || "REML", hk = opts.ci === "HK", byYear = opts.order === "year";
    var f = function (x) { return String(Number(x)); };
    var str = function (x) { return '"' + String(x == null ? "" : x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'; };
    var L = ["library(meta); library(metafor)",
      "yi    <- c(" + studies.map(function (s) { return f(s.yi); }).join(", ") + ")",
      "sei   <- sqrt(c(" + studies.map(function (s) { return f(s.vi); }).join(", ") + "))",
      "study <- c(" + studies.map(function (s, i) { return str(s.label || "Study " + (i + 1)); }).join(", ") + ")"];
    if (byYear) L.push("year  <- c(" + studies.map(function (s) { return f(s.year); }).join(", ") + ")");
    var sort = byYear ? ", sortvar = year" : "", ord = byYear ? ", order = year" : "";
    if (method === "EE") {
      L.push("# meta: common effect model",
        "m <- metagen(yi, sei, studlab = study, common = TRUE, random = FALSE)",
        "metacum(m, pooled = \"common\"" + sort + ")",
        "# metafor",
        "res <- rma(yi, sei = sei, slab = study, method = \"EE\")",
        "cumul(res" + ord + ")");
    } else {
      L.push("# meta (prediction interval: default method.predict = \"V\", t(k-1))",
        "m <- metagen(yi, sei, studlab = study, method.tau = \"" + method + "\", method.random.ci = \"" + (hk ? "HK" : "classic") +
          "\", common = FALSE, prediction = TRUE)",
        "metacum(m" + sort + ")",
        "# metafor" + (method === "EB" ? " (EB: empirical Bayes, the Paule-Mandel root)" : ""),
        "res <- rma(yi, sei = sei, slab = study, method = \"" + method + "\", test = \"" + (hk ? "knha" : "z") + "\")",
        "cumul(res" + ord + ")");
      // Multiple detected maxima: restart R at the panel's tau^2.
      var multi = [], maximaLabel = "two";
      if (method === "ML" || method === "REML") {
        try { analyze(studies, opts).steps.forEach(function (s) { if (s.lik_maxima > 1) { multi.push("c(" + s.step + ", " + f(s.tau2) + ")"); if (s.lik_maxima !== 2) maximaLabel = "multiple"; } }); } catch (e) { multi = []; }
      }
      if (multi.length) L.push(
        "# The " + method + " likelihood has " + maximaLabel + " maxima at the step(s) below. The panel reports the highest one; R's default start",
        "# can stop at a lower one (compare logLik). Refit those steps started at the panel's tau^2 (step, tau^2):",
        "o <- " + (byYear ? "order(year)" : "seq_along(yi)"),
        "for (s in list(" + multi.join(", ") + ")) { j <- o[seq_len(s[1])]",
        "  f <- rma(yi[j], sei = sei[j], method = \"" + method + "\", test = \"" + (hk ? "knha" : "z") + "\", control = list(tau2.init = s[2]))",
        "  cat(\"step\", s[1], \"tau2\", f$tau2, \"estimate\", coef(f), \"ci\", f$ci.lb, f$ci.ub, \"logLik\", logLik(f), \"\\n\") }");
    }
    return L.join("\n") + "\n";
  }

  var COLS = ["step", "row", "label", "year", "k", "est", "se", "ci_lo", "ci_hi", "stat", "dist", "df", "p",
    "tau2", "I2", "I2_tau2", "Q", "Q_df", "Q_p", "pi_lo", "pi_hi", "pi_df"];
  function csv(res) {
    var cell = function (x) { var t = x == null ? "" : String(x); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === "-" && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var rows = [COLS.concat(["method", "ci", "order", "lik_maxima"])];
    res.steps.forEach(function (s) { rows.push(COLS.map(function (c) { return s[c]; }).concat([res.method, res.ci, res.order, s.lik_maxima])); });
    return rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  }

  var api = { METHODS: METHODS, analyze: analyze, rCode: rCode, csv: csv, ordering: ordering, likelihoodMaxima: likelihoodMaxima,
    _pNorm2: pNorm2, _pT2: pT2, _qt975: qt975, _chi2Upper: chi2Upper };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmCumulativeEstimators = api;
})(typeof window !== "undefined" ? window : globalThis);
