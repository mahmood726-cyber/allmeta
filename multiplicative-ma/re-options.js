/* multiplicative-ma/re-options.js -- page-local helpers for the random-effects row options (P29 parity batch 1).
 * ML tau2 is searched here to its global maximum (tau2ML below; review p29rev). The other tau2 estimators, Knapp-Hartung and its floored (ad hoc) variant and the prediction interval come from the
 * audited shared/ma-core.js (not modified here). This file adds what metafor reports beside them and the core does
 * not: the t-test interval (rma test = "t"), H2, and the Q-test p-value (rma $QEp, upper chi-square tail).
 * Verified against R metafor 5.2.1 through the page (lane p29par, multiplicative-ma/tests/re-options.test.cjs).
 */
(function (global) {
  "use strict";
  var METHODS = ["PM", "REML", "ML", "DL", "EB", "SJ", "HE", "HS"];
  var TESTS = ["z", "t", "knha", "adhoc"];
  var TEST_NAME = { z: "z", t: "t", knha: "Knapp-Hartung", adhoc: "ad hoc Knapp-Hartung" };

  // log Gamma, Lanczos g = 7, n = 9 (relative error ~1e-15 for x > 0).
  var LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = LG[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += LG[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  // Regularised upper incomplete gamma Q(a, x): series for x < a + 1 (as 1 - P), Lentz continued fraction otherwise.
  function gammaQ(a, x) {
    if (!(a > 0) || isNaN(x)) return NaN;
    if (x <= 0) return 1;
    if (x === Infinity) return 0;
    var lf = a * Math.log(x) - x - lgamma(a), n;
    if (x < a + 1) {
      var ap = a, sum = 1 / a, del = sum;
      for (n = 0; n < 10000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
      return 1 - sum * Math.exp(lf);
    }
    var FP = 1e-300, b = x + 1 - a, c = 1 / FP, d = 1 / b, h = d;
    for (n = 1; n < 10000; n++) {
      var an = -n * (n - a); b += 2;
      d = an * d + b; if (Math.abs(d) < FP) d = FP;
      c = b + an / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d; var dl = d * c; h *= dl;
      if (Math.abs(dl - 1) < 1e-16) break;
    }
    return Math.exp(lf) * h;
  }
  // P(chi2_df >= q) = pchisq(q, df, lower.tail = FALSE)
  function pchisqUpper(q, df) { return gammaQ(df / 2, q / 2); }

  // Adds the reported quantities to a shared/ma-core pool() result (which is never modified).
  // test: "z" | "t" | "knha" | "adhoc" (knha/adhoc intervals already come from pool()).
  function extend(fit, yi, vi, test, level) {
    var core = global.AlmMaCore, k = yi.length, df = k - 1, alpha = 1 - (level || 0.95);
    var sw = 0, swsq = 0;
    for (var i = 0; i < k; i++) { var w = 1 / vi[i]; sw += w; swsq += w * w; }
    var s2 = df * sw / (sw * sw - swsq);          // Higgins-Thompson typical within-study variance (metafor vt)
    var ciLo = fit.ciLo, ciHi = fit.ciHi;
    if (test === "t") { var tq = core._qt(1 - alpha / 2, df); ciLo = fit.mu - tq * fit.se; ciHi = fit.mu + tq * fit.se; }
    var pi = core.predictionInterval({ mu: fit.mu, se: fit.se, tau2: fit.tau2, k: k }, level || 0.95);
    return { method: fit.method, test: test, k: k, df: df, tau2: fit.tau2, mu: fit.mu, se: fit.se, ciLo: ciLo, ciHi: ciHi,
      I2: fit.I2, H2: (fit.tau2 + s2) / s2, Q: fit.Q, Qp: pchisqUpper(fit.Q, df),
      piLo: pi ? pi.lo : NaN, piHi: pi ? pi.hi : NaN };
  }
  function fmtP(p) { return !isFinite(p) ? "—" : p < 0.0001 ? "< 0.0001" : p.toFixed(4); }

  // ML tau2 at the GLOBAL maximum of the ML profile log-likelihood
  //   ll(t) = -1/2 [ sum log(v_i + t) + sum (y_i - mu(t))^2 / (v_i + t) ],  mu(t) the 1/(v+t)-weighted mean.
  // shared/ma-core.js tau2ML (fixed point + {PM, DL, 0} candidates) can stop at a local maximum (review p29rev: 32 of
  // 20,000 adversarial datasets; worst tau2 = 0 against a global maximum at 3.69). ma-core.js is not modified: its value
  // is a starting candidate here, returned bit-identically when the search below lands on the same maximum.
  // Search range [0, range(y)^2]: the score is 1/2 sum w_i (w_i r_i^2 - 1), w_i = 1/(v_i + t), r_i = y_i - mu(t), and
  // mu(t) is a weighted mean, so |r_i| <= range(y) and every term is negative for t >= range(y)^2.
  // Certificate (branch and bound): with P(t) = W - W11'W/1'W1, P(t)y = W r, so the score is (A - B)/2 with
  // A = y'P^2y and B = sum 1/(v+t); both decrease in t (dP/dt = -P^2). On [a, b] the score therefore lies in
  // [(A(b) - B(a))/2, (A(a) - B(b))/2], which bounds ll on the interval; an interval is discarded only when that bound
  // cannot exceed the best evaluated ll by more than tol = 1e-11 + the rounding noise of the ll evaluations compared
  // (64 eps (k+1) x the ll magnitude each): maxima closer than that in ll are not distinguishable in double precision.
  // The selected interior maximum is then located on the score (bisection to adjacent doubles), so tau2 is not limited
  // by the flatness of ll near its maximum. Inputs are centred at the most precise study and scaled (units-free).
  function tau2ML(yi, vi) {
    var k = yi.length, i, imin = 0, vmax = 0;
    if (!vi || vi.length !== k) throw new RangeError("ML needs equally sized yi and vi arrays");
    for (i = 0; i < k; i++) {
      if (typeof yi[i] !== "number" || !isFinite(yi[i]) || typeof vi[i] !== "number" || !isFinite(vi[i]) || !(vi[i] > 0))
        throw new RangeError("ML needs finite effects and strictly positive finite variances");
      if (vi[i] < vi[imin]) imin = i;
      if (vi[i] > vmax) vmax = vi[i];
    }
    if (k < 2) return 0;
    var scale = Math.sqrt(vmax), y = [], v = [], ymin = Infinity, ymax = -Infinity;
    for (i = 0; i < k; i++) scale = Math.max(scale, Math.abs(yi[i] - yi[imin]));
    for (i = 0; i < k; i++) {
      y[i] = (yi[i] - yi[imin]) / scale; v[i] = (vi[i] / scale) / scale;
      if (!isFinite(y[i]) || !(v[i] > 0)) throw new RangeError("ML input range exceeds floating-point precision");
      if (y[i] < ymin) ymin = y[i];
      if (y[i] > ymax) ymax = y[i];
    }
    var upper = (ymax - ymin) * (ymax - ymin);
    if (!(upper > 0)) return 0;                     // all effects equal: ll decreases from t = 0
    var core = global.AlmMaCore, legacy = (core && core.tau2ML) ? core.tau2ML(yi, vi) : NaN;
    var lt = legacy / scale / scale, roundoff = 64 * Number.EPSILON * (k + 1), evaluations = 0, w = [];
    function at(t) {
      if (++evaluations > 200000) throw new RangeError("ML global likelihood search did not resolve");
      var r = v[imin] + t, sw = 0, swy = 0, logdet = 0, mag = 0, j;
      for (j = 0; j < k; j++) {
        w[j] = r / (v[j] + t); sw += w[j]; swy += w[j] * y[j];
        var lg = Math.log(v[j] + t); logdet += lg; mag += Math.abs(lg);
      }
      var mu = swy / sw, rss = 0, a = 0;
      for (j = 0; j < k; j++) { var d = y[j] - mu; rss += w[j] * d * d; a += w[j] * w[j] * d * d; }
      // in units of r = v_min + t: A = y'P^2y = a/r^2, B = sum 1/(v+t) = sw/r, score = (A - B)/2
      var A = (a / r) / r, B = sw / r;
      if (!isFinite(A) || !isFinite(B)) throw new RangeError("ML input range exceeds floating-point precision");
      return { t: t, ll: -0.5 * (logdet + rss / r), mag: mag + rss / r, A: A, B: B, sign: a - sw * r };
    }
    var best = null;
    function take(p) { if (best === null || p.ll > best.ll) best = p; }
    function slack(p) { return roundoff * p.mag; }
    function bisect(a, b) {                          // a.sign > 0 >= b.sign: bisect the score to adjacent doubles
      for (var j = 0; j < 1100; j++) {
        var m = a.t + (b.t - a.t) / 2;
        if (m <= a.t || m >= b.t) break;
        var pm = at(m);
        if (pm.sign > 0) a = pm; else b = pm;
      }
      return a.ll >= b.ll ? a : b;
    }
    // Starting points (acceleration only; the bound is the guard): 0, a log grid on (0, upper], v_min and the
    // shared estimator's value.
    var ts = [0, upper, Math.min(v[imin], upper)];
    for (i = 0; i < 24; i++) ts.push(upper * Math.pow(10, -12 + 12 * i / 24));
    if (lt > 0 && lt < upper) ts.push(lt);
    ts.sort(function (p, q) { return p - q; });
    var pts = [], lp = null;
    for (i = 0; i < ts.length; i++) if (i === 0 || ts[i] > ts[i - 1]) {
      var p0 = at(ts[i]); if (ts[i] === lt) lp = p0; take(p0); pts.push(p0);
    }
    function prune(pa, pb) {
      var width = pb.t - pa.t, sHi = 0.5 * (pa.A - pb.B), sLo = 0.5 * (pb.A - pa.B);
      var sSl = roundoff * (pa.A + pb.B + pb.A + pa.B);
      if (sLo - sSl > 0 || sHi + sSl < 0) return true;     // monotone on [a, b]: an evaluated endpoint is the max
      var bound = Math.min(pa.ll + width * Math.max(0, sHi + sSl), pb.ll + width * Math.max(0, sSl - sLo));
      // Discard when no point of [a, b] can beat the best by more than 1e-11 + the rounding noise of the three ll
      // evaluations involved. (Fix cycle 1: subtracting the endpoints' noise instead made the test unsatisfiable near
      // the maximum once that noise exceeded 1e-11 -- about k >= 60 -- and the search split down to adjacent doubles.)
      return bound <= best.ll + 1e-11 + slack(pa) + slack(pb) + slack(best);
    }
    // stack entries [a, b, rootTaken]: a bracket whose root was already bisected is not bisected again when split
    var stack = [];
    for (i = 0; i < pts.length - 1; i++) stack.push([pts[i], pts[i + 1], false]);
    while (stack.length) {
      var iv = stack.pop(), pa = iv[0], pb = iv[1], br = pa.sign > 0 && pb.sign <= 0;
      if (prune(pa, pb)) continue;
      if (br && !iv[2]) { take(bisect(pa, pb)); if (prune(pa, pb)) continue; }
      var mid = (pa.t > 0 && pb.t > 4 * pa.t) ? Math.sqrt(pa.t) * Math.sqrt(pb.t) : pa.t + (pb.t - pa.t) / 2;
      if (mid <= pa.t || mid >= pb.t) continue;            // adjacent doubles
      var pm = at(mid); take(pm);
      stack.push([pa, pm, br], [pm, pb, br]);
    }
    var tolEnd = 1e-11 + slack(best);
    if (best.t > 0 && best.sign !== 0) {
      // Locate the selected interior maximum on the score: grow a bracket from a relative 2^-40 to the sign change.
      var lo = null, hi = null, dlt = best.t * Math.pow(2, -40), pr;
      if (best.sign > 0) {
        lo = best;
        for (i = 0; i < 80 && hi === null; i++, dlt *= 2) { pr = at(Math.min(best.t + dlt, upper)); if (pr.sign <= 0) hi = pr; else lo = pr; if (pr.t === upper) break; }
      } else {
        hi = best;
        for (i = 0; i < 80 && lo === null; i++, dlt *= 2) { pr = at(Math.max(best.t - dlt, 0)); if (pr.sign > 0) lo = pr; else hi = pr; if (pr.t === 0) break; }
      }
      if (lo !== null && hi !== null) { var root = bisect(lo, hi); if (root.ll >= best.ll - tolEnd) best = root; }
    }
    // The shared estimator on the selected maximum: keep its exact value (unchanged output wherever it was right).
    if (legacy === 0 && best.t === 0) return 0;
    if (lp !== null && legacy > 0 && best.t > 0 && Math.abs(lt - best.t) <= 1e-8 * best.t && lp.ll >= best.ll - tolEnd) return legacy;
    var res = best.t * scale * scale;
    if (!isFinite(res)) throw new RangeError("ML variance exceeds floating-point range");
    return res;
  }
  // shared pool() for every estimator; ML passes the global-maximum tau2 above as pool()'s documented tau2 override.
  function pool(yi, vi, opts) {
    var core = global.AlmMaCore;
    if (!opts || opts.method !== "ML") return core.pool(yi, vi, opts);
    var o = {};
    for (var key in opts) if (Object.prototype.hasOwnProperty.call(opts, key)) o[key] = opts[key];
    o.tau2 = tau2ML(yi, vi);
    return core.pool(yi, vi, o);
  }

  var api = { METHODS: METHODS, TESTS: TESTS, TEST_NAME: TEST_NAME, lgamma: lgamma, gammaQ: gammaQ,
    pchisqUpper: pchisqUpper, extend: extend, fmtP: fmtP, tau2ML: tau2ML, pool: pool };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmMmaRe = api;
})(typeof window !== "undefined" ? window : globalThis);
