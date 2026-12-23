/* shared/surrogate-bivariate.js — bivariate random-effects model for trial-level surrogacy
 * (van Houwelingen, Arends & Stijnen 2002; the model R fits with mvmeta or metafor::rma.mv, struct = "UN").
 *
 * Each trial i gives an estimated effect on the surrogate, s_i, and on the final outcome, f_i, with
 * standard errors seS_i, seF_i and a within-trial correlation rw_i between the two estimates:
 *
 *     (s_i, f_i)' ~ N( (mu_s, mu_f)',  S_i + Psi ),    Psi = [[psi_ss, psi_sf], [psi_sf, psi_ff]]
 *
 * Psi is the between-trial covariance of the TRUE effects. Trial-level surrogacy is read off Psi:
 *     R² = psi_sf² / (psi_ss · psi_ff),   slope = psi_sf / psi_ss,   intercept = mu_f − slope · mu_s,
 *     conditional variance = psi_ff − psi_sf² / psi_ss.
 * Unlike the moment correction in surrogate-v1.js this removes the sampling error on BOTH sides and uses
 * each trial's own standard errors.
 *
 * Fitting: REML (default) or ML. Psi = L L' with L lower triangular, so the boundary of the parameter
 * space (R² = 1, or a between-trial variance of 0) is an ordinary point of the search. The gradient is
 * exact; BFGS from several starts, then Newton steps on the exact gradient. Data are rescaled inside so
 * the answer does not depend on units. Both rank-one boundaries are also optimised explicitly.
 * Better solutions discovered by the correlation profile restart the full fit before reporting results,
 * including when intervals are disabled. This finite search does not certify a global optimum.
 * Fits with severe determinant cancellation or an unconverged scaled gradient are refused.
 *
 * Also returned: enclosing profile-likelihood 95% intervals for the correlation and R squared.
 * These use an asymptotic chi-square cutoff, including at boundaries; small-sample coverage is not guaranteed.
 * R also provides correlation profile intervals: metafor::rma.mv with confint(fit, rho=1).
 *
 * Pure + dual-mode (node-testable). Browser global: window.AlmSurrogateBivariate.
 */
(function (global) {
  "use strict";

  var LOG2PI = Math.log(2 * Math.PI);
  // Require at least half of double precision's significant digits to survive
  // determinant subtraction. Check relative to the products, not the data units.
  var MIN_DET_RATIO = Math.sqrt(Number.EPSILON);

  // Negative log (restricted) likelihood and the symmetric derivative matrix M, with
  // d(nll) = 0.5 * tr(M dPsi). y: scaled data. Psi given by (a, b, c) = (psi_ss, psi_ff, psi_sf).
  function _core(D, a, b, c, reml, wantM) {
    var k = D.k, i, W11 = 0, W12 = 0, W22 = 0, z1 = 0, z2 = 0, sld = 0;
    var P = new Array(k), reliable = true;
    for (i = 0; i < k; i++) {
      var v11 = D.v11[i] + a, v22 = D.v22[i] + b, v12 = D.v12[i] + c, det = v11 * v22 - v12 * v12;
      if (!(det > 0) || !(v11 > 0)) return null;
      if (!(det / (v11 * v22) > MIN_DET_RATIO)) reliable = false;
      var p11 = v22 / det, p22 = v11 / det, p12 = -v12 / det;
      P[i] = [p11, p12, p22];
      W11 += p11; W12 += p12; W22 += p22;
      z1 += p11 * D.s[i] + p12 * D.f[i]; z2 += p12 * D.s[i] + p22 * D.f[i];
      sld += Math.log(det);
    }
    var dW = W11 * W22 - W12 * W12;
    if (!(dW > 0)) return null;
    if (!(dW / (W11 * W22) > MIN_DET_RATIO)) reliable = false;
    var c11 = W22 / dW, c22 = W11 / dW, c12 = -W12 / dW;       // W^-1 = cov(mu)
    var m1 = c11 * z1 + c12 * z2, m2 = c12 * z1 + c22 * z2, q = 0;
    var M11 = 0, M12 = 0, M22 = 0;
    for (i = 0; i < k; i++) {
      var r1 = D.s[i] - m1, r2 = D.f[i] - m2, p = P[i];
      var u1 = p[0] * r1 + p[1] * r2, u2 = p[1] * r1 + p[2] * r2;   // V^-1 r
      q += r1 * u1 + r2 * u2;
      if (wantM) {
        M11 += p[0] - u1 * u1; M12 += p[1] - u1 * u2; M22 += p[2] - u2 * u2;
        if (reml) {   // − V^-1 W^-1 V^-1
          var t11 = p[0] * c11 + p[1] * c12, t12 = p[0] * c12 + p[1] * c22;
          var t21 = p[1] * c11 + p[2] * c12, t22 = p[1] * c12 + p[2] * c22;
          M11 -= t11 * p[0] + t12 * p[1]; M12 -= t11 * p[1] + t12 * p[2]; M22 -= t21 * p[1] + t22 * p[2];
        }
      }
    }
    var nll = 0.5 * (sld + q + (reml ? Math.log(dW) : 0)) + 0.5 * (2 * k - (reml ? 2 : 0)) * LOG2PI;
    return { nll: nll, M: [M11, M12, M22], mu: [m1, m2], cov: [c11, c12, c22], reliable: reliable };
  }

  // Objective in the Cholesky factor x = (l11, l21, l22):  Psi = L L'.
  function _objL(D, reml) {
    return function (x, wantG) {
      var a = x[0] * x[0], c = x[0] * x[1], b = x[1] * x[1] + x[2] * x[2];
      var r = _core(D, a, b, c, reml, wantG);
      if (!r) return { f: Infinity, g: null };
      if (!wantG) return { f: r.nll, g: null };
      var M = r.M;   // grad_L = lower triangle of M L
      return { f: r.nll, g: [M[0] * x[0] + M[1] * x[1], M[1] * x[0] + M[2] * x[1], M[2] * x[2]] };
    };
  }

  // Objective at a fixed between-trial correlation rho, in x = (log psi_ss, log psi_ff), so both
  // variances stay positive and the sign of the covariance is the sign of rho. A variance of 0 is
  // approached as x -> -infinity, where the objective is flat; x is held above LOGMIN.
  var LOGMIN = -46;   // exp(-46) ~ 1e-20 in scaled units
  function _objRho(D, reml, rho) {
    return function (x, wantG) {
      var p = Math.max(x[0], LOGMIN), q = Math.max(x[1], LOGMIN);
      if (p > 50 || q > 50) return { f: Infinity, g: null };
      var a = Math.exp(p), b = Math.exp(q), c = rho * Math.sqrt(a * b);
      var r = _core(D, a, b, c, reml, wantG);
      if (!r) return { f: Infinity, g: null };
      if (!wantG) return { f: r.nll, g: null };
      var M = r.M;
      return { f: r.nll, g: [x[0] < LOGMIN ? 0 : 0.5 * (M[0] * a + M[1] * c), x[1] < LOGMIN ? 0 : 0.5 * (M[2] * b + M[1] * c)] };
    };
  }

  function _norm(g) { var s = 0; for (var i = 0; i < g.length; i++) s += g[i] * g[i]; return Math.sqrt(s); }

  // BFGS with a backtracking (Armijo) line search, then Newton steps on the exact gradient
  // (Jacobian of the gradient by central differences) to drive the gradient to rounding level.
  function _minimise(obj, x0) {
    var n = x0.length, x = x0.slice(), cur = obj(x, true), i, j, it;
    if (!isFinite(cur.f)) return null;
    var H = []; for (i = 0; i < n; i++) { H.push([]); for (j = 0; j < n; j++) H[i].push(i === j ? 1 : 0); }
    for (it = 0; it < 500; it++) {
      var g = cur.g, gn = _norm(g);
      if (gn < 1e-11) break;
      var d = new Array(n), gd = 0;
      for (i = 0; i < n; i++) { d[i] = 0; for (j = 0; j < n; j++) d[i] -= H[i][j] * g[j]; gd += d[i] * g[i]; }
      if (!(gd < 0)) { for (i = 0; i < n; i++) { for (j = 0; j < n; j++) H[i][j] = i === j ? 1 : 0; d[i] = -g[i]; } gd = -gn * gn; }
      var t = 1, nx = null, nxt = null;
      for (var ls = 0; ls < 60; ls++) {
        nx = x.map(function (xi, q) { return xi + t * d[q]; });
        nxt = obj(nx, true);
        if (isFinite(nxt.f) && nxt.f <= cur.f + 1e-4 * t * gd) break;
        t *= 0.5; nxt = null;
      }
      if (!nxt) break;
      var s = [], yv = [], sy = 0;
      for (i = 0; i < n; i++) { s.push(nx[i] - x[i]); yv.push(nxt.g[i] - g[i]); sy += s[i] * yv[i]; }
      if (sy > 1e-14) {
        var Hy = new Array(n), yHy = 0;
        for (i = 0; i < n; i++) { Hy[i] = 0; for (j = 0; j < n; j++) Hy[i] += H[i][j] * yv[j]; yHy += yv[i] * Hy[i]; }
        for (i = 0; i < n; i++) for (j = 0; j < n; j++)
          H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      }
      var df = cur.f - nxt.f;
      x = nx; cur = nxt;
      if (df < 1e-15 * (1 + Math.abs(cur.f)) && _norm(cur.g) < 1e-7) break;
    }
    // Newton polish
    for (it = 0; it < 12; it++) {
      var g0 = cur.g, g0n = _norm(g0);
      if (g0n < 1e-13) break;
      var J = [], ok = true;
      for (j = 0; j < n; j++) {
        var h = 1e-5 * Math.max(1e-3, Math.abs(x[j])), xp = x.slice(), xm = x.slice(); xp[j] += h; xm[j] -= h;
        var gp = obj(xp, true), gm = obj(xm, true);
        if (!gp.g || !gm.g) { ok = false; break; }
        for (i = 0; i < n; i++) { if (!J[i]) J[i] = []; J[i][j] = (gp.g[i] - gm.g[i]) / (2 * h); }
      }
      if (!ok) break;
      var step = _solve(J, g0.map(function (v) { return -v; }));
      if (!step) break;
      var tx = x.map(function (xi, q) { return xi + step[q]; }), tr = obj(tx, true);
      if (!tr.g || !isFinite(tr.f) || _norm(tr.g) >= g0n || tr.f > cur.f + 1e-9 * (1 + Math.abs(cur.f))) break;
      x = tx; cur = tr;
    }
    return { x: x, f: cur.f, g: cur.g, gnorm: _norm(cur.g) };
  }

  function _solve(A, b) {   // Gaussian elimination with partial pivoting (n <= 3)
    var n = b.length, M = A.map(function (r, i) { return r.slice().concat([b[i]]); }), i, j, k2;
    for (i = 0; i < n; i++) {
      var p = i; for (j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      if (!(Math.abs(M[p][i]) > 1e-300)) return null;
      var tmp = M[i]; M[i] = M[p]; M[p] = tmp;
      for (j = i + 1; j < n; j++) { var fct = M[j][i] / M[i][i]; for (k2 = i; k2 <= n; k2++) M[j][k2] -= fct * M[i][k2]; }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var sum = M[i][n]; for (j = i + 1; j < n; j++) sum -= M[i][j] * x[j]; x[i] = sum / M[i][i]; if (!isFinite(x[i])) return null; }
    return x;
  }

  function _validate(pairs) {
    if (!Array.isArray(pairs)) return "pairs must be an array";
    for (var i = 0; i < pairs.length; i++) {
      var p = pairs[i], lab = (p && p.label) || ("row " + (i + 1));
      if (!p) return "row " + (i + 1) + " is empty";
      var keys = ["s", "f", "seS", "seF"];
      for (var j = 0; j < keys.length; j++) if (typeof p[keys[j]] !== "number" || !isFinite(p[keys[j]])) return lab + ": " + keys[j] + " must be a finite number";
      if (!(p.seS > 0) || !(p.seF > 0)) return lab + ": both standard errors must be above 0";
      var rw = p.rho == null ? 0 : p.rho;
      if (typeof rw !== "number" || !isFinite(rw) || !(Math.abs(rw) < 1)) return lab + ": the within-trial correlation must lie strictly between -1 and 1";
    }
    if (pairs.length < 3) return "the bivariate model needs at least 3 trials";
    return null;
  }

  function _prep(pairs) {
    var k = pairs.length, i, ms = 0, mf = 0;
    for (i = 0; i < k; i++) { ms += pairs[i].s / k; mf += pairs[i].f / k; }
    var ts = 0, tf = 0;
    for (i = 0; i < k; i++) {
      ts += ((pairs[i].s - ms) * (pairs[i].s - ms) + pairs[i].seS * pairs[i].seS) / k;
      tf += ((pairs[i].f - mf) * (pairs[i].f - mf) + pairs[i].seF * pairs[i].seF) / k;
    }
    var cs = Math.sqrt(ts), cf = Math.sqrt(tf);   // > 0 because every SE is > 0
    var D = { k: k, s: [], f: [], v11: [], v22: [], v12: [], cs: cs, cf: cf, ms: ms, mf: mf };
    for (i = 0; i < k; i++) {
      var p = pairs[i], rw = p.rho == null ? 0 : p.rho;
      D.s.push((p.s - ms) / cs); D.f.push((p.f - mf) / cf);
      D.v11.push(p.seS * p.seS / (cs * cs)); D.v22.push(p.seF * p.seF / (cf * cf)); D.v12.push(rw * p.seS * p.seF / (cs * cf));
    }
    return D;
  }

  // Full fit on the scaled data: best of several starts.
  function _fitScaled(D, reml) {
    var k = D.k, i, vs = 0, vf = 0, cv = 0, w1 = 0, w2 = 0, w12 = 0;
    for (i = 0; i < k; i++) { vs += D.s[i] * D.s[i]; vf += D.f[i] * D.f[i]; cv += D.s[i] * D.f[i]; w1 += D.v11[i]; w2 += D.v22[i]; w12 += D.v12[i]; }
    vs /= (k - 1); vf /= (k - 1); cv /= (k - 1); w1 /= k; w2 /= k; w12 /= k;
    var a0 = Math.max(vs - w1, 0.05 * vs, 1e-4), b0 = Math.max(vf - w2, 0.05 * vf, 1e-4);
    var r0 = Math.max(-0.95, Math.min(0.95, (cv - w12) / Math.sqrt(a0 * b0)));
    var starts = [], rhos = [r0, 0, 0.9, -0.9, 0.5, -0.5], scales = [1, 0.1];
    scales.forEach(function (sc) {
      rhos.forEach(function (r) {
        var a = a0 * sc, b = b0 * sc, l11 = Math.sqrt(a), l21 = r * Math.sqrt(b);
        starts.push([l11, l21, Math.sqrt(b * (1 - r * r))]);
      });
    });
    starts.push([Math.sqrt(a0), 0, 1e-3]); starts.push([1e-3, 0, Math.sqrt(b0)]); starts.push([1e-3, 0, 1e-3]);
    // Interior Cholesky searches can miss a separate rank-one mode. Optimise both
    // fixed-correlation boundaries, then polish in L (and allow escape into the interior).
    [-1, 1].forEach(function (rho) {
      var edge = _profile(D, reml, rho, [Math.log(a0), Math.log(b0)]);
      if (edge) starts.push([Math.exp(edge.x[0] / 2), rho * Math.exp(edge.x[1] / 2), 0]);
    });
    var obj = _objL(D, reml), best = null;
    for (i = 0; i < starts.length; i++) {
      var r = _minimise(obj, starts[i]);
      if (!r) continue;
      // l22 = 0 (R² = 1) and l11 = 0 are stationary in L whatever the data; accept them only when the
      // curvature there is not negative, otherwise step off and continue.
      for (var guard = 0; guard < 3; guard++) {
        var e = obj(r.x, true), M = _core(D, r.x[0] * r.x[0], r.x[1] * r.x[1] + r.x[2] * r.x[2], r.x[0] * r.x[1], reml, true).M;
        var moved = false;
        if (Math.abs(r.x[2]) < 1e-7 && M[2] < -1e-10) { var x2 = r.x.slice(); x2[2] = 1e-2; var r2 = _minimise(obj, x2); if (r2 && r2.f < e.f - 1e-12) { r = r2; moved = true; } }
        if (!moved) break;
      }
      if (!best || r.f < best.f - 1e-12 * (1 + Math.abs(best.f))) best = r;
    }
    return best;
  }

  // Profile: minimum of nll over the two between-trial variances at fixed rho. warm = (log a, log b).
  function _profile(D, reml, rho, warm) {
    var obj = _objRho(D, reml, rho), best = null, starts = [];
    if (warm) starts.push([Math.max(warm[0], -20), Math.max(warm[1], -20)]);
    starts.push([-0.7, -0.7], [-3, -3], [-0.7, -6], [-6, -0.7], [-8, -8]);
    for (var i = 0; i < starts.length; i++) {
      var r = _minimise(obj, starts[i]);
      if (r && (!best || r.f < best.f)) best = r;
    }
    return best;
  }

  var CHI2_95 = 3.841458820694124;

  // Scan the entire range, including both boundaries and the estimate. Keep scanning
  // after every crossing: a profile can re-enter the supported set. Return its enclosing
  // interval (possibly including unsupported gaps), refining each detected crossing.
  function _profileCI(D, reml, rhoHat, nllMin, sab, cutoff, scanOnly) {
    function dev(rho, warm) {
      var p = _profile(D, reml, rho, warm);
      // A profile is a constrained full fit: it must never beat the reported optimum.
      // Stop this scan so the caller can refit and recompute every crossing with the new minimum.
      if (p && p.f < nllMin - 1e-12 * (1 + Math.abs(nllMin))) return { better: p, rho: rho };
      return p && isFinite(p.f) ? { d: 2 * (p.f - nllMin) - cutoff, x: p.x } : null;
    }
    var grid = [rhoHat], warm = sab, prev = null, lower = null, upper = null;
    for (var i = 0; i <= 100; i++) grid.push(-1 + i / 50);
    grid.sort(function (a, b) { return a - b; });
    function include(rho) { if (lower == null) lower = rho; upper = rho; }
    for (i = 0; i < grid.length; i++) {
      var rho = grid[i], e = dev(rho, warm);
      if (!e) return { ci: [null, null] };
      if (e.better) return e;
      if (!scanOnly && prev && (prev.e.d <= 0) !== (e.d <= 0)) {
        var lo = prev.rho, hi = rho, insideLeft = prev.e.d <= 0;
        for (var it = 0; it < 60 && hi - lo > 1e-11; it++) {
          var mid = (lo + hi) / 2, em = dev(mid, warm);
          if (!em) return { ci: [null, null] };
          if (em.better) return em;
          if ((em.d <= 0) === insideLeft) lo = mid; else hi = mid;
        }
        include((lo + hi) / 2);
      }
      if (e.d <= 0) include(rho);
      prev = { rho: rho, e: e }; warm = e.x;
    }
    return { ci: [lower, upper] };
  }

  function fit(input) {
    input = input || {};
    var pairs = input.pairs, err = _validate(pairs);
    if (err) return { ok: false, error: err };
    var method = String(input.method || "reml").toLowerCase();
    if (method !== "reml" && method !== "ml") return { ok: false, error: "method must be \"reml\" or \"ml\"" };
    var reml = method === "reml", D = _prep(pairs), cs = D.cs, cf = D.cf, k = D.k;
    var best = _fitScaled(D, reml);
    if (!best) return { ok: false, error: "the likelihood could not be evaluated for these data" };
    // Bound the refinement loop and fail closed if a stable likelihood is not found.
    // Even ci:false scans the profile grid for better solutions before accepting the fit.
    for (var refinement = 0; refinement < 5; refinement++) {
      var L = best.x, a = L[0] * L[0], c = L[0] * L[1], b = L[1] * L[1] + L[2] * L[2];
      // Boundary: a variance or 1 − rho² that the search left at rounding level is reported as exactly 0.
      var ZERO = 1e-12, aZero = a < ZERO, bZero = b < ZERO, rho = null, boundary = null;
      if (aZero) { a = 0; c = 0; }
      if (bZero) { b = 0; c = 0; }
      if (!aZero && !bZero) {
        rho = c / Math.sqrt(a * b);
        if (1 - Math.abs(rho) < 1e-9) { rho = rho > 0 ? 1 : -1; c = rho * Math.sqrt(a * b); boundary = "The between-trial correlation is estimated on the edge of its range (" + (rho > 0 ? "+1" : "−1") + "), so R² = 1. This happens often with few trials and does not show a perfect surrogate; read the interval."; }
      } else {
        boundary = "The between-trial variance of the " + (aZero && bZero ? "surrogate and final effects is" : aZero ? "surrogate effects is" : "final effects is") + " estimated at 0, so the between-trial correlation and R² are not defined: the trials do not differ enough in their true effects to say whether one tracks the other.";
      }
      var fin = _core(D, a, b, c, reml, true);
      if (!fin) return { ok: false, error: "the fitted model could not be evaluated" };
      // Do not constrain the search at a conditioning cutoff: that would create
      // an artificial optimum. Refuse its result before computing/reporting CIs.
      if (!fin.reliable) return { ok: false, error: "the fitted covariance is numerically unreliable (near-singular likelihood arithmetic)" };
      var profile = _profileCI(D, reml, rho == null ? 0 : rho, fin.nll,
        [Math.log(Math.max(a, ZERO)), Math.log(Math.max(b, ZERO))], CHI2_95, input.ci === false || rho == null);
      if (!profile.better) break;
      var pa = Math.exp(Math.max(profile.better.x[0], LOGMIN)), pb = Math.exp(Math.max(profile.better.x[1], LOGMIN));
      var seed = [Math.sqrt(pa), profile.rho * Math.sqrt(pb), Math.sqrt(pb * (1 - profile.rho * profile.rho))];
      var refined = _minimise(_objL(D, reml), seed);
      if (!refined || refined.f > profile.better.f + 1e-12 * (1 + Math.abs(profile.better.f)))
        return { ok: false, error: "the better profile solution could not be refined" };
      best = refined;
    }
    if (refinement === 5) return { ok: false, error: "the likelihood did not stabilise after profile refinement" };
    if (!(best.gnorm <= 1e-6)) return { ok: false, error: "the fit is numerically unreliable (scaled gradient did not converge)" };
    // back to the user's units
    var psiSS = a * cs * cs, psiFF = b * cf * cf, psiSF = c * cs * cf;
    var muS = D.ms + cs * fin.mu[0], muF = D.mf + cf * fin.mu[1];
    var covMu = [fin.cov[0] * cs * cs, fin.cov[1] * cs * cf, fin.cov[2] * cf * cf];
    var slope = aZero ? null : psiSF / psiSS;
    var out = {
      ok: true, method: method.toUpperCase(), k: k,
      mu: { s: muS, f: muF, seS: Math.sqrt(covMu[0]), seF: Math.sqrt(covMu[2]), cov: covMu[1] },
      psi: { ss: psiSS, ff: psiFF, sf: psiSF },
      rho: rho, r2: rho == null ? null : rho * rho,
      slope: slope, intercept: slope == null ? null : muF - slope * muS,
      condVar: aZero ? null : Math.max(0, psiFF - psiSF * psiSF / psiSS),
      // log (restricted) likelihood in the user's units (the scaling adds a constant)
      logLik: -fin.nll - (k - (reml ? 1 : 0)) * (Math.log(cs) + Math.log(cf)),
      boundary: boundary, gradNorm: best.gnorm, ci: null
    };
    if (rho != null && input.ci !== false) {
      var ci = profile.ci;
      if (ci[0] != null && ci[1] != null) {
        var lo2 = ci[0] * ci[0], hi2 = ci[1] * ci[1];
        out.ci = { rho: ci, r2: (ci[0] <= 0 && ci[1] >= 0) ? [0, Math.max(lo2, hi2)] : [Math.min(lo2, hi2), Math.max(lo2, hi2)], level: 0.95, note: "Intervals enclose the profile support found across the full correlation range on a 0.02 grid with refined crossings. Disconnected regions may leave unsupported gaps inside the reported correlation and R² intervals." };
      }
    }
    return out;
  }

  var api = { fit: fit, _core: _core, _prep: _prep, _profile: _profile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmSurrogateBivariate = api;
})(typeof window !== "undefined" ? window : globalThis);
