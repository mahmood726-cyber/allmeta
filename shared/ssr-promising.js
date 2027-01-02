/* shared/ssr-promising.js — sample-size re-estimation by conditional power ("promising zone") for
 * one-sided or two-sided group-sequential designs, with two ways of keeping the type I error:
 *   ssrMethod "cp"        Cui-Hung-Wang (1999) weighted statistic: stage-wise Z combined with the
 *                         pre-planned weights; type I error stays at its nominal level.
 *   ssrMethod "promising" conventional statistic of the enlarged trial (Chen, DeMets and Lan 2004,
 *                         "increasing the sample size when the unblinded interim result is promising").
 * Rule: at look m, if the trial continues and the conditional power under the current trend lies in
 * [ssrCPLow, ssrCPHigh), the remaining information is increased so conditional power reaches
 * ssrTargetCP, the total capped at ssrMaxFold times the plan. Later looks keep their boundaries.
 *
 * Also exports exactTwoLook(): the same rule for a two-look design evaluated by one-dimensional
 * numerical integration (no Monte Carlo), used to check the simulator and to give exact power.
 *
 * Licence: MIT. Ported from the author's own AdaptSim (github.com/mahmood726-cyber/adaptsim, MIT,
 * simulateScenarios and its helpers). No R package implements this rule, so there is no package
 * to match; shared/tests/unit/ssr-promising.test.mjs checks it against exact integration instead.
 * Browser: window.AlmSsrPromising; Node: module.exports.
 */
(function (global) {
  "use strict";

  function xoshiro128ss(a, b, c, d) {
    return function() {
      var t = b << 9, r = b * 5;
      r = (r << 7 | r >>> 25) * 9;
      c ^= a; d ^= b; b ^= c; a ^= d;
      c ^= t;
      d = d << 11 | d >>> 21;
      return (r >>> 0) / 4294967296;
    };
  }

  function seedPRNG(seed) {
    /* splitmix32 to generate initial state from a single seed */
    function sm32(a) {
      return function() {
        a |= 0; a = a + 0x9e3779b9 | 0;
        var t = a ^ a >>> 16; t = Math.imul(t, 0x21f0aaad);
        t = t ^ t >>> 15; t = Math.imul(t, 0x735a2d97);
        return ((t = t ^ t >>> 15) >>> 0);
      };
    }
    var sm = sm32(seed);
    return xoshiro128ss(sm(), sm(), sm(), sm());
  }

  function normalRandom(rng) {
    var u1 = rng(), u2 = rng();
    while (u1 === 0) u1 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  function normalCDF(x) {
    var A = [2.2352520354606839287, 161.02823106855587881, 1067.6894854603709582,
             18154.981253343561249, 0.065682337918207449113];
    var B = [47.20258190468824187, 976.09855173777669322, 10260.932208618978205,
             45507.789335026729956];
    var C = [0.39894151208813466764, 8.8831497943883759412, 93.506656132177855979,
             597.27027639480026226, 2494.5375852903726711, 6848.1904505362823326,
             11602.651437647350124, 9842.7148383839780218, 1.0765576773720192317e-8];
    var D = [22.266688044328115691, 235.38790178262499861, 1519.377599407554805,
             6485.558298266760755, 18615.571640885098091, 34900.952721145977266,
             38912.003286093271411, 19685.429676859990727];
    var P = [0.21589853405795699, 0.1274011611602473639, 0.022235277870649807,
             0.001421619193227893466, 2.9112874951168792e-5, 0.02307344176494017303];
    var Q = [1.28426009614491121, 0.468238212480865118, 0.0659881378689285515,
             0.00378239633202758244, 7.29751555083966205e-5];
    var SQRT32 = 5.656854249492380195206754896838;
    var ONE_SQRT_2PI = 0.398942280401432677939946059934;
    if (x !== x) return NaN;
    var y = Math.abs(x), xsq, xnum, xden, temp, del, i, lower;
    if (y <= 0.67448975) {
      xnum = 0; xden = 0;
      if (y > 1.11e-16) {
        xsq = x * x;
        xnum = A[4] * xsq; xden = xsq;
        for (i = 0; i < 3; i++) { xnum = (xnum + A[i]) * xsq; xden = (xden + B[i]) * xsq; }
      }
      temp = x * (xnum + A[3]) / (xden + B[3]);
      return 0.5 + temp;
    }
    if (y <= SQRT32) {
      xnum = C[8] * y; xden = y;
      for (i = 0; i < 7; i++) { xnum = (xnum + C[i]) * y; xden = (xden + D[i]) * y; }
      temp = (xnum + C[7]) / (xden + D[7]);
    } else if (y < 38) {
      xsq = 1 / (x * x);
      xnum = P[5] * xsq; xden = xsq;
      for (i = 0; i < 4; i++) { xnum = (xnum + P[i]) * xsq; xden = (xden + Q[i]) * xsq; }
      temp = xsq * (xnum + P[4]) / (xden + Q[4]);
      temp = (ONE_SQRT_2PI - temp) / y;
    } else {
      return x > 0 ? 1 : 0;
    }
    xsq = Math.floor(y * 16) / 16;
    del = (y - xsq) * (y + xsq);
    lower = Math.exp(-xsq * xsq * 0.5) * Math.exp(-del * 0.5) * temp;
    return x > 0 ? 1 - lower : lower;
  }

  function normalPDF(x) {
  return Math.exp(-0.5 * x * x) * 0.398942280401432677939946059934;
}

  function normalQuantile(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    if (p === 0.5) return 0;
    if (p > 0.5) return -normalQuantile(1 - p);

    var a = [
      -3.969683028665376e+01, 2.209460984245205e+02,
      -2.759285104469687e+02, 1.383577518672690e+02,
      -3.066479806614716e+01, 2.506628277459239e+00
    ];
    var b = [
      -5.447609879822406e+01, 1.615858368580409e+02,
      -1.556989798598866e+02, 6.680131188771972e+01,
      -1.328068155288572e+01
    ];
    var c = [
      -7.784894002430293e-03, -3.223964580411365e-01,
      -2.400758277161838e+00, -2.549732539343734e+00,
       4.374664141464968e+00, 2.938163982698783e+00
    ];
    var d = [
      7.784695709041462e-03, 3.224671290700398e-01,
      2.445134137142996e+00, 3.754408661907416e+00
    ];
    var q, r, x;
    if (p < 0.02425) {
      q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) /
          ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
    } else {
      q = p - 0.5;
      r = q * q;
      x = (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5]) * q /
          (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1);
    }
    /* p <= 0.5 here, so the lower tail is computed without cancellation */
    for (var it = 0; it < 2; it++) {
      var e = normalCDF(x) - p;
      var u = e / normalPDF(x);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  }

  function simulateScenarios(cfg, onProgress) {
    var nSim = cfg.nSim, t = cfg.infoFracs, K = t.length;
    var zEff = cfg.zEff, zFut = cfg.zFut || [];
    var scenarios = cfg.scenarios, twoSided = !!cfg.twoSided, maxN = cfg.maxN;
    var isSSR = !!cfg.isSSR && K > 1;
    var m = cfg.ssrLook || 0;
    var chw = cfg.ssrMethod !== 'promising';
    var cpLow = cfg.ssrCPLow != null ? cfg.ssrCPLow : 0.36;
    var cpHigh = cfg.ssrCPHigh != null ? cfg.ssrCPHigh : 0.80;
    var maxFold = cfg.ssrMaxFold != null ? cfg.ssrMaxFold : 2.0;
    var zTarget = normalQuantile(cfg.ssrTargetCP != null ? cfg.ssrTargetCP : 0.80);
    var cK = zEff[K - 1];
    var results = [], totalSims = nSim * scenarios.length, done = 0, k;
    var dt = [], sdt = [], st = [];
    for (k = 0; k < K; k++) {
      dt.push(t[k] - (k ? t[k - 1] : 0));
      sdt.push(Math.sqrt(dt[k]));
      st.push(Math.sqrt(t[k]));
    }

    /* 1 = reject, 2 = stop for futility, 0 = continue */
    function decide(z, k) {
      if (twoSided ? Math.abs(z) > zEff[k] : z > zEff[k]) return 1;
      if (k < K - 1 && zFut[k] != null && zFut[k] > -99) {
        if (twoSided ? Math.abs(z) < zFut[k] : z < zFut[k]) return 2;
      }
      return 0;
    }

    for (var si = 0; si < scenarios.length; si++) {
      var theta = scenarios[si];
      var rng = seedPRNG(cfg.seed + si * 1000);
      var rejects = 0, totalN = 0;
      var stopCounts = [], stopCountsFut = [];
      for (k = 0; k < K; k++) { stopCounts.push(0); stopCountsFut.push(0); }
      var ssrTriggered = 0, ssrFoldSum = 0, ssrRejects = 0, ssrTotalN = 0;
      var e = new Array(K);

      for (var sim = 0; sim < nSim; sim++) {
        var B = 0, stopLook = K - 1, outcome = 0, z = 0, zm = 0, Bm = 0;
        if (isSSR) for (k = 0; k < K; k++) e[k] = normalRandom(rng);
        for (k = 0; k < K; k++) {
          B += theta * dt[k] + sdt[k] * (isSSR ? e[k] : normalRandom(rng));
          z = B / st[k];
          if (k === m) { zm = z; Bm = B; }
          outcome = decide(z, k);
          if (outcome) { stopLook = k; break; }
        }
        if (outcome === 1) { rejects++; stopCounts[stopLook]++; }
        else stopCountsFut[stopLook]++;   /* futility stop, or no rejection at the final look */
        totalN += maxN * t[stopLook];

        if (isSSR) {
          var ssrOutcome = outcome, ssrStop = stopLook, s = 1;
          if (stopLook > m) {
            /* The trial went past the SSR look: decide on the increase */
            var sgn = twoSided && zm < 0 ? -1 : 1;
            var zs = sgn * zm, tm = t[m], R = 1 - tm;
            var cp = 1 - normalCDF((cK - zs / st[m]) / Math.sqrt(R));
            if (zs > 0 && cp >= cpLow && cp < cpHigh) {
              var thetaHat = zs / st[m], Rmax = maxFold - tm, Rnew;
              if (chw) {
                var need = (cK - zs * st[m]) / Math.sqrt(R) + zTarget;
                Rnew = need > 0 ? need * need / (thetaHat * thetaHat) : R;
              } else {
                var gap = function(x) {
                  return (cK * Math.sqrt(tm + x) - zs * st[m]) / Math.sqrt(x) - thetaHat * Math.sqrt(x) + zTarget;
                };
                if (gap(R) <= 0) Rnew = R;
                else if (gap(Rmax) > 0) Rnew = Rmax;
                else {
                  var lo = R, hi = Rmax;
                  for (var it = 0; it < 40; it++) {
                    var mid = (lo + hi) / 2;
                    if (gap(mid) > 0) lo = mid; else hi = mid;
                  }
                  Rnew = hi;
                }
              }
              if (Rnew > Rmax) Rnew = Rmax;
              if (Rnew < R) Rnew = R;
              s = Rnew / R;
            }
            if (s > 1) {
              ssrTriggered++;
              ssrFoldSum += tm + s * R;
              var Bw = Bm, Bc = Bm, info = tm, rs = Math.sqrt(s);
              ssrOutcome = 0; ssrStop = K - 1;
              for (k = m + 1; k < K; k++) {
                var inc = theta * s * dt[k] + rs * sdt[k] * e[k];
                Bw += inc / rs; Bc += inc; info += s * dt[k];
                z = chw ? Bw / st[k] : Bc / Math.sqrt(info);
                ssrOutcome = decide(z, k);
                if (ssrOutcome) { ssrStop = k; break; }
              }
            }
          }
          if (ssrOutcome === 1) ssrRejects++;
          ssrTotalN += maxN * (ssrStop > m ? t[m] + s * (t[ssrStop] - t[m]) : t[ssrStop]);
        }

        done++;
        if (onProgress && done % 2000 === 0) onProgress(done / totalSims);
      }

      var res = {
        scenario: theta,
        power: rejects / nSim,
        asn: totalN / nSim,
        stopProbs: [],
        earlyStop: 0
      };
      var earlyStopSum = 0;
      for (k = 0; k < K; k++) {
        res.stopProbs.push({look: k + 1, probEff: stopCounts[k] / nSim, probFut: stopCountsFut[k] / nSim});
        if (k < K - 1) earlyStopSum += stopCounts[k] + stopCountsFut[k];
      }
      res.earlyStop = earlyStopSum / nSim;
      if (isSSR) {
        res.ssrTriggered = ssrTriggered / nSim;
        res.ssrMeanFold = ssrTriggered > 0 ? ssrFoldSum / ssrTriggered : 1.0;
        res.ssrASN = ssrTotalN / nSim;
        res.ssrPower = ssrRejects / nSim;
      }
      results.push(res);
    }
    return results;
  }

  // Increase factor s (>= 1) for the remaining information at look m given the interim statistic zs>0.
  function ssrFactor(zs, tm, cK, o) {
    var R = 1 - tm, sm = Math.sqrt(tm);
    var cpLow = o.ssrCPLow != null ? o.ssrCPLow : 0.36, cpHigh = o.ssrCPHigh != null ? o.ssrCPHigh : 0.80;
    var maxFold = o.ssrMaxFold != null ? o.ssrMaxFold : 2.0;
    var zTarget = normalQuantile(o.ssrTargetCP != null ? o.ssrTargetCP : 0.80);
    var cp = 1 - normalCDF((cK - zs / sm) / Math.sqrt(R));
    if (!(zs > 0 && cp >= cpLow && cp < cpHigh)) return 1;
    var thetaHat = zs / sm, Rmax = maxFold - tm, Rnew;
    if (o.ssrMethod !== "promising") {
      var need = (cK - zs * sm) / Math.sqrt(R) + zTarget;
      Rnew = need > 0 ? need * need / (thetaHat * thetaHat) : R;
    } else {
      var gap = function (x) { return (cK * Math.sqrt(tm + x) - zs * sm) / Math.sqrt(x) - thetaHat * Math.sqrt(x) + zTarget; };
      if (gap(R) <= 0) Rnew = R;
      else if (gap(Rmax) > 0) Rnew = Rmax;
      else { var lo = R, hi = Rmax; for (var it = 0; it < 40; it++) { var mid = (lo + hi) / 2; if (gap(mid) > 0) lo = mid; else hi = mid; } Rnew = hi; }
    }
    if (Rnew > Rmax) Rnew = Rmax;
    if (Rnew < R) Rnew = R;
    return Rnew / R;
  }

  // Exact rejection probability of a one-sided two-look design (looks t1 < 1) with SSR at look 1, no futility
  // bound, drift theta = E[Z] at full information. zEff = [bound at look 1, bound at look 2].
  // Integrates over the interim Z (Simpson, n panels) and uses the closed form for the final look.
  function exactTwoLook(theta, t1, zEff, opts, n) {
    opts = opts || {}; n = n || 4000; if (n % 2) n++;
    var dt2 = 1 - t1, s1 = Math.sqrt(t1), sd2 = Math.sqrt(dt2), cK = zEff[1];
    var chw = opts.ssrMethod !== "promising";
    var mean1 = theta * s1;
    var pEarly = 1 - normalCDF(zEff[0] - mean1);
    var lo = Math.min(mean1, 0) - 9, hi = zEff[0];
    function f(z1) {
      var B1 = z1 * s1, s = opts.isSSR === false ? 1 : ssrFactor(z1, t1, cK, opts), pf;
      if (chw) pf = 1 - normalCDF((cK - B1 - theta * Math.sqrt(s) * dt2) / sd2);
      else pf = 1 - normalCDF((cK * Math.sqrt(t1 + s * dt2) - B1 - theta * s * dt2) / (Math.sqrt(s) * sd2));
      return Math.exp(-0.5 * (z1 - mean1) * (z1 - mean1)) / Math.sqrt(2 * Math.PI) * pf;
    }
    // The integrand JUMPS where the interim statistic enters or leaves the promising zone (conditional power equal to
    // the lower or the upper limit) and at z = 0 (no increase for z <= 0). One Simpson rule across a jump is only
    // first-order accurate: with 4000 panels the result was off by up to 4e-4, although it is shown to 5 decimals.
    // So the range is cut at those points and each piece is integrated on its own. The zone edges are found by
    // bisection on the same conditional power ssrFactor() uses, to the last bit, so that each piece ends on the
    // last value of its own side.
    var pieces = [[lo, hi]];
    function cut(left, right) {   // left: last point of the lower piece, right: first point of the upper piece
      for (var j = 0; j < pieces.length; j++) {
        var a = pieces[j][0], b = pieces[j][1];
        if (left > a && right < b) { pieces.splice(j, 1, [a, left], [right, b]); return; }
      }
    }
    if (opts.isSSR !== false) {
      var cpAt = function (z) { return 1 - normalCDF((cK - z / s1) / Math.sqrt(dt2)); };
      var edge = function (c) {   // cp is increasing in z: the two neighbouring numbers with cp < c and cp >= c
        if (!(cpAt(lo) < c) || !(cpAt(hi) >= c)) return null;
        var a = lo, b = hi;
        for (var it = 0; it < 200; it++) { var m = (a + b) / 2; if (m <= a || m >= b) break; if (cpAt(m) < c) a = m; else b = m; }
        return [a, b];
      };
      var cpLow = opts.ssrCPLow != null ? opts.ssrCPLow : 0.36, cpHigh = opts.ssrCPHigh != null ? opts.ssrCPHigh : 0.80;
      var e1 = edge(cpLow), e2 = edge(cpHigh);
      if (e1) cut(e1[0], e1[1]);
      if (e2) cut(e2[0], e2[1]);
      cut(0, 5e-324);
    }
    var total = 0;
    for (var p = 0; p < pieces.length; p++) {
      var a0 = pieces[p][0], b0 = pieces[p][1];
      if (!(b0 > a0)) continue;
      var np = Math.max(200, 2 * Math.ceil(n * (b0 - a0) / (hi - lo) / 2)), h = (b0 - a0) / np, acc = 0;
      for (var i = 0; i <= np; i++) acc += f(i === np ? b0 : a0 + i * h) * (i === 0 || i === np ? 1 : i % 2 ? 4 : 2);
      total += acc * h / 3;
    }
    return pEarly + total;
  }

  var api = { simulateScenarios: simulateScenarios, exactTwoLook: exactTwoLook, ssrFactor: ssrFactor,
              normalCDF: normalCDF, normalQuantile: normalQuantile, seedPRNG: seedPRNG };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSsrPromising = api;
})(typeof window !== "undefined" ? window : globalThis);
