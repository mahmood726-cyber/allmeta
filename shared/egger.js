/* shared/egger.js — Egger's regression test for small-study effects / funnel
 * asymmetry (Egger et al., BMJ 1997;315:629-634).
 *
 * Classic linear-regression form: regress the standard normal deviate
 * SND_i = y_i/se_i on precision_i = 1/se_i. The INTERCEPT is the bias
 * coefficient; an intercept significantly different from 0 indicates funnel
 * asymmetry. Two-sided t-test on the intercept with df = k - 2.
 *
 * Verified vs R `summary(lm(yi/sei ~ 1/sei))` to ~1e-4: for
 *   yi=c(-.42,-.31,-.55,-.18,-.62,-.27,-.10), sei=c(.18,.20,.25,.15,.30,.17,.12)
 *   intercept=-3.1758 se=0.4881 t=-6.506 df=5 p=0.0013.
 * (see tests/test_egger.py). Low power for k<10; asymmetry has many causes
 * besides reporting bias — use as one input, not a verdict.
 */
(function (global) {
  "use strict";

  // self-contained Student-t CDF (Numerical Recipes betai), no external dep.
  function _lnGamma(z) {
    var c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
      -1.231739572450155, 1.208650973866179e-3, -5.395239384953e-6];
    var y = z, t = z + 5.5; t -= (z + 0.5) * Math.log(t);
    var s = 1.000000000190015;
    for (var j = 0; j < 6; j++) { y++; s += c[j] / y; }
    return -t + Math.log(2.5066282746310005 * s / z);
  }
  function _betacf(a, b, x) {
    var FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FP) d = FP; d = 1 / d; var h = d;
    for (var m = 1; m <= 200; m++) {
      var m2 = 2 * m, aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d; var del = d * c; h *= del; if (Math.abs(del - 1) < 1e-12) break;
    }
    return h;
  }
  function _betai(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    var bt = Math.exp(_lnGamma(a + b) - _lnGamma(a) - _lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * _betacf(a, b, x) / a : 1 - bt * _betacf(b, a, 1 - x) / b;
  }
  function _tcdf(t, df) {
    var x = df / (df + t * t), ib = 0.5 * _betai(df / 2, 0.5, x);
    return t >= 0 ? 1 - ib : ib;
  }
  // Two-sided P(|T| > |t|) = I_x(df/2, 1/2), x = df/(df + t^2): the tail itself, so it keeps
  // relative precision where 2 * (1 - tcdf(|t|)) would cancel to 0 (R: 2 * pt(-|t|, df)).
  function _tsf2(t, df) { return _betai(df / 2, 0.5, df / (df + t * t)); }

  // rows: [{y, se}, ...]. Returns {intercept, se, t, df, p, k} or null (k<3).
  function eggerTest(rows) {
    var pts = (rows || []).filter(function (r) { return r && isFinite(r.y) && isFinite(r.se) && r.se > 0; });
    var n = pts.length;
    if (n < 3) return null;
    var x = pts.map(function (r) { return 1 / r.se; });
    var y = pts.map(function (r) { return r.y / r.se; });
    var sx = 0, sy = 0, sxx = 0, dxx = 0, dxy = 0, i;
    for (i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; }
    // Sums of squares about the means: n * sum(x^2) - sum(x)^2 loses SEs that differ by little.
    var mx = sx / n, my = sy / n;
    for (i = 0; i < n; i++) { dxx += (x[i] - mx) * (x[i] - mx); dxy += (x[i] - mx) * (y[i] - my); }
    // Degenerate design (all-equal se => all x identical => det=0): regression
    // of y on x is singular. R's lm() drops the collinear term; we fail closed
    // to the documented `null` sentinel so callers' `result===null` check fires
    // instead of receiving a NaN-poisoned object (silent "no asymmetry").
    // Equal SEs rarely give det exactly 0: 1/0.15 rounds, leaving ~1e-16 relative spread and an SE of
    // 4e7 (p = 1). A relative spread below 1e-10 is treated as equal; SEs that differ by 1e-7 are fitted, as in regtest().
    if (!(dxx > 1e-20 * sxx)) return null;
    var b1 = dxy / dxx;                        // slope
    var b0 = my - b1 * mx;                     // intercept = bias coefficient
    var rss = 0;
    for (i = 0; i < n; i++) { var e = (y[i] - my) - b1 * (x[i] - mx); rss += e * e; }
    var df = n - 2;
    var s2 = rss / df;
    var seB0 = Math.sqrt(s2 * sxx / (n * dxx));
    // Perfect/near-perfect fit (rss=0 => s2=0 => seB0=0) makes t=b0/0 undefined.
    // Return the documented null sentinel rather than a NaN-filled object.
    if (!(seB0 > 0)) return null;
    var t = b0 / seB0;
    var p = _tsf2(t, df);
    return { intercept: b0, se: seB0, t: t, df: df, p: p, k: n };
  }

  var api = { eggerTest: eggerTest, _tcdf: _tcdf, _tsf2: _tsf2 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmEgger = api;
})(typeof window !== "undefined" ? window : globalThis);
