/* shared/location-scale.js — location-scale meta-regression (Viechtbauer & López-López
 * 2022), matching metafor::rma(yi, vi, mods=~X, scale=~Z, link="log", method="ML").
 *
 * Standard meta-regression assumes a single residual heterogeneity τ². The location-scale
 * model lets τ² ITSELF depend on moderators through a log link:
 *     location:  E[y_i] = x_iᵀβ
 *     scale:     log τ²_i = z_iᵀα   ⇒   τ²_i = exp(z_iᵀα)
 * so weights w_i = 1/(v_i + τ²_i). Given α, β is the GLS estimate; α is found by ML
 * (Nelder-Mead on the profile log-likelihood, then Newton steps on its exact derivatives).
 * Location SEs come from (XᵀWX)⁻¹; scale SEs from the exact Hessian of the profile
 * log-likelihood at the optimum (metafor differentiates the same function numerically).
 *
 * fit(yi, vi, X, Z) — X/Z are k×p / k×q design matrices INCLUDING the intercept column.
 *   Returns { beta, betaSE, alpha, alphaSE, tau2: [...], logLik, k, zeroTau2, boundary }. boundary is true when the fitted
 *   tau2 is 0 (below 1e-10 of the sampling variance) in zeroTau2 studies AND alpha has no usable standard error: alpha then has no finite estimate.
 * Reduces to standard ML rma when Z is intercept-only (τ² = exp(α₀)).
 * A Z without an intercept column (scale = ~ 0 + x, or one indicator per level) is fitted as given:
 *   its columns are rescaled for the optimiser but never centred.
 * No external dependency; no network.
 */
(function (global) {
  "use strict";
  var LOG2PI = Math.log(2 * Math.PI);

  function _matInv(M) {
    var n = M.length, A = M.map(function (r, i) { return r.concat(r.map(function (_, j) { return i === j ? 1 : 0; })); }), c, r, j;
    for (c = 0; c < n; c++) {
      var p = c; for (r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      var t = A[c]; A[c] = A[p]; A[p] = t; var d = A[c][c]; if (Math.abs(d) < 1e-300) return null;
      for (j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (r = 0; r < n; r++) { if (r === c) continue; var f = A[r][c]; for (j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map(function (row) { return row.slice(n); });
  }
  function _matVec(M, v) { return M.map(function (row) { return row.reduce(function (a, x, j) { return a + x * v[j]; }, 0); }); }

  // GLS location fit at given per-study τ²: β = (XᵀWX)⁻¹ XᵀWy, vcov = (XᵀWX)⁻¹.
  function _gls(y, X, tau2) {
    var k = y.length, p = X[0].length, XtWX = [], XtWy = new Array(p).fill(0), i, a, b;
    for (a = 0; a < p; a++) { XtWX.push(new Array(p).fill(0)); }
    for (i = 0; i < k; i++) {
      var w = 1 / (tau2[i] + 1e-300 + _viShared[i]);
      for (a = 0; a < p; a++) { XtWy[a] += w * X[i][a] * y[i]; for (b = 0; b < p; b++) XtWX[a][b] += w * X[i][a] * X[i][b]; }
    }
    var inv = _matInv(XtWX); if (!inv) return null;
    return { beta: _matVec(inv, XtWy), vcov: inv };
  }

  var _viShared = null; // set per fit() call (avoids threading vi through _gls)

  function _tau2(Z, alpha) { return Z.map(function (z) { return Math.exp(z.reduce(function (s, zj, j) { return s + zj * alpha[j]; }, 0)); }); }

  // ML profile negative log-likelihood at scale coefficients α (β profiled out by GLS).
  function _negLL(y, X, Z, alpha) {
    var k = y.length, tau2 = _tau2(Z, alpha), g = _gls(y, X, tau2);
    if (!g) return 1e12;
    var ll = -0.5 * k * LOG2PI, i;
    for (i = 0; i < k; i++) {
      var s2 = _viShared[i] + tau2[i], e = y[i] - X[i].reduce(function (acc, x, j) { return acc + x * g.beta[j]; }, 0);
      ll += -0.5 * Math.log(s2) - 0.5 * e * e / s2;
    }
    return -ll;
  }

  function _nelderMead(f, x0, step, maxit) {
    var n = x0.length, simplex = [x0.slice()], fv = [f(x0)], i, j;
    for (i = 0; i < n; i++) { var pt = x0.slice(); pt[i] += step; simplex.push(pt); fv.push(f(pt)); }
    function order() { var idx = fv.map(function (v, k) { return k; }).sort(function (a, b) { return fv[a] - fv[b]; }); simplex = idx.map(function (k) { return simplex[k]; }); fv = idx.map(function (k) { return fv[k]; }); }
    for (var it = 0; it < (maxit || 800); it++) {
      order();
      var c = new Array(n).fill(0); for (i = 0; i < n; i++) for (j = 0; j < n; j++) c[j] += simplex[i][j] / n;
      var xr = c.map(function (cc, k) { return cc + (cc - simplex[n][k]); }), fr = f(xr);
      if (fr < fv[0]) { var xe = c.map(function (cc, k) { return cc + 2 * (xr[k] - cc); }), fe = f(xe); if (fe < fr) { simplex[n] = xe; fv[n] = fe; } else { simplex[n] = xr; fv[n] = fr; } }
      else if (fr < fv[n - 1]) { simplex[n] = xr; fv[n] = fr; }
      else { var outside = fr < fv[n];
        var xc = c.map(function (cc, k) { return cc + 0.5 * ((outside ? xr[k] : simplex[n][k]) - cc); }), fc = f(xc);
        if (fc < (outside ? fr : fv[n])) { simplex[n] = xc; fv[n] = fc; }
        else { for (var s2 = 1; s2 <= n; s2++) { simplex[s2] = simplex[0].map(function (x0v, k) { return x0v + 0.5 * (simplex[s2][k] - x0v); }); fv[s2] = f(simplex[s2]); } } }
    }
    order(); return { x: simplex[0], f: fv[0] };
  }

  // Numeric Hessian (central differences) of a scalar function at x.
  function _hessian(f, x, h) {
    var n = x.length, H = [], i, j;
    for (i = 0; i < n; i++) H.push(new Array(n).fill(0));
    var f0 = f(x);
    for (i = 0; i < n; i++) {
      for (j = i; j < n; j++) {
        var hp = (Math.abs(x[i]) + 1) * h, hq = (Math.abs(x[j]) + 1) * h, v;
        if (i === j) {
          var xp = x.slice(); xp[i] += hp; var xm = x.slice(); xm[i] -= hp;
          v = (f(xp) - 2 * f0 + f(xm)) / (hp * hp);
        } else {
          var xpp = x.slice(); xpp[i] += hp; xpp[j] += hq;
          var xpm = x.slice(); xpm[i] += hp; xpm[j] -= hq;
          var xmp = x.slice(); xmp[i] -= hp; xmp[j] += hq;
          var xmm = x.slice(); xmm[i] -= hp; xmm[j] -= hq;
          v = (f(xpp) - f(xpm) - f(xmp) + f(xmm)) / (4 * hp * hq);
        }
        H[i][j] = v; H[j][i] = v;
      }
    }
    return H;
  }

  // Exact gradient and Hessian of the ML profile negative log-likelihood in alpha.
  // Full -logLik f(beta, alpha) = 1/2 sum[log s_i + e_i^2/s_i], s_i = v_i + t_i, t_i = exp(z_i'alpha):
  //   f_a     = 1/2 sum t z (1/s - e^2/s^2)
  //   f_aa    = 1/2 sum z z' [t (1/s - e^2/s^2) + t^2 (2 e^2/s^3 - 1/s^2)]
  //   f_ba    = sum x z' t e / s^2,   f_bb = sum x x'/s
  // and, with beta profiled out by GLS, the profile Hessian is f_aa - f_ab f_bb^-1 f_ba.
  function _profileDerivs(y, X, Z, alpha) {
    var k = y.length, p = X[0].length, q = Z[0].length, tau2 = _tau2(Z, alpha), g = _gls(y, X, tau2);
    if (!g) return null;
    var grad = new Array(q).fill(0), Haa = [], Hba = [], i, a, b, c;
    for (a = 0; a < q; a++) Haa.push(new Array(q).fill(0));
    for (a = 0; a < p; a++) Hba.push(new Array(q).fill(0));
    for (i = 0; i < k; i++) {
      var t = tau2[i], s = _viShared[i] + t, e = y[i] - X[i].reduce(function (acc, x, j) { return acc + x * g.beta[j]; }, 0);
      var d1 = 0.5 * t * (1 / s - e * e / (s * s)), d2 = d1 + 0.5 * t * t * (2 * e * e / (s * s * s) - 1 / (s * s)), cross = t * e / (s * s);
      for (a = 0; a < q; a++) {
        grad[a] += Z[i][a] * d1;
        for (b = 0; b < q; b++) Haa[a][b] += Z[i][a] * Z[i][b] * d2;
        for (c = 0; c < p; c++) Hba[c][a] += X[i][c] * Z[i][a] * cross;
      }
    }
    // g.vcov = f_bb^-1
    var H = Haa.map(function (row, a2) { return row.map(function (v, b2) {
      var adj = 0; for (var c1 = 0; c1 < p; c1++) for (var c2 = 0; c2 < p; c2++) adj += Hba[c1][a2] * g.vcov[c1][c2] * Hba[c2][b2];
      return v - adj; }); });
    return { grad: grad, hess: H };
  }
  // Newton polish of the Nelder-Mead optimum on the exact derivatives. A step may not raise
  // the objective by more than rounding error (it is halved otherwise); stops when the step
  // is below 1e-14 relative.
  function _newton(obj, derivs, x) {
    var fx = obj(x);
    for (var it = 0; it < 100; it++) {
      var d = derivs(x); if (!d) break;
      var inv = _matInv(d.hess); if (!inv) break;
      var step = _matVec(inv, d.grad), scale = 1, moved = false;
      if (!step.every(Number.isFinite)) break;
      for (var h = 0; h < 40; h++) {
        var xn = x.map(function (v, j) { return v - scale * step[j]; }), fn = obj(xn);
        if (fn <= fx + 1e-13 * (1 + Math.abs(fx))) { moved = xn.some(function (v, j) { return Math.abs(v - x[j]) > 1e-14 * (1 + Math.abs(x[j])); }); x = xn; fx = fn; break; }
        scale /= 2;
      }
      if (!moved) break;
    }
    return { x: x, f: fx };
  }

  function fit(yi, vi, X, Z, opts) {
    opts = opts || {};
    var k = yi.length, q = Z[0].length, i, j;
    // typeof test: the unary arithmetic below turned null/""/true into 0/1, so a missing effect was fitted as 0.
    for (i = 0; i < k; i++) {
      if (typeof yi[i] !== "number" || !isFinite(yi[i]) || typeof vi[i] !== "number" || !isFinite(vi[i]))
        throw new RangeError("location-scale row " + (i + 1) + ": yi and vi must be numbers (missing or non-numeric value)");
    }
    _viShared = vi;
    var xm=0, xs=1, scaledX=X[0].length===2 && X.every(function(r){return r[0]===1;});
    if(scaledX){
      xm=X.reduce(function(a,r){return a+r[1];},0)/k;
      xs=Math.sqrt(X.reduce(function(a,r){return a+(r[1]-xm)*(r[1]-xm);},0)/k);
      if(!(xs>0))throw new Error("Constant location moderator");
      X=X.map(function(r){return [1,(r[1]-xm)/xs];});
    }
    // Standardise the non-intercept scale columns so the optimiser is well-scaled
    // (a scale slope multiplying a covariate ranging in the tens must be tiny). We
    // optimise in standardised space then map α and its vcov back exactly (linear).
    var mean = new Array(q).fill(0), sd = new Array(q).fill(1), isIntercept = new Array(q).fill(false);
    var constant = [];
    for (j = 0; j < q; j++) {
      var col = Z.map(function (z) { return z[j]; }), mu = col.reduce(function (a, b) { return a + b; }, 0) / k;
      var vr = col.reduce(function (a, b) { return a + (b - mu) * (b - mu); }, 0) / k;
      // only a column of ones is an intercept: another constant column (all 2, all 0) is a coefficient of its own
      var lo = Math.min.apply(null, col), hi = Math.max.apply(null, col);
      if (hi - lo <= 1e-12 * Math.max(Math.abs(lo), Math.abs(hi))) {
        if (Math.abs(mu - 1) < 1e-12) { isIntercept[j] = true; mean[j] = 0; sd[j] = 1; }
        else if (mu === 0) throw new Error("A scale moderator is 0 in every study (an empty level?): remove it");
        else { mean[j] = 0; sd[j] = Math.abs(mu); constant.push(j); }
      }
      else { mean[j] = mu; sd[j] = Math.sqrt(vr); }
    }
    // Centring a column is only the same model when an intercept column absorbs the shift. Without one
    // (scale = ~ 0 + x, or one indicator column per level) the columns are rescaled only, by their root mean
    // square: centring fitted log tau2 = a (z - mean)/sd while alpha = a/sd was returned as the coefficient of z.
    var hasIntercept = isIntercept.indexOf(true) >= 0;
    if (isIntercept.indexOf(true) !== isIntercept.lastIndexOf(true) || (constant.length && (hasIntercept || constant.length > 1))) throw new Error("Constant scale moderators are collinear with the intercept or each other: remove one");
    if (!hasIntercept) for (j = 0; j < q; j++) {
      var ms = Z.reduce(function (a, z) { return a + z[j] * z[j]; }, 0) / k;
      mean[j] = 0; sd[j] = ms > 0 ? Math.sqrt(ms) : 1;
    }
    var Zs = Z.map(function (z) { return z.map(function (v, jj) { return isIntercept[jj] ? v : (v - mean[jj]) / sd[jj]; }); });
    // warm-start α (std space): intercept col = log(DL-ish τ²), others 0.
    var sw = 0, swy = 0; for (i = 0; i < k; i++) { var w0 = 1 / vi[i]; sw += w0; swy += w0 * yi[i]; }
    var mu0 = swy / sw, Q = 0; for (i = 0; i < k; i++) Q += (1 / vi[i]) * (yi[i] - mu0) * (yi[i] - mu0);
    var t0 = Math.max(1e-3, (Q - (k - 1)) / sw);
    var a0 = new Array(q).fill(0); for (j = 0; j < q; j++) if (isIntercept[j]) a0[j] = Math.log(t0);
    if (!hasIntercept) { // least-squares start: Zs a0 as close as the columns allow to the constant log(t0)
      var G0 = [], r0 = [], jj2;
      for (j = 0; j < q; j++) { G0.push(new Array(q).fill(0)); r0.push(0); }
      for (i = 0; i < k; i++) for (j = 0; j < q; j++) { r0[j] += Zs[i][j] * Math.log(t0); for (jj2 = 0; jj2 < q; jj2++) G0[j][jj2] += Zs[i][j] * Zs[i][jj2]; }
      var G0inv = _matInv(G0);
      if (G0inv) { var s0 = _matVec(G0inv, r0); if (s0.every(function (x) { return isFinite(x); })) a0 = s0; }
    }
    var obj = function (al) { return _negLL(yi, X, Zs, al); };
    var opt = _nelderMead(obj, a0, 0.4, 1500);
    opt = _nelderMead(obj, opt.x, 0.05, 1000);
    opt = _nelderMead(obj, opt.x, 0.005, 600);
    var derivs = function (al) { return _profileDerivs(yi, X, Zs, al); };
    opt = _newton(obj, derivs, opt.x);
    var as = opt.x; // α in standardised space
    // Jacobian A: α_orig = A·α_std.  For an intercept column j0 and standardised slope
    // columns j: η = α_s[j0] + Σ_j α_s[j]·(z_j−mean_j)/sd_j
    //            = (α_s[j0] − Σ_j α_s[j]·mean_j/sd_j) + Σ_j (α_s[j]/sd_j)·z_j
    var interceptIdx = isIntercept.indexOf(true);
    var A = []; for (i = 0; i < q; i++) { A.push(new Array(q).fill(0)); }
    for (j = 0; j < q; j++) {
      if (isIntercept[j]) { A[j][j] = 1; }
      else { A[j][j] = 1 / sd[j]; if (interceptIdx >= 0) A[interceptIdx][j] += -mean[j] / sd[j]; }
    }
    var alpha = _matVec(A, as);
    var dOpt = derivs(as), Hs = dOpt ? dOpt.hess : _hessian(obj, as, 1e-4), HsInv = _matInv(Hs);
    // vcov_orig = A · Hs⁻¹ · Aᵀ
    var alphaSE = alpha.map(function () { return NaN; }), vcovA = null;
    if (HsInv) {
      var AH = A.map(function (row) { return _matVec(HsInv, row); }); // A·Hs⁻¹ (rows)
      vcovA = AH.map(function (row, a2) { return A.map(function (rowB) { return row.reduce(function (s, x, c) { return s + x * rowB[c]; }, 0); }); });
      alphaSE = vcovA.map(function (row, jj) { return (row[jj] > 0 ? Math.sqrt(row[jj]) : NaN); });
    }
    var tau2 = _tau2(Z, alpha), g = _gls(yi, X, tau2);
    if(scaledX){
      var bb=g.beta, V=g.vcov, a=xm/xs;
      g.beta=[bb[0]-a*bb[1],bb[1]/xs];
      g.vcov=[[V[0][0]-2*a*V[0][1]+a*a*V[1][1],(V[0][1]-a*V[1][1])/xs],[(V[1][0]-a*V[1][1])/xs,V[1][1]/(xs*xs)]];
    }
    var betaSE = g.vcov.map(function (row, jj) { return (row[jj] > 0 ? Math.sqrt(row[jj]) : NaN); });
    // Boundary: with the log link tau2_i = 0 has no finite alpha. When the data ask for tau2 = 0 in some studies the
    // search runs towards minus infinity and stops somewhere: alpha, its SE and a Wald test are then not estimates
    // (metafor stops at another arbitrary point). The location fit, tau2 itself and the log-likelihood are still right.
    var zeroTau2 = 0; for (i = 0; i < k; i++) if (!(tau2[i] > 1e-10 * vi[i])) zeroTau2++;
    // A tiny tau2 alone is not the boundary: a steep but finite slope gives tau2 near 0 at large x with a proper maximum
    // (dat.raudenbush1985 on weeks: alpha -1.92, -1.68, SEs 1.46, 1.42, as metafor). It is the boundary only when alpha also
    // has no usable standard error (not a number, or above 1000: the likelihood is flat in that direction). Judged on the standardised
    // moderators, so that the answer is the same whether x is typed in weeks, days or thousands.
    // Open sides. An interior maximum can still sit on a direction that is flat all the way to tau2 = 0: moving a
    // scale slope to minus (or plus) infinity, with the other scale coefficients re-fitted, then lowers 2 logLik by
    // less than 3.84, so the 95% profile-likelihood interval has no limit on that side and the Wald SE describes
    // nothing (dat.laopaiboon2015 on diag.ab: alpha1 -4.08, SE 11.1, 2 x drop to -infinity 0.004). Reported per
    // scale coefficient as { lower, upper, dropLower, dropUpper } (null for the intercept); fit.boundary is unchanged.
    var alphaOpen = alpha.map(function () { return null; });
    if (hasIntercept && opts.openSides !== false) for (j = 0; j < q; j++) {
      if (isIntercept[j]) continue;
      var zs = Zs.map(function (z) { return z[j]; }), zsSorted = zs.slice().sort(function (a2, b2) { return a2 - b2; });
      var res = { lower: false, upper: false, dropLower: null, dropUpper: null };
      [-1, 1].forEach(function (side) {
        var anchor = side < 0 ? zsSorted[0] : zsSorted[k - 1], gap = Infinity, ii;
        for (ii = 0; ii < k; ii++) { var dz = Math.abs(zs[ii] - anchor); if (dz > 1e-9 && dz < gap) gap = dz; }
        if (!isFinite(gap)) return;
        var far = side * 60 / gap, start = as.slice();
        // keep log tau2 of the anchor studies where the fit put it; the rest go to tau2 = 0
        start[interceptIdx] = as[interceptIdx] + (as[j] - far) * anchor;
        var free = []; for (ii = 0; ii < q; ii++) if (ii !== j) free.push(ii);
        var objJ = function (x) { var al = start.slice(); free.forEach(function (c, t) { al[c] = x[t]; }); al[j] = far; return obj(al); };
        var r1 = _nelderMead(objJ, free.map(function (c) { return start[c]; }), 0.4, 800);
        r1 = _nelderMead(objJ, r1.x, 0.02, 600);
        var drop = 2 * (r1.f - opt.f);
        if (side < 0) { res.dropLower = drop; res.lower = drop < 3.841458820694124; } else { res.dropUpper = drop; res.upper = drop < 3.841458820694124; }
      });
      alphaOpen[j] = res;
    }
    var noSE = !HsInv || HsInv.some(function (row, jj) { return !(isFinite(row[jj]) && row[jj] > 0 && row[jj] < 1e6); });
    return { beta: g.beta, betaSE: betaSE, betaVcov: g.vcov, alpha: alpha, alphaSE: alphaSE, alphaVcov: vcovA, tau2: tau2, logLik: -opt.f, k: k, q: q,
      zeroTau2: zeroTau2, boundary: zeroTau2 > 0 && noSE, alphaOpen: alphaOpen };
  }

  // Likelihood-ratio test of all scale slopes: twice the gain in ML log-likelihood of `full` (a fit() result
  // for the same y, v, X, Z) over a constant tau^2, as anova() of two metafor ML fits. Refer to chi-square(df).
  // LRT is null when the larger model fitted worse, that is, when an optimiser missed its maximum.
  function scaleTest(yi, vi, X, Z, full) {
    var f = full || fit(yi, vi, X, Z), r = fit(yi, vi, X, Z.map(function () { return [1]; })), d = 2 * (f.logLik - r.logLik);
    return { LRT: d >= -1e-7 ? Math.max(0, d) : null, df: f.q - 1, logLik0: r.logLik };
  }

  var api = { fit: fit, scaleTest: scaleTest };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmLocationScale = api;
})(typeof window !== "undefined" ? window : globalThis);
