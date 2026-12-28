/* refined-tsa/refined-tsa.js -- refined trial sequential analysis (RTSA conventions) for allmeta.
 *
 * What it computes (all in the browser, no network):
 *   1. A meta-analysis of 2x2 counts as RTSA 0.2.2 does it: Mantel-Haenszel fixed effect (RR, OR, RD), DerSimonian-Laird
 *      tau^2 on inverse-variance weights, random-effects estimate with the DL or DL + Hartung-Knapp-Sidik-Jonkman
 *      variance, I^2 and diversity D^2. Also (allmeta addition) the random-effects prediction interval with t(k-1).
 *   2. The required information size (RIS): fixed-effect RIS from the pooled-variance formula, and the
 *      heterogeneity-adjusted RIS three ways -- by D^2, by I^2, and by tau^2 (minimum number of further trials and
 *      participants per trial, as RTSA's minTrial()).
 *   3. Group-sequential boundaries by exact recursive numerical integration (Armitage, McPherson & Rowe 1969;
 *      Jennison & Turnbull 2000, ch. 19): alpha-spending efficacy boundaries (O'Brien-Fleming, Pocock, Hwang-Shih-DeCani,
 *      rho family), beta-spending futility boundaries that are NON-BINDING (efficacy boundaries ignore them) or BINDING
 *      (efficacy boundaries account for the futility stopping region), and the sequential-design inflation factor R
 *      (RTSA's "root"): the factor by which the fixed-design RIS is multiplied so the design keeps its power.
 *   4. The TSA-adjusted confidence interval at each look (estimate +/- efficacy boundary x SE, as RTSA), and the
 *      decision at each look.
 *   5. A living-update workflow: the design (RIS, R, spending) is locked at the first analysis; each added trial adds a
 *      look and earlier looks keep their boundaries.
 *
 * Two-sided spending conventions (opts.convention):
 *   "total"    (allmeta default, Lan & DeMets 1983): the spending function a(t) gives the TOTAL alpha over both
 *              sides; each side spends a(t)/2.
 *   "per-side" (RTSA, ldbounds, gsDesign): the spending function at level alpha/2 is applied to EACH side.
 * They agree for one-sided designs and coincide at t = 1. RTSA parity requires "per-side".
 *
 * Profiles (opts.profile):
 *   "rtsa"    reproduce RTSA 0.2.2 conventions (default re = "DL_HKSJ", D^2 computed from the HKSJ variance when
 *             HKSJ is used, minimum trial count = ceiling of the root).
 *   "allmeta" uses REML and the corrections documented in the README: D^2 uses the unscaled
 *             random-effects variance (Wetterslev 2009 definition, never negative), the minimum number of trials is the
 *             smallest integer k strictly greater than the root (so participants per trial is finite and positive),
 *             and tau^2 = 0 gives the fixed-effect answer instead of NaN.
 *
 * References: Wetterslev J, Thorlund K, Brok J, Gluud C. J Clin Epidemiol 2008;61:64-75.
 *   Wetterslev J, Thorlund K, Brok J, Gluud C. BMC Med Res Methodol 2009;9:86 (diversity D^2).
 *   Lan KKG, DeMets DL. Biometrika 1983;70:659-663. Jennison C, Turnbull BW. Group Sequential Methods. 2000.
 *   RTSA 0.2.2 (Soerensen AL, Olsen MH, Lange T, Gluud C; CRAN 2023), whose R source this engine follows.
 */
(function (global) {
  "use strict";

  // ------------------------------------------------------------------ numerics
  function qnorm(p) {                       // Wichura AS241 (R's qnorm)
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var q = p - 0.5;
    if (Math.abs(q) <= 0.425) {
      var r = 0.180625 - q * q;
      return q * (((((((2509.0809287301226727 * r + 33430.575583588128105) * r + 67265.770927008700853) * r + 45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r + 133.14166789178437745) * r + 3.387132872796366608)
        / (((((((5226.495278852854561 * r + 28729.085735721942674) * r + 39307.89580009271061) * r + 21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r + 42.313330701600911252) * r + 1);
    }
    var rr = q < 0 ? p : 1 - p, u = Math.sqrt(-Math.log(rr)), z;
    if (u <= 5) {
      u -= 1.6;
      z = (((((((0.00077454501427834140764 * u + 0.0227238449892691845833) * u + 0.24178072517745061177) * u + 1.27045825245236838258) * u + 3.64784832476320460504) * u + 5.7694972214606914055) * u + 4.6303378461565452959) * u + 1.42343711074968357734)
        / (((((((1.05075007164441684324e-9 * u + 0.0005475938084995344946) * u + 0.0151986665636164571966) * u + 0.14810397642748007459) * u + 0.68976733498510000455) * u + 1.6763848301838038494) * u + 2.05319162663775882187) * u + 1);
    } else {
      u -= 5;
      z = (((((((2.01033439929228813265e-7 * u + 0.0000271155556874348757815) * u + 0.0012426609473880784386) * u + 0.026532189526576123093) * u + 0.29656057182850489123) * u + 1.7848265399172913358) * u + 5.4637849111641143699) * u + 6.6579046435011037772)
        / (((((((2.04426310338993978564e-15 * u + 1.4215117583164458887e-7) * u + 1.8463183175100546818e-5) * u + 0.0007868691311456132591) * u + 0.0148753612908506148525) * u + 0.13692988092273580531) * u + 0.59983220655588793769) * u + 1);
    }
    return q < 0 ? -z : z;
  }
  // Upper tail Phi(-x) for x >= 0 without cancellation (Hart 1968 below 3, Laplace continued fraction above).
  function _tail(xa) {
    if (xa > 38) return 0;
    var e = Math.exp(-xa * xa / 2), b, c;
    if (xa < 3) {
      b = 3.52624965998911e-02 * xa + 0.700383064443688; b = b * xa + 6.37396220353165; b = b * xa + 33.912866078383;
      b = b * xa + 112.079291497871; b = b * xa + 221.213596169931; b = b * xa + 220.206867912376;
      c = e * b;
      b = 8.83883476483184e-02 * xa + 1.75566716318264; b = b * xa + 16.064177579207; b = b * xa + 86.7807322029461;
      b = b * xa + 296.564248779674; b = b * xa + 637.333633378831; b = b * xa + 793.826512519948; b = b * xa + 440.413735824752;
      return c / b;
    }
    b = xa;
    for (var k = 80; k >= 1; k--) b = xa + k / b;
    return e / b / 2.5066282746310002;
  }
  function pnorm(x) { if (x === Infinity) return 1; if (x === -Infinity) return 0; return x >= 0 ? 1 - _tail(x) : _tail(-x); }
  function pnormUpper(x) { if (x === Infinity) return 0; if (x === -Infinity) return 1; return x >= 0 ? _tail(x) : 1 - _tail(-x); }
  function dnorm(x) { return 0.3989422804014327 * Math.exp(-x * x / 2); }

  // log-gamma (Lanczos) and regularised incomplete beta (Lentz) for the t distribution.
  function lgamma(x) {
    var g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
      12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    var a = g[0], t = x + 7.5;
    for (var i = 1; i < 9; i++) a += g[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  function _betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap, m, m2, aa, del, h;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    d = 1 / d; h = d;
    for (m = 1; m <= 1000; m++) {
      m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  }
  function pbetaReg(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * _betacf(a, b, x) / a;
    return 1 - bt * _betacf(b, a, 1 - x) / b;
  }
  // Upper tail of Student t: P(T > t) for t >= 0.
  function ptUpper(t, df) {
    if (t < 0) return 1 - ptUpper(-t, df);
    return 0.5 * pbetaReg(df / (df + t * t), df / 2, 0.5);
  }
  function qt(p, df) {                       // quantile of Student t, p in (0,1)
    if (!(df > 0)) return NaN;
    if (p === 0.5) return 0;
    if (p < 0.5) return -qt(1 - p, df);
    var target = 1 - p, lo = 0, hi = 1;
    while (ptUpper(hi, df) > target) { hi *= 2; if (hi > 1e12) break; }
    for (var it = 0; it < 300; it++) {
      var mid = (lo + hi) / 2;
      if (ptUpper(mid, df) > target) lo = mid; else hi = mid;
      if (hi - lo <= 1e-15 * Math.max(1, mid)) break;
    }
    return (lo + hi) / 2;
  }

  // ------------------------------------------------------------------ helpers
  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function fin(x) { return typeof x === "number" && isFinite(x); }
  function RefusalError(msg) { var e = new Error(msg); e.refusal = true; return e; }

  // ------------------------------------------------------------------ meta-analysis (RTSA metaPrepare + synthesize)
  // rows: [{ study, eI, nI, eC, nC, order? }]. Returns the prepared data as RTSA's metaPrepare().
  function metaPrepare(rows, opts) {
    opts = opts || {};
    var outcome = opts.outcome || "RR", zeroAdj = opts.zeroAdj ?? 0.5;
    if (["RR", "OR", "RD"].indexOf(outcome) < 0) throw RefusalError("outcome must be RR, OR or RD");
    if (!Array.isArray(rows) || rows.length === 0) throw RefusalError("no studies");
    rows.forEach(function (r, i) {
      ["eI", "nI", "eC", "nC"].forEach(function (k) {
        if (!fin(r[k]) || r[k] < 0) throw RefusalError("study " + (i + 1) + ": " + k + " must be a non-negative number");
      });
      if (r.eI > r.nI || r.eC > r.nC) throw RefusalError("study " + (i + 1) + ": events exceed participants");
      if (!(r.nI > 0) || !(r.nC > 0)) throw RefusalError("study " + (i + 1) + ": each arm needs participants");
    });
    var removed = [], data = [];
    rows.forEach(function (r, i) {
      // A double-zero trial carries information on the risk difference (RD 0) and Mantel-Haenszel keeps it, as metafor
      // rma.mh and meta::metabin do (Codex #801); RTSA 0.2.2 removes it, so only its profile does.
      if (r.eI === 0 && r.eC === 0 && !(outcome === "RD" && opts.profile !== "rtsa")) { removed.push({ index: i, reason: "no events in either arm" }); return; }
      // An all-event trial carries information on the risk ratio (RR 1): meta::metabin keeps it with its 0.5 correction
      // (Codex #801). RTSA 0.2.2 removes it, so its profile does; for the odds ratio it carries no MH weight.
      var allEv = r.eI === r.nI && r.eC === r.nC, keepAll = allEv && outcome === "RR" && opts.profile !== "rtsa";
      if ((outcome === "RR" || outcome === "OR") && allEv && !keepAll) { removed.push({ index: i, reason: "all participants had the event in both arms" }); return; }
      var d = { index: i, study: r.study, eI: r.eI, nI: r.nI, eC: r.eC, nC: r.nC, adjusted: false };
      if (r.eI === 0 || r.eC === 0 || keepAll) { // RTSA: continuity correction only when an arm has zero events
        d.eI += zeroAdj; d.nI += 2 * zeroAdj; d.eC += zeroAdj; d.nC += 2 * zeroAdj; d.adjusted = true;
      }
      data.push(d);
    });
    if (data.length === 0) throw RefusalError("no study has events: the " + outcome + " cannot be estimated");
    data.forEach(function (d) {
      var pI = d.eI / d.nI, pC = d.eC / d.nC;
      if (outcome === "RD") {
        var raw = rows[d.index];
        // meta::metabin uses raw risk differences with continuity-corrected MH weights and variance.
        d.te = opts.profile === "rtsa" ? pI - pC : raw.eI / raw.nI - raw.eC / raw.nC;
        d.sig = Math.sqrt(pI * (1 - pI) / d.nI + pC * (1 - pC) / d.nC);
      }
      else if (outcome === "OR") { d.te = (pI / (1 - pI)) / (pC / (1 - pC)); d.sig = Math.sqrt(1 / d.eI + 1 / (d.nI - d.eI) + 1 / d.eC + 1 / (d.nC - d.eC)); }
      else { d.te = pI / pC; d.sig = Math.sqrt(1 / d.eI - 1 / d.nI + 1 / d.eC - 1 / d.nC); }
      if (!fin(d.sig) || !(d.sig > 0)) throw RefusalError("study " + (d.index + 1) + ": the standard error is not finite (a non-event cell is zero for an odds ratio); this page does not apply a correction there");
    });
    // Mantel-Haenszel weights and variance (Greenland-Robins / Robins-Breslow-Greenland), RTSA metaPrepare().
    var A = data.map(function (d) { return d.eI; }), B = data.map(function (d) { return d.nI - d.eI; }),
      C = data.map(function (d) { return d.eC; }), D = data.map(function (d) { return d.nC - d.eC; }),
      N = data.map(function (d, i) { return A[i] + B[i] + C[i] + D[i]; }), w, svpe;
    if (outcome === "OR") {
      w = data.map(function (d, i) { return B[i] * C[i] / N[i]; });
      var T1 = A.map(function (a, i) { return (a + D[i]) / N[i]; }), T2 = B.map(function (b, i) { return (b + C[i]) / N[i]; }),
        T3 = A.map(function (a, i) { return a * D[i] / N[i]; }), T4 = B.map(function (b, i) { return b * C[i] / N[i]; });
      var s3 = sum(T3), s4 = sum(T4);
      svpe = sum(T1.map(function (t1, i) { return 0.5 * ((t1 * T3[i]) / (s3 * s3) + (t1 * T4[i] + T2[i] * T3[i]) / (s3 * s4) + T2[i] * T4[i] / (s4 * s4)); }));
    } else if (outcome === "RR") {
      w = data.map(function (d, i) { return d.nI * C[i] / N[i]; });
      var D1 = data.map(function (d, i) { return ((A[i] + B[i]) * (C[i] + D[i]) * (A[i] + C[i]) - A[i] * C[i] * N[i]) / (N[i] * N[i]); }),
        R = data.map(function (d, i) { return A[i] * (C[i] + D[i]) / N[i]; }), S = data.map(function (d, i) { return C[i] * (A[i] + B[i]) / N[i]; });
      svpe = sum(D1) / (sum(R) * sum(S));
    } else {
      w = data.map(function (d, i) { return d.nI * d.nC / N[i]; });
      var den = Math.pow(sum(data.map(function (d, i) { return d.nI * d.nC / N[i]; })), 2), num;
      if (opts.profile === "rtsa") {
        // RTSA 0.2.2's RD variance expression, reproduced as written for parity (it cubes the whole count product)
        num = sum(data.map(function (d, i) { return (Math.pow(A[i] * B[i] * d.nI, 3) + Math.pow(C[i] * D[i] * d.nC, 3)) / Math.pow(d.nI * d.nC * N[i], 2); }));
      } else {
        // Greenland-Robins MH RD variance as meta::metabin: sum (a b n0^3 + c d n1^3) / (n1 n0 N^2) / (sum n1 n0 / N)^2
        num = sum(data.map(function (d, i) { return (A[i] * B[i] * Math.pow(d.nC, 3) + C[i] * D[i] * Math.pow(d.nI, 3)) / (d.nI * d.nC * N[i] * N[i]); }));
      }
      svpe = num / den;
    }
    var pe = sum(data.map(function (d, i) { return d.te * w[i]; })) / sum(w);
    return { outcome: outcome, data: data, removed: removed, mhW: w, mhPe: pe, mhVar: svpe, nRows: rows.length };
  }

  // tau^2 estimators on (yi, vi). DL (RTSA), PM and REML (allmeta options).
  function tau2DL(y, v) {
    var w = v.map(function (x) { return 1 / x; }), sw = sum(w), mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
    var Q = sum(w.map(function (wi, i) { return wi * (y[i] - mu) * (y[i] - mu); })), df = y.length - 1;
    var U = sw - sum(w.map(function (wi) { return wi * wi; })) / sw;
    return { tau2: Q > df ? (Q - df) / U : 0, Q: Q, df: df };
  }
  function tau2PM(y, v) {
    var k = y.length;
    function gq(t) { var w = v.map(function (x) { return 1 / (x + t); }), sw = sum(w), mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw; return sum(w.map(function (wi, i) { return wi * (y[i] - mu) * (y[i] - mu); })) - (k - 1); }
    if (gq(0) <= 0) return 0;
    var lo = 0, hi = 1;
    while (gq(hi) > 0) hi *= 2;
    for (var it = 0; it < 200; it++) { var m = (lo + hi) / 2; if (gq(m) > 0) lo = m; else hi = m; if (hi - lo < 1e-14 * Math.max(1, hi)) break; }
    return (lo + hi) / 2;
  }
  // REML restricted log-likelihood (up to a constant) at tau^2 = t.
  function remlLL(y, v, t) {
    var w = v.map(function (x) { return 1 / (x + t); }), sw = sum(w), mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
    return -0.5 * (sum(v.map(function (x) { return Math.log(x + t); })) + Math.log(sw) + sum(w.map(function (wi, i) { return wi * (y[i] - mu) * (y[i] - mu); })));
  }
  // Compare the boundary and positive maxima. A fixed point can converge to an inferior
  // positive maximum, so checking it against zero alone is insufficient.
  function tau2REML(y, v) {
    if (y.length < 2) return 0;
    function score(t) {
      var w = v.map(function (x) { return 1 / (x + t); }), sw = sum(w);
      var mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
      return sum(w.map(function (wi, i) { return wi * wi * (y[i] - mu) * (y[i] - mu); })) - sw + sum(w.map(function (wi) { return wi * wi; })) / sw;
    }
    var best = 0, ll = remlLL(y, v, 0);
    function consider(t) { var l = remlLL(y, v, t); if (l > ll) { best = t; ll = l; } }
    consider(tau2REMLroot(y, v));
    var minV = Math.min.apply(null, v), maxV = Math.max.apply(null, v);
    var range = Math.max.apply(null, y) - Math.min.apply(null, y);
    // Beyond this bound the score is negative: weighted residuals are bounded by range,
    // and sw - sum(w^2)/sw >= (k-1)/(maxV+t).
    var hi = Math.max(maxV, 2 * y.length * range * range / (y.length - 1));
    var lo = 0, slo = score(0), x = minV * 1e-6;
    for (;;) {
      x = Math.min(x, hi);
      var sx = score(x);
      if (slo > 0 && sx <= 0) {
        var a = lo, b = x;
        for (var it = 0; it < 100 && b - a > 1e-13 * Math.max(minV, b); it++) {
          var mid = (a + b) / 2;
          if (score(mid) > 0) a = mid; else b = mid;
        }
        consider((a + b) / 2);
      }
      if (x === hi) break;
      lo = x; slo = sx; x *= 1.1;
    }
    return best;
  }
  function tau2REMLroot(y, v) {
    var t = Math.max(0, tau2DL(y, v).tau2), conv = false;
    for (var it = 0; it < 500; it++) {
      var w = v.map(function (x) { return 1 / (x + t); }), sw = sum(w), mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
      var num = sum(w.map(function (wi, i) { return wi * wi * ((y[i] - mu) * (y[i] - mu) - v[i]); })) + 0;
      var sw2 = sum(w.map(function (wi) { return wi * wi; }));
      var tn = num / sw2 + 1 / sw;       // REML fixed-point (Viechtbauer 2005, eq. 9)
      tn = Math.max(0, tn);
      if (Math.abs(tn - t) < 1e-12 * Math.max(1, t)) { t = tn; conv = true; break; }
      t = tn;
    }
    if (conv) return t;
    // The fixed point can creep towards 0 for thousands of steps; its last iterate is not an estimate (Codex #801: 0.113
    // where the REML optimum is 0). Solve the REML score equation instead: 0 when the score at 0 is not positive, else
    // the root bracketed between 0 and a doubled upper bound.
    function score(t) {
      var w = v.map(function (x) { return 1 / (x + t); }), sw = sum(w), mu = sum(w.map(function (wi, i) { return wi * y[i]; })) / sw;
      return sum(w.map(function (wi, i) { return wi * wi * (y[i] - mu) * (y[i] - mu); })) - sw + sum(w.map(function (wi) { return wi * wi; })) / sw;
    }
    if (!(score(0) > 0)) return 0;
    var lo = 0, hi = Math.max(1e-8, t);
    for (var d = 0; score(hi) > 0; d++) { if (d > 200) throw RefusalError("the REML estimate of tau^2 could not be found"); lo = hi; hi *= 2; }
    for (var b = 0; b < 200 && hi - lo > 1e-14 * Math.max(1e-300, hi); b++) { var m = 0.5 * (lo + hi); if (score(m) > 0) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }

  // synthesize(): fixed and random effects as RTSA's synthesize(), plus the prediction interval.
  // opts.re: "DL_HKSJ" (RTSA default), "DL", "PM", "REML". opts.profile: "rtsa" | "allmeta". conf: 0.95.
  function synthesize(prep, opts) {
    opts = opts || {};
    var re = opts.re || "DL_HKSJ", profile = opts.profile || "rtsa", conf = opts.conf ?? 0.95;
    var outcome = prep.outcome, data = prep.data, k = data.length, df = k - 1, zc = qnorm(1 - (1 - conf) / 2);
    var ratio = outcome !== "RD";
    var y = data.map(function (d) { return ratio ? Math.log(d.te) : d.te; }), v = data.map(function (d) { return d.sig * d.sig; });
    var wIV = v.map(function (x) { return 1 / x; }), vIV = k > 1 ? 1 / sum(wIV) : v[0];
    // fixed effect: Mantel-Haenszel (RTSA weights = "MH")
    var fEst = ratio ? Math.log(prep.mhPe) : prep.mhPe, fVar = prep.mhVar;
    var fixed = { est: fEst, var: fVar, se: Math.sqrt(fVar), z: fEst / Math.sqrt(fVar), lo: fEst - zc * Math.sqrt(fVar), hi: fEst + zc * Math.sqrt(fVar), seRtsaCI: Math.sqrt(fVar) };
    var out = { k: k, outcome: outcome, fixed: fixed, vIV: vIV, tau2: 0, Q: 0, I2: 0, D2: 0, D2rtsa: 0, random: null, pi: null, re: re };
    if (df === 0) return out;
    var dl = tau2DL(y, v);
    out.Q = dl.Q;
    out.I2 = (dl.Q - df) / dl.Q >= 0 ? (dl.Q - df) / dl.Q : 0;
    var tau2 = dl.tau2;
    if (re === "PM") tau2 = tau2PM(y, v);
    else if (re === "REML") tau2 = tau2REML(y, v);
    out.tau2 = tau2;
    var wR = v.map(function (x) { return 1 / (x + tau2); }), swR = sum(wR);
    var mu = sum(wR.map(function (w, i) { return w * y[i]; })) / swR, vDL = 1 / swR, vR = vDL, crit = zc;
    if (re === "DL_HKSJ") {
      vR = (1 / df) * sum(wR.map(function (w, i) { return w * (y[i] - mu) * (y[i] - mu) / swR; }));
      crit = qt(1 - (1 - conf) / 2, df);
    }
    // Prediction interval (allmeta addition; RTSA reports none): mu +/- t_{k-1} sqrt(tau^2 + SE^2), with the
    // random-effects SE as used (HKSJ when chosen). Defined for k >= 2, also when tau^2 = 0.
    var tq = qt(1 - (1 - conf) / 2, df), half = tq * Math.sqrt(tau2 + vR);
    out.pi = { lo: mu - half, hi: mu + half, df: df, tcrit: tq, mu: mu, se: Math.sqrt(vR) };
    if (!(tau2 > 0)) return out;                         // RTSA: no random-effects block when tau^2 = 0
    if (re === "DL" || re === "DL_HKSJ") fixed.seRtsaCI = Math.sqrt(vIV);   // RTSA overwrites its stored fixed variance here
    out.random = { est: mu, var: vR, se: Math.sqrt(vR), z: mu / Math.sqrt(vR), lo: mu - crit * Math.sqrt(vR), hi: mu + crit * Math.sqrt(vR), varDL: vDL };
    out.D2rtsa = 1 - vIV / vR;                              // RTSA: 1 - v_fixed(IV) / v_random(as used, HKSJ if chosen)
    out.D2 = Math.max(0, 1 - vIV / vDL);                    // Wetterslev 2009: variances of the pooled estimates
    if (profile === "allmeta") out.D2used = out.D2; else out.D2used = out.D2rtsa;
    return out;
  }

  // ------------------------------------------------------------------ required information size
  function _zsum(alpha, beta, side) { return qnorm(1 - alpha / side) + qnorm(1 - beta); }
  function _invlogit(x) { return 1 / (1 + Math.exp(-x)); }
  function _logit(x) { return Math.log(x / (1 - x)); }
  // Fixed-effect RIS (RTSA ris(): NF). opts: outcome, mc, pC, p1 (RD), sdMc (MD), alpha, beta, side.
  function risFixed(opts) {
    var outcome = opts.outcome, alpha = opts.alpha ?? 0.05, beta = opts.beta ?? 0.1, side = opts.side ?? 2, varMc, mcNf, pI = null;
    if (outcome === "RR" || outcome === "OR") {
      if (!(opts.pC > 0 && opts.pC < 1)) throw RefusalError("control-group risk pC must be in (0, 1)");
      if (!(opts.mc > 0)) throw RefusalError("the minimal relevant " + outcome + " must be positive");
      pI = outcome === "RR" ? Math.exp(Math.log(opts.pC) + Math.log(opts.mc)) : _invlogit(_logit(opts.pC) + Math.log(opts.mc));
      if (!(pI > 0 && pI < 1)) throw RefusalError("the intervention-group risk implied by pC and the " + outcome + " is not a probability");
      var p = (opts.pC + pI) / 2; varMc = p * (1 - p); mcNf = opts.pC - pI;
    } else if (outcome === "RD") {
      [opts.pC, opts.p1].forEach(function (x) { if (!(x >= 0 && x <= 1)) throw RefusalError("the control-group and intervention-group risks must be between 0 and 1"); });
      // Mean of the two arms' variances, as p(1 - p) is above. RTSA 0.2.2 ris() uses their SUM in the same formula,
      // which doubles the information size; only the RTSA profile reproduces that.
      varMc = (opts.pC * (1 - opts.pC) + opts.p1 * (1 - opts.p1)) / (opts.profile === "rtsa" ? 1 : 2); mcNf = opts.mc;
    } else if (outcome === "MD") {
      varMc = opts.sdMc * opts.sdMc; mcNf = opts.mc;
    } else throw RefusalError("unknown outcome");
    if (!(mcNf !== 0 && fin(mcNf))) throw RefusalError("the minimal relevant effect must differ from no effect");
    var zs = _zsum(alpha, beta, side);
    var raw = 2 * zs * zs * 2 * varMc / (mcNf * mcNf);
    return { NF: Math.ceil(raw), raw: raw, varMc: varMc, pI: pI, z: zs };
  }

  // tau^2-based minimum number of trials and participants per trial (RTSA minTrial()).
  // opts: outcome, mc, pC, p1, varMc (MD), tau2, varRandom (retrospective: variance of the current RE estimate),
  // alpha, beta, side, trials (optional number of further trials), profile.
  function minTrial(opts) {
    var outcome = opts.outcome, alpha = opts.alpha ?? 0.05, beta = opts.beta ?? 0.1, side = opts.side ?? 2;
    var profile = opts.profile || "rtsa", tau2 = opts.tau2, vR = opts.varRandom ?? null;
    var mc = (outcome === "RR" || outcome === "OR") ? Math.log(opts.mc) : opts.mc;
    var zs = _zsum(alpha, beta, side), zz = zs * zs / (mc * mc), varMc;
    if (outcome === "RR") { var pI = Math.exp(Math.log(opts.pC) + mc); varMc = 1 / opts.pC + 1 / pI - 2; }
    else if (outcome === "OR") { var pI2 = _invlogit(_logit(opts.pC) + mc); varMc = 1 / pI2 + 1 / opts.pC + 1 / (1 - pI2) + 1 / (1 - opts.pC); }
    else if (outcome === "RD") varMc = opts.pC * (1 - opts.pC) + opts.p1 * (1 - opts.p1);
    else varMc = opts.varMc;
    var warHet = null, rootR = null, denomScale;
    if (vR !== null) {
      denomScale = zz - 1 / vR;                 // trial / denomScale - tau2 = 0
      rootR = tau2 * denomScale;
      // RTSA searches the root by uniroot on (0, 1000): no root there when the current information already exceeds the
      // fixed-effect requirement (denomScale < 0), when tau2 = 0 makes the root 0 (endpoint), or beyond 1000.
      if (!(denomScale > 0) || !(rootR > 0 && rootR < 1000)) warHet = "Too low est. heterogeneity or too much information to calculate remaining RIS based on tau^2.";
    }
    var useRandom = vR !== null && warHet === null;
    var root = useRandom ? rootR : tau2 * zz;
    if (profile === "allmeta") {
      if (vR !== null && !(denomScale > 0)) {
        return { refused: "The current random-effects variance is already below what the fixed-effect requirement needs: no further trials are required by the tau^2 adjustment (RTSA returns negative participant numbers here).", warHet: warHet };
      }
      if (!(tau2 > 0)) return { refused: "tau^2 = 0: there is no heterogeneity to adjust for; use the fixed-effect RIS (RTSA returns NaN here).", warHet: warHet };
      var useR = vR !== null;
      var r = useR ? tau2 * denomScale : tau2 * zz;
      var m = Math.max(1, Math.floor(r) + 1);   // smallest integer strictly above the root
      var ds = useR ? denomScale : zz;
      var ppt = function (t) { return Math.ceil(2 * varMc / (t / ds - tau2)); };
      var cols = [m, m + 1, m + 2, m + 3];
      var res = { minTrial: m, root: r, trials: cols, perTrial: cols.map(ppt), warHet: warHet, varMc: varMc };
      res.total = res.trials.map(function (t, i) { return t * res.perTrial[i]; });
      if (opts.trials != null) {
        if (opts.trials < m) res.trialsNote = "The number of trials provided is less than the required number of trials";
        else res.chosen = { trials: opts.trials, perTrial: ppt(opts.trials), total: opts.trials * ppt(opts.trials) };
      }
      return res;
    }
    // RTSA 0.2.2 behaviour, reproduced: minTrial = ceiling(root) (root from uniroot, exact here).
    var mt = Math.ceil(root);
    if (!(warHet === null || mt !== 0)) return { warHet: warHet };
    var dsR = (vR === null || warHet === null) ? (vR === null ? zz : denomScale) : denomScale;
    var perTrialR = function (t) {
      if (vR === null && warHet === null) return Math.ceil(2 * varMc / (mc * mc * t / (zs * zs) - tau2));
      return Math.ceil(2 * varMc / (t / dsR - tau2));
    };
    var colsR = [mt, mt + 1, mt + 2, mt + 3], pt = colsR.map(perTrialR);
    var out = { minTrial: mt, root: root, trials: colsR, perTrial: pt, total: colsR.map(function (t, i) { return t * pt[i]; }), warHet: warHet, varMc: varMc };
    if (opts.trials != null) {
      if (opts.trials < mt) out.trialsNote = "The number of trials provided is less than the required number of trials";
      else out.chosen = { trials: opts.trials, perTrial: perTrialR(opts.trials), total: opts.trials * perTrialR(opts.trials) };
    }
    return out;
  }

  // ------------------------------------------------------------------ spending functions
  function spendCum(fam, a, t, param) {
    if (!(t > 0)) return 0;
    if (t > 1) t = 1;
    if (fam === "esOF") return 2 * pnormUpper(qnorm(1 - a / 2) / Math.sqrt(t));
    if (fam === "esPoc") return a * Math.log(1 + (Math.E - 1) * t);
    if (fam === "HSDC") { var g = param ?? -4; return g === 0 ? a * t : a * (1 - Math.exp(-g * t)) / (1 - Math.exp(-g)); }
    if (fam === "rho") { var r = param ?? 2; return a * Math.pow(t, r); }
    throw RefusalError("unknown spending function " + fam);
  }
  // Cumulative per-side alpha at t.
  function alphaSide(fam, alpha, t, side, convention, param) {
    if (side === 1) return spendCum(fam, alpha, t, param);
    return convention === "per-side" ? spendCum(fam, alpha / 2, t, param) : spendCum(fam, alpha, t, param) / 2;
  }

  // ------------------------------------------------------------------ recursive integration
  var R_MESH = 96;   // Jennison-Turnbull mesh; 48 left errors up to 3e-6 in z at looks spending < 1e-20
  function _gridPts(mu, lo, hi, r) {
    var pts = [], n = 6 * r - 1, j, x;
    if (!(hi > lo)) return [];
    if (isFinite(lo)) pts.push(lo);
    for (j = 1; j <= n; j++) {
      if (j < r) x = mu - 3 - 4 * Math.log(r / j);
      else if (j <= 5 * r) x = mu - 3 + 3 * (j - r) / (2 * r);
      else x = mu + 3 + 4 * Math.log(r / (6 * r - j));
      if (x > lo && x < hi) pts.push(x);
    }
    if (isFinite(hi)) pts.push(hi);
    return pts;
  }
  // Simpson grid on a union of intervals [[lo,hi],...]
  function _grid(mu, intervals, r) {
    var z = [], w = [];
    intervals.forEach(function (iv) {
      var pts = _gridPts(mu, iv[0], iv[1], r);
      if (pts.length < 2) return;
      var m = 2 * pts.length - 1, zz = new Array(m), ww = new Array(m), k;
      for (k = 0; k < pts.length; k++) zz[2 * k] = pts[k];
      for (k = 0; k < pts.length - 1; k++) zz[2 * k + 1] = (pts[k] + pts[k + 1]) / 2;
      for (k = 0; k < m; k++) ww[k] = 0;
      for (k = 0; k + 2 < m; k += 2) { var hh = (zz[k + 2] - zz[k]) / 6; ww[k] += hh; ww[k + 1] += 4 * hh; ww[k + 2] += hh; }
      for (k = 0; k < m; k++) { z.push(zz[k]); w.push(ww[k]); }
    });
    return { z: z, w: w };
  }
  function _mesh(Iprev, Ik, Inext) {
    var gap = Infinity;
    if (Inext != null && Inext > Ik) gap = Inext - Ik;
    if (Iprev != null && Ik > Iprev) gap = Math.min(gap, Ik - Iprev);
    if (!isFinite(gap)) return R_MESH;
    var need = Math.ceil(4 * Math.sqrt(Ik / gap));
    if (need > 1024) throw RefusalError("two looks are too close in information for an accurate boundary; merge them");
    return Math.max(R_MESH, need);
  }
  function _start(I1, theta, intervals, r) {
    var mu = theta * Math.sqrt(I1), g = _grid(mu, intervals, r);
    return { z: g.z, w: g.w, h: g.z.map(function (x) { return dnorm(x - mu); }), I: I1 };
  }
  function _cross(s, Ik, c, theta, upper) {
    if (s === null) {                               // first look: Z_1 ~ N(theta sqrt(I), 1)
      var mu = theta * Math.sqrt(Ik);
      return upper ? pnormUpper(c - mu) : pnorm(c - mu);
    }
    if (c === Infinity) return upper ? 0 : _massOf(s);
    if (c === -Infinity) return upper ? _massOf(s) : 0;
    var d = Ik - s.I, sd = Math.sqrt(d), sq = Math.sqrt(Ik), sp = Math.sqrt(s.I), p = 0, j, x;
    for (j = 0; j < s.z.length; j++) {
      x = (c * sq - s.z[j] * sp - theta * d) / sd;
      p += s.w[j] * s.h[j] * (upper ? pnormUpper(x) : pnorm(x));
    }
    return p;
  }
  function _massOf(s) { var p = 0; for (var j = 0; j < s.z.length; j++) p += s.w[j] * s.h[j]; return p; }
  function _advance(s, Ik, theta, intervals, r) {
    if (s === null) return _start(Ik, theta, intervals, r);
    var d = Ik - s.I, sd = Math.sqrt(d), sq = Math.sqrt(Ik), sp = Math.sqrt(s.I);
    var g = _grid(theta * Math.sqrt(Ik), intervals, r), h = new Array(g.z.length);
    var n = s.z.length, a = new Float64Array(n), zp = new Float64Array(n);
    for (var j = 0; j < n; j++) { a[j] = s.w[j] * s.h[j]; zp[j] = s.z[j] * sp; }
    // Grid points are in ascending order, so only those within 20 SD (relative weight above 1e-87) are visited.
    for (var i = 0, j0 = 0; i < g.z.length; i++) {
      var acc = 0, xs = g.z[i] * sq - theta * d, top = xs + 20 * sd;
      while (j0 < n && zp[j0] < xs - 20 * sd) j0++;
      for (j = j0; j < n && zp[j] < top; j++) { var u = (xs - zp[j]) / sd; acc += a[j] * Math.exp(-u * u / 2); }
      h[i] = acc * 0.3989422804014327 * sq / sd;
    }
    return { z: g.z, w: g.w, h: h, I: Ik };
  }
  function _bisect(fn, lo, hi, tol) {
    var flo = fn(lo), fhi = fn(hi);
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if ((flo > 0) === (fhi > 0)) return NaN;
    // Chandrupatla (1997): inverse quadratic interpolation where it is safe, bisection elsewhere. Same bracket and
    // tolerance as plain bisection, but about 10 evaluations instead of 45; one evaluation can be a whole design.
    tol = tol || 1e-12;
    var a = hi, fa = fhi, b = lo, fb = flo, c = hi, fc = fhi, t = 0.5;
    for (var it = 0; it < 300; it++) {
      var x = a + t * (b - a), fx = fn(x);
      if (fx === 0) return x;
      if ((fx > 0) === (fa > 0)) { c = a; fc = fa; } else { c = b; fc = fb; b = a; fb = fa; }
      a = x; fa = fx;                               // a = latest point; the root is between a and b
      var w = Math.abs(b - a);
      if (w <= tol) break;
      var edge = Math.min(0.5, 0.25 * tol / w), xi = (a - b) / (c - b), phi = (fa - fb) / (fc - fb);
      t = phi * phi < xi && (1 - phi) * (1 - phi) < 1 - xi
        ? fa / (fb - fa) * fc / (fb - fc) + (c - a) / (b - a) * fa / (fc - fa) * fb / (fc - fb) : 0.5;
      t = t >= edge ? Math.min(t, 1 - edge) : edge;   // also catches NaN
    }
    return (a + b) / 2;
  }

  // Continuation region at a look (z-scale): side 2 -> (-b, b) minus the futility wedge (-l, l) when binding;
  // side 1 -> (l, b) with l = -Infinity when there is no (binding) futility bound.
  function _regionH0(side, b, l) {
    if (side === 1) return [[fin(l) ? l : -Infinity, b]];
    if (fin(l) && l > 0) return l < b ? [[-b, -l], [l, b]] : [];
    return [[-b, b]];
  }

  // Efficacy boundaries under H0 for information I (any positive scale) and per-side increments inc.
  // fut (optional) = binding futility bounds per look (null/NaN entries = none).
  function efficacyBounds(I, inc, side, fut) {
    var K = I.length, b = new Array(K), s = null;
    for (var k = 0; k < K; k++) {
      var a = inc[k];
      if (!(a > 0)) b[k] = Infinity;
      else if (k === 0) b[0] = -qnorm(a);
      else {
        var ss = s, Ik = I[k];
        var mass = _massOf(ss);
        if (a >= mass) b[k] = -Infinity;
        else b[k] = _bisect(function (c) { return _cross(ss, Ik, c, 0, true) - a; }, -40, 40, 1e-13);
      }
      if (k < K - 1) {
        var r = _mesh(k > 0 ? I[k - 1] : null, I[k], I[k + 1]);
        var lk = fut ? fut[k] : null;
        s = _advance(s, I[k], 0, _regionH0(side, b[k], lk), r);
      }
    }
    return b;
  }

  // Beta-spending futility bounds (RTSA convention: recursion on the upper continuation region (l_j, b_j) under the
  // design drift theta). I: information in units of the fixed-design RIS; tau: beta-spending times; eff: upper efficacy.
  // rm: number of leading looks that spend no beta. Returns za (-Infinity = no futility stop at that look).
  function betaBounds(I, tau, eff, beta, fam, theta, rm, param) {
    var K = I.length, cum = tau.map(function (x, i) { return i < rm ? 0 : spendCum(fam, beta, x, param); });
    var za = new Array(K), s = null;
    for (var k = 0; k < K; k++) {
      var inc = k === 0 ? cum[0] : cum[k] - cum[k - 1], Ik = I[k];
      if (!(inc > 1e-15)) za[k] = -Infinity;
      else if (k === 0) za[0] = theta * Math.sqrt(Ik) + qnorm(inc);
      else {
        var ss = s;
        za[k] = _bisect(function (c) { return _cross(ss, Ik, c, theta, false) - inc; }, -40, 40, 1e-13);
        if (!fin(za[k])) za[k] = fin(eff[k]) ? eff[k] : 40;   // all remaining mass spent: futility at the efficacy bound
      }
      if (k < K - 1) {
        var r = _mesh(k > 0 ? I[k - 1] : null, Ik, I[k + 1]);
        s = _advance(s, Ik, theta, [[fin(za[k]) ? za[k] : -Infinity, eff[k]]], r);
      }
    }
    return za;
  }

  // Probability of crossing the upper efficacy bound (per look) under drift theta, with continuation region given
  // by efficacy (lower -b for side 2) and, when binding, the futility region.
  function crossingProbs(I, b, side, theta, fut, binding) {
    var K = I.length, p = [], s = null;
    for (var k = 0; k < K; k++) {
      p.push(_cross(s, I[k], b[k], theta, true));
      if (k < K - 1) {
        var r = _mesh(k > 0 ? I[k - 1] : null, I[k], I[k + 1]);
        var l = (binding && fut) ? fut[k] : null;
        s = _advance(s, I[k], theta, _regionH0(side, b[k], l), r);
      }
    }
    return p;
  }

  // ------------------------------------------------------------------ design (RTSA boundaries(type = "design"))
  // opts: timing (fractions of the maximum information, increasing; 1 appended if max < 1), alpha, beta, side,
  // futility ("none" | "non-binding" | "binding"), esAlpha, esBeta, gammaA/rhoA, gammaB/rhoB, convention.
  function _scanRoot(g, from, to, step) {
    var a = from, ga = g(a);
    for (var x = from + step; step > 0 ? x <= to + 1e-12 : x >= to - 1e-12; x += step) {
      var gx = g(x);
      if (fin(ga) && fin(gx) && (ga > 0) !== (gx > 0)) return _bisect(g, Math.min(a, x), Math.max(a, x), 1e-12);
      if (gx === 0) return x;
      a = x; ga = gx;
    }
    return NaN;
  }
  function _findRoot(g, hint) {
    if (fin(hint)) {                                   // secant steps from a previous root, kept only if they settle close by
      var x0 = hint - 1e-4, x1 = hint, g0 = g(x0), g1 = g(x1);
      for (var n = 0; n < 8 && fin(g0) && fin(g1) && g1 !== g0; n++) {
        var x2 = x1 - g1 * (x1 - x0) / (g1 - g0);
        if (!(Math.abs(x2 - hint) < 0.02)) break;
        if (Math.abs(x2 - x1) < 1e-11) return x2;
        x0 = x1; g0 = g1; x1 = x2; g1 = g(x1);
      }
      // otherwise a narrow bracket around the previous root
      var lo = hint - 0.005, hi = hint + 0.005, glo = g(lo), ghi = g(hi);
      if (fin(glo) && fin(ghi) && (glo > 0) !== (ghi > 0)) return _bisect(g, lo, hi, 1e-12);
    }
    var R = _scanRoot(g, 0.9, 3, 0.05);
    if (!fin(R)) R = _scanRoot(g, 0.9, 0.2, -0.05);
    if (!fin(R)) R = _scanRoot(g, 3, 12, 0.25);
    return R;
  }
  function _par(es, opts, which) { return es === "HSDC" ? opts["gamma" + which] : es === "rho" ? opts["rho" + which] : null; }

  function design(opts) {
    var alpha = opts.alpha ?? 0.05, beta = opts.beta ?? 0.1, side = opts.side ?? 2;
    var fut = opts.futility || "none", conv = opts.convention || "total";
    var esA = opts.esAlpha || "esOF", esB = opts.esBeta || "esOF";
    var pA = _par(esA, opts, "A"), pB = _par(esB, opts, "B");
    var t = (opts.timing || []).slice();
    if (!t.length) throw RefusalError("timing is empty");
    t.forEach(function (x, i) { if (!(x > 0) || (i > 0 && !(x > t[i - 1]))) throw RefusalError("timing must be positive and increasing"); });
    if (t[t.length - 1] < 1) t.push(1);
    var K = t.length;
    var cum = t.map(function (x) { return alphaSide(esA, alpha, x, side, conv, pA); });
    var inc = cum.map(function (c, i) { return Math.max(0, i ? c - cum[i - 1] : c); });
    var delta = Math.abs(qnorm(alpha / side) + qnorm(beta));
    var b = efficacyBounds(t, inc, side, null), R, l = null, rm = 0;
    function power(Rx, bb, ll, binding) { var I = t.map(function (x) { return x * Rx; }); return sum(crossingProbs(I, bb, side, delta, ll, binding)); }
    if (fut === "none") {
      R = _bisect(function (Rx) { return power(Rx, b, null, false) - (1 - beta); }, 0.2, 20, 1e-13);
    } else {
      var futDesign = function (bb, hint) {
        var gfun = function (rmx) { return function (Rx) { var I = t.map(function (x) { return x * Rx; }); var za = betaBounds(I, t, bb, beta, esB, delta, rmx, pB); var dd = bb[K - 1] - za[K - 1];
          // Exactly 0: all the remaining mass is spent (za was set to the efficacy bound), so R is too large, not a root.
          return dd === 0 ? -1 : dd; }; };
        var Rx = _findRoot(gfun(0), hint ? hint.R0 : null), rmx = 0, R0 = Rx;
        if (!fin(Rx)) throw RefusalError("the futility design could not be solved (no information inflation factor found)");
        var za = betaBounds(t.map(function (x) { return x * Rx; }), t, bb, beta, esB, delta, 0, pB);
        if (side === 2) {
          rmx = za.filter(function (x) { return x < 0; }).length;
          if (rmx > 0) {
            if (rmx >= K) throw RefusalError("no look can carry a positive futility boundary");
            Rx = _findRoot(gfun(rmx), hint && hint.rm === rmx ? hint.R : null);
            if (!fin(Rx)) throw RefusalError("the futility design could not be solved after dropping negative futility looks");
            za = betaBounds(t.map(function (x) { return x * Rx; }), t, bb, beta, esB, delta, rmx, pB);
          }
        }
        return { R: Rx, za: za, rm: rmx, R0: R0 };
      };
      var fd = futDesign(b);
      // RTSA 0.2.2 refuses a two-sided binding design when every look but the last has a negative futility bound
      // ("It is not possible to compute the design with futility."); the RTSA profile does the same.
      if (fut === "binding" && side === 2 && (opts.profile || "allmeta") === "rtsa" && fd.rm === K - 1)
        throw RefusalError("It is not possible to compute the design with futility.");
      if (fut === "binding") {
        // Fixed point: efficacy accounts for the binding futility region; futility and R depend on efficacy.
        // A coarse mesh gets close (1e-7), the full mesh finishes; every third step extrapolates (Aitken), since the
        // error shrinks by a steady factor per step. The stopping rule is a plain step that changes nothing.
        var fine = R_MESH;
        [Math.min(24, fine), fine].forEach(function (mesh, phase) {
          R_MESH = mesh;
          try {
            var dPrev = null;
            for (var it = 0; it < 200; it++) {
              var lb = fd.za.map(function (x) { return fin(x) ? x : null; });
              var bNew = efficacyBounds(t, inc, side, lb);
              if (!fin(bNew[K - 1])) bNew[K - 1] = fd.za[K - 1];
              var fdNew = futDesign(bNew, fd);
              var diff = Math.abs(fdNew.R - fd.R);
              for (var kk = 0; kk < K; kk++) { if (fin(bNew[kk]) && fin(b[kk])) diff = Math.max(diff, Math.abs(bNew[kk] - b[kk])); }
              var step = fdNew.za.map(function (x, m) { return fin(x) && fin(fd.za[m]) ? x - fd.za[m] : 0; });
              b = bNew; fd = fdNew;
              if (diff < (phase ? 1e-10 : 1e-7)) break;
              if (dPrev && it % 3 === 2) {
                var nn = 0, np = 0;
                for (kk = 0; kk < K; kk++) { nn += step[kk] * dPrev[kk]; np += dPrev[kk] * dPrev[kk]; }
                var lam = np > 0 ? nn / np : 0;
                if (Math.abs(lam) < 0.9) fd = Object.assign({}, fd, { za: fd.za.map(function (x, m) { return fin(x) ? x + step[m] * lam / (1 - lam) : x; }) });
              }
              dPrev = step;
              if (phase && it === 199) throw RefusalError("the binding futility design did not converge");
            }
          } finally { R_MESH = fine; }
        });
      }
      R = fd.R; l = fd.za; rm = fd.rm;
    }
    var I = t.map(function (x) { return x * R; });
    var lBind = fut === "binding" ? l : null;
    var pw = sum(crossingProbs(I, b, side, delta, lBind, fut === "binding"));
    var tIe = sum(crossingProbs(I, b, side, 0, lBind, fut === "binding"));
    var futOut = l ? l.map(function (x) { return fin(x) && !(side === 2 && x < 0) ? x : null; }) : null;
    return { timing: t, alpha: alpha, beta: beta, side: side, futility: fut, convention: conv, esAlpha: esA, esBeta: fut === "none" ? null : esB,
      alphaCumSide: cum, alphaIncSide: inc, upper: b, lower: side === 2 ? b.map(function (x) { return -x; }) : null,
      futUpper: futOut, futLower: futOut && side === 2 ? futOut.map(function (x) { return x === null ? null : -x; }) : null,
      root: R, delta: delta, power: pw, typeIupper: tIe, typeI: side === 2 ? 2 * tIe : tIe, rm: rm };
  }

  // ------------------------------------------------------------------ analysis boundaries (RTSA type = "analysis")
  // u: information at the looks in units of the fixed-design RIS (n/RIS), with the final planned look R appended by the
  // caller as RTSA does; R: design inflation. Alpha is spent at u / max(u) when some u > 1 (RTSA).
  function analysisBounds(opts) {
    var alpha = opts.alpha ?? 0.05, beta = opts.beta ?? 0.1, side = opts.side ?? 2;
    var fut = opts.futility || "none", conv = opts.convention || "total", R = opts.R;
    var esA = opts.esAlpha || "esOF", esB = opts.esBeta || "esOF";
    var pA = _par(esA, opts, "A"), pB = _par(esB, opts, "B");
    var u = opts.u.slice(), K = u.length, mx = Math.max.apply(null, u);
    var tau = mx > 1 ? u.map(function (x) { return x / mx; }) : u.slice();
    var cum = tau.map(function (x) { return alphaSide(esA, alpha, x, side, conv, pA); });
    var inc = cum.map(function (c, i) { return Math.max(0, i ? c - cum[i - 1] : c); });
    var delta = Math.abs(qnorm(alpha / side) + qnorm(beta));
    var b = efficacyBounds(u, inc, side, null), l = null;
    if (fut !== "none") {
      var tb = u.map(function (x) { return x / R; });
      var calcL = function (bb) {
        var za = betaBounds(u, tb, bb, beta, esB, delta, 0, pB), rm = 0;
        if (side === 2) {
          for (var rep = 0; rep < 2; rep++) {
            rm = za.filter(function (x) { return x < 0; }).length;
            if (rm === 0 || rm >= K) break;
            za = betaBounds(u, tb, bb, beta, esB, delta, rm, pB);
          }
        }
        return za;
      };
      l = calcL(b);
      if (fut === "binding") {
        for (var it = 0; it < 200; it++) {
          var lb = l.map(function (x) { return fin(x) ? x : null; });
          var bNew = efficacyBounds(u, inc, side, lb);
          var lNew = calcL(bNew), diff = 0;
          for (var k = 0; k < K; k++) {
            if (fin(bNew[k]) && fin(b[k])) diff = Math.max(diff, Math.abs(bNew[k] - b[k]));
            if (fin(lNew[k]) && fin(l[k])) diff = Math.max(diff, Math.abs(lNew[k] - l[k]));
          }
          b = bNew; l = lNew;
          if (diff < 1e-10) break;
        }
      }
      if (fin(l[K - 1]) && fin(b[K - 1]) && l[K - 1] > b[K - 1]) l[K - 1] = b[K - 1];   // RTSA: futility capped at efficacy at the last look
    }
    var futOut = l ? l.map(function (x) { return fin(x) && !(side === 2 && x < 0) ? x : null; }) : null;
    return { u: u, tau: tau, alphaCumSide: cum, alphaIncSide: inc, upper: b, lower: side === 2 ? b.map(function (x) { return -x; }) : null,
      futUpper: futOut, futLower: futOut && side === 2 ? futOut.map(function (x) { return x === null ? null : -x; }) : null, delta: delta };
  }

  // ------------------------------------------------------------------ full RTSA-style retrospective analysis
  function _filterLooks(tim, idx) {          // RTSA: drop looks adding <= 1% information
    var inc = tim.map(function (x, i) { return x - (i ? tim[i - 1] : 0); });
    if (inc.every(function (d) { return d > 0.01; })) return { t: tim, idx: idx };
    if (!tim.some(function (x) { return x > 0.01; })) throw RefusalError("There is less than 1% information available for the entire trial sequential analysis: not enough information in the data.");
    var t1 = [], i1 = [];
    tim.forEach(function (x, i) { if (x > 0.01) { t1.push(x); i1.push(idx[i]); } });
    var inc1 = t1.map(function (x, i) { return x - (i ? t1[i - 1] : 0); }), t2 = [], i2 = [];
    t1.forEach(function (x, i) { if (inc1[i] > 0.01) { t2.push(x); i2.push(i1[i]); } });
    return { t: t2, idx: i2 };
  }

  // rows: [{study, eI, nI, eC, nC, order?}] in any order. opts: outcome, mc (RR/OR ratio, RD difference), RRR (RR),
  // pC, alpha, beta, side, futility, esAlpha, esBeta, convention, fixed, randomAdj ("tau2" | "D2" | "I2"), re,
  // zeroAdj, profile, conf, RIS (optional fixed RIS and R: living mode).
  function analyse(rowsIn, opts) {
    opts = opts || {};
    var outcome = opts.outcome || "RR", alpha = opts.alpha ?? 0.05, beta = opts.beta ?? 0.1, side = opts.side ?? 2;
    var profile = opts.profile || "rtsa", re = opts.re || (profile === "rtsa" ? "DL_HKSJ" : "REML");
    var conv = opts.convention || (profile === "rtsa" ? "per-side" : "total");
    var mc = opts.mc ?? (opts.RRR != null ? 1 - opts.RRR : null);
    if (mc === null) throw RefusalError("give the minimal relevant effect (mc or RRR)");
    if ((outcome === "RR" || outcome === "OR") && !(mc > 0)) throw RefusalError("the minimal relevant ratio must be positive");
    var rows = rowsIn.map(function (r, i) { var o = Object.assign({}, r); o._i = i; return o; });
    var notes0 = [];
    if (rows.every(function (r) { return r.order != null; })) {
      if (profile === "rtsa") {
        // RTSA 0.2.2 does data[sort(data$order), ]: sort() returns the sorted VALUES, so when order is a permutation of
        // 1..k the rows stay in data order and the order column has no effect. The RTSA profile reproduces this.
        var ord = rows.map(function (r) { return r.order; }).sort(function (a, b) { return a - b; });
        if (ord.some(function (v) { return !(Number.isInteger(v) && v >= 1 && v <= rows.length); })) throw RefusalError("order must be a permutation of 1..k (RTSA indexes rows by it)");
        rows = ord.map(function (v) { return rows[v - 1]; });
        if (rows.some(function (r, i) { return r.order !== i + 1; })) notes0.push("RTSA conventions: the order column is not applied (RTSA 0.2.2 keeps the rows in data order); the allmeta conventions sort by it.");
      } else rows.sort(function (a, b) { return a.order - b.order || a._i - b._i; });
    }
    var prep = metaPrepare(rows, { outcome: outcome, zeroAdj: opts.zeroAdj, profile: profile });
    var notes = notes0;
    if (outcome === "RD" && profile === "rtsa") notes.push("RTSA conventions: the Mantel-Haenszel RD variance is RTSA 0.2.2's expression, which overstates it; choose the allmeta conventions for the Greenland-Robins variance (as meta::metabin).");
    if (prep.removed.length) notes.push("Removed (no events in both arms or all events): " + prep.removed.map(function (x) { return rows[x.index].study ?? ("study " + (x.index + 1)); }).join(", "));
    var syn = synthesize(prep, { re: re, profile: profile, conf: opts.conf });
    // participants: RTSA uses the original rows, minus the double-zero rows when some were removed
    // Labels, participants and information times come from the rows actually analysed (prep.data), so a removed
    // all-event study can no longer shift every later look by one (Codex #801).
    var orgKept = prep.data.map(function (d) { return rows[d.index]; });
    var subjects = [], acc = 0;
    orgKept.forEach(function (r) { acc += r.nI + r.nC; subjects.push(acc); });
    // Observed control risk: the allmeta conventions use the counts as entered for the analysed trials; the RTSA
    // profile keeps RTSA's continuity-corrected counts when a trial is removed (parity).
    var dataForPc = prep.removed.length ? (profile === "rtsa" ? prep.data : orgKept) : rows;
    var pC = opts.pC ?? (sum(dataForPc.map(function (r) { return r.eC; })) / sum(dataForPc.map(function (r) { return r.nC; })));
    var fixed = !!opts.fixed, randomAdj = opts.randomAdj || "tau2";
    var nObsAdj = sum(prep.data.map(function (d) { return d.nI + d.nC; }));
    var nObsOrg = sum(rows.map(function (r) { return r.nI + r.nC; }));   // RTSA: org_data (all rows)
    var ris = { pC: pC };
    var RIS, used = "fixed";
    if (opts.RIS != null) { RIS = opts.RIS; used = "locked"; }
    else {
      var p1 = null;
      if (outcome === "RD") {   // intervention risk implied by the control risk and the minimal relevant difference
        if (!(pC >= 0 && pC <= 1)) throw RefusalError("control-group risk pC must be between 0 and 1");
        p1 = pC + mc;
        if (profile === "rtsa") notes.push("RTSA conventions: the risk-difference information size is RTSA 0.2.2's, which is twice the standard two-arm formula; choose the allmeta conventions for the standard one.");
        if (!(p1 > 0 && p1 < 1)) throw RefusalError("the intervention-group risk implied by pC = " + pC + " and the risk difference " + mc + " is not a probability");
      }
      var rf = risFixed({ outcome: outcome, mc: mc, pC: pC, p1: p1, alpha: alpha, beta: beta, side: side, profile: profile });
      ris.NF_full = rf.NF; ris.NF = rf.NF - nObsAdj; ris.pI = rf.pI;
      if (syn.random && !fixed) {
        ris.D2 = profile === "allmeta" ? syn.D2 : syn.D2rtsa;
        ris.NR_D2_full = Math.ceil(rf.NF / (1 - ris.D2));
        ris.NR_I2_full = Math.ceil(rf.NF / (1 - syn.I2));
        var mt = minTrial({ outcome: outcome, mc: mc, pC: pC, p1: p1, tau2: syn.tau2, varRandom: syn.random.var, alpha: alpha, beta: beta, side: side, profile: profile });
        ris.minTrial = mt;
        if (mt.refused) ris.NR_tau_full = null;
        else if (mt.warHet && !(mt.minTrial !== 0)) ris.NR_tau_full = null;
        else if (!(mt.total[0] > 0) && profile === "allmeta") ris.NR_tau_full = null;
        else {
          // RTSA adds every input row (org_data); allmeta only the analysed trials, which are all the looks count
          // (Codex #801: a removed double-zero trial of 1,000 raised the RIS from 7,013 to 8,013)
          ris.NR_tau_full = mt.total[0] + (profile === "allmeta" ? acc : nObsOrg);   // acc: participants of the analysed trials, without continuity-correction pseudo-counts
          if (mt.total[0] < 0) notes.push("RTSA conventions: RTSA's tau^2 adjustment gives a negative number of further participants here (the data already exceed what it asks for), so this information size is below the participants already analysed; it is shown only to match RTSA.");
        }
        if (profile === "allmeta" && ris.D2 >= 1) throw RefusalError("D^2 = 1: the diversity-adjusted RIS is infinite");
      }
      if (!syn.random || fixed || (ris.minTrial && ris.minTrial.warHet && randomAdj === "tau2" && ris.NR_tau_full == null)) {
        RIS = ris.NF_full; used = "fixed";
        if (syn.random && !fixed) notes.push("Heterogeneity is present but the tau^2-adjusted RIS could not be computed; the fixed-effect RIS is used, and the estimates, z-values and intervals at every look are fixed-effect (" + ((ris.minTrial && (ris.minTrial.refused || ris.minTrial.warHet)) || "") + ")");
        fixed = true;
      } else if (randomAdj === "D2") { RIS = ris.NR_D2_full; used = "D2"; }
      else if (randomAdj === "I2") { RIS = ris.NR_I2_full; used = "I2"; }
      else { RIS = ris.NR_tau_full; used = "tau2"; }
    }
    if (!(RIS > 0) || !fin(RIS)) throw RefusalError("the required information size is not a positive finite number");
    var common = { alpha: alpha, beta: beta, side: side, futility: opts.futility || "none", esAlpha: opts.esAlpha || "esOF",
      esBeta: opts.esBeta || "esOF", convention: conv, gammaA: opts.gammaA, rhoA: opts.rhoA, gammaB: opts.gammaB, rhoB: opts.rhoB, profile: profile };
    var timing = subjects.map(function (n) { return n / RIS; });
    var R = opts.R, des = null;
    if (R == null) {
      var tIdx = []; timing.forEach(function (x, i) { if (x <= 1) tIdx.push(i); });
      if (!tIdx.length) throw RefusalError("The required information size is reached already at the first study and TSA can not be performed.");
      var fl = _filterLooks(tIdx.map(function (i) { return timing[i]; }), tIdx);
      if (fl.t.length === 1 && fl.t[0] < 0.01) throw RefusalError("Not enough information in data to make analysis");
      des = design(Object.assign({ timing: fl.t }, common));
      R = des.root;
    }
    // analysis timings: observed looks below R, then R appended
    var at = [], aIdx = [];
    timing.forEach(function (x, i) { if (x < R) { at.push(x); aIdx.push(i); } });
    at.push(R); aIdx.push(null);
    var fl2 = _filterLooks(at, aIdx);
    if (opts.frozen) {   // living update: the added trial is a look, and looks already made stay looks, even at <= 1% (Codex #801)
      var keep = {}, last = timing.length - 1;
      opts.frozen.forEach(function (pb) { if (pb.index != null) keep[pb.index] = 1; });
      if (timing[last] < R) keep[last] = 1;
      var t3 = [], i3 = [];
      at.forEach(function (x, k) { var ix = aIdx[k]; if (fl2.idx.indexOf(ix) >= 0 || (ix !== null && keep[ix])) { t3.push(x); i3.push(ix); } });
      fl2 = { t: t3, idx: i3 };
    }
    var u = fl2.t.slice(), uIdx = fl2.idx.slice();
    if (Math.max.apply(null, u) < 1 && Math.max.apply(null, u) < R) { u.push(R); uIdx.push(null); }
    if (profile === "allmeta" && u[u.length - 1] < R) {
      // Append the planned endpoint without erasing an observed trial just below it.
      u.push(R); uIdx.push(null);
    }
    var ab = analysisBounds(Object.assign({ u: u, R: R }, common));
    // cumulative meta-analyses
    var cum = [];
    for (var j = 1; j <= prep.data.length; j++) {
      var cumulativeRows = profile === "allmeta" ? orgKept.slice(0, j) : prep.data.slice(0, j);
      var p2 = metaPrepare(cumulativeRows, { outcome: outcome, zeroAdj: opts.zeroAdj, profile: profile });
      cum.push(synthesize(p2, { re: re, profile: profile, conf: opts.conf }));
    }
    var looks = cum.map(function (s, j) {
      var useRandom = !fixed && s.random;
      var est = useRandom ? s.random.est : s.fixed.est, se = useRandom ? s.random.se : s.fixed.se;
      return { index: j, study: orgKept[j] ? orgKept[j].study : null, n: subjects[j], timing: subjects[j] / RIS, smaTiming: subjects[j] / RIS,
        zFixed: s.fixed.z, zRandom: s.random ? s.random.z : s.fixed.z, z: useRandom ? s.random.z : s.fixed.z,
        estFixed: s.fixed.est, estRandom: s.random ? s.random.est : s.fixed.est, est: est, se: se,
        seFixed: s.fixed.se, seRandom: s.random ? s.random.se : null,
        naiveFixed: [s.fixed.lo, s.fixed.hi], naiveRandom: s.random ? [s.random.lo, s.random.hi] : [s.fixed.lo, s.fixed.hi],
        tau2: s.tau2, I2: s.I2, D2: profile === "allmeta" ? s.D2 : s.D2rtsa, pi: s.pi, k: s.k,
        upper: null, lower: null, futUpper: null, futLower: null, tsaFixed: null, tsaRandom: null, decision: null };
    });
    // attach boundaries to the looks they belong to
    // RTSA: the final boundary (at R) is applied to the first trial whose information reaches R, if there is one.
    var firstPast = -1;
    for (var q = 0; q < timing.length; q++) if (timing[q] >= R) { firstPast = q; break; }
    var bounds = u.map(function (x, k) {
      var final = uIdx[k] === null;
      return { u: x, index: final ? (firstPast >= 0 && firstPast < looks.length ? firstPast : null) : uIdx[k], final: final,
        upper: ab.upper[k], lower: ab.lower ? ab.lower[k] : null,
        futUpper: ab.futUpper ? ab.futUpper[k] : null, futLower: ab.futLower ? ab.futLower[k] : null, alphaCumSide: ab.alphaCumSide[k] };
    });
    // Living update: looks already made keep their boundaries, before any decision or interval is derived from them.
    var frozenOverrides = [];
    (opts.frozen || []).forEach(function (pb) {
      var nb = bounds.filter(function (b) { return b.index === pb.index; })[0], eq = function (x, y) { return (x == null && y == null) || x === y || Math.abs(x - y) < 1e-12; };
      if (!nb || ["upper", "lower", "futUpper", "futLower"].every(function (k) { return eq(nb[k], pb[k]); })) return;
      frozenOverrides.push(pb.index);
      nb.upper = pb.upper; nb.lower = pb.lower; nb.futUpper = pb.futUpper; nb.futLower = pb.futLower;
    });
    // One-sided tests are oriented toward the specified alternative: a reduction (ratio < 1, difference < 0) is tested
    // with -z (Codex #801: a large benefit with z = -6.5 said "continue", harm triggered "efficacy").
    // The RTSA profile keeps RTSA 0.2.2's upper-only one-sided test for parity, and says so.
    var dir = (outcome === "RR" || outcome === "OR") ? (mc < 1 ? -1 : 1) : (mc < 0 ? -1 : 1);
    if (profile === "rtsa" && side === 1) {
      if (dir < 0) notes.push("RTSA conventions: the one-sided test is for an increase (z above the boundary), as in RTSA 0.2.2, although the minimal relevant effect is a reduction. Choose the allmeta conventions to test the specified reduction.");
      dir = 1;
    }
    var decided = null;
    bounds.forEach(function (bd) {
      if (bd.index === null) return;
      var L = looks[bd.index];
      L.upper = bd.upper; L.lower = bd.lower; L.futUpper = bd.futUpper; L.futLower = bd.futLower;
      var tsa = function (est, se) { return fin(bd.upper) ? [est - bd.upper * se, est + bd.upper * se] : [-Infinity, Infinity]; };
      // RTSA profile: RTSA 0.2.2's fixed-effect TSA-adjusted CI uses the inverse-variance SE (not the Mantel-Haenszel
      // SE of the estimate it is centred on) whenever tau^2 > 0 at that look; reproduced for parity only.
      L.tsaFixed = tsa(L.estFixed, profile === "rtsa" ? cum[bd.index].fixed.seRtsaCI : L.seFixed);
      L.tsaRandom = (cum[bd.index].random) ? tsa(L.estRandom, L.seRandom) : null;
      var d = "continue";
      if (decided) d = "after-stop";
      else {
        var z = L.z, zd = dir * z;
        if (side === 2 ? (z > bd.upper || z < -bd.upper) : zd > bd.upper) d = "efficacy";
        else if (bd.futUpper != null && (side === 2 ? (z > -bd.futUpper && z < bd.futUpper) : zd < bd.futUpper)) d = "futility";
        // "against": a two-sided crossing on the side opposite the minimal relevant effect (e.g. harm when mc < 1)
        if (d !== "continue") decided = { look: bd.index, decision: d, against: d === "efficacy" && side === 2 && zd < 0 };
        L.against = !!(decided && decided.against);
      }
      L.decision = d;
    });
    var final = cum[cum.length - 1];
    return { profile: profile, outcome: outcome, convention: conv, re: re, RIS: RIS, risUsed: used, ris: ris, root: R,
      SMA_RIS: RIS * R, SMA_RIS_ceil: Math.ceil(RIS * R), design: des, bounds: bounds, looks: looks, meta: final, fixed: fixed,
      decision: decided, notes: notes, removed: prep.removed, frozenOverrides: frozenOverrides, mc: mc, pC: pC, direction: side === 1 ? dir : null };
  }

  // ------------------------------------------------------------------ living update
  // Lock the design at the first analysis (RIS and R), then add trials one at a time; earlier looks keep their
  // boundaries. state = livingStart(rows, opts); state = livingAdd(state, row).
  function livingStart(rows, opts) {
    var first = analyse(rows, opts);
    // lock the design AND the effective model of the first analysis (fixed vs random), so adding a trial cannot
    // change the historical estimates at earlier looks (Codex #801)
    var lockedOpts = Object.assign({}, opts, { RIS: first.RIS, R: first.root, fixed: !!first.fixed });
    // keep the analysed order: an added trial has no order value, so the column would stop applying
    var kept = rows.map(function (r, i) { return { r: r, i: i }; });
    if (opts && opts.profile === "allmeta" && rows.every(function (r) { return r.order != null; })) kept.sort(function (a, b) { return a.r.order - b.r.order || a.i - b.i; });
    kept = kept.map(function (x) { var o = Object.assign({}, x.r); delete o.order; return o; });
    return { opts: lockedOpts, rows: kept, result: first, history: [first.bounds.filter(function (b) { return b.index !== null; })] };
  }
  function livingAdd(state, row) {
    var rows = state.rows.concat([row]);
    var res = analyse(rows, Object.assign({}, state.opts, { frozen: state.history[state.history.length - 1] }));
    return { opts: state.opts, rows: rows, result: res, history: state.history.concat([res.bounds.filter(function (b) { return b.index !== null; })]), frozenOverrides: res.frozenOverrides };
  }

  // Text input: label, events_T, n_T, events_C, n_C (the label may contain commas). A blank or non-numeric count is
  // refused by row: a missing count is never read as 0 (Codex #801: "A, , 100, 20, 100" became 0 events).
  function parseText(text) {
    return String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && l[0] !== "#"; }).map(function (line, i) {
      var p = line.split(",").map(function (x) { return x.trim(); });
      if (p.length < 5) throw new Error("row " + (i + 1) + ": expected label, events_T, n_T, events_C, n_C");
      var raw = p.slice(p.length - 4);
      if (raw.some(function (x) { return !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(x); })) throw new Error("row " + (i + 1) + ": the four counts must be numbers (got " + raw.join(", ") + "); a missing count is not read as 0");
      var nums = raw.map(Number);
      return { study: p.slice(0, p.length - 4).join(","), eI: nums[0], nI: nums[1], eC: nums[2], nC: nums[3] };
    });
  }

  var api = {
    parseText: parseText,
    qnorm: qnorm, pnorm: pnorm, pnormUpper: pnormUpper, qt: qt, ptUpper: ptUpper,
    metaPrepare: metaPrepare, synthesize: synthesize, tau2DL: tau2DL, tau2PM: tau2PM, tau2REML: tau2REML,
    risFixed: risFixed, minTrial: minTrial, spendCum: spendCum, alphaSide: alphaSide,
    efficacyBounds: efficacyBounds, betaBounds: betaBounds, crossingProbs: crossingProbs,
    design: design, analysisBounds: analysisBounds, analyse: analyse, livingStart: livingStart, livingAdd: livingAdd,
    _setMesh: function (r) { R_MESH = r; }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRefinedTSA = api;
})(typeof window !== "undefined" ? window : globalThis);
