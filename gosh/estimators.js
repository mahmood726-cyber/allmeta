/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* GOSH with other tau^2 estimators: every non-empty subset refitted with REML, ML, PM, EB, HE, SJ, HS or HSk,
 * as metafor::gosh(rma(yi, sei = sei, method = M, control = CONTROL)) does for k <= 15 (exact enumeration).
 *
 * The page's own scatter, summary cards, summary panel, exports and _almLastGosh() stay fixed-effect /
 * DerSimonian-Laird exactly as before; this optional panel is separate and only runs when asked.
 *
 * Per subset (metafor 4.8 rma.uni, intercept-only, i2def "1"):
 *   QE  = max(0, sum w (y - muFE)^2), w = 1/v                      (fixed-effect Q, for every estimator)
 *   vt  = (k - 1) / (sum w - sum w^2 / sum w)                        (typical within-study variance)
 *   I2  = 100 tau2 / (vt + tau2),  H2 = tau2 / vt + 1,  estimate = sum y/(v+tau2) / sum 1/(v+tau2)
 *   k = 1: tau2 = 0, QE = 0, I2 = 0, H2 = 1, estimate = y (rma's "k1" method).
 * tau2: HE, SJ, HS and PM come from the audited shared/ma-core.js (PM: root of the generalised Q to machine
 * precision). HSk is (k/(k-1) QE - k) / sum w, truncated at 0, as metafor. ML, REML and EB use metafor's own
 * Fisher scoring, replicated step for step: start at max(0, HE), step (score / information), step halving while
 * tau2 + step < 0, stop when |change| <= max(threshold, 16 eps (tau2 + max v)) (scale-aware floor), fail after maxiter; then ML/REML's ll0check (tau2 set to 0 when the
 * likelihood at 0 is higher by more than tol and tau2 > threshold).
 *
 * Failed fits. metafor::gosh records NA for a subset whose rma() call stops: Fisher scoring that does not converge
 * (ML, REML, EB), or a PM root above tau2.max = max(100, 10 * mad(yi)^2) ("Value of 'tau2.max' too low"). With
 * mirrorNA (the default) the page records NA for exactly those subsets, as metafor. Without it the page reports the
 * fit anyway: the PM root itself, and for non-converged ML/REML/EB the ma-core estimate (global REML search, guarded
 * ML, PM for EB, which metafor documents as equal to EB without moderators); such rows are flagged in the CSV.
 * On large scales (tau2 + vi ~ 1e5 and up) metafor's absolute threshold is below a step's rounding noise, so rma() can
 * fail to converge on a subset by an ulp-level oscillation; the page stops at that noise floor and fits such subsets
 * (equal to R's fit of the same subset on a smaller scale), so its NA pattern can differ from R's there.
 *
 * Order: subsets sorted by size, ties in expand.grid order (study 1 varies fastest), i.e. metafor's res/incl order.
 * Usable as a browser global (window.AlmGoshEstimators, needs AlmMaCore loaded first) and as a CommonJS module.
 */
(function (root) {
  'use strict';
  var Core = root.AlmMaCore || (typeof require === 'function' ? require('../shared/ma-core.js') : null);
  var METHODS = ['REML', 'ML', 'PM', 'EB', 'HE', 'SJ', 'HS', 'HSk'];
  var LABELS = { REML: 'Restricted maximum likelihood (REML, metafor default)', ML: 'Maximum likelihood (ML)', PM: 'Paule-Mandel (PM)',
    EB: 'Empirical Bayes (EB)', HE: 'Hedges (HE)', SJ: 'Sidik-Jonkman (SJ)', HS: 'Hunter-Schmidt (HS)', HSk: 'Hunter-Schmidt, small-sample (HSk)' };
  var CONTROL = { threshold: 1e-10, tol: 1e-10, maxiter: 1000 };
  var MAX_K = 15, MIN_K = 3;
  var RES_COLUMNS = ['k', 'QE', 'I2', 'H2', 'tau2', 'tau', 'estimate'];
  var STATS = ['mean', 'min', 'q1', 'median', 'q3', 'max'];

  function median(a) {
    var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length, h = n >> 1;
    return n % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }
  // R mad(): 1.4826 * median(|x - median(x)|).
  function mad(a) { var m = median(a); return 1.4826 * median(a.map(function (x) { return Math.abs(x - m); })); }

  // Generalised Q at tau2 (metafor .QE.func, intercept only, on mean-centred y).
  function qGen(yc, v, t) {
    var sw = 0, swy = 0, i, n = yc.length;
    for (i = 0; i < n; i++) { var w = 1 / (v[i] + t); sw += w; swy += w * yc[i]; }
    var mu = swy / sw, q = 0;
    for (i = 0; i < n; i++) { var r = yc[i] - mu; q += r * r / (v[i] + t); }
    return q;
  }
  function logLik(yc, v, t, reml) {
    var n = yc.length, sw = 0, swy = 0, sl = 0, i;
    for (i = 0; i < n; i++) { var w = 1 / (v[i] + t); sw += w; swy += w * yc[i]; sl += Math.log(v[i] + t); }
    var mu = swy / sw, rss = 0;
    for (i = 0; i < n; i++) { var r = yc[i] - mu; rss += r * r / (v[i] + t); }
    return reml ? -0.5 * (n - 1) * Math.log(2 * Math.PI) - 0.5 * sl - 0.5 * Math.log(sw) - 0.5 * rss
      : -0.5 * n * Math.log(2 * Math.PI) - 0.5 * sl - 0.5 * rss;
  }
  // metafor 4.8 rma.uni Fisher scoring for ML / REML / EB (intercept only), from tau2.init = max(0, HE).
  function fisher(yc, v, method, start, control) {
    var n = yc.length, tau2 = Math.max(0, start), change = Infinity, iter = 0, conv = true, i; // always take the first step, as rma() (change = threshold + 1 there is always above its threshold)
    // Stop at |change| <= threshold, as metafor, but never ask for less than the rounding noise of a step. A step is
    // (score / information) with score and information sums of 1/(v + tau2) powers, so its rounding error is about
    // eps (tau2 + max v): on large-scale effects (tau2 or v ~ 1e5 and up) that exceeds 1e-10 and the absolute rule
    // alone makes a converged fit alternate by an ulp or so until maxiter, and the subset is dropped. The floor
    // 16 eps (tau2 + max v) is below 1e-10 whenever tau2 + max v < 2.8e4, so on ordinary scales the rule is metafor's.
    var vmax = 0; for (i = 0; i < n; i++) if (v[i] > vmax) vmax = v[i];
    var tol = function () { return Math.max(control.threshold, 16 * Number.EPSILON * (tau2 + vmax)); };
    while (change > tol()) {
      iter++;
      var old = tau2, sw = 0, sw2 = 0, sw3 = 0, swy = 0;
      for (i = 0; i < n; i++) { var w = 1 / (v[i] + tau2); sw += w; sw2 += w * w; sw3 += w * w * w; swy += w * yc[i]; }
      var mu = swy / sw, ypp = 0, rss = 0;
      for (i = 0; i < n; i++) { var wi = 1 / (v[i] + tau2), r = yc[i] - mu; ypp += wi * wi * r * r; rss += wi * r * r; }
      var adj;
      if (method === 'ML') adj = (ypp - sw) / sw2;
      else if (method === 'REML') { var trP = sw - sw2 / sw, a = sw2 / sw; adj = (ypp - trP) / (sw2 - 2 * sw3 / sw + a * a); }
      else adj = (rss * n / (n - 1) - n) / sw;
      if (Number.isNaN(adj)) adj = 0;
      while (tau2 + adj < 0) adj = adj / 2;
      tau2 = tau2 + adj;
      change = Math.abs(old - tau2);
      if (iter > control.maxiter) { conv = false; break; }
    }
    if (!(change <= tol()) && conv) conv = false; // NaN change: rma() stops later on non-finite weights
    if (conv && (method === 'ML' || method === 'REML')) {
      var reml = method === 'REML';
      if (logLik(yc, v, 0, reml) - logLik(yc, v, tau2, reml) > control.tol && tau2 > control.threshold) tau2 = 0;
    }
    return { tau2: Math.max(0, tau2), conv: conv, iter: iter };
  }

  // One subset. y, v: plain arrays. Returns {k, QE, I2, H2, tau2, estimate, rFails, reason, iter}.
  // rFails: metafor's rma() would stop for this subset (gosh records NA); the numbers are the page's fit regardless.
  function fitSubset(y, v, method, control) {
    control = control || CONTROL;
    var n = y.length;
    if (n === 1) return { k: 1, QE: 0, I2: 0, H2: 1, tau2: 0, estimate: y[0], rFails: false, reason: '', iter: 0 };
    var c = 0, i;
    for (i = 0; i < n; i++) c += y[i];
    c /= n;
    var yc = new Array(n), sw = 0, cross = 0, swy = 0;
    for (i = 0; i < n; i++) { yc[i] = y[i] - c; var w = 1 / v[i]; cross += w * sw; sw += w; swy += w * yc[i]; }
    var muFE = swy / sw, QE = 0;
    for (i = 0; i < n; i++) { var r = yc[i] - muFE; QE += r * r / v[i]; }
    QE = Math.max(0, QE);
    var vt = (n - 1) / (2 * (cross / sw)), tau2, rFails = false, reason = '', iter = 0;
    if (method === 'HE') tau2 = Core.tau2HE(y, v);
    else if (method === 'SJ') tau2 = Core.tau2SJ(y, v);
    else if (method === 'HS') tau2 = Core.tau2HS(y, v);
    else if (method === 'HSk') tau2 = Math.max(0, (n / (n - 1) * QE - n) / sw);
    else if (method === 'PM') {
      tau2 = Core.tau2PM(y, v);
      var tmax = Math.max(100, 10 * Math.pow(mad(y), 2));
      if (!(qGen(yc, v, 0) < n - 1) && qGen(yc, v, tmax) > n - 1) { rFails = true; reason = "PM root above tau2.max = max(100, 10*mad(yi)^2): rma() stops (Value of 'tau2.max' too low)"; }
    } else if (method === 'ML' || method === 'REML' || method === 'EB') {
      var f = fisher(yc, v, method, Core.tau2HE(y, v), control);
      iter = f.iter; tau2 = f.tau2;
      if (!f.conv) {
        rFails = true; reason = 'Fisher scoring did not converge in ' + control.maxiter + ' iterations: rma() stops';
        tau2 = method === 'REML' ? Core.tau2REML(y, v) : method === 'ML' ? Core.tau2ML(y, v) : Core.tau2PM(y, v);
      }
    } else throw new Error('Unknown estimator ' + method);
    var a = 0, b = 0;
    for (i = 0; i < n; i++) { var u = 1 / (v[i] + tau2); a += u * y[i]; b += u; }
    return { k: n, QE: QE, I2: 100 * tau2 / (vt + tau2), H2: tau2 / vt + 1, tau2: tau2, estimate: a / b, rFails: rFails, reason: reason, iter: iter };
  }

  function popcount(x) { var c = 0; while (x) { x &= x - 1; c++; } return c; }
  function validate(te, se) {
    var k = te.length;
    if (!Number.isInteger(k) || k < MIN_K || k > MAX_K) throw new Error('Exact enumeration with these estimators needs ' + MIN_K + ' to ' + MAX_K + ' studies; found ' + k + '.');
    if (!se || se.length !== k) throw new Error('se must have the same length as te');
    for (var i = 0; i < k; i++) {
      if (typeof te[i] !== 'number' || !Number.isFinite(te[i])) throw new Error('Non-finite effect at row ' + (i + 1) + '.');
      if (typeof se[i] !== 'number' || !Number.isFinite(se[i]) || !(se[i] > 0) || !(se[i] * se[i] > 0) || !Number.isFinite(1 / (se[i] * se[i]))) throw new Error('SE at row ' + (i + 1) + ' is outside the supported numerical range.');
    }
  }
  // All 2^k - 1 subsets in metafor gosh order. opts: {mirrorNA (default true), control}.
  function enumerate(te, se, method, opts) {
    opts = opts || {};
    if (METHODS.indexOf(method) < 0) throw new Error('Unknown estimator ' + method);
    validate(te, se);
    var control = opts.control || CONTROL, mirror = opts.mirrorNA !== false;
    var t0 = (typeof performance !== 'undefined' ? performance : Date).now();
    var k = te.length, total = Math.pow(2, k) - 1, v = se.map(function (s) { return s * s; });
    var order = [];
    for (var size = 1; size <= k; size++) for (var m = 1; m <= total; m++) if (popcount(m) === size) order.push(m);
    var out = { method: method, k: k, n: total, mirrorNA: mirror, control: control,
      mask: new Uint32Array(total), size: new Uint8Array(total), QE: new Float64Array(total), I2: new Float64Array(total), H2: new Float64Array(total),
      tau2: new Float64Array(total), estimate: new Float64Array(total), fit: new Uint8Array(total), rFails: new Uint8Array(total), reasons: {}, nFit: 0, nRFails: 0, iterMax: 0 };
    for (var r = 0; r < total; r++) {
      var mask = order[r], ys = [], vs = [];
      for (var j = 0; j < k; j++) if (mask & (1 << j)) { ys.push(te[j]); vs.push(v[j]); }
      var f = fitSubset(ys, vs, method, control);
      out.mask[r] = mask; out.size[r] = f.k;
      if (f.iter > out.iterMax) out.iterMax = f.iter;
      if (f.rFails) { out.rFails[r] = 1; out.nRFails++; out.reasons[f.reason] = (out.reasons[f.reason] || 0) + 1; }
      var ok = [f.QE, f.I2, f.H2, f.tau2, f.estimate].every(Number.isFinite);
      if (!ok || (f.rFails && mirror)) { out.QE[r] = out.I2[r] = out.H2[r] = out.tau2[r] = out.estimate[r] = NaN; continue; }
      out.fit[r] = 1; out.nFit++;
      out.QE[r] = f.QE; out.I2[r] = f.I2; out.H2[r] = f.H2; out.tau2[r] = f.tau2; out.estimate[r] = f.estimate;
    }
    out.fullFails = out.rFails[total - 1] === 1; // rma() on all studies stops: metafor::gosh() cannot start
    out.ms = (typeof performance !== 'undefined' ? performance : Date).now() - t0;
    return out;
  }

  // R mean.default (sum/n plus the mean-residual correction) and quantile type 7.
  function rmean(a) {
    var n = a.length, s = 0, t = 0, i;
    for (i = 0; i < n; i++) s += a[i];
    var m = s / n;
    for (i = 0; i < n; i++) t += a[i] - m;
    return m + t / n;
  }
  function q7(s, p) { var h = (s.length - 1) * p, lo = Math.floor(h); return lo + 1 >= s.length ? s[s.length - 1] : s[lo] + (h - lo) * (s[lo + 1] - s[lo]); }
  function column(res, c) {
    var out = [];
    for (var r = 0; r < res.n; r++) {
      if (c === 'k') { out.push(res.size[r]); continue; } // gosh sets k from the inclusion matrix, so it is never NA
      if (!res.fit[r]) continue;
      out.push(c === 'tau' ? Math.sqrt(res.tau2[r]) : res[c][r]);
    }
    return out;
  }
  // print.gosh.rma: mean, min, quartiles (type 7), max of each res column, na.rm = TRUE.
  function summary(res) {
    if (!res.nFit) throw new Error('All model fits failed.');
    return RES_COLUMNS.map(function (c) {
      var a = column(res, c), s = a.slice().sort(function (x, y) { return x - y; });
      return { key: c, stats: { mean: rmean(a), min: s[0], q1: q7(s, 0.25), median: q7(s, 0.5), q3: q7(s, 0.75), max: s[s.length - 1] } };
    });
  }
  function cell(x) { return Number.isFinite(x) ? String(x) : 'NA'; }
  function csvRes(res) {
    var lines = ['row,' + RES_COLUMNS.join(',') + ',metafor_rma_fails'];
    for (var r = 0; r < res.n; r++) {
      var t = res.fit[r] ? res.tau2[r] : NaN;
      lines.push((r + 1) + ',' + [res.size[r], res.QE[r], res.I2[r], res.H2[r], t, Math.sqrt(t), res.estimate[r]].map(cell).join(',') + ',' + (res.rFails[r] ? 'TRUE' : 'FALSE'));
    }
    return lines.join('\n') + '\n';
  }
  function csvIncl(res) {
    var head = ['row'];
    for (var j = 1; j <= res.k; j++) head.push(String(j));
    var lines = [head.join(',')];
    for (var r = 0; r < res.n; r++) {
      var cells = [String(r + 1)];
      for (j = 0; j < res.k; j++) cells.push(res.mask[r] & (1 << j) ? 'TRUE' : 'FALSE');
      lines.push(cells.join(','));
    }
    return lines.join('\n') + '\n';
  }
  function rCall(te, se, method, control) {
    if (!control) {
      // metafor compares the absolute tau^2 step with threshold, so with large-unit effects it would leave subsets NA that
      // the page fits. Scale it by range(yi)^2 or max(sei^2); unit-scale data keep CONTROL. tol is not scaled: metafor
      // also uses it to compare the ML/REML log-likelihood with tau^2 = 0, which does not grow with the units (Codex #859).
      var r2 = Math.pow(Math.max.apply(null, te) - Math.min.apply(null, te), 2), S = Math.max(1, r2, Math.pow(Math.max.apply(null, se), 2));
      var t = isFinite(S) ? Number((1e-10 * S).toPrecision(3)) : CONTROL.threshold;
      control = { threshold: t, tol: CONTROL.tol, maxiter: CONTROL.maxiter };
    }
    var vec = function (a) { return 'c(' + a.map(function (x) { return String(x); }).join(', ') + ')'; };
    return 'library(metafor)\n' +
      'dat <- data.frame(yi = ' + vec(te) + ',\n                  sei = ' + vec(se) + ')\n' +
      'fit <- rma(yi, sei = sei, data = dat, method = "' + method + '",\n' +
      '           control = list(threshold = ' + control.threshold + ', tol = ' + control.tol + ', maxiter = ' + control.maxiter + '))\n' +
      'sav <- gosh(fit)\nsav            # summary (print.gosh.rma)\nhead(sav$res)  # k, QE, I2, H2, tau2, tau, estimate per subset\nplot(sav)      # estimate vs I2\n';
  }

  var api = { METHODS: METHODS, LABELS: LABELS, CONTROL: CONTROL, MAX_K: MAX_K, MIN_K: MIN_K, RES_COLUMNS: RES_COLUMNS, STATS: STATS,
    fitSubset: fitSubset, fisher: fisher, enumerate: enumerate, summary: summary, csvRes: csvRes, csvIncl: csvIncl, rCall: rCall, mad: mad };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmGoshEstimators = api;
})(typeof window !== 'undefined' ? window : globalThis);
