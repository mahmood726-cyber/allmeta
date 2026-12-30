/* shared/tau2-extra.js — extra moment-type between-study variance estimators
 * that shared/ma-core.js does not have: HSk, GENQ (weighted generalised-Q) and GENQM
 * (its median-unbiased version, Viechtbauer 2015).
 *
 *   HSk   Hunter-Schmidt with the k/(k-1) small-sample correction:
 *           tau2 = max(0, (k/(k-1) * Q_FE - k) / sum(w))          (w = 1/v)
 *   GENQ  DerSimonian-Kacker (2007) generalised Q with caller weights a_i:
 *           tau2 = max(0, (Q_a - tr(P V)) / tr(P)),  P = A - a a'/sum(a)
 *         With a_i = 1/v_i this is exactly DerSimonian-Laird.
 *   GENQM the tau2 at which the observed Q_a is the MEDIAN of its null distribution
 *         Q_a ~ sum_j lambda_j chi2_1 (lambda = eigenvalues of D^1/2 P D^1/2, D = diag(v+tau2)).
 *         The cdf is evaluated by numerical Laplace inversion (Talbot contour), not by Monte
 *         Carlo, so the result is deterministic.
 *
 * Checked against metafor::rma(method = "HSk" | "GENQ" | "GENQM", weights = a) in
 * hub/shared/tests/unit/tau2-extra.test.mjs (reference values produced with metafor 4.8-0 in webR;
 * GENQM uses control = list(tol = 1e-10) there). Written from the published definitions and the
 * metafor documentation, not from any package's source code.
 * Browser: window.AlmTau2Extra; Node: module.exports.
 */
(function (global) {
  "use strict";

  function _sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }

  function tau2HSk(yi, vi) {
    var k = yi.length; if (k < 2) return 0;
    var sw = 0, swy = 0, i;
    for (i = 0; i < k; i++) if (!isFinite(yi[i]) || !(vi[i] > 0)) return 0;
    for (i = 0; i < k; i++) { var w = 1 / vi[i]; sw += w; swy += w * yi[i]; }
    var mu = swy / sw, Q = 0;
    for (i = 0; i < k; i++) Q += (yi[i] - mu) * (yi[i] - mu) / vi[i];
    return Math.max(0, (k / (k - 1) * Q - k) / sw);
  }

  // Q_a, tr(P), tr(P V) for intercept-only weights a.
  function _proj(yi, vi, a) {
    var k = yi.length, sa = _sum(a), i;
    if (!(sa > 0)) return null;
    var mu = 0; for (i = 0; i < k; i++) mu += a[i] * yi[i]; mu /= sa;
    var Q = 0; for (i = 0; i < k; i++) Q += a[i] * (yi[i] - mu) * (yi[i] - mu);
    var sa2 = 0, trV = 0, trV2 = 0;
    for (i = 0; i < k; i++) { sa2 += a[i] * a[i]; trV += a[i] * vi[i]; trV2 += a[i] * a[i] * vi[i]; }
    return { Q: Q, trP: sa - sa2 / sa, trPV: trV - trV2 / sa, sa: sa };
  }

  function _checkWeights(yi, vi, a) {
    if (!yi || !vi || yi.length !== vi.length || yi.length < 2) return false;
    for (var i = 0; i < yi.length; i++) {
      if (!isFinite(yi[i]) || !(vi[i] > 0) || !(a[i] >= 0) || !isFinite(a[i])) return false;
    }
    return true;
  }

  function tau2GENQ(yi, vi, a) {
    if (!a) { a = new Array(yi.length); for (var i = 0; i < yi.length; i++) a[i] = 1 / vi[i]; }
    if (!_checkWeights(yi, vi, a)) return 0;
    var p = _proj(yi, vi, a);
    if (!p || !(p.trP > 0)) return 0;
    return Math.max(0, (p.Q - p.trPV) / p.trP);
  }

  // Cyclic Jacobi eigenvalues of a symmetric matrix (array of rows; destroyed).
  function _eigvals(A) {
    var n = A.length, sweep, p, q, r;
    for (sweep = 0; sweep < 100; sweep++) {
      var off = 0;
      for (p = 0; p < n - 1; p++) for (q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
      var diag = 0; for (p = 0; p < n; p++) diag += A[p][p] * A[p][p];
      if (off <= 1e-30 * (diag + off) || off === 0) break;
      for (p = 0; p < n - 1; p++) for (q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        var th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        var t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        var c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (r = 0; r < n; r++) {
          var arp = A[r][p], arq = A[r][q];
          A[r][p] = c * arp - s * arq; A[r][q] = s * arp + c * arq;
        }
        for (r = 0; r < n; r++) {
          var apr = A[p][r], aqr = A[q][r];
          A[p][r] = c * apr - s * aqr; A[q][r] = s * apr + c * aqr;
        }
      }
    }
    var ev = []; for (p = 0; p < n; p++) ev.push(A[p][p]); return ev;
  }

  // P(sum lambda_j chi2_1 <= q) for lambda_j > 0: inverse Laplace transform of prod (1 + 2 lambda_j z)^(-1/2) / z.
  // All singularities lie on the real axis at z <= 0, so Talbot's contour (fixed-Talbot rule of Abate and Valko 2004,
  // Int J Numer Methods Eng 60:979) converges geometrically for any number of terms. The absolute error is about 1e-12.
  // (Imhof's real integral has an integrand that decays only like u^(-1-m/2), which fails for two or three studies.)
  function _cdfPosChisq(q, lam) {
    if (!(q > 0)) return 0;
    var M = 24, r = 2 * M / 5, m = lam.length, acc = 0;
    for (var n = 0; n < M; n++) {
      var th = n * Math.PI / M, zr, zi, sig;                       // z = contour point times q
      if (n === 0) { zr = r; zi = 0; sig = 0; }
      else { var ct = Math.cos(th) / Math.sin(th); zr = r * th * ct; zi = r * th; sig = th + (th * ct - 1) * ct; }
      var lr = 0, ar = 0;                                          // log modulus and argument of the transform
      for (var i = 0; i < m; i++) { var c = 2 * lam[i] / q, x = 1 + c * zr, y = c * zi; lr -= 0.25 * Math.log(x * x + y * y); ar -= 0.5 * Math.atan2(y, x); }
      lr -= 0.5 * Math.log(zr * zr + zi * zi); ar -= Math.atan2(zi, zr);
      var e = Math.exp(zr + lr), a2 = zi + ar;
      acc += (n === 0 ? 0.5 : 1) * e * (Math.cos(a2) - sig * Math.sin(a2));
    }
    return Math.min(1, Math.max(0, acc * r / M));
  }

  function _lambdas(vi, a, tau2) {
    var k = vi.length, sa = _sum(a), i, j, M = [];
    var d = new Array(k); for (i = 0; i < k; i++) d[i] = Math.sqrt(vi[i] + tau2);
    for (i = 0; i < k; i++) {
      M.push(new Array(k));
      for (j = 0; j < k; j++) {
        var pij = (i === j ? a[i] : 0) - a[i] * a[j] / sa;
        M[i][j] = d[i] * pij * d[j];
      }
    }
    var ev = _eigvals(M), tot = 0, i2; for (i2 = 0; i2 < ev.length; i2++) tot += Math.abs(ev[i2]);
    var out = []; for (i2 = 0; i2 < ev.length; i2++) if (ev[i2] > 1e-10 * tot) out.push(ev[i2]);
    return out;
  }

  // tau2 with P(Q_a <= Q_obs | tau2) = 1/2; 0 when that is already <= 1/2 at tau2 = 0 (as metafor).
  function tau2GENQM(yi, vi, a) {
    if (!a) { a = new Array(yi.length); for (var i = 0; i < yi.length; i++) a[i] = 1 / vi[i]; }
    if (!_checkWeights(yi, vi, a)) return 0;
    var p = _proj(yi, vi, a); if (!p || !(p.trP > 0)) return 0;
    function cdf(t2) { var lam = _lambdas(vi, a, t2); return lam.length ? _cdfPosChisq(p.Q, lam) : 1; }
    if (cdf(0) <= 0.5) return 0;
    var lo = 0, hi = Math.max(1, 2 * tau2GENQ(yi, vi, a) + 0.1), g = 0;
    while (cdf(hi) > 0.5 && g++ < 60) { lo = hi; hi *= 2; }
    for (var it = 0; it < 80; it++) {
      var mid = 0.5 * (lo + hi);
      if (cdf(mid) > 0.5) lo = mid; else hi = mid;
      if (hi - lo < 1e-12 * Math.max(1, hi)) break;
    }
    return 0.5 * (lo + hi);
  }

  var api = { tau2HSk: tau2HSk, tau2GENQ: tau2GENQ, tau2GENQM: tau2GENQM, _cdfPosChisq: _cdfPosChisq };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmTau2Extra = api;
})(typeof window !== "undefined" ? window : globalThis);
