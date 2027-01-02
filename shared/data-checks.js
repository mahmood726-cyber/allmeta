/* shared/data-checks.js - finds mistakes in extracted meta-analysis data before they are pooled.
 * Pure checks on plain study records; no DOM. Each finding is { severity, code, rows (1-based), msg }.
 *
 *  binary      {label, ev1, n1, ev0, n0}      EVENTS_GT_TOTAL, NEGATIVE_COUNT, FRACTIONAL_COUNT, IDENTICAL_ARMS,
 *                                              DUPLICATE_STUDY, ARMS_SWAPPED, EFFECT_OUTLIER
 *  continuous  {label, m1, sd1, n1, m0, sd0, n0, integerScale?}   SD_NOT_POSITIVE, SD_TOO_SMALL (SE entered as SD?),
 *                                              GRIM (mean impossible for n whole-number scores), IDENTICAL_ARMS, DUPLICATE_STUDY
 *  effect-ci   {label, est, lo, hi, p?, ratio?}   CI_ASYMMETRIC, P_MISMATCH, CI_NOT_AROUND_ESTIMATE
 *  effect-se   {label, est, se, ratio?}   DUPLICATE_STUDY (same estimate and SE as an earlier row), SE_SCALE_ODD (an SE far smaller or
 *                                              larger than the others: SD, variance or a digit slip?), EFFECT_OUTLIER (up to 200 rows)
 *
 * Standing limits (also in the README of the benchmark): these tests catch errors that leave a trace in the numbers.
 * A wrong but plausible number is not detectable here. EFFECT_OUTLIER and SD_TOO_SMALL are flags to look at, not proof.
 * The leave-one-out outlier test needs shared/ma-core.js (window.AlmMaCore / require).
 */
(function (global) {
  'use strict';
  var core = (typeof require === 'function' && typeof module !== 'undefined') ? require('./ma-core.js') : (global.MaCore || global.AlmMaCore);
  function f(sev, code, rows, msg) { return { severity: sev, code: code, rows: rows, msg: msg }; }
  function dec(s) { var m = /\.(\d+)\s*$/.exec(String(s)); return m ? m[1].length : 0; }
  function phi(x) { var t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; }
  function mad(a) { var m = median(a); return 1.4826 * median(a.map(function (x) { return Math.abs(x - m); })); }

  // GRIM (Brown & Heathers 2017): can `mean`, reported to d decimals, be the mean of n whole-number scores?
  function grimOk(mean, n, d) {
    if (!(n >= 1) || n % 1 !== 0) return true;
    var p = Math.pow(10, d), lo = Math.floor((mean - 0.5 / p) * n - 1e-9), hi = Math.ceil((mean + 0.5 / p) * n + 1e-9);
    for (var s = lo; s <= hi; s++) { var v = s / n; if (Math.abs(Math.round(v * p + 1e-9) / p - mean) < 1e-9 || Math.abs(v - mean) <= 0.5 / p + 1e-9) return true; }
    return false;
  }
  function binEffect(s) { var a = s.ev1, b = s.n1 - s.ev1, c = s.ev0, d = s.n0 - s.ev0; if (a === 0 || b === 0 || c === 0 || d === 0) { a += .5; b += .5; c += .5; d += .5; } return { y: Math.log(a * d / (b * c)), v: 1 / a + 1 / b + 1 / c + 1 / d }; }

  function checkBinary(rows, o) {
    var out = [], ok = [];
    var imp = [], neg = [], frac = [], same = [], miss = [];
    rows.forEach(function (s, i) {
      var r = i + 1;
      // A blank or non-numeric cell used to reach the leave-one-out pool and throw (REML refuses NaN).
      if (['ev1', 'n1', 'ev0', 'n0'].some(function (k) { return typeof s[k] !== 'number' || !isFinite(s[k]); })) { miss.push(r); return; }
      if (s.ev1 > s.n1 || s.ev0 > s.n0) imp.push(r);
      if (s.ev1 < 0 || s.ev0 < 0 || s.n1 <= 0 || s.n0 <= 0) neg.push(r);
      if (s.ev1 % 1 || s.ev0 % 1 || s.n1 % 1 || s.n0 % 1) frac.push(r);
      if (s.ev1 === s.ev0 && s.n1 === s.n0 && s.ev1 >= 10) same.push(r); // below 10 events equal arms happen by chance
    });
    if (miss.length) out.push(f('error', 'MISSING_VALUE', miss, 'A missing or non-numeric count in row ' + miss.join(', ') + '.'));
    if (imp.length) out.push(f('error', 'EVENTS_GT_TOTAL', imp, 'More events than participants in row ' + imp.join(', ') + '. Events and total may be swapped or mistyped.'));
    if (neg.length) out.push(f('error', 'NEGATIVE_COUNT', neg, 'A negative count or an empty arm in row ' + neg.join(', ') + '.'));
    if (frac.length) out.push(f('warn', 'FRACTIONAL_COUNT', frac, 'Counts with decimals in row ' + frac.join(', ') + ': percentages entered as counts?'));
    if (same.length) out.push(f('warn', 'IDENTICAL_ARMS', same, 'Both arms have identical counts in row ' + same.join(', ') + ': one arm copied into the other?'));
    var seen = {}, dup = [];
    rows.forEach(function (s, i) { var k = [s.ev1, s.n1, s.ev0, s.n0].join('|'); if (seen[k] !== undefined) dup.push(i + 1); else seen[k] = i; });
    if (dup.length) out.push(f('warn', 'DUPLICATE_STUDY', dup, 'Row ' + dup.join(', ') + ' repeats all four numbers of an earlier row: the same study entered twice?'));
    if (!imp.length && !neg.length && !miss.length && rows.length >= 4) outliers(rows.map(binEffect), out, rows.map(function (s, i) { return i + 1; }), o);
    return out;
  }
  // leave-one-out standardised residual; a row whose sign flip would fit is reported as swapped arms
  function outliers(eff, out, ids, o) {
    var thr = (o && o.zThreshold) || 3.5, k = eff.length, flag = [], swap = [];
    if (!core || k < 4) return;
    for (var i = 0; i < k; i++) {
      var y = [], v = [];
      for (var j = 0; j < k; j++) if (j !== i) { y.push(eff[j].y); v.push(eff[j].v); }
      var p = core.pool(y, v, { method: 'REML' }), sd = Math.sqrt(eff[i].v + p.tau2 + p.se * p.se);
      var z = (eff[i].y - p.mu) / sd, zf = (-eff[i].y - p.mu) / sd;
      if (Math.abs(z) > thr) { (Math.abs(zf) < 1.5 && Math.abs(p.mu) > 0.3 ? swap : flag).push(ids[i]); }
    }
    if (swap.length) out.push(f('warn', 'ARMS_SWAPPED', swap, 'Row ' + swap.join(', ') + ' points the opposite way to all other studies and would fit if its two arms were swapped.'));
    if (flag.length) out.push(f('warn', 'EFFECT_OUTLIER', flag, 'Row ' + flag.join(', ') + ' is far from what the other studies predict (leave-one-out |z| > ' + thr + '). Check it against the paper; it may be a true outlier.'));
  }

  function checkContinuous(rows, o) {
    var out = [], bad = [], g = [], same = [], ls = [], lid = [];
    rows.forEach(function (s, i) {
      var r = i + 1;
      if (!(s.sd1 > 0) || !(s.sd0 > 0)) bad.push(r);
      else { ls.push(Math.log(s.sd1), Math.log(s.sd0)); lid.push(r, r); }
      if (s.integerScale) {
        [['m1', 'n1'], ['m0', 'n0']].forEach(function (p) {
          var raw = s[p[0] + 'Raw'] !== undefined ? s[p[0] + 'Raw'] : s[p[0]];
          if (!grimOk(+raw, s[p[1]], dec(raw))) g.push(r);
        });
      }
      if (s.m1 === s.m0 && s.sd1 === s.sd0 && s.n1 === s.n0) same.push(r);
    });
    if (bad.length) out.push(f('error', 'SD_NOT_POSITIVE', bad, 'A standard deviation of zero or less in row ' + bad.join(', ') + '. Missing data coded as 0?'));
    if (g.length) out.push(f('warn', 'GRIM', Array.from(new Set(g)), 'A mean in row ' + Array.from(new Set(g)).join(', ') + ' cannot arise from whole-number scores with that sample size (GRIM test). Wrong n, wrong mean, or not whole-number scores?'));
    if (same.length) out.push(f('warn', 'IDENTICAL_ARMS', same, 'Both arms identical in row ' + same.join(', ') + '.'));
    if (ls.length >= 8) {
      var m = median(ls), s = Math.max(mad(ls), 0.15), small = [];
      ls.forEach(function (v, i) { if ((v - m) / s < -(o && o.zThreshold || 3.5) && small.indexOf(lid[i]) < 0) small.push(lid[i]); });
      if (small.length) out.push(f('warn', 'SD_TOO_SMALL', small, 'The SD in row ' + small.join(', ') + ' is much smaller than in the other studies. A standard error entered as an SD?'));
    }
    return out;
  }


  // effect + standard error (the usual "generic" table). ratio: est is a ratio and se is on the log scale.
  function checkEffectSE(rows, o) {
    var out = [], ids = [], eff = [], seen = {}, dup = [], ls = [], lid = [], unusable = [];
    rows.forEach(function (s, i) {
      var r = i + 1;
      if (!(s.se > 0) || !isFinite(s.est) || (s.ratio && !(s.est > 0))) {
        // This row used to be returned as "no problem" because it left before any check ran: a missing or non-numeric estimate or SE is a problem of its own.
        var seBad = typeof s.se === 'string' && !isFinite(s.se) ? 'the standard error "' + s.se + '" is not a number' : (s.se === undefined || s.se === null || s.se === '' || (typeof s.se === 'number' && !isFinite(s.se))) ? 'the standard error is missing' : 'the standard error must be above 0';
        var why = !isFinite(s.est) ? (typeof s.est === 'string' && s.est !== '' ? 'the estimate "' + s.est + '" is not a number' : 'the estimate is missing') : (s.ratio && !(s.est > 0)) ? 'a ratio must be above 0' : seBad;
        unusable.push({ r: r, why: why });
        return;
      }
      var k = s.est + '|' + s.se;
      if (seen[k] !== undefined) dup.push(r); else seen[k] = i;
      ls.push(Math.log(s.se)); lid.push(r);
      eff.push({ y: s.ratio ? Math.log(s.est) : s.est, v: s.se * s.se }); ids.push(r);
    });
    unusable.forEach(function (u) { out.push(f('warn', 'ROW_NOT_USABLE', [u.r], 'Row ' + u.r + ' cannot be used: ' + u.why + '.')); });
    if (dup.length) out.push(f('warn', 'DUPLICATE_STUDY', dup, 'Row ' + dup.join(', ') + ' repeats the estimate and standard error of an earlier row: the same study entered twice?'));
    if (ls.length >= 6) {
      var m = median(ls), sc = Math.max(mad(ls), 0.35), thr = (o && o.seThreshold) || 4, tiny = [], huge = [];
      ls.forEach(function (v, i) { var z = (v - m) / sc; if (z < -thr) tiny.push(lid[i]); else if (z > thr) huge.push(lid[i]); });
      if (tiny.length) out.push(f('warn', 'SE_SCALE_ODD', tiny, 'The standard error in row ' + tiny.join(', ') + ' is much smaller than in the other studies (at least ' + Math.round(Math.exp(thr * sc)) + ' times smaller than typical). A variance, or an SD divided by something, typed as a standard error? Such a study would get far too much weight.'));
      if (huge.length) out.push(f('warn', 'SE_SCALE_ODD', huge, 'The standard error in row ' + huge.join(', ') + ' is much larger than in the other studies (at least ' + Math.round(Math.exp(thr * sc)) + ' times larger than typical). An SD typed as a standard error, or a digit slip? The study will count for almost nothing.'));
    }
    if (eff.length >= 4 && eff.length <= 200) outliers(eff, out, ids, o);
    return out;
  }

  function checkEffectCI(rows) {
    var out = [], asym = [], pm = [], around = [];
    rows.forEach(function (s, i) {
      var r = i + 1, t = s.ratio ? Math.log : function (x) { return x; };
      if (s.ratio && !(s.est > 0 && s.lo > 0 && s.hi > 0)) { around.push(r); return; }
      var e = t(s.est), l = t(s.lo), h = t(s.hi);
      if (!(l <= e && e <= h)) { around.push(r); return; }
      var u = Math.pow(10, -Math.max(dec(s.estRaw !== undefined ? s.estRaw : s.est), dec(s.loRaw !== undefined ? s.loRaw : s.lo), dec(s.hiRaw !== undefined ? s.hiRaw : s.hi)));
      var tol = s.ratio ? 0.5 * u * (2 / s.est + 1 / s.lo + 1 / s.hi) : 2 * u; // worst-case rounding of the three printed numbers
      if (Math.abs((e - l) - (h - e)) > tol + 1e-9) asym.push(r);
      if (s.p != null && isFinite(s.p)) {
        var se = (h - l) / (2 * 1.959964), pc = 2 * (1 - phi(Math.abs(e / se))), pr = +s.p;
        var half = 0.5 * Math.pow(10, -dec(s.pRaw !== undefined ? s.pRaw : s.p));
        if (pr > 0 && (Math.abs(Math.log10(Math.max(pc, 1e-12)) - Math.log10(pr)) > 0.3) && Math.abs(pc - pr) > 2 * half + 0.01) pm.push(r);
      }
    });
    if (around.length) out.push(f('error', 'CI_NOT_AROUND_ESTIMATE', around, 'The estimate is outside its own confidence interval (or a ratio is zero or negative) in row ' + around.join(', ') + '.'));
    if (asym.length) out.push(f('warn', 'CI_ASYMMETRIC', asym, 'The interval in row ' + asym.join(', ') + ' is not symmetric around the estimate on the analysis scale, more than rounding explains. One limit mistyped?'));
    if (pm.length) out.push(f('warn', 'P_MISMATCH', pm, 'The p value in row ' + pm.join(', ') + ' does not match the one implied by the interval.'));
    return out;
  }
  function check(type, rows, opts) { return type === 'binary' ? checkBinary(rows, opts) : type === 'continuous' ? checkContinuous(rows, opts) : type === 'effect-ci' ? checkEffectCI(rows) : type === 'effect-se' ? checkEffectSE(rows, opts) : []; }
  var api = { check: check, checkBinary: checkBinary, checkContinuous: checkContinuous, checkEffectCI: checkEffectCI, checkEffectSE: checkEffectSE, grimOk: grimOk };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmDataChecks = api;
})(typeof window !== 'undefined' ? window : globalThis);
