/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: meta 8.3-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* forest-plot/pooling-options.js: the forest plot's pooled rows under any tau^2 estimator, interval and prediction interval.
 *
 * A port of the summary rows of meta 8.3
 *   print(metagen(TE, seTE, method.tau = m, method.tau.ci = "QP", method.random.ci = ..., adhoc.hakn.ci = ...,
 *                 prediction = TRUE, method.predict = ..., adhoc.hakn.pi = ...))
 * (and of forest() of the same object): common effect model, random effects model, prediction interval,
 * tau^2 / tau with Q-profile CI, I^2 / H with CI, the Q test and the study weights.
 * The page's own pooled row (Paule-Mandel, modified Hartung-Knapp with q* >= 1, t(k-1) prediction interval with the
 * modified HK SE) is not changed; it equals this module with method "PM", ci "HK-se", pi "HK-se".
 *
 * Rules, read from the meta 8.3 sources (metagen, ci, calcPI, calcH, isquared, hetcalc):
 *  - tau^2: rma.uni(yi, sei, method = m) inside hetcalc(); here the audited estimators of shared/ma-core.js
 *    (EB is the Paule-Mandel root there, as in metafor for an intercept-only model).
 *  - Hartung-Knapp: q = sum w (y - mu)^2 / (k - 1), seHK = sqrt(q / sum w), t(k - 1).
 *    adhoc.hakn.ci = "se": if q < 1, the classic SE (still t(k - 1));
 *                    "ci": if the HK CI is narrower than the classic (z) CI, the classic SE and z;
 *                    "IQWiG6": if the HK CI is narrower than the DerSimonian-Laird classic (z) CI, the classic SE of
 *                              the chosen model (still t(k - 1)).
 *  - Prediction interval: "V" (default) mu -/+ t(k - 1) sqrt(seClassic^2 + tau^2), k >= 2;
 *    "HTS" t(k - 2), k >= 3; "HK" t(k - 1) sqrt(seHK^2 + tau^2), with adhoc.hakn.pi = "se" the classic SE if q < 1.
 *  - I^2 and H: Q-based (method.I2 = "Q"), CI by Higgins and Thompson (calcH: log H -/+ z se(log H)), floored at 1.
 *  - tau^2 CI: Q-profile (shared/heterogeneity-ci.js). meta's default for DL is Jackson's method, so the R call shown
 *    sets method.tau.ci = "QP" for every estimator.
 * Browser: window.AlmForestPooling. Node: module.exports (needs globalThis.AlmMaCore and globalThis.AlmHetCI).
 */
(function (global) {
  "use strict";
  var METHODS = ["REML", "DL", "PM", "ML", "HE", "SJ", "HS", "EB"];
  var CIS = { "classic": ["classic", ""], "HK": ["HK", ""], "HK-se": ["HK", "se"], "HK-ci": ["HK", "ci"], "HK-IQWiG6": ["HK", "IQWiG6"] };
  var PIS = { "V": ["V", ""], "HTS": ["HTS", ""], "HK": ["HK", ""], "HK-se": ["HK", "se"], "none": null };
  var NAMES = { REML: "Restricted maximum-likelihood", DL: "DerSimonian-Laird", PM: "Paule-Mandel", ML: "Maximum-likelihood",
    HE: "Hedges", SJ: "Sidik-Jonkman", HS: "Hunter-Schmidt", EB: "Empirical Bayes" };
  var Z975 = 1.959963984540054;
  var finite = function (x) { return typeof x === "number" && isFinite(x); };

  // ---- special functions (p-values; quantiles come from shared/ma-core.js) ----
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

  function core() {
    var C = global.AlmMaCore;
    if (!C) throw new Error("shared/ma-core.js (AlmMaCore) is not loaded.");
    return C;
  }
  function qt975(df) { return core()._qt(0.975, df); }
  function tau2Of(y, v, method) {
    var C = core(), f = method === "EB" ? C.tau2PM : C["tau2" + method];
    if (typeof f !== "function") throw new RangeError("Unknown tau squared estimator " + method + ".");
    var t = f(y, v);
    if (!(finite(t) && t >= 0)) throw new RangeError(method + " tau squared could not be estimated.");
    return t;
  }
  // meta calcH(): H with its CI (log H -/+ z se), every value floored at 1; I^2 = (H^2 - 1) / H^2.
  function calcH(Q, k) {
    var H = Math.sqrt(Q / (k - 1)), se = NaN;
    if (Q > k) { if (k >= 2) se = 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3)); }
    else if (k > 2) se = Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) * (k - 2))));
    var lh = Math.log(Math.max(H, 1));
    var out = { H: Math.exp(lh), lo: null, hi: null };
    if (finite(se)) { out.lo = Math.max(Math.exp(lh - Z975 * se), 1); out.hi = Math.max(Math.exp(lh + Z975 * se), 1); }
    return out;
  }
  var i2 = function (h) { return h === null ? null : (h * h - 1) / (h * h); };

  function analyze(studies, opts) {
    opts = opts || {};
    var method = opts.method || "REML", ci = opts.ci || "classic", pim = opts.pi || "V";
    if (METHODS.indexOf(method) < 0) throw new RangeError("Unknown tau squared estimator " + method + ".");
    if (!CIS.hasOwnProperty(ci)) throw new RangeError("Unknown interval method " + ci + ".");
    if (!PIS.hasOwnProperty(pim)) throw new RangeError("Unknown prediction interval " + pim + ".");
    // The value the z|t test is made against (meta's null.effect); the estimates and intervals do not depend on it.
    var nul = finite(opts.nullEffect) ? opts.nullEffect : 0;
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError("Random-effects pooling needs at least 2 valid studies.");
    var y = [], v = [], i;
    studies.forEach(function (s, j) {
      var vi = finite(s.v) ? s.v : s.se * s.se;
      if (!finite(s.est) || !finite(vi) || !(vi > 0)) throw new RangeError("Row " + (j + 1) + ": an estimate and a positive SE are required.");
      y.push(s.est); v.push(vi);
    });
    var k = y.length, df = k - 1;
    // Common effect (inverse variance, z).
    var sw0 = 0, sw0y = 0, sw0sq = 0, cross = 0;
    for (i = 0; i < k; i++) { var w0 = 1 / v[i]; cross += w0 * sw0; sw0 += w0; sw0y += w0 * y[i]; sw0sq += w0 * w0; }
    if (!(finite(sw0 * sw0) && finite(sw0sq))) throw new RangeError("Inverse-variance weights exceed the supported numerical range.");
    var mu0 = sw0y / sw0, se0 = Math.sqrt(1 / sw0), Q = 0;
    for (i = 0; i < k; i++) Q += (y[i] - mu0) * (y[i] - mu0) / v[i];
    var common = { label: "Common effect model", est: mu0, se: se0, lo: mu0 - Z975 * se0, hi: mu0 + Z975 * se0,
      stat: (mu0 - nul) / se0, dist: "z", df: null, p: pNorm2((mu0 - nul) / se0) };
    // Random effects.
    var t2 = tau2Of(y, v, method), sw = 0, swy = 0;
    for (i = 0; i < k; i++) { var w = 1 / (v[i] + t2); sw += w; swy += w * y[i]; }
    var mu = swy / sw, seC = Math.sqrt(1 / sw), Qg = 0;
    for (i = 0; i < k; i++) Qg += (y[i] - mu) * (y[i] - mu) / (v[i] + t2);
    var q = Qg / df, seHK = Math.sqrt(q / sw), tq = qt975(df);
    var mrc = CIS[ci][0], adhoc = CIS[ci][1], se, crit, dist;
    if (mrc === "classic") { se = seC; crit = Z975; dist = "z"; }
    else {
      se = seHK; crit = tq; dist = "t";
      if (adhoc === "se") { if (q < 1) se = seC; }
      else if (adhoc === "ci") {
        if ((mu + tq * seHK) - (mu - tq * seHK) < (mu + Z975 * seC) - (mu - Z975 * seC)) { se = seC; crit = Z975; dist = "z"; }
      } else if (adhoc === "IQWiG6") {
        var tDL = core().tau2DL(y, v), swDL = 0, swyDL = 0;
        for (i = 0; i < k; i++) { swDL += 1 / (v[i] + tDL); swyDL += y[i] / (v[i] + tDL); }
        var muDL = swyDL / swDL, seDL = Math.sqrt(1 / swDL);
        if ((mu + tq * seHK) - (mu - tq * seHK) < (muDL + Z975 * seDL) - (muDL - Z975 * seDL)) se = seC;
      }
    }
    var stat = (mu - nul) / se;
    var random = { label: "Random effects model" + (mrc === "classic" ? "" : " (HK" + (adhoc ? "-" + adhoc.slice(0, 2).toUpperCase() : "") + ")"),
      est: mu, se: se, lo: mu - crit * se, hi: mu + crit * se, stat: stat, dist: dist, df: dist === "t" ? df : null,
      p: dist === "t" ? pT2(Math.abs(stat), df) : pNorm2(stat) };
    // Prediction interval.
    var predict = null;
    if (PIS[pim]) {
      var pm = PIS[pim][0], pdf = pm === "HTS" ? k - 2 : k - 1, pse = seC;
      if (pm === "HK") { pse = seHK; if (PIS[pim][1] === "se" && q < 1) pse = seC; }
      var sp = Math.sqrt(pse * pse + t2);
      predict = { label: "Prediction interval", se: sp, df: pdf, lo: null, hi: null };
      if (pdf >= 1) { var tp = pdf === df ? tq : qt975(pdf); predict.lo = mu - tp * sp; predict.hi = mu + tp * sp; }
    }
    // Heterogeneity.
    var h = calcH(Q, k), s2 = df / (2 * (cross / sw0)), qp = null;
    if (global.AlmHetCI) qp = global.AlmHetCI.qProfileCI(y.map(function (e, j) { return { est: e, v: v[j] }; }));
    var het = { tau2: t2, tau: Math.sqrt(t2), tau2_lo: qp ? qp.tau2Lo : null, tau2_hi: qp ? qp.tau2Hi : null,
      tau_lo: qp ? Math.sqrt(qp.tau2Lo) : null, tau_hi: qp ? Math.sqrt(qp.tau2Hi) : null,
      I2: i2(h.H), I2_lo: i2(h.lo), I2_hi: i2(h.hi), H: h.H, H_lo: h.lo, H_hi: h.hi,
      Q: Q, Q_df: df, Q_p: chi2Upper(Q, df), q: q, I2_tau2: 100 * t2 / (t2 + s2) };
    var weights = studies.map(function (s, j) {
      return { label: s.label == null ? "Study " + (j + 1) : String(s.label), est: y[j], se: Math.sqrt(v[j]),
        w_common: 100 * (1 / v[j]) / sw0, w_random: 100 * (1 / (v[j] + t2)) / sw };
    });
    return { method: method, ci: ci, pi: pim, k: k, nullEffect: nul, common: common, random: random, predict: predict, het: het, weights: weights };
  }

  // Labels for the separately drawn forest plot (the page's buildSvg).
  function plotLabels(res) {
    return { re: "RE (" + res.method + (res.ci === "classic" ? "" : ", " + res.ci) + ")",
      ci: res.random.dist === "t" ? "t(" + res.random.df + ") CI" : "z CI",
      pi: "95% PI" + (res.predict ? " (" + res.pi + ")" : "") };
  }
  // The object the page's buildSvg reads as its random-effects pool: the diamond, the PI row and the footer note
  // (Q, I^2 Q-based as meta prints it, tau^2).
  function plotPool(res) {
    var p = res.predict;
    return { mu: res.random.est, lo: res.random.lo, hi: res.random.hi,
      piLo: p && p.lo !== null ? p.lo : NaN, piHi: p && p.hi !== null ? p.hi : NaN,
      Q: res.het.Q, I2: 100 * res.het.I2, tau2: res.het.tau2 };
  }

  // R control for the exported call (same rule as influence/radial-re.js, Codex #881/#885). meta's defaults stop
  // iterative tau^2 early (ML tau^2 0 where the optimum is 1.6e-5), and a fixed threshold of 1e-12 cannot be met
  // when tau^2 is large in raw units (metafor compares the absolute tau^2 step), so threshold/tol are 1e-12 times
  // S = max(1, range(TE)^2, max(seTE^2)), maxiter 10000, tau2.max = max(1e8, 100 * range^2).
  // tau2Hi: the panel's Q-profile upper bound; R's confint search stops at tau2.max, so it is raised to 10 x that
  // bound when 100 range^2 is below it (Codex #881: TE 0, 2000, SE 100, 100 gave "> 4e8" in R, 2.04e9 on the panel).
  function rControl(studies, tau2Init, tau2Hi) {
    var lo = Infinity, hi = -Infinity, vmax = 0;
    studies.forEach(function (s) {
      if (finite(s.est)) { lo = Math.min(lo, s.est); hi = Math.max(hi, s.est); }
      var v = finite(s.se) ? s.se * s.se : s.v; if (finite(v)) vmax = Math.max(vmax, v);
    });
    var r2 = hi > lo ? (hi - lo) * (hi - lo) : 0, S = Math.max(1, r2, vmax), tmax = Math.max(1e8, 100 * r2, finite(tau2Hi) ? 10 * tau2Hi : 0);
    var num = function (x) { var t = Number(x.toPrecision(3)), l = Math.log10(t); return (Math.abs(l - Math.round(l)) < 1e-12 ? "1e" + Math.round(l) : t.toExponential()).replace("e+", "e"); };
    if (!finite(S) || !finite(tmax)) S = 1, tmax = 1e8;
    // tau2.init: Fisher scoring (ML, REML, EB) climbs to the nearest mode; started from the page's estimate (the
    // global maximum, shared ma-core search) R reproduces it instead of a lower mode (Codex #881: ML on yi 4.9, -3.3,
    // -3.5, -4.3, SE 2.23, .092, .206, .025 gave 0.289 from metafor's start, 6.3525 from this one).
    var init = finite(tau2Init) && tau2Init > 0 ? ", tau2.init = " + Number(tau2Init.toPrecision(17)) : "";
    return "list(threshold = " + num(1e-12 * S) + ", tol = " + num(1e-12 * S) + ", maxiter = 10000, tau2.max = " + num(tmax) + init + ")";
  }

  function rCode(studies, opts) {
    opts = opts || {};
    var method = opts.method || "REML", c = CIS[opts.ci || "classic"], p = PIS[opts.pi || "V"];
    var f = function (x) { return String(Number(x)); };
    var str = function (x) { return '"' + String(x == null ? "" : x).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'; };
    var args = ['method.tau = "' + method + '"', 'method.tau.ci = "QP"', 'method.random.ci = "' + c[0] + '"'];
    if (c[1]) args.push('adhoc.hakn.ci = "' + c[1] + '"');
    if (p) { args.push("prediction = TRUE", 'method.predict = "' + p[0] + '"'); if (p[1]) args.push('adhoc.hakn.pi = "' + p[1] + '"'); }
    else args.push("prediction = FALSE");
    if (finite(opts.nullEffect) && opts.nullEffect !== 0) args.push("null.effect = " + f(opts.nullEffect));
    var t2init = null, t2hi = null;
    try {
      var het = analyze(studies, { method: method, ci: "classic", pi: "V" }).het;
      if (["ML", "REML", "EB"].indexOf(method) >= 0) t2init = het.tau2;
      t2hi = het.tau2_hi;
    } catch (e) { t2init = null; t2hi = null; }
    args.push("control = " + rControl(studies, t2init, t2hi));
    var L = ["library(meta)",
      "TE    <- c(" + studies.map(function (s) { return f(s.est); }).join(", ") + ")",
      "seTE  <- c(" + studies.map(function (s) { return f(finite(s.se) ? s.se : Math.sqrt(s.v)); }).join(", ") + ")",
      "study <- c(" + studies.map(function (s, i) { return str(s.label || "Study " + (i + 1)); }).join(", ") + ")",
      "m <- metagen(TE, seTE, studlab = study,",
      "             " + args.join(",\n             ") + ")",
      "print(m)    # the rows above, on the analysis scale (4 decimals)",
      "forest(m)   # meta's forest plot with these diamond and prediction interval rows"];
    if (method === "EB") L.push("# EB: empirical Bayes, the Paule-Mandel root for this intercept-only model (as metafor)");
    return L.join("\n") + "\n";
  }

  function csv(res) {
    var cell = function (x) { var t = x == null ? "" : String(x); if (/^[=+@\t\r]/.test(t) || (t.charAt(0) === "-" && isNaN(Number(t)))) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    var H = ["section", "name", "value", "lower", "upper", "se", "statistic", "dist", "df", "p", "w_common_pct", "w_random_pct"];
    var rows = [H];
    var row = function (o) { rows.push(H.map(function (c) { return o[c]; })); };
    row({ section: "settings", name: "method.tau", value: res.method });
    row({ section: "settings", name: "interval", value: res.ci });
    row({ section: "settings", name: "prediction", value: res.pi });
    row({ section: "settings", name: "k", value: res.k });
    if (finite(res.nullEffect) && res.nullEffect !== 0) row({ section: "settings", name: "null.effect", value: res.nullEffect });
    [res.common, res.random].forEach(function (r) {
      row({ section: "summary", name: r.label, value: r.est, lower: r.lo, upper: r.hi, se: r.se, statistic: r.stat, dist: r.dist, df: r.df, p: r.p });
    });
    if (res.predict) row({ section: "summary", name: res.predict.label, lower: res.predict.lo, upper: res.predict.hi, se: res.predict.se, dist: "t", df: res.predict.df });
    var h = res.het;
    row({ section: "heterogeneity", name: "tau^2", value: h.tau2, lower: h.tau2_lo, upper: h.tau2_hi });
    row({ section: "heterogeneity", name: "tau", value: h.tau, lower: h.tau_lo, upper: h.tau_hi });
    row({ section: "heterogeneity", name: "I^2 (Q-based)", value: h.I2, lower: h.I2_lo, upper: h.I2_hi });
    row({ section: "heterogeneity", name: "H", value: h.H, lower: h.H_lo, upper: h.H_hi });
    row({ section: "heterogeneity", name: "Q", value: h.Q, statistic: h.Q, dist: "chisq", df: h.Q_df, p: h.Q_p });
    row({ section: "heterogeneity", name: "I^2 (tau^2-based, %)", value: h.I2_tau2 });
    res.weights.forEach(function (w) { row({ section: "study", name: w.label, value: w.est, se: w.se, w_common_pct: w.w_common, w_random_pct: w.w_random }); });
    return rows.map(function (r) { return r.map(cell).join(","); }).join("\r\n") + "\r\n";
  }

  var api = { METHODS: METHODS, CIS: Object.keys(CIS), PIS: Object.keys(PIS), NAMES: NAMES,
    analyze: analyze, rCode: rCode, csv: csv, plotPool: plotPool, plotLabels: plotLabels,
    _pNorm2: pNorm2, _pT2: pT2, _rControl: rControl, _chi2Upper: chi2Upper, _calcH: calcH };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmForestPooling = api;
})(typeof window !== "undefined" ? window : globalThis);
