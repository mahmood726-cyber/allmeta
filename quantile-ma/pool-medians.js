/* SPDX-License-Identifier: GPL-3.0-or-later
 * Ported in part or in full from: metamedian 1.2.2 (GPL (>= 3)); Hmisc (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* quantile-ma/pool-medians.js
 * Meta-analysis of medians, the page's version of the R package metamedian (McGrath et al. 2019, 2020, 2024;
 * Ozturk and Balakrishnan 2020):
 *   mm    median of the study medians (or of the differences of medians between two groups)       pool.med(yi)
 *   wm    the same, weighted by sample size                                                       pool.med(yi, wi)
 *   cd    confidence-distribution approach: a pooled median from medians with quartiles, a variance, a
 *         confidence interval, or a mean and SD; fixed or random effects, jackknife variance      cd()
 *   wald  medians of survival time with standard errors from their confidence intervals,
 *         pooled by inverse variance                                                              metamedian_survival()
 *
 * Same numbers as metamedian 1.2.2 (poolMed, cd and survival below are step-by-step ports, with Hmisc::wtd.quantile
 * and R's quantile type 7). Different on purpose:
 *   - "exact" interval of the unweighted median of medians. The sign-test interval with coverage
 *     1 - 2 P(Bin(k, 1/2) <= T) runs from the (T+1)-th smallest to the (T+1)-th largest study value. pool.med() takes
 *     the (T+2)-th largest as the upper limit, so its interval is too short and does not have the coverage it reports
 *     under independent sampling from a common continuous distribution (k = 9, 95%: reported 96.1%, benchmark 89.1%).
 *     Ties/discrete populations can have different coverage. exactInterval() gives the sign-test interval; poolMed() reproduces R.
 *   - a study without the numbers a method needs is refused with its row, where R drops it silently (weighted median)
 *     or stops with a general message.
 *
 * Has its own data box; nothing else on the page reads or changes it. Works under Node (module.exports) for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  function refuse(m) { var e = new Error(m); e.refusal = true; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function T() { return global.AlmTail || (typeof require === "function" ? require("../shared/upper-tail.js") : null); }
  function MA() { return global.AlmMaCore || (typeof require === "function" ? require("../shared/ma-core.js") : null); }
  function Q(z) { return T().pnormUpper(z); }
  function qnorm(p) {                                                           // lower-tail quantile, polished on the exact tail
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p > 0.5) return -qnorm(1 - p);
    var z = MA()._qnorm(p), i;                                                  // z <= 0
    for (i = 0; i < 6; i++) { var d = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); if (!(d > 0)) break; var step = (Q(-z) - p) / d; z -= step / (1 + z * step / 2); if (Math.abs(step) < 1e-16 * Math.max(1, Math.abs(z))) break; }
    return z;
  }
  function qtUpper(a, df) {                                                     // t with P(T > t) = a, 0 < a <= 0.5
    if (!(df > 0)) return NaN; if (a === 0.5) return 0;
    var hi = 1, lo = 0, i; while (T().ptUpper(hi, df) > a && hi < 1e300) { lo = hi; hi *= 2; }
    for (i = 0; i < 300; i++) { var mid = lo + (hi - lo) / 2; if (mid === lo || mid === hi) break; if (T().ptUpper(mid, df) > a) lo = mid; else hi = mid; }
    return lo + (hi - lo) / 2;
  }
  api._qnorm = qnorm; api._qtUpper = qtUpper;
  function roundHalfEven(x) { var f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }    // R's round(x, 0)
  function asc(a, b) { return a - b; }

  // R's quantile(x, probs, type = 7)
  api.quantile7 = function (x, p) {
    var s = x.slice().sort(asc), n = s.length, index = 1 + Math.max(n - 1, 0) * p, lo = Math.floor(index), hi = Math.ceil(index), q = s[lo - 1];
    if (index > lo && s[hi - 1] !== q) { var h = index - lo; q = (1 - h) * q + h * s[hi - 1]; }
    return q;
  };
  // Hmisc::wtd.quantile(x, weights, probs) with its defaults (type = "quantile", normwt = FALSE)
  api.wtdQuantile = function (x, w, probs) {
    var rows = [], i;
    for (i = 0; i < x.length; i++) if (w[i] !== 0) rows.push([x[i], w[i]]);
    rows.sort(function (a, b) { return a[0] - b[0]; });
    var xs = [], ws = [];
    rows.forEach(function (r) { if (xs.length && xs[xs.length - 1] === r[0]) ws[ws.length - 1] += r[1]; else { xs.push(r[0]); ws.push(r[1]); } });
    var cum = [], n = 0; ws.forEach(function (v) { n += v; cum.push(n); });
    if (!finite(n)) refuse("The total sample-size weight exceeds the supported numerical range.");
    var at = function (v) {                       // approx(cum, xs, xout = v, method = "constant", f = 1, rule = 2)
      if (v <= cum[0]) return xs[0]; if (v >= cum[cum.length - 1]) return xs[xs.length - 1];
      var j = 0; while (cum[j] < v) j++; return xs[j]; };
    return probs.map(function (p) { var order = 1 + (n - 1) * p, low = Math.max(Math.floor(order), 1), high = Math.min(low + 1, n), fr = order - Math.floor(order); return (1 - fr) * at(low) + fr * at(high); });
  };
  // P(Bin(k, 1/2) <= t), summed exactly for the sizes a meta-analysis has
  function pbinomHalf(t, k) {
    if (t < 0) return 0; if (t >= k) return 1;
    var j, s = 0;
    if (k <= 1000) { var c = 1; s = 1; for (j = 1; j <= t; j++) { c = c * (k - j + 1) / j; s += c; } return s * Math.pow(2, -k); }
    var lg = 0, lp = -k * Math.LN2; s = Math.exp(lp); for (j = 1; j <= t; j++) { lg += Math.log((k - j + 1) / j); s += Math.exp(lg + lp); } return s;
  }
  api._pbinomHalf = pbinomHalf;
  function coverages(k) { var out = [], t; for (t = 0; t <= Math.floor(k / 2); t++) out.push(1 - 2 * pbinomHalf(t, k)); return out; }

  /* metamedian::pool.med(yi, wi, norm.approx, coverage.prob), as R computes it.
   * Returns {est, lb, ub, covLevel}; refuses where R stops. */
  api.poolMed = function (yi, wi, normApprox, coverage) {
    var k = yi.length, q, cov;
    if (wi) { if (wi.some(function (w) { return !(w > 0); })) refuse("wi argument must only have positive elements"); if (wi.length !== k) refuse("Lengths of yi and wi arguments do not match"); }
    if (normApprox) {
      cov = coverage; var prob = Math.min(0.5, qnorm(0.5 * cov + 0.5) / (2 * Math.sqrt(k))), pv = [0.5 - prob, 0.5, 0.5 + prob];
      q = wi ? api.wtdQuantile(yi, wi, pv) : pv.map(function (p) { return api.quantile7(yi, p); });
    } else {
      var cv = coverages(k), ok = cv.filter(function (c) { return c >= coverage; });
      if (!ok.length) refuse("Not enough studies for exact coverage greater than or equal to " + coverage + ". The highest possible value for exact coverage is " + Number(cv[0].toPrecision(7)));
      cov = Math.min.apply(null, ok); var ind = cv.indexOf(cov) + 1;
      if (wi) q = api.wtdQuantile(yi, wi, [ind / k, 0.5, (k - ind + 1) / k]);
      else { var s = yi.slice().sort(asc); q = [s[ind - 1], api.quantile7(yi, 0.5), s[k - ind - 1]]; }
    }
    return { est: q[1], lb: q[0], ub: q[2], covLevel: cov };
  };
  /* Sign-test interval for the median of the study values: from the (T+1)-th smallest to the (T+1)-th largest, T the
   * largest count with 1 - 2 P(Bin(k, 1/2) <= T) >= coverage. Coverage values are continuous-distribution benchmarks. */
  api.exactInterval = function (yi, coverage) {
    var k = yi.length, cv = coverages(k), t = -1, j;
    for (j = 0; j < cv.length; j++) if (cv[j] >= coverage) t = j;
    if (t < 0) return { possible: false, maxCoverage: cv[0] };
    var s = yi.slice().sort(asc), a = t + 1, b = k - t, rb = k - (t + 1), rc = 0;
    if (rb > a) rc = pbinomHalf(rb - 1, k) - pbinomHalf(a - 1, k);
    return { possible: true, T: t, lb: s[a - 1], ub: s[b - 1], coverage: cv[t], lowerIndex: a, upperIndex: b, rUpperIndex: rb, rUpper: rb >= 1 ? s[rb - 1] : NaN, rCoverage: rc };
  };

  // ---- confidence distributions (metamedian::cd) ----
  function has(v) { return v !== null && v !== undefined && v === v; }
  api.cdScenario = function (r) {
    if (has(r.medCiLb) && has(r.medCiUb) && has(r.alpha1) && has(r.alpha2)) return "C1";
    if (has(r.med) && has(r.medVar)) return "C3";
    if (has(r.mean) && has(r.sd)) return "C4";
    if (has(r.med) && has(r.q1) && has(r.q3)) return "C5";
    return null;
  };
  // halfUp (not R): round a rank ending in .5 up instead of to the even number; only used for the note in analyse().
  api.cdStudy = function (r, where, halfUp) {
    var sc = api.cdScenario(r), y, v, zl, zu;
    where = where || "Study";
    if (sc === "C1") {
      if (!(finite(r.medCiLb) && finite(r.medCiUb) && r.medCiLb < r.medCiUb)) refuse(where + ": the lower confidence limit must be below the upper limit.");
      if (!(r.alpha1 > 0 && r.alpha1 < 1 && r.alpha2 > 0 && r.alpha2 < 1 && r.alpha1 + r.alpha2 < 1)) refuse(where + ": alpha.1 and alpha.2 must each be between 0 and 1, and their sum must be below 1.");
    }
    if (sc === "C5" && !(finite(r.q1) && finite(r.med) && finite(r.q3) && r.q1 <= r.med && r.med <= r.q3)) refuse(where + ": quartiles must satisfy q1 <= median <= q3.");
    if (sc === "C1") { zl = qnorm(r.alpha1); zu = qnorm(1 - r.alpha2); v = Math.pow(r.medCiUb - r.medCiLb, 2) / Math.pow(zu - zl, 2); y = (r.medCiLb + r.medCiUb) / 2 - (zl + zu) * Math.sqrt(v) / 2; }
    else if (sc === "C3") { y = r.med; v = r.medVar; }
    else if (sc === "C4") { y = r.mean; v = has(r.n) ? r.sd * r.sd / r.n : NaN; }
    else if (sc === "C5") { y = r.med; if (!has(r.n)) v = NaN; else { var rnd = halfUp ? function (x) { return Math.floor(x + 0.5); } : roundHalfEven, rr = rnd(r.n * 0.25), ss = rnd(r.n * 0.75), sd = Math.sqrt(r.n * 0.25); zl = (rr - r.n * 0.5 - 0.5) / sd; zu = (ss - r.n * 0.5 - 0.5) / sd; v = Math.pow(r.q3 - r.q1, 2) / Math.pow(zu - zl, 2); } }
    else return null;
    return { scenario: sc, yi: y, vi: v };
  };
  function wmean(y, w) { var a = 0, b = 0, i; for (i = 0; i < y.length; i++) { a += y[i] * w[i]; b += w[i]; } return a / b; }
  function wmeanR(y, w) { var b = 0, a = 0, i; for (i = 0; i < w.length; i++) b += w[i]; for (i = 0; i < y.length; i++) a += y[i] * (w[i] / b); return a; }   // stats::weighted.mean: sum(x * (w / sum(w)))
  function jackknife(yi, vi, est) {
    var k = yi.length, pi = [], i, m = 0, s = 0;
    for (i = 0; i < k; i++) { var y = yi.slice(), v = vi.slice(); y.splice(i, 1); v.splice(i, 1); pi.push(k * est - (k - 1) * wmeanR(y, v.map(function (x) { return 1 / x; }))); }
    for (i = 0; i < k; i++) m += pi[i]; m /= k; for (i = 0; i < k; i++) s += (pi[i] - m) * (pi[i] - m);
    return s / ((k - 1) * k);
  }
  /* cd(..., method = "RE" | "FE", pooled.median.ci.level = level) from study records
   * {q1, med, q3, n, mean, sd, medVar, medCiLb, medCiUb, alpha1, alpha2}. */
  api.cd = function (rows, method, level, halfUp) {
    if (method !== "RE" && method !== "FE") refuse("The model must be RE or FE.");
    if (!(level > 0 && level < 1)) refuse("The level must be between 0 and 1.");
    var k = rows.length, yi = [], vi = [], sc = [], i;
    for (i = 0; i < k; i++) { var st = api.cdStudy(rows[i], "Row " + (i + 1) + (rows[i].label ? " (" + rows[i].label + ")" : ""), halfUp); if (!st) refuse("Row " + (i + 1) + (rows[i].label ? " (" + rows[i].label + ")" : "") + " has none of the forms this method takes: a confidence interval of the median with alpha.1 and alpha.2; a median with its variance; a mean and SD with n; or a median with both quartiles and n.");
      if (!finite(st.vi) || !(st.vi > 0)) refuse("Row " + (i + 1) + (rows[i].label ? " (" + rows[i].label + ")" : "") + ": the variance of its estimate cannot be computed (" + (st.scenario === "C4" || st.scenario === "C5" ? "the sample size is missing or too small, the SD is zero, or the quartiles are equal" : "it is not positive") + ").");
      yi.push(st.yi); vi.push(st.vi); sc.push(st.scenario); }
    if (k < 2) refuse("The jackknife variance needs at least two studies (R returns NaN for one).");
    var w = vi.map(function (v) { return 1 / v; }), fe = wmeanR(yi, w), est, v2 = vi, tau = null;
    if (method === "FE") est = fe;
    else { var Qs = 0, A1 = 0, A2 = 0; for (i = 0; i < k; i++) { Qs += (yi[i] - fe) * (yi[i] - fe) / vi[i]; A1 += w[i]; A2 += w[i] * w[i]; }
      tau = Math.max((function (dlScale) { return (w).length < 2 || !(dlScale > 0) ? 0 : (Qs - (k - 1)) / dlScale; })(/* dl-scale:4de469ae0c */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, A1)), 0); v2 = vi.map(function (v) { return v + tau; }); est = wmeanR(yi, v2.map(function (v) { return 1 / v; })); }
    var jv = jackknife(yi, v2, est), tq = qtUpper((1 - level) / 2, k - 1), se = Math.sqrt(jv);
    var lb = est - tq * se, ub = est + tq * se;
    if (![est, jv, se, lb, ub].every(finite) || (tau !== null && !finite(tau))) refuse("The confidence-distribution calculation exceeds the supported numerical range. Rescale the input units and try again.");
    return { method: method, level: level, k: k, est: est, variance: jv, se: se, lb: lb, ub: ub, tausq: tau, yi: yi, vi: vi, scenario: sc, df: k - 1 };
  };

  // ---- survival medians (metamedian::metamedian_survival) ----
  function seFromCi(est, lb, ub, lev) { var z = qnorm(1 - (1 - lev) / 2); return has(ub) ? (ub - lb) / (2 * z) : (est - lb) / z; }
  api.ESTIMANDS = ["median_g1", "median_g2", "difference_median", "ratio_median"];
  api.survivalStudies = function (rows, estimand) {
    if (api.ESTIMANDS.indexOf(estimand) < 0) refuse("estimand must be set to 'median_g1', 'median_g2', 'difference_median', or 'ratio_median'");
    var yi = [], vi = [];
    rows.forEach(function (r, i) {
      var where = "Row " + (i + 1) + (r.label ? " (" + r.label + ")" : ""), s1, s2, need = function (g, est, lb, lev) { if (!has(est) || !has(lb) || !has(lev)) refuse(where + ": group " + g + " needs the median, the lower limit of its confidence interval and the level of that interval."); if (!(lev > 0 && lev < 1)) refuse(where + ": the level of the confidence interval of group " + g + " must be between 0 and 1 (0.95, not 95)."); };
      var order = function (g, est, lb, ub) { if (has(ub) && !(lb <= ub)) refuse(where + ": group " + g + " has its lower limit (" + lb + ") above its upper limit (" + ub + "): the interval is reversed."); if (!(lb <= est) || (has(ub) && !(est <= ub))) refuse(where + ": the median of group " + g + " (" + est + ") is outside its confidence interval (" + lb + (has(ub) ? " to " + ub : " and up") + ")."); };
      if (estimand !== "median_g2") { need(1, r.med, r.medCiLb, r.medCiLevel); order(1, r.med, r.medCiLb, r.medCiUb); s1 = seFromCi(r.med, r.medCiLb, r.medCiUb, r.medCiLevel); }
      if (estimand !== "median_g1") { need(2, r.med2, r.medCiLb2, r.medCiLevel2); order(2, r.med2, r.medCiLb2, r.medCiUb2); s2 = seFromCi(r.med2, r.medCiLb2, r.medCiUb2, r.medCiLevel2); }
      var y, v;
      if (estimand === "median_g1") { y = r.med; v = s1 * s1; } else if (estimand === "median_g2") { y = r.med2; v = s2 * s2; }
      else if (estimand === "difference_median") { y = r.med - r.med2; v = s1 * s1 + s2 * s2; }
      else { if (!(r.med > 0 && r.med2 > 0)) refuse(where + ": a ratio of medians needs positive medians."); y = Math.log(r.med) - Math.log(r.med2); v = s1 * s1 / (r.med * r.med) + s2 * s2 / (r.med2 * r.med2); }
      if (!finite(v) || !(v > 0)) refuse(where + ": the standard error from the confidence interval is not positive.");
      yi.push(y); vi.push(v);
    });
    return { yi: yi, vi: vi, sei: vi.map(Math.sqrt) };
  };
  api.survival = function (rows, estimand, tauMethod, level) {
    var m = tauMethod || "REML"; if (["REML", "DL", "EE"].indexOf(m) < 0) refuse("The heterogeneity estimator must be REML, DL or EE.");
    var st = api.survivalStudies(rows, estimand), fit = MA().pool(st.yi, st.vi, { method: m === "EE" ? "FE" : m, level: level || 0.95 });
    var zc = -qnorm((1 - (level || 0.95)) / 2), lb = fit.mu - zc * fit.se, ub = fit.mu + zc * fit.se;
    if (![fit.mu, fit.se, lb, ub, fit.tau2, fit.Q, fit.I2].every(finite)) refuse("The survival calculation exceeds the supported numerical range. Rescale the input units and try again.");
    return { estimand: estimand, method: m, level: level || 0.95, k: fit.k, est: fit.mu, se: fit.se, lb: lb, ub: ub, tau2: fit.tau2, Q: fit.Q, I2: fit.I2, yi: st.yi, vi: st.vi, sei: st.sei, log: estimand === "ratio_median" };
  };

  // ---- study values for mm / wm (metamedian(): median, or the mean where no median; difference when two groups) ----
  api.studyValues = function (rows, weighted) {
    var two = rows.some(function (r) { return has(r.med2) || has(r.mean2) || has(r.n2) || has(r.q12) || has(r.q32) || has(r.sd2) || has(r.min2) || has(r.max2); }), yi = [], wi = [], src = [];
    rows.forEach(function (r, i) {
      var where = "Row " + (i + 1) + (r.label ? " (" + r.label + ")" : ""), a = has(r.med) ? r.med : r.mean, b;
      if (!has(a)) refuse(where + " has no median (and no mean to use in its place).");
      if (two) { b = has(r.med2) ? r.med2 : r.mean2; if (!has(b)) refuse(where + " has no median or mean for the second group, and other rows have a second group."); }
      var y = two ? a - b : a;
      if (!finite(y)) refuse(where + ": the study value exceeds the supported numerical range. Rescale the input units and try again.");
      yi.push(y); src.push((has(r.med) ? "median" : "mean") + (two ? " − " + (has(r.med2) ? "median" : "mean") : ""));
      if (weighted) { var w = two ? r.n + r.n2 : r.n; if (!has(r.n) || (two && !has(r.n2)) || !(w > 0)) refuse(where + " has no sample size to weight by."); wi.push(w); }
    });
    return { yi: yi, wi: weighted ? wi : null, twoGroups: two, source: src };
  };

  /* One analysis. opts: {method: "mm" | "wm" | "cd" | "wald", level, interval: "normal" | "exact", cdModel: "RE" | "FE",
   * estimand, tau: "REML" | "DL" | "EE"} */
  api.analyse = function (rows, opts) {
    opts = opts || {}; var method = opts.method || "mm", level = opts.level === undefined ? 0.95 : opts.level, r = { method: method, level: level, k: rows.length, notes: [], labels: rows.map(function (x, i) { return x.label || "Study " + (i + 1); }) };
    if (!rows.length) refuse("Enter at least one study.");
    if (!(level > 0 && level < 1)) refuse("The level must be above 0 and below 1 (0.95 for 95%).");
    if (method === "mm" || method === "wm") {
      var sv = api.studyValues(rows, method === "wm"), exact = opts.interval === "exact";
      r.yi = sv.yi; r.wi = sv.wi; r.twoGroups = sv.twoGroups; r.source = sv.source; r.interval = exact ? "exact" : "normal";
      if (sv.source.some(function (s) { return /mean/.test(s); })) r.notes.push("Some studies report no median; their mean is used in its place, as metamedian does.");
      if (!exact) { var p = api.poolMed(sv.yi, sv.wi, true, level); r.est = p.est; r.lb = p.lb; r.ub = p.ub; r.coverage = p.covLevel; r.R = p;
        r.notes.push("Interval: quantiles of the study values at 0.5 ± z / (2√k), the normal approximation to the sign test that metamedian uses by default." + (qnorm(0.5 * level + 0.5) / (2 * Math.sqrt(rows.length)) >= 0.5 ? " With " + rows.length + (rows.length === 1 ? " study" : " studies") + " this reaches the smallest and largest study value, so the interval cannot have the stated coverage." : "")); }
      else if (method === "mm") { var e = api.exactInterval(sv.yi, level);
        if (!e.possible) refuse("Not enough studies for an exact interval with coverage of at least " + level + ": with " + rows.length + (rows.length === 1 ? " study" : " studies") + " the highest possible coverage is " + Number(e.maxCoverage.toPrecision(6)) + ".");
        r.est = api.quantile7(sv.yi, 0.5); r.lb = e.lb; r.ub = e.ub; r.coverage = e.coverage; r.exact = e; r.R = api.poolMed(sv.yi, null, false, level);
        r.notes.push("Exact interval: from the " + ordinal(e.lowerIndex) + " smallest to the " + ordinal(e.lowerIndex) + " largest study value (sign test), continuous-distribution benchmark coverage " + (e.coverage * 100).toFixed(2) + "%. metamedian's pool.med(norm.approx = FALSE) takes the " + ordinal(e.lowerIndex + 1) + " largest value as the upper limit (" + sigN(r.R.ub) + "); its benchmark coverage is " + (e.rCoverage * 100).toFixed(2) + "%, not the " + (e.coverage * 100).toFixed(2) + "% it reports. " + EXACT_COVERAGE_NOTE); }
      else { var pw = api.poolMed(sv.yi, sv.wi, false, level); r.est = pw.est; r.lb = pw.lb; r.ub = pw.ub; r.coverage = null; r.R = pw;
        r.notes.push("There is no exact interval for a weighted median. Shown is what metamedian returns: weighted quantiles at the positions of the unweighted sign test. The coverage it reports (" + (pw.covLevel * 100).toFixed(2) + "%) is that of the unweighted test and does not apply to this interval."); }
    } else if (method === "cd") {
      var c = api.cd(rows, opts.cdModel || "RE", level);
      r.est = c.est; r.lb = c.lb; r.ub = c.ub; r.se = c.se; r.variance = c.variance; r.tausq = c.tausq; r.yi = c.yi; r.vi = c.vi; r.scenario = c.scenario; r.df = c.df; r.cdModel = c.method; r.coverage = level;
      if (rows.some(function (x) { return has(x.med2) || has(x.mean2) || has(x.n2); })) r.notes.push("The confidence-distribution method is for one group; only the first group is used (R warns the same).");
      r.notes.push("Interval: estimate ± t (" + c.df + " degrees of freedom) × jackknife standard error.");
      // Two things metamedian's cd() does without saying; the values above stay metamedian's.
      // (1) C5 ranks round(n/4), round(3n/4): R rounds a half to the even number, so for n = 4m + 2 the two ranks
      //     move in opposite directions and the standard error is IQR/sqrt(n) times (n/2)/(n/2 + 1) or (n/2)/(n/2 - 1).
      var hs = []; r.halfRank = null;
      rows.forEach(function (x, i) { if (c.scenario[i] === "C5" && has(x.n) && Math.abs(x.n * 0.25 - Math.floor(x.n * 0.25) - 0.5) < 1e-9) hs.push({ label: r.labels[i], n: x.n, se: Math.sqrt(c.vi[i]), seHalfUp: Math.sqrt(api.cdStudy(x, "", true).vi) }); });
      if (hs.length) { var alt = null; try { alt = api.cd(rows, c.method, level, true); } catch (e) { alt = null; }
        r.halfRank = { studies: hs, est: alt ? alt.est : null, lb: alt ? alt.lb : null, ub: alt ? alt.ub : null };
        r.notes.push("Rounding of quartile ranks: " + hs.length + (hs.length === 1 ? " study has" : " studies have") + " a sample size of the form 4m + 2 (" + hs.map(function (h) { return h.label + ", n = " + h.n; }).join("; ") + "). The method takes the quartiles as the values of rank n/4 and 3n/4, and R's round() rounds a half to the even number, so the two ranks move in opposite directions and the standard error is not IQR/√n: " + hs.map(function (h) { return h.label + " " + sigN(h.se) + " (with halves rounded up " + sigN(h.seHalfUp) + ")"; }).join("; ") + ". The values shown are metamedian's." + (alt ? " With halves rounded up the pooled median would be " + sigN(alt.est) + " (" + sigN(alt.lb) + " to " + sigN(alt.ub) + ")." : "")); }
      // (2) C4 (mean, SD) is tested before C5 (median, quartiles): a study that reports both is pooled by its mean.
      r.meanOverMedian = []; rows.forEach(function (x, i) { if (c.scenario[i] === "C4" && has(x.med) && has(x.q1) && has(x.q3)) r.meanOverMedian.push(r.labels[i]); });
      if (r.meanOverMedian.length) r.notes.push("Mean used although a median with quartiles is reported: " + r.meanOverMedian.join("; ") + ". As in metamedian, a study with a mean and SD enters by its mean and SD/√n even when its median and quartiles are also given. To pool its median, leave the mean and SD of that study empty.");
    } else if (method === "wald") {
      var s = api.survival(rows, opts.estimand || "median_g1", opts.tau || "REML", level);
      r.est = s.est; r.lb = s.lb; r.ub = s.ub; r.se = s.se; r.tau2 = s.tau2; r.Q = s.Q; r.I2 = s.I2; r.yi = s.yi; r.vi = s.vi; r.estimand = s.estimand; r.tau = s.method; r.log = s.log; r.coverage = level;
      if (s.log) r.notes.push("Ratios of medians are pooled on the log scale; the table also shows the pooled ratio.");
      if (rows.some(function (x) { return (s.estimand !== "median_g2" && !has(x.medCiUb)) || (s.estimand !== "median_g1" && !has(x.medCiUb2)); })) r.notes.push("Where the upper limit of a confidence interval was not reached, the standard error is taken from the lower half of the interval, as metamedian does.");
    } else refuse("Unknown method.");
    return r;
  };
  function ordinal(n) { var s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  var EXACT_COVERAGE_NOTE = "Continuous-distribution benchmarks assume independent study values from a common continuous distribution. With ties or a discrete population, actual coverage can differ; both intervals cover 100% for a population concentrated at a single value.";
  function sigN(x, n) { if (x === null || x === undefined || x !== x) return "not available"; var a = Math.abs(x); if (a !== 0 && (a < 1e-4 || a >= 1e7)) return x.toExponential((n || 5) - 1); return String(Number(x.toPrecision(n || 5))); }
  api._ordinal = ordinal;

  // ---- reading the data box: a heading line names the columns (metamedian's names; ".g1" may be left out) ----
  var COLS = { "med.g1": "med", "n.g1": "n", "q1.g1": "q1", "q3.g1": "q3", "min.g1": "min", "max.g1": "max", "mean.g1": "mean", "sd.g1": "sd", "med.var.g1": "medVar", "med.ci.lb.g1": "medCiLb", "med.ci.ub.g1": "medCiUb", "med.ci.level.g1": "medCiLevel",
    "alpha.1.g1": "alpha1", "alpha.2.g1": "alpha2", "med.g2": "med2", "n.g2": "n2", "q1.g2": "q12", "q3.g2": "q32", "min.g2": "min2", "max.g2": "max2", "mean.g2": "mean2", "sd.g2": "sd2", "med.ci.lb.g2": "medCiLb2", "med.ci.ub.g2": "medCiUb2", "med.ci.level.g2": "medCiLevel2" };
  var RNAME = {}; Object.keys(COLS).forEach(function (k) { RNAME[COLS[k]] = k; });
  api.COLUMNS = Object.keys(COLS);
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  api.parse = function (text) {
    // Only separator-free hash lines are comments; a delimited row may have a hash-prefixed study label.
    var lines = String(text).split(/\r?\n/).filter(function (l) { var trimmed = l.trim(); return trimmed && (trimmed[0] !== "#" || /[,;\t]/.test(l)); });
    if (lines.length < 2) refuse("Enter a heading line that names the columns, then one line per study.");
    var sep = lines[0].indexOf("\t") >= 0 ? "\t" : lines[0].indexOf(";") >= 0 ? ";" : ",", head = lines[0].split(sep).map(function (h) { return h.trim().toLowerCase(); }), keys = [], seen = {};
    head.forEach(function (h, j) {
      var key = null;
      if (/^(study|author|label|name|id)$/.test(h)) key = "label"; else if (COLS[h]) key = COLS[h]; else if (COLS[h + ".g1"]) key = COLS[h + ".g1"];
      if (!key) refuse('Column ' + (j + 1) + ' of the heading line ("' + h + '") is not a column this panel knows. Use: study, ' + api.COLUMNS.join(", ") + ' (".g1" may be left out).');
      if (seen[key]) refuse('The heading line names the column "' + h + '" twice.'); seen[key] = true; keys.push(key);
    });
    if (!keys.some(function (k2) { return k2 !== "label"; })) refuse("The heading line names no data column.");
    var rows = [];
    lines.slice(1).forEach(function (l, i) {
      var where = "line " + (i + 2), t = l.split(sep).map(function (x) { return x.trim(); }), r = {};
      if (t.length !== keys.length) refuse(where + ' ("' + l + '") has ' + t.length + (t.length === 1 ? " entry" : " entries") + ", the heading line has " + keys.length + (sep === "," && t.length > keys.length ? ". If commas are decimal marks, write decimal points" : "") + ".");
      keys.forEach(function (k2, j) {
        if (k2 === "label") { r.label = t[j]; return; }
        if (sep !== "," && /\d,\d/.test(t[j])) refuse(where + ': "' + t[j] + '" in column ' + head[j] + ' has a comma between digits. Write decimal points.');
        if (t[j] === "" || /^(na|nan|null|\.)$/i.test(t[j])) { r[k2] = null; return; }
        if (!NUM.test(t[j])) refuse(where + ': "' + t[j] + '" in column ' + head[j] + " is not a plain number (write NA for a missing value).");
        var x = Number(t[j]); if (!isFinite(x)) refuse(where + ": the value in column " + head[j] + " is out of range.");
        if (/^(n|n2)$/.test(k2) && !(x > 0)) refuse(where + ": the sample size must be positive.");
        if (/^(sd|sd2|medVar)$/.test(k2) && x < 0) refuse(where + ": " + head[j] + " must be nonnegative.");
        r[k2] = x;
      });
      if (!keys.some(function (k2) { return k2 !== "label" && r[k2] !== null; })) refuse(where + " has no numbers.");
      rows.push(r);
    });
    return { rows: rows, columns: keys };
  };

  api.rCode = function (rows, columns, r) {
    var cols = columns.filter(function (c) { return c !== "label"; }), L = ["library(metamedian)   # version 1.2.2 was used for the check"];
    L.push("dat <- data.frame(");
    cols.forEach(function (c, j) { L.push("  " + RNAME[c] + " = c(" + rows.map(function (x) { return x[c] === null || x[c] === undefined ? "NA" : String(x[c]); }).join(", ") + ")" + (j < cols.length - 1 ? "," : "")); });
    L.push(")");
    if (r.method === "mm" || r.method === "wm") { L.push('metamedian(dat, median_method = "' + r.method + '", norm.approx = ' + (r.interval === "exact" ? "FALSE" : "TRUE") + ", coverage.prob = " + r.level + ")");
      if (r.interval === "exact" && r.method === "mm") { L.push("# sign-test interval (pool.med's upper order-statistic index is one position lower):"); L.push("# " + EXACT_COVERAGE_NOTE); L.push("yi <- sort(metamedian(dat, median_method = \"mm\", pool_studies = FALSE)$yi); k <- length(yi)");
        L.push("Tn <- max(which(1 - 2 * pbinom(0:floor(k / 2), k, 0.5) >= " + r.level + ")) - 1"); L.push("c(lower = yi[Tn + 1], upper = yi[k - Tn], coverage = 1 - 2 * pbinom(Tn, k, 0.5))"); } }
    else if (r.method === "cd") L.push('metamedian(dat, median_method = "cd", cd_method = "' + r.cdModel + '", coverage.prob = ' + r.level + ")");
    else L.push('metamedian_survival(dat, estimand = "' + r.estimand + '", method = "' + r.tau + '"' + (r.level !== 0.95 ? ", level = " + r.level * 100 : "") + ")   # pooled by metafor::rma.uni");
    return L.join("\n");
  };
  api.csv = function (r) {
    var L = ["section,item,value,weight_or_variance,note"], q = function (s) { s = String(s); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === "-" && isNaN(Number(s)))) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }, v = function (x) { return x === null || x === undefined || x !== x ? "" : x; }, i;
    for (i = 0; i < r.k; i++) L.push(["study", q(r.labels[i]), v(r.yi[i]), v(r.wi ? r.wi[i] : r.vi ? r.vi[i] : null), q(r.source ? r.source[i] : r.scenario ? r.scenario[i] : "")].join(","));
    var row = function (item, x, note) { L.push(["result", q(item), v(x), "", q(note || "")].join(",")); };
    row("method", "", r.method + (r.cdModel ? " " + r.cdModel : "") + (r.estimand ? " " + r.estimand + " " + r.tau : "") + (r.interval ? " " + r.interval + " interval" : ""));
    row("pooled estimate", r.est); row("interval, lower limit", r.lb); row("interval, upper limit", r.ub); row("level asked for", r.level);
    row((r.interval === "normal" || r.method === "cd" || r.method === "wald" ? "nominal " : "") + "coverage of the interval", r.coverage, r.exact ? EXACT_COVERAGE_NOTE : "");
    r.notes.forEach(function (note) { row("note", "", note); });
    if (r.exact) { row("upper limit metamedian returns", r.R.ub); row("coverage of the interval metamedian returns", r.exact.rCoverage, EXACT_COVERAGE_NOTE); }
    if (r.method === "cd") { row("jackknife variance", r.variance); row("tau squared", r.tausq); }
    if (r.method === "wald") { row("standard error", r.se); row("tau squared", r.tau2); row("Q", r.Q); row("I squared (%)", r.I2); if (r.log) { row("pooled ratio of medians", Math.exp(r.est)); row("ratio, lower limit", Math.exp(r.lb)); row("ratio, upper limit", Math.exp(r.ub)); } }
    return L.join("\n") + "\n";
  };

  // ---- the panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-poolmed");
    if (!host || typeof host.getAttribute !== "function" || host.getAttribute("data-mounted")) return;
    host.setAttribute("data-mounted", "1");
    host.innerHTML =
      '<h2 id="pm-title">Pooling medians</h2>' +
      '<p class="hint" id="pm-intro" style="display:block">For studies that report the <strong>median</strong> of an outcome: the median of the study medians (unweighted, or weighted by sample size), the confidence-distribution method, and medians of survival time with their confidence intervals. One group, or the difference (or ratio) of medians between two groups. Same methods as the R package metamedian (<code>metamedian()</code>, <code>pool.med()</code>, <code>cd()</code>, <code>metamedian_survival()</code>). This panel has its own data box; the quantile analysis above is not changed by it.</p>' +
      '<label for="pm-data" class="hint" style="display:block;margin:0 0 .3rem">Studies: a heading line that names the columns, then one line per study. Write NA where a study does not report a value.</label>' +
      '<textarea id="pm-data" rows="9" spellcheck="false" aria-describedby="pm-data-hint"></textarea>' +
      '<span class="hint" id="pm-data-hint" style="display:block">Columns (metamedian\'s names; ".g1" may be left out): <code>study, med, n, q1, q3, mean, sd, med.var, med.ci.lb, med.ci.ub, med.ci.level, alpha.1, alpha.2</code>, and for a second group <code>med.g2, n.g2, mean.g2, med.ci.lb.g2, med.ci.ub.g2, med.ci.level.g2</code>. Separated by commas, tabs or semicolons; decimal points.</span>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:.4rem .9rem;margin:.6rem 0">' +
      '<label class="hint" style="display:block">Method<select id="pm-method" style="display:block;width:100%"><option value="mm">Median of medians</option><option value="wm">Weighted median of medians (by sample size)</option><option value="cd">Confidence distributions</option><option value="wald">Survival medians with confidence intervals</option></select></label>' +
      '<label class="hint" style="display:block" id="pm-interval-wrap">Interval<select id="pm-interval" style="display:block;width:100%;max-width:100%;min-width:0;box-sizing:border-box"><option value="normal">Normal (metamedian default)</option><option value="exact">Exact (sign test)</option></select></label>' +
      '<label class="hint" style="display:block" id="pm-cdmodel-wrap">Model<select id="pm-cdmodel" style="display:block;width:100%"><option value="RE">Random effects (metamedian default)</option><option value="FE">Fixed effect</option></select></label>' +
      '<label class="hint" style="display:block" id="pm-estimand-wrap">What to pool<select id="pm-estimand" style="display:block;width:100%"><option value="median_g1">Median of group 1</option><option value="median_g2">Median of group 2</option><option value="difference_median">Difference of medians (group 1 − group 2)</option><option value="ratio_median">Ratio of medians (group 1 / group 2)</option></select></label>' +
      '<label class="hint" style="display:block" id="pm-tau-wrap">Between-study variance<select id="pm-tau" style="display:block;width:100%"><option value="REML">REML (metafor default)</option><option value="DL">DerSimonian-Laird</option><option value="EE">None (equal effects)</option></select></label>' +
      '<label class="hint" style="display:block">Level of the interval<input type="text" id="pm-level" value="0.95" inputmode="decimal" autocomplete="off"></label>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:.4rem"><button type="button" id="pm-run" class="primary">Pool medians</button><button type="button" id="pm-example">Load the example for this method</button><button type="button" id="pm-csv" disabled>Download pooled medians (CSV)</button></div>' +
      '<p id="pm-status" role="status" aria-live="polite" class="hint" style="display:block">Not calculated.</p>' +
      '<div id="pm-out" hidden>' +
      '<div style="overflow-x:auto"><table id="pm-table"><caption style="text-align:left" id="pm-cap"></caption><tbody id="pm-body"></tbody></table></div>' +
      '<figure style="margin:.6rem 0"><svg id="pm-svg" role="img" aria-labelledby="pm-figcap" viewBox="0 0 600 300" style="width:100%;height:auto;max-width:720px"></svg><figcaption id="pm-figcap" class="hint" style="display:block"></figcaption></figure>' +
      '<div class="assum" id="pm-notes" hidden></div>' +
      '<details><summary>Study values used</summary><div style="overflow-x:auto"><table><thead><tr><th scope="col">Study</th><th scope="col">Value</th><th scope="col" id="pm-wcol">Weight</th><th scope="col">From</th></tr></thead><tbody id="pm-sbody"></tbody></table></div></details>' +
      '<details><summary>Equivalent R code (metamedian)</summary><pre id="pm-rcode" style="white-space:pre-wrap;overflow-x:auto;font-size:.8rem"></pre></details>' +
      '</div>';
    var $ = function (id) { return doc.getElementById(id); }, ids = ["pm-data", "pm-method", "pm-interval", "pm-cdmodel", "pm-estimand", "pm-tau", "pm-level"], status = $("pm-status"), out = $("pm-out"), csvB = $("pm-csv");
    var NS = "http://www.w3.org/2000/svg", last = null, key = null;
    function sv(tag, attrs, text) { var e = doc.createElementNS(NS, tag); for (var k2 in attrs) e.setAttribute(k2, attrs[k2]); if (text !== undefined) e.textContent = text; return e; }
    function currentKey() { return ids.map(function (i) { return $(i).value; }).join("\u0001"); }
    function clear(msg) { last = null; key = null; out.hidden = true; csvB.disabled = true; status.textContent = msg; }
    function show() { var m = $("pm-method").value; $("pm-interval-wrap").style.display = m === "mm" || m === "wm" ? "block" : "none"; $("pm-cdmodel-wrap").style.display = m === "cd" ? "block" : "none"; $("pm-estimand-wrap").style.display = m === "wald" ? "block" : "none"; $("pm-tau-wrap").style.display = m === "wald" ? "block" : "none"; }
    function row(body, k2, label, v, text) { var tr = doc.createElement("tr"), th = doc.createElement("th"), td = doc.createElement("td"); th.scope = "row"; th.style.textTransform = "none"; th.textContent = label; td.setAttribute("data-key", k2); if (finite(v)) td.setAttribute("data-value", String(v)); td.textContent = text; tr.append(th, td); body.append(tr); }
    function draw(r) {
      var svg = $("pm-svg"), k = r.k, rowH = k > 30 ? 7 : k > 14 ? 11 : 16, W = 600, M = { l: 150, r: 20, t: 10, b: 44 }, H = M.t + M.b + rowH * (k + 2), i, zc = -qnorm((1 - r.level) / 2);
      svg.setAttribute("viewBox", "0 0 " + W + " " + H);
      var order = r.yi.map(function (y, j) { return j; }); if (!r.vi) order.sort(function (a, b) { return r.yi[a] - r.yi[b]; });
      var lo = Math.min(r.lb, Math.min.apply(null, r.yi)), hi = Math.max(r.ub, Math.max.apply(null, r.yi));
      if (r.vi) for (i = 0; i < k; i++) { lo = Math.min(lo, r.yi[i] - zc * Math.sqrt(r.vi[i])); hi = Math.max(hi, r.yi[i] + zc * Math.sqrt(r.vi[i])); }
      if (!(hi > lo)) { var spread = Math.max(1, Math.abs(lo) * 0.04); lo -= spread; hi += spread; } var pad = (hi - lo) * 0.04; lo -= pad; hi += pad;
      var sx = function (x) { return M.l + (x - lo) / (hi - lo) * (W - M.l - M.r); }, sy = function (j) { return M.t + rowH * (j + 0.5); };
      svg.replaceChildren(sv("title", {}, "Study values and the pooled median"));
      svg.append(sv("rect", { x: sx(r.lb).toFixed(2), y: M.t, width: Math.max(0.5, sx(r.ub) - sx(r.lb)).toFixed(2), height: rowH * (k + 2), fill: "currentColor", "fill-opacity": "0.1", "data-band": "interval", "data-from": String(r.lb), "data-to": String(r.ub) }));
      svg.append(sv("line", { x1: sx(r.est), x2: sx(r.est), y1: M.t, y2: M.t + rowH * (k + 2), stroke: "currentColor", "stroke-dasharray": "4 3", "data-line": "pooled", "data-value": String(r.est) }));
      var wmax = r.wi ? Math.max.apply(null, r.wi) : 1;
      order.forEach(function (j, pos) {
        if (rowH >= 11) svg.append(sv("text", { x: M.l - 8, y: sy(pos) + 3.5, "text-anchor": "end", "font-size": rowH >= 16 ? "10" : "8", fill: "currentColor" }, r.labels[j].length > 26 ? r.labels[j].slice(0, 25) + "…" : r.labels[j]));
        if (r.vi) { var s = zc * Math.sqrt(r.vi[j]); svg.append(sv("line", { x1: sx(r.yi[j] - s), x2: sx(r.yi[j] + s), y1: sy(pos), y2: sy(pos), stroke: "currentColor", "stroke-width": "1" })); }
        var c = sv("circle", { cx: sx(r.yi[j]).toFixed(2), cy: sy(pos).toFixed(2), r: (r.wi ? 2 + 3.5 * Math.sqrt(r.wi[j] / wmax) : 3).toFixed(2), fill: "currentColor", "data-study": String(j + 1), "data-x": String(r.yi[j]) });
        c.append(sv("title", {}, r.labels[j] + ": " + sigN(r.yi[j]))); svg.append(c);
      });
      var py = sy(k + 0.5); svg.append(sv("line", { x1: sx(r.lb), x2: sx(r.ub), y1: py, y2: py, stroke: "currentColor", "stroke-width": "2" }));
      svg.append(sv("rect", { x: (sx(r.est) - 5).toFixed(2), y: (py - 5).toFixed(2), width: 10, height: 10, fill: "currentColor", transform: "rotate(45 " + sx(r.est).toFixed(2) + " " + py.toFixed(2) + ")", "data-mark": "pooled" }));
      svg.append(sv("text", { x: M.l - 8, y: py + 3.5, "text-anchor": "end", "font-size": "10", "font-weight": "bold", fill: "currentColor" }, "Pooled"));
      var ax = H - M.b + 4; svg.append(sv("line", { x1: M.l, x2: W - M.r, y1: ax, y2: ax, stroke: "currentColor" }));
      var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / 5))), e = span / 5 / step; step *= e >= 5 ? 5 : e >= 2 ? 2 : 1;
      // Index ticks rather than repeatedly adding a step that may be smaller than one ULP.
      var start = Math.ceil(lo / step) * step, previousX = -Infinity;
      for (var tick = 0; tick < 32 && finite(step) && step > 0; tick++) {
        var t = start + tick * step; if (t > hi) break;
        var x = sx(t); if (!finite(x) || t < lo || !(x > previousX)) continue;
        var tv = Number(t.toPrecision(12)); if (Math.abs(tv - t) > step * 0.01) tv = t;
        svg.append(sv("line", { x1: x, x2: x, y1: ax, y2: ax + 5, stroke: "currentColor" }));
        svg.append(sv("text", { x: x, y: ax + 17, "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, String(tv))); previousX = x;
      }
      svg.append(sv("text", { x: (M.l + W - M.r) / 2, y: ax + 34, "text-anchor": "middle", "font-size": "11", fill: "currentColor" }, r.method === "wald" && r.log ? "log ratio of medians" : r.twoGroups || r.estimand === "difference_median" ? "Difference of medians" : "Median"));
      $("pm-figcap").textContent = "Study values" + (r.vi ? " with " + Math.round(r.level * 100) + "% intervals from their standard errors" : ", sorted" + (r.wi ? "; larger dots are larger studies" : "")) + ". Dashed line and diamond: the pooled estimate (" + sigN(r.est) + "); shaded band: its interval (" + sigN(r.lb) + " to " + sigN(r.ub) + ").";
    }
    function calculate() {
      var d, r, lt = $("pm-level").value.trim();
      key = currentKey();
      try {
        d = api.parse($("pm-data").value);
        if (/^\d+,\d+$/.test(lt)) refuse("Write the level with a decimal point, not a comma.");
        if (!NUM.test(lt)) refuse("The level must be a number above 0 and below 1 (0.95 for 95%).");
        r = api.analyse(d.rows, { method: $("pm-method").value, level: Number(lt), interval: $("pm-interval").value, cdModel: $("pm-cdmodel").value, estimand: $("pm-estimand").value, tau: $("pm-tau").value });
      } catch (e) { clear("Not calculated: " + (e.refusal ? e.message : "unexpected error (" + e.message + ").")); return null; }
      last = r;
      var body = $("pm-body"); body.replaceChildren();
      var names = { mm: "Median of medians", wm: "Weighted median of medians", cd: "Confidence distributions, " + (r.cdModel === "FE" ? "fixed effect" : "random effects"), wald: "Survival medians, inverse variance (" + r.tau + ")" };
      $("pm-cap").textContent = names[r.method] + ", " + r.k + (r.k === 1 ? " study" : " studies") + (r.twoGroups ? " (difference between two groups)" : "");
      row(body, "est", "Pooled " + (r.log ? "log ratio of medians" : r.twoGroups || r.estimand === "difference_median" ? "difference of medians" : "median"), r.est, sigN(r.est, 6));
      row(body, "lb", "Interval, lower limit", r.lb, sigN(r.lb, 6)); row(body, "ub", "Interval, upper limit", r.ub, sigN(r.ub, 6));
      row(body, "coverage", "Coverage of the interval", r.coverage, r.coverage === null ? "not known (see the note)" : (r.coverage * 100).toFixed(2) + "%" + (r.exact ? " (continuous-distribution benchmark)" : r.interval === "normal" || r.method === "cd" || r.method === "wald" ? " (nominal)" : ""));
      if (r.exact) { row(body, "r.ub", "Upper limit metamedian returns", r.R.ub, sigN(r.R.ub, 6)); row(body, "r.coverage", "Coverage of the interval metamedian returns", r.exact.rCoverage, (r.exact.rCoverage * 100).toFixed(2) + "% (continuous-distribution benchmark)"); }
      if (r.method === "cd") { row(body, "se", "Jackknife standard error", r.se, sigN(r.se, 5)); if (r.tausq !== null) row(body, "tausq", "Between-study variance (τ²)", r.tausq, sigN(r.tausq, 5)); }
      if (r.method === "wald") { row(body, "se", "Standard error", r.se, sigN(r.se, 5)); row(body, "tau2", "Between-study variance (τ²)", r.tau2, sigN(r.tau2, 5)); row(body, "I2", "I²", r.I2, r.I2.toFixed(1) + "%");
        if (r.log) { row(body, "ratio", "Pooled ratio of medians", Math.exp(r.est), sigN(Math.exp(r.est), 5)); row(body, "ratio.lb", "Ratio, lower limit", Math.exp(r.lb), sigN(Math.exp(r.lb), 5)); row(body, "ratio.ub", "Ratio, upper limit", Math.exp(r.ub), sigN(Math.exp(r.ub), 5)); } }
      var sb = $("pm-sbody"); sb.replaceChildren(); $("pm-wcol").textContent = r.wi ? "Weight (sample size)" : r.vi ? "Standard error" : "Weight";
      for (var i = 0; i < r.k; i++) { var tr = doc.createElement("tr"); [r.labels[i], sigN(r.yi[i], 6), r.wi ? String(r.wi[i]) : r.vi ? sigN(Math.sqrt(r.vi[i]), 5) : "1", r.source ? r.source[i] : r.scenario ? ({ C1: "confidence interval", C3: "median and variance", C4: "mean and SD", C5: "median and quartiles" })[r.scenario[i]] : "confidence interval"].forEach(function (t2, j) { var td = doc.createElement(j === 0 ? "th" : "td"); if (j === 0) { td.scope = "row"; td.style.textTransform = "none"; } if (j === 1) td.setAttribute("data-value", String(r.yi[i])); if (j === 2 && r.vi) td.setAttribute("data-value", String(Math.sqrt(r.vi[i]))); td.textContent = t2; tr.append(td); }); sb.append(tr); }
      draw(r);
      var notes = $("pm-notes"); notes.replaceChildren(); r.notes.forEach(function (t2) { var p = doc.createElement("p"); p.style.margin = ".2rem 0"; p.textContent = t2; notes.append(p); }); notes.hidden = !r.notes.length;
      $("pm-rcode").textContent = api.rCode(d.rows, d.columns, r);
      out.hidden = false; csvB.disabled = false; status.textContent = "Calculated for " + r.k + (r.k === 1 ? " study." : " studies.");
      return r;
    }
    function example() { var m = $("pm-method").value; $("pm-data").value = m === "wald" ? api.EXAMPLES.survival : m === "cd" ? api.EXAMPLES.quartiles : api.EXAMPLES.twoGroups; clear("Example loaded. Not calculated."); }
    $("pm-data").value = api.EXAMPLES.twoGroups; show();
    $("pm-run").addEventListener("click", calculate); $("pm-example").addEventListener("click", example);
    ids.forEach(function (i) { var el = $(i); el.addEventListener(el.tagName === "SELECT" ? "change" : "input", function () { if (i === "pm-method") show(); if (key !== null && key !== currentKey()) clear("Not calculated for the current input."); }); });
    csvB.addEventListener("click", function () {
      if (!last || key !== currentKey()) { clear("Not calculated for the current input."); return; }
      var url = global.URL.createObjectURL(new global.Blob([api.csv(last)], { type: "text/csv" })), a = doc.createElement("a"); a.href = url; a.download = "pooled-medians.csv"; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 0);
    });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }
  // Example data: from the data sets of the R package metamedian (generated from pool-medians-reference.json)
  api.EXAMPLES = { twoGroups: "", quartiles: "", survival: "" };
  /*EXAMPLES*/
  api.EXAMPLES = {"twoGroups":"study, n.g1, q1.g1, med.g1, q3.g1, mean.g1, sd.g1, n.g2, q1.g2, med.g2, q3.g2, mean.g2, sd.g2\nRaoufi Masoomeh (Arch. Aca EM), 29, NA, NA, NA, 1033.45, 1754.19, 351, NA, NA, NA, 216.38, 474.51\nWang Lang (J. Inf.), 65, 50.00, 84.0, 222.0, NA, NA, 274, 40.0, 60.0, 97.00, NA, NA\nYang Xia (CCM), 12, 38.75, 96.0, 415.5, NA, NA, 9, 63.0, 100.5, 2322.75, NA, NA\nGiacomelli Andrea (PHRS), 48, 106.70, 251.0, 392.0, NA, NA, 185, 59.0, 93.0, 182.20, NA, NA\nGoicoechea Marian (KINT), 11, NA, NA, NA, 57.00, 36.80, 25, NA, NA, NA, 85.00, 69.00\nZhang Fengqin (JMV), 8, 19.00, 27.0, 120.0, NA, NA, 25, 52.0, 83.0, 181.00, NA, NA\nZhang Fan  (Preprint), 17, 50.50, 104.5, 293.5, NA, NA, 31, 60.0, 83.0, 158.00, NA, NA\nChen Tao (BMJ), 113, 94.50, 189.0, 374.5, NA, NA, 161, 50.8, 84.0, 140.30, NA, NA\nZhou Fei (Lancet), 54, 19.50, 39.0, 151.0, NA, NA, 137, 12.5, 18.0, 52.10, NA, NA\nLi Lingli (Theranostics), 25, 124.00, 186.0, 300.0, NA, NA, 68, 40.8, 59.5, 116.00, NA, NA\nFu Lin  (Preprint), 34, 80.80, 180.5, 404.5, NA, NA, 166, 50.0, 79.5, 144.50, NA, NA\nYan Xisheng (JMV), 40, 107.50, 274.0, 643.0, NA, NA, 964, 48.0, 75.0, 139.75, NA, NA\nWang Kun (CID) Training cohort, 19, 69.00, 114.0, 196.0, NA, NA, 277, 35.0, 57.0, 91.00, NA, NA\nParanjpe Ishan (Preprint), 74, 139.00, 472.0, 940.0, NA, NA, 126, 84.0, 154.0, 319.00, NA, NA\nXie Jianfeng (Preprint) Training cohort, 155, 78.00, 137.0, 381.0, NA, NA, 144, 38.9, 90.5, 383.80, NA, NA\nXu Bo (J. Inf.), 28, 103.00, 137.0, 187.0, NA, NA, 117, 43.0, 83.0, 132.50, NA, NA\nWang Dawei (Crit. Care), 19, 87.00, 142.0, 325.0, NA, NA, 88, 53.0, 86.0, 121.00, NA, NA","quartiles":"study, n.g1, q1.g1, med.g1, q3.g1, mean.g1, sd.g1\nPersoons et al. 2001, 173, 2.00, 5, 9.0, NA, NA\nHenkel et al. 2004, 430, 3.00, 5, 10.0, NA, NA\nGrafe et al. 2004, 494, 3.00, 7, 12.0, NA, NA\nFann et al. 2005, 135, 0.26, 4, 8.5, NA, NA\nPicardi et al. 2005, 138, NA, NA, NA, 6.76, 5.87\nAzah et al. 2005, 180, NA, NA, NA, 5.91, 3.97\nMuramatsu et al. 2007, 116, 3.00, 7, 13.0, NA, NA\nStafford et al. 2007, 193, NA, NA, NA, 4.84, 5.67\nPatel et al. 2008, 299, 1.00, 4, 7.0, NA, NA\nThombs et al. 2008, 1006, 1.00, 3, 8.0, NA, NA\nLotrakul et al. 2008, 278, NA, NA, NA, 6.51, 4.30\nLamers et al. 2008, 104, 3.00, 5, 12.0, NA, NA\nOsorio et al. 2009, 177, 1.00, 5, 14.0, NA, NA\nRichardson et al. 2010, 377, 3.00, 7, 11.0, NA, NA\nvan Steenbergen-Weijenburg et al. 2010, 196, NA, NA, NA, 7.94, 6.50","survival":"study, n.g1, med.g1, med.ci.lb.g1, med.ci.ub.g1, med.ci.level.g1, n.g2, med.g2, med.ci.lb.g2, med.ci.ub.g2, med.ci.level.g2\nNCT00946712, 656, 10.90, 9.50, 12.00, 0.95, 657, 9.20, 8.70, 10.30, 0.95\nNCT01041781, 154, 11.40, 9.46, 14.06, 0.95, 158, 12.50, 9.36, 13.83, 0.95\nNCT01386385, 18, 27.60, 17.40, 27.60, 0.95, 13, 15.20, 6.60, 20.60, 0.95\nNCT01395758, 51, 6.80, 4.97, 10.70, 0.95, 45, 8.50, 6.37, 13.97, 0.95\nNCT01466660, 160, 27.86, 25.13, 32.85, 0.95, 159, 24.54, 20.57, 28.88, 0.95\nNCT01642251, 64, 10.30, 8.90, 12.00, 0.95, 64, 8.90, 8.30, 11.30, 0.95\nNCT01828112, 115, 18.10, 13.40, 23.90, 0.95, 116, 20.10, 11.90, 25.10, 0.95\nNCT01933932, 254, 8.70, 3.60, 16.80, 0.95, 256, 7.90, 3.80, 20.10, 0.95\nNCT01951586, 148, 10.70, 8.54, 12.35, 0.95, 78, 10.90, 9.26, 15.54, 0.95\nNCT02008227, 425, 13.80, 11.80, 15.70, 0.95, 425, 9.60, 8.60, 11.20, 0.95\nNCT02041533, 211, 14.36, 11.60, 17.45, 0.95, 212, 13.21, 10.68, 17.08, 0.95\nNCT02151981, 279, 26.80, 23.50, 31.50, 0.95, 140, 22.50, 20.20, 28.80, 0.95"};
  /*END EXAMPLES*/

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmPoolMedians = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
