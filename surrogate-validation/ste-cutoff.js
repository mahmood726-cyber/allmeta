/* surrogate-validation/ste-cutoff.js -- how large must a surrogate effect be? Three cut-offs, side by side.
 *
 * Input: the page's trials {label, s, f, seF}, plus the direction of benefit for each outcome.
 * Internally Y = surrogate effect and F = final effect, both turned so that LARGER = MORE BENEFIT.
 * D = 1 when the trial's own final-outcome result is a statistically significant benefit: F / seF > 1.96 (two-sided 5%).
 *
 * 1. ROC cut-off (Zhu et al., BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02846-9). Nonparametric AUC with the
 *    DeLong 95% interval; cut-off = the threshold with the largest Youden index. Thresholds are midpoints between
 *    neighbouring observed effects, as in R's pROC, so AUC, interval and cut-offs equal pROC's.
 * 2. Model cut-off (this page). Same aim as 1 (largest Youden index for D) but D is not dichotomised first.
 *    Random-effects meta-regression F_i = a + b Y_i + u_i + e_i, u ~ N(0, tau2) (REML), e_i ~ N(0, seF_i^2) gives
 *    p(y) = P(D = 1 | y) = mean_j Phi((a + b y - 1.96 seF_j) / sqrt(tau2 + seF_j^2)).
 *    The Youden index is largest when "predict benefit" is said exactly where p(y) exceeds the prevalence P(D = 1)
 *    (a trial at y adds p/pi to sensitivity and (1-p)/(1-pi) to the false-positive rate; the two balance at p = pi).
 *    p is increasing when b > 0, so the cut-off is the single root of p(y) = mean_i p(Y_i). Refused when b <= 0.
 * 3. Prediction-limit threshold (Burzykowski & Buyse 2006): the smallest y whose 95% prediction interval for the TRUE
 *    final effect of a new trial excludes no effect: a + b y - t(k-2) sqrt(tau2 + var(a + b y)) = 0. It asks
 *    for some true benefit, not for a significant trial, and does not aim at the Youden index.
 *
 * Pure and dual mode. Browser global: window.AlmSteCutoff.
 */
(function (global) {
  "use strict";
  var Z = 1.959963984540054;

  // Standard normal distribution function: series for |x| < 3, Lentz continued fraction for the tail (rel. error ~1e-15).
  function pnorm(x) {
    if (x !== x) return NaN;
    var a = Math.abs(x), d = Math.exp(-a * a / 2) / 2.5066282746310002, p;
    if (a > 38.6) p = 0;
    else if (a < 3) { var t = a, s = a, n = 1; while (Math.abs(t) > 1e-17 * Math.abs(s) && n < 400) { t *= a * a / (2 * n + 1); s += t; n++; } p = 0.5 - d * s; }
    else { var f = 0; for (var i = 120; i > 0; i--) f = i / (a + f); p = d / (a + f); }
    return x > 0 ? 1 - p : p;
  }
  // Student t distribution function through the regularised incomplete beta function, and its inverse by bisection.
  function lgamma(x) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    var y = x, t = x + 5.5, s = 1.000000000190015; t -= (x + 0.5) * Math.log(t);
    for (var j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function tUpper(t, df) {   // P(T > t), t >= 0
    var x = df / (df + t * t), a = df / 2, b = 0.5, flip = x > (a + 1) / (a + b + 2);
    var A = flip ? b : a, B = flip ? a : b, X = flip ? 1 - x : x;
    if (X <= 0) return flip ? 0.5 : 0;
    var qab = A + B, c = 1, d = 1 - qab * X / (A + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; var h = d;
    for (var m = 1; m < 500; m++) {
      var aa = m * (B - m) * X / ((A + 2 * m - 1) * (A + 2 * m));
      d = 1 + aa * d; c = 1 + aa / c; d = 1 / (d || 1e-300); h *= d * c;
      aa = -(A + m) * (qab + m) * X / ((A + 2 * m) * (A + 2 * m + 1));
      d = 1 + aa * d; c = 1 + aa / c; d = 1 / (d || 1e-300); var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    var I = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + A * Math.log(X) + B * Math.log(1 - X)) * h / A;
    return 0.5 * (flip ? 1 - I : I);
  }
  function qt975(df) {
    var lo = 0, hi = 20; for (var i = 0; i < 100; i++) { var m = (lo + hi) / 2; if (tUpper(m, df) > 0.025) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  function sum(a) { for (var s = 0, i = 0; i < a.length; i++) s += a[i]; return s; }

  // AUC (ties count one half), DeLong variance, and every threshold's sensitivity and specificity.
  function roc(y, d) {
    var pos = [], neg = [], i, j;
    for (i = 0; i < y.length; i++) (d[i] ? pos : neg).push(y[i]);
    var m = pos.length, n = neg.length;
    if (!m || !n) return null;
    var v10 = pos.map(function () { return 0; }), v01 = neg.map(function () { return 0; });
    for (i = 0; i < m; i++) for (j = 0; j < n; j++) {
      var g = pos[i] > neg[j] ? 1 : pos[i] === neg[j] ? 0.5 : 0; v10[i] += g / n; v01[j] += g / m;
    }
    var auc = sum(v10) / m;
    function vr(a) { var s = 0; a.forEach(function (x) { s += (x - auc) * (x - auc); }); return s / (a.length - 1); }
    var v = m > 1 && n > 1 ? vr(v10) / m + vr(v01) / n : null, se = v == null ? null : Math.sqrt(v);
    var u = y.slice().sort(function (a, b) { return a - b; }).filter(function (x, q, arr) { return !q || x !== arr[q - 1]; });
    var cuts = [-Infinity]; for (i = 1; i < u.length; i++) cuts.push((u[i - 1] + u[i]) / 2); cuts.push(Infinity);
    var pts = cuts.map(function (c) {
      var tp = 0, tn = 0; pos.forEach(function (x) { if (x > c) tp++; }); neg.forEach(function (x) { if (x < c) tn++; });
      return { cut: c, sens: tp / m, spec: tn / n, score: tp * n + tn * m };   // integer score: exact ties
    });
    var top = Math.max.apply(null, pts.map(function (p) { return p.score; }));
    return { auc: auc, se: se, ci: se == null ? null : [Math.max(0, auc - Z * se), Math.min(1, auc + Z * se)],
      nPos: m, nNeg: n, points: pts, best: pts.filter(function (p) { return p.score === top; }), youden: top / (m * n) - 1 };
  }

  // Weighted regression at a given tau2; x is centred for stability.
  function wls(y, f, v, tau2) {
    var k = y.length, w = [], sw = 0, sx = 0, sf = 0, i;
    for (i = 0; i < k; i++) { w[i] = 1 / (v[i] + tau2); sw += w[i]; sx += w[i] * y[i]; sf += w[i] * f[i]; }
    var mx = sx / sw, mf = sf / sw, sxx = 0, sxf = 0;
    for (i = 0; i < k; i++) { var dx = y[i] - mx; sxx += w[i] * dx * dx; sxf += w[i] * dx * (f[i] - mf); }
    var b = sxf / sxx, rss = 0;
    for (i = 0; i < k; i++) { var e = f[i] - mf - b * (y[i] - mx); rss += w[i] * e * e; }
    var ld = 0; for (i = 0; i < k; i++) ld -= Math.log(w[i]);
    return { a: mf - b * mx, b: b, mx: mx, mf: mf, sw: sw, sxx: sxx, nll: 0.5 * (ld + Math.log(sw) + Math.log(sxx) + rss) };
  }
  // REML tau2 of the meta-regression: grid on a log scale (including 0), then golden-section search. The likelihood of a
  // single variance can have more than one peak, which is why the whole range is scanned first.
  function reml(y, f, v) {
    var k = y.length, mf = sum(f) / k, vf = 0, i;
    for (i = 0; i < k; i++) vf += (f[i] - mf) * (f[i] - mf);
    var top = 10 * (vf / (k - 1)) + 1e-300, vm = Math.min.apply(null, v), lo0 = Math.log(Math.min(vm, top) * 1e-6), hi0 = Math.log(top);
    var obj = function (t) { return wls(y, f, v, t).nll; }, G = 60, best = -1, bv = obj(0);
    for (i = 0; i <= G; i++) { var o = obj(Math.exp(lo0 + (hi0 - lo0) * i / G)); if (o < bv) { bv = o; best = i; } }
    if (best < 0) return 0;
    var h = (hi0 - lo0) / G, l = lo0 + h * (best - 1), r = lo0 + h * (best + 1), g = (Math.sqrt(5) - 1) / 2;
    // solve the score equation (derivative) by bisection when it changes sign: reaches full precision, golden section cannot
    function score(lt) {
      var t = Math.exp(lt), q = wls(y, f, v, t), s1 = 0, s2 = 0, s3 = 0, s4 = 0, j;
      for (j = 0; j < k; j++) { var w = 1 / (v[j] + t), dx = y[j] - q.mx, e = f[j] - q.mf - q.b * dx; s1 += w; s2 += w * w / q.sw; s3 += w * w * dx * dx / q.sxx; s4 += w * w * e * e; }
      return s1 - s2 - s3 - s4;   // 2 d(nll)/d(tau2)
    }
    if (score(l) < 0 && score(r) > 0) {
      for (i = 0; i < 200 && r - l > 1e-15 * Math.abs(l); i++) { var m = (l + r) / 2; if (score(m) < 0) l = m; else r = m; }
    } else for (i = 0; i < 100; i++) { var c = r - g * (r - l), d = l + g * (r - l); if (obj(Math.exp(c)) < obj(Math.exp(d))) r = d; else l = c; }
    return Math.exp((l + r) / 2);
  }

  function prob(fit, se, y) {
    var m = fit.a + fit.b * y, s = 0;
    for (var j = 0; j < se.length; j++) s += pnorm((m - Z * se[j]) / Math.sqrt(fit.tau2 + se[j] * se[j]));
    return s / se.length;
  }
  function modelCut(y, f, se) {
    var v = se.map(function (x) { return x * x; }), t2 = reml(y, f, v), q = wls(y, f, v, t2);
    var fit = { a: q.a, b: q.b, tau2: t2, mx: q.mx, mf: q.mf, sw: q.sw, sxx: q.sxx, seB: Math.sqrt(1 / q.sxx) };
    if (!(fit.b > 0)) return { fit: fit, cut: null };
    var p = y.map(function (x) { return prob(fit, se, x); }), pi = sum(p) / p.length;
    var lo = Math.min.apply(null, y), hi = Math.max.apply(null, y);   // p(lo) <= mean p <= p(hi)
    for (var i = 0; i < 200 && hi - lo > 1e-14 * (Math.abs(lo) + Math.abs(hi)); i++) { var m = (lo + hi) / 2; if (prob(fit, se, m) < pi) lo = m; else hi = m; }
    var c = (lo + hi) / 2, tp = 0, fp = 0;
    p.forEach(function (x, j) { if (y[j] >= c) { tp += x; fp += 1 - x; } });
    var sens = tp / sum(p), spec = 1 - fp / (p.length - sum(p));
    return { fit: fit, cut: c, prevalence: pi, sens: sens, spec: spec, youden: sens + spec - 1, p: p };
  }
  // Prediction-limit threshold: smallest y above which the lower 95% prediction limit stays > 0. Null if there is none.
  function limitCut(fit, k) {
    if (k < 3 || !(fit.b > 0)) return null;
    var t = qt975(k - 2), A = fit.b * fit.b - t * t / fit.sxx, m = fit.mf, B = 2 * fit.b * m, C = m * m - t * t * (fit.tau2 + 1 / fit.sw);
    if (!(A > 0)) return null;   // slope not significant: the lower limit never stays above zero
    var disc = Math.max(0, B * B - 4 * A * C);
    return fit.mx + (-B + Math.sqrt(disc)) / (2 * A);
  }

  function analyze(input) {
    var pairs = input && input.pairs, sg = input && input.surrogateBenefit, fg = input && input.finalBenefit;
    if (!Array.isArray(pairs)) return { ok: false, error: "no trials" };
    if (["lower", "higher"].indexOf(sg) < 0 || ["lower", "higher"].indexOf(fg) < 0) return { ok: false, error: "say for each outcome whether lower or higher effects mean benefit" };
    for (var i = 0; i < pairs.length; i++) { var p = pairs[i]; if (!p || ![p.s, p.f, p.seF].every(function (x) { return typeof x === "number" && isFinite(x); }) || !(p.seF > 0)) return { ok: false, error: "row " + (i + 1) + " is not three finite numbers with a positive SE" }; }
    var k = pairs.length;
    if (k < 5) return { ok: false, error: "at least 5 trials are needed for a cut-off" };
    var ss = sg === "lower" ? -1 : 1, fs = fg === "lower" ? -1 : 1;
    var y = pairs.map(function (p) { return ss * p.s; }), f = pairs.map(function (p) { return fs * p.f; }), se = pairs.map(function (p) { return p.seF; });
    if (y.every(function (x) { return x === y[0]; })) return { ok: false, error: "all surrogate effects are equal" };
    var d = f.map(function (x, j) { return x / se[j] > Z ? 1 : 0; });
    var r = roc(y, d), m = modelCut(y, f, se), lim = limitCut(m.fit, k);
    if (![m.fit.a, m.fit.b, m.fit.tau2].every(isFinite)) return { ok: false, error: "numerical range exceeded; rescale the effects" };
    var back = function (c) { return c == null ? null : ss * c; };
    return { ok: true, k: k, surrogateBenefit: sg, finalBenefit: fg, sign: ss, status: d, nBenefit: sum(d),
      roc: r && { auc: r.auc, se: r.se, ci: r.ci, youden: r.youden, best: r.best.map(function (b) { return { cut: back(b.cut), sens: b.sens, spec: b.spec }; }) },
      model: { cut: back(m.cut), slope: m.fit.b, intercept: m.fit.a, tau2: m.fit.tau2, prevalence: m.prevalence == null ? null : m.prevalence, sens: m.cut == null ? null : m.sens, spec: m.cut == null ? null : m.spec, youden: m.cut == null ? null : m.youden },
      limit: { cut: back(lim) } };
  }

  var api = { analyze: analyze, _roc: roc, _modelCut: modelCut, _limitCut: limitCut, _reml: reml, _pnorm: pnorm, _qt975: qt975 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSteCutoff = api;
})(typeof window !== "undefined" ? window : globalThis);
