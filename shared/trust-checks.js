/* shared/trust-checks.js - computable INSPECT-SR trustworthiness checks from summary data (browser-only, no DOM).
 *
 * Adds only what shared/data-checks.js does not already do. data-checks has a single-mean GRIM, an
 * SE-as-SD outlier flag across studies, a CI-symmetry test and an estimate/CI/p test; this module adds:
 *
 *   grim(mean, n, d, {items, lo, hi})          exact integer-arithmetic GRIM, incl. multi-item scales and scale bounds
 *   grimmer(mean, sd, n, dM, dS, {lo, hi})     SD consistency for whole-number data (parity + minimum + bounds)
 *   sdBounds(...)                              SD larger than any data on [lo,hi] allow (Popoviciu); mean outside [lo,hi]
 *   sdRange(...)                               SD incompatible with a reported min-max range
 *   baselineP(row)                             two-group baseline p value from summary data (Welch t, or proportions)
 *   carlisle(pvals, {alpha})                   Carlisle-style test that baseline p values are Uniform(0,1) (Fisher, both tails)
 *   seSdConfusion(row)                         SD implied by the reported CI vs SD column (SE entered as SD)
 *   effectVsData(row)                          reported effect vs the arm data: SIGN_FLIP, EST_MISMATCH
 *   check(rows, opts)                          one trial/row set -> findings { severity, code, rows, msg } (data-checks schema)
 *
 * What these cannot do (standing limits, repeated in validation/b9-trust-checks/RESULTS.md):
 *  - GRIM is exact (it proves a mean impossible) but only for whole-number data, and has no power once n >= 10^decimals.
 *  - GRIMMER here applies necessary conditions (rounding window, parity of the sum of squares, minimum and maximum
 *    sum of squares). It never rejects a reportable pair (sound) but can accept some impossible pairs (incomplete).
 *  - The Carlisle test assumes the baseline variables are independent; correlated covariates inflate false alarms,
 *    and a handful of variables per trial gives little power.
 *  - A wrong but plausible number is not detectable here. Every flag is a prompt to look at the paper, never proof.
 */
(function (global) {
  'use strict';
  var bf = (typeof require === 'function' && typeof module !== 'undefined') ? require('./benford-v1.js') : global.AlmBenford;
  var dc = (typeof require === 'function' && typeof module !== 'undefined') ? require('./data-checks.js') : global.AlmDataChecks;
  function chi2sf(x, k) { return bf._chi2sf(x, k); }

  function f(sev, code, rows, msg) { return { severity: sev, code: code, rows: rows, msg: msg }; }
  function decOf(v) { var m = /\.(\d+)\s*$/.exec(String(v)); return m ? m[1].length : 0; }
  function isInt(x) { return typeof x === 'number' && isFinite(x) && x % 1 === 0; }
  function raw(row, k) { return row[k + 'Raw'] !== undefined ? row[k + 'Raw'] : row[k]; }
  function half(d) { return 0.5 * Math.pow(10, -d); }

  // ---------- GRIM (exact): is there an integer S with |S/N - mean| <= 0.5*10^-d ? Integers only. ----------
  function grim(mean, n, d, o) {
    o = o || {};
    var items = o.items > 0 ? o.items : 1;
    if (!(n >= 1) || n % 1 !== 0 || !isFinite(mean)) return { applicable: false, consistent: true };
    var N = n * items, p = Math.pow(10, d), M = Math.round(mean * p);
    var two = 2 * p, lo = 2 * M * N - N, hi = 2 * M * N + N;      // S is feasible iff lo <= 2*S*p <= hi
    var sLo = Math.ceil(lo / two), sHi = Math.floor(hi / two);
    while (2 * (sLo - 1) * p >= lo) sLo--; while (2 * sLo * p < lo) sLo++;
    while (2 * (sHi + 1) * p <= hi) sHi++; while (2 * sHi * p > hi) sHi--;
    if (o.lo !== undefined) sLo = Math.max(sLo, N * o.lo);
    if (o.hi !== undefined) sHi = Math.min(sHi, N * o.hi);
    return { applicable: true, consistent: sLo <= sHi, sums: sLo <= sHi ? [sLo, sHi] : null };
  }

  // ---------- GRIMMER-style SD check for whole-number data on one item ----------
  function qMin(S, n) { var q = Math.floor(S / n), r = S - q * n; return (n - r) * q * q + r * (q + 1) * (q + 1); }
  function qMax(S, n, lo, hi) {
    var w = hi - lo, T = S - n * lo, m = Math.floor(T / w), rem = T - m * w;
    return m * w * w + rem * rem + 2 * lo * T + n * lo * lo;
  }
  function grimmer(mean, sd, n, dM, dS, o) {
    o = o || {};
    if (!(n >= 2) || n % 1 !== 0 || !isFinite(mean) || !isFinite(sd)) return { applicable: false, consistent: true };
    var g = grim(mean, n, dM, { lo: o.lo, hi: o.hi });
    if (!g.consistent) return { applicable: true, consistent: false, why: 'GRIM' };
    var hS = half(dS), sdLo = Math.max(0, sd - hS), sdHi = sd + hS, bounded = o.lo !== undefined && o.hi !== undefined && o.hi > o.lo;
    var s0 = g.sums[0], s1 = g.sums[1], span = Math.min(s1 - s0, 2000), budget = 200000;
    for (var S = s0; S <= s0 + span; S++) {
      var base = S * S / n, qlo = (n - 1) * sdLo * sdLo + base, qhi = (n - 1) * sdHi * sdHi + base;
      var a = Math.ceil(qlo - 1e-9 * Math.max(1, qlo)), b = Math.floor(qhi + 1e-9 * Math.max(1, qhi));
      var mn = qMin(S, n), mx = bounded ? qMax(S, n, o.lo, o.hi) : Infinity;
      a = Math.max(a, mn); b = Math.min(b, mx);
      for (var Q = a; Q <= b; Q++) {
        if ((((Q - S) % 2) + 2) % 2 === 0) return { applicable: true, consistent: true };
        if (--budget <= 0) return { applicable: true, consistent: true, undecided: true };
      }
    }
    return { applicable: true, consistent: false, why: 'GRIMMER' };
  }

  // ---------- SD against what a bounded scale allows ----------
  function sdBounds(mean, sd, n, dM, dS, o) {
    var lo = o.lo, hi = o.hi, hM = half(dM), hS = half(dS);
    if (!(hi > lo) || !(n >= 2)) return { applicable: false, ok: true };
    if (mean < lo - hM - 1e-9 || mean > hi + hM + 1e-9) return { applicable: true, ok: false, why: 'MEAN_OUT_OF_RANGE' };
    var mid = (lo + hi) / 2, a = Math.max(lo, mean - hM), b = Math.min(hi, mean + hM);
    var m = (a <= mid && mid <= b) ? mid : (Math.abs(a - mid) < Math.abs(b - mid) ? a : b);
    var vmax = n / (n - 1) * (hi - m) * (m - lo);
    return { applicable: true, ok: !(sd - hS > Math.sqrt(Math.max(vmax, 0)) + 1e-9), maxSd: Math.sqrt(Math.max(vmax, 0)), why: 'SD_ABOVE_BOUND' };
  }
  // SD against a reported min-max range R: sample var <= n R^2 / (4 (n-1)); sample var >= R^2 / (2 (n-1))
  function sdRange(sd, n, mn, mx, dS, dR) {
    if (!(n >= 2) || !(mx >= mn)) return { applicable: false, ok: true };
    var hS = half(dS), hR = half(dR || 0), R = mx - mn, Rhi = R + 2 * hR, Rlo = Math.max(0, R - 2 * hR);
    var up = Rhi * Math.sqrt(n / (4 * (n - 1))), dn = Rlo / Math.sqrt(2 * (n - 1));
    if (sd - hS > up + 1e-9) return { applicable: true, ok: false, why: 'SD_ABOVE_RANGE' };
    if (sd + hS < dn - 1e-9) return { applicable: true, ok: false, why: 'SD_BELOW_RANGE' };
    return { applicable: true, ok: true };
  }

  // ---------- t distribution (for baseline p and CI-implied SE) ----------
  function lgam(z) { var g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5], x = z, t = z + 5.5, s = 1.000000000190015; t -= (z + 0.5) * Math.log(t); for (var j = 0; j < 6; j++) { x += 1; s += g[j] / x; } return -t + Math.log(2.5066282746310005 * s / z); }
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; var h = d;
    for (var m = 1; m <= 300; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; var del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-14) break;
    }
    return h;
  }
  function betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  function tTwoSidedP(t, df) { return betai(df / 2, 0.5, df / (df + t * t)); }
  function tCrit(df) { var lo = 0, hi = 50; for (var i = 0; i < 80; i++) { var m = (lo + hi) / 2; if (tTwoSidedP(m, df) > 0.05) lo = m; else hi = m; } return (lo + hi) / 2; }

  // ---------- baseline p values and the Carlisle-style uniformity test ----------
  // continuous {m1,sd1,n1,m0,sd0,n0}: Welch t.  binary {ev1,n1,ev0,n0}: pooled two-proportion z (chi-square 1 df).
  function baselineP(r) {
    if (r.ev1 !== undefined) {
      var n1 = r.n1, n0 = r.n0, pp = (r.ev1 + r.ev0) / (n1 + n0);
      if (!(n1 > 0 && n0 > 0) || pp <= 0 || pp >= 1) return null;
      var se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n0)), z = (r.ev1 / n1 - r.ev0 / n0) / se;
      return chi2sf(z * z, 1);
    }
    if (!(r.n1 >= 2 && r.n0 >= 2 && r.sd1 > 0 && r.sd0 > 0)) return null;
    var v1 = r.sd1 * r.sd1 / r.n1, v0 = r.sd0 * r.sd0 / r.n0, se = Math.sqrt(v1 + v0);
    var df = Math.pow(v1 + v0, 2) / (v1 * v1 / (r.n1 - 1) + v0 * v0 / (r.n0 - 1)), d = Math.abs(r.m1 - r.m0);
    // Rounded means can make two arms look identical (p = 1) when they are not. If the printed strings are known
    // (m1Raw, m0Raw) the p used is the midpoint of the p values the rounding interval allows (avoids a spurious p = 1).
    if (r.m1Raw === undefined || r.m0Raw === undefined) return tTwoSidedP(d / se, df);
    var del = half(decOf(r.m1Raw)) + half(decOf(r.m0Raw)), pHi = tTwoSidedP(Math.max(0, d - del) / se, df), pLo = tTwoSidedP((d + del) / se, df);
    return (pHi + pLo) / 2;
  }
  // Under randomisation baseline p ~ U(0,1) (independent variables). Fisher on both tails:
  // -2 sum ln p ~ chi2(2k) detects differences that are too LARGE; -2 sum ln(1-p) detects baselines that are too SIMILAR.
  function carlisle(pv, o) {
    var alpha = (o && o.alpha) || 0.01, p = pv.filter(function (x) { return x !== null && isFinite(x); }).map(function (x) { return Math.min(Math.max(x, 1e-12), 1 - 1e-12); }), k = p.length;
    if (k < 2) return { applicable: false, k: k, flag: false };
    var xl = 0, xh = 0; p.forEach(function (x) { xl -= 2 * Math.log(x); xh -= 2 * Math.log(1 - x); });
    var pLow = chi2sf(xl, 2 * k), pHigh = chi2sf(xh, 2 * k), pTwo = Math.min(1, 2 * Math.min(pLow, pHigh));
    return { applicable: true, k: k, pTooDifferent: pLow, pTooSimilar: pHigh, p: pTwo, flag: pTwo < alpha, direction: pLow < pHigh ? 'too different' : 'too similar' };
  }

  // ---------- effect-level consistency ----------
  function ciSe(r) { return (r.lo !== undefined && r.hi !== undefined && r.hi > r.lo) ? (r.hi - r.lo) / (2 * tCrit(Math.max(2, (r.n1 || 1e4) + (r.n0 || 1e4) - 2))) : null; }
  // SE of the mean difference implied by the SDs vs the one implied by the reported CI. An SE typed as an SD makes the
  // first far SMALLER; ANCOVA-adjusted CIs are legitimately narrower (up to ~0.7), so only a factor beyond [0.4, 2.5] is flagged.
  function seSdConfusion(r, o) {
    var se = ciSe(r); if (!se || !(r.sd1 > 0 && r.sd0 > 0 && r.n1 > 1 && r.n0 > 1)) return { applicable: false, flag: false };
    var lo = (o && o.low) || 0.4, hi = (o && o.high) || 2.5, implied = Math.sqrt(r.sd1 * r.sd1 / r.n1 + r.sd0 * r.sd0 / r.n0), ratio = implied / se;
    return { applicable: true, ratio: ratio, flag: ratio < lo || ratio > hi };
  }
  function effectVsData(r, o) {
    o = o || {};
    var out = { applicable: false, flag: false };
    if (r.ev1 !== undefined) {                          // binary: reported OR / RR vs counts
      var a = r.ev1, b = r.n1 - r.ev1, c = r.ev0, d = r.n0 - r.ev0;
      if (!(r.est > 0) || a < 0 || b < 0 || c < 0 || d < 0 || !(r.n1 > 0 && r.n0 > 0)) return out;
      var zero = a === 0 || b === 0 || c === 0 || d === 0, cc = zero ? 0.5 : 0;
      var calc = r.measure === 'RR' ? ((a + cc) / (r.n1 + 2 * cc)) / ((c + cc) / (r.n0 + 2 * cc)) : ((a + cc) * (d + cc)) / ((b + cc) * (c + cc));
      var lc = Math.log(calc), le = Math.log(r.est), tol = half(decOf(raw(r, 'est'))) / r.est + 1e-9 + (zero ? 0.3 : 0) + (o.adjusted ? 0.25 : 0);
      out = { applicable: true, calc: calc, flag: false };
      if (lc * le < 0 && Math.abs(lc) > tol && Math.abs(le) > tol) { out.flag = true; out.code = 'SIGN_FLIP'; }
      else if (Math.abs(le - lc) > tol) { out.flag = true; out.code = 'EST_MISMATCH'; }
      return out;
    }
    if (!(r.est !== undefined && isFinite(r.est) && isFinite(r.m1) && isFinite(r.m0))) return out;
    var md = r.m1 - r.m0, t0 = half(decOf(raw(r, 'm1'))) + half(decOf(raw(r, 'm0'))) + half(decOf(raw(r, 'est'))), se = ciSe(r) || 0;
    out = { applicable: true, calc: md, flag: false };
    var big = Math.max(3 * t0, 0.5 * se);
    if (md * r.est < 0 && Math.abs(md) > big && Math.abs(r.est) > big) { out.flag = true; out.code = 'SIGN_FLIP'; }
    else if (Math.abs(r.est - md) > t0 + (o.adjusted ? 2 * se : 1e-9)) { out.flag = true; out.code = 'EST_MISMATCH'; }
    return out;
  }

  // ---------- assemble ----------
  // opts: { lo, hi (scale bounds), items, adjusted, alpha, integerScale (default true when bounds given) }
  // rows: outcome rows {label,m1,sd1,n1,m0,sd0,n0[,est,lo,hi]}; baseline rows in opts.baseline (same shape, or binary)
  function check(rows, o) {
    o = o || {}; var out = [], g = [], gm = [], bnd = [], rng = [], conf = [], sign = [], mism = [], intScale = o.integerScale !== false && (o.lo !== undefined || o.integerScale === true);
    (rows || []).forEach(function (r, i) {
      var id = i + 1;
      [['m1', 'sd1', 'n1'], ['m0', 'sd0', 'n0']].forEach(function (a) {
        var m = r[a[0]], s = r[a[1]], n = r[a[2]]; if (!isFinite(m) || !isFinite(n)) return;
        var dM = decOf(raw(r, a[0])), dS = decOf(raw(r, a[1])), so = { lo: o.lo, hi: o.hi };
        if (intScale && !(o.items > 1)) {
          if (isFinite(s) && s > 0 && dS > 0) { var gr = grimmer(m, s, n, dM, dS, so); if (gr.applicable && !gr.consistent) { (gr.why === 'GRIM' ? g : gm).push(id); } }
          else { var g1 = grim(m, n, dM, so); if (g1.applicable && !g1.consistent) g.push(id); }
        } else if (intScale) { var g2 = grim(m, n, dM, { items: o.items, lo: o.lo, hi: o.hi }); if (g2.applicable && !g2.consistent) g.push(id); }
        if (o.lo !== undefined && o.hi !== undefined && isFinite(s)) { var b = sdBounds(m, s, n, dM, dS, { lo: o.lo, hi: o.hi }); if (b.applicable && !b.ok) bnd.push(id); }
        var mn = r[a[0] + 'Min'], mx = r[a[0] + 'Max']; if (mn !== undefined && mx !== undefined && isFinite(s)) { var rg = sdRange(s, n, mn, mx, dS, decOf(raw(r, a[0] + 'Max'))); if (rg.applicable && !rg.ok) rng.push(id); }
      });
      var sc = seSdConfusion(r); if (sc.flag) conf.push(id);
      var ev = effectVsData(r, o); if (ev.flag) (ev.code === 'SIGN_FLIP' ? sign : mism).push(id);
    });
    function u(a) { return Array.from(new Set(a)); }
    if (g.length) out.push(f('error', 'GRIM_FAIL', u(g), 'Row ' + u(g).join(', ') + ': a mean cannot arise from whole-number scores with that n (exact GRIM). Wrong n, wrong mean, or not whole-number data?'));
    if (gm.length) out.push(f('warn', 'GRIMMER_FAIL', u(gm), 'Row ' + u(gm).join(', ') + ': the mean is possible but this SD is not for whole-number scores with that n (parity, minimum or maximum of the sum of squares). Mistyped SD, or an SE entered as the SD?'));
    if (bnd.length) out.push(f('error', 'SD_IMPOSSIBLE_FOR_SCALE', u(bnd), 'Row ' + u(bnd).join(', ') + ': the SD is larger than any data on the stated scale can give for that mean, or the mean lies outside the scale.'));
    if (rng.length) out.push(f('error', 'SD_IMPOSSIBLE_FOR_RANGE', u(rng), 'Row ' + u(rng).join(', ') + ': the SD cannot go with the reported minimum-maximum range for that n.'));
    if (conf.length) out.push(f('warn', 'SE_SD_CONFUSION', u(conf), 'Row ' + u(conf).join(', ') + ': the SDs give a standard error far from the one the reported CI implies. An SE entered as an SD (or the reverse)?'));
    if (sign.length) out.push(f('error', 'SIGN_FLIP', u(sign), 'Row ' + u(sign).join(', ') + ': the reported effect points the opposite way to the arm data. Sign or arm order reversed?'));
    if (mism.length) out.push(f('warn', 'EST_MISMATCH', u(mism), 'Row ' + u(mism).join(', ') + ': the reported effect differs from the arm data by more than rounding. Adjusted analysis, or a transcription error?'));
    if (o.baseline && o.baseline.length) {
      var ps = o.baseline.map(baselineP), cr = carlisle(ps, { alpha: o.alpha });
      if (cr.applicable && cr.flag) out.push(f('warn', cr.direction === 'too similar' ? 'BASELINE_TOO_SIMILAR' : 'BASELINE_TOO_DIFFERENT', o.baseline.map(function (_, i) { return i + 1; }),
        'The ' + cr.k + ' baseline p values are ' + cr.direction + ' for a randomised trial (combined p = ' + (cr.p < 1e-4 ? cr.p.toExponential(1) : cr.p.toFixed(4)) + '). Assumes independent variables; check against the paper.'));
    }
    return out;
  }
  // INSPECT-SR check each code speaks to (a cue for the reviewer, not a judgement)
  var CHECK_FOR = { GRIM_FAIL: '4.8', GRIMMER_FAIL: '4.8', SD_IMPOSSIBLE_FOR_SCALE: '4.8', SD_IMPOSSIBLE_FOR_RANGE: '4.7', SE_SD_CONFUSION: '4.9', SIGN_FLIP: '4.9', EST_MISMATCH: '4.9', BASELINE_TOO_SIMILAR: '4.3', BASELINE_TOO_DIFFERENT: '4.3' };

  var api = { grim: grim, grimmer: grimmer, sdBounds: sdBounds, sdRange: sdRange, baselineP: baselineP, carlisle: carlisle,
    seSdConfusion: seSdConfusion, effectVsData: effectVsData, check: check, CHECK_FOR: CHECK_FOR, tTwoSidedP: tTwoSidedP, tCrit: tCrit, decimals: decOf, dataChecks: dc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmTrustChecks = api;
})(typeof window !== 'undefined' ? window : globalThis);
