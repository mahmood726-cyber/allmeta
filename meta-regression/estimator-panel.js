/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* meta-regression/estimator-panel.js -- mixed-effects meta-regression as metafor 4.8 rma.uni fits it:
 * any of eight tau^2 estimators (REML, DL, PM, ML, HE, SJ, EB, HS), the z, t, knha or adhoc test, one or more
 * numeric moderators, and predict.rma(newmods = ...). The page's own single-moderator PM + adhoc engine and
 * every number it shows are untouched; this panel sits beside them.
 *
 * Port of metafor 4.8-0 rma.uni():
 *   HS  (RSS - k) / sum(w),              w = 1/vi
 *   HE  (RSS - tr(P V)) / (k - p),       P = I - X (X'X)^-1 X'  (ordinary least squares)
 *   DL  (RSS - (k - p)) / tr(P),         w = 1/vi
 *   SJ  tau0 * RSS / (k - p),            w = 1/(vi + tau0), tau0 = mean((yi - mean(yi))^2)
 *   PM  root of RSS(tau^2) = k - p       (bracketed bisection, the page's own algorithm)
 *   ML, REML, EB  Fisher scoring from max(0, HE), halving steps that would leave [0, Inf); ML and REML then
 *       fall back to tau^2 = 0 when that has the higher likelihood (metafor's ll0check).
 * Tests: z (normal, chi-square QM); t (Student t on k - p df, F QM); knha (vb scaled by RSS/(k - p));
 * adhoc (the same scale floored at 1). QE with weights 1/vi; I^2 and H^2 with vt = (k - p)/tr(P_FE);
 * R^2 = max(0, (tau2_0 - tau^2)/tau2_0) with tau2_0 from the intercept-only fit by the same method.
 * Moderators are centred and scaled internally (a calendar-year column does not lose digits); estimates and
 * their covariance are transformed back to the user's scale.
 */
(function (root) {
  'use strict';
  const Tail = root.AlmTail || (typeof require === 'function' ? require('../shared/upper-tail.js') : null);
  const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'];
  const TESTS = ['z', 't', 'knha', 'adhoc'];
  const Z975 = 1.959963984540054;
  const EPS = 2.220446049250313e-16;

  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // Student t 0.975 quantile: invert the accurate upper tail (shared/upper-tail.js) by bisection.
  function qt975(df) {
    if (!(df > 0)) return NaN;
    let lo = 0, hi = 2;
    while (Tail.ptUpper(hi, df) > 0.025) { lo = hi; hi *= 2; }
    for (let i = 0; i < 200; i++) {
      const m = lo + (hi - lo) / 2;
      if (m === lo || m === hi) break;
      if (Tail.ptUpper(m, df) > 0.025) lo = m; else hi = m;
    }
    return lo + (hi - lo) / 2;
  }

  // Centre and scale each moderator column. Z = [1, (x_j - m_j)/s_j]; beta_X = T beta_Z.
  function design(mods, k, q) {
    const means = [], scales = [];
    for (let j = 0; j < q; j++) {
      let m = 0; for (let i = 0; i < k; i++) m += mods[i][j]; m /= k;
      let s = 0; for (let i = 0; i < k; i++) s = Math.max(s, Math.abs(mods[i][j] - m));
      if (!(s > 0) || !Number.isFinite(s)) fail('Model matrix not of full rank: moderator ' + (j + 1) + ' is constant.');
      means.push(m); scales.push(s);
    }
    const Z = [];
    for (let i = 0; i < k; i++) { const r = [1]; for (let j = 0; j < q; j++) r.push((mods[i][j] - means[j]) / scales[j]); Z.push(r); }
    return { Z, means, scales };
  }

  // Weighted least squares by modified Gram-Schmidt (with re-orthogonalisation) on sqrt(w) Z.
  function wls(y, Z, w) {
    const k = y.length, p = Z[0].length, sw = w.map(Math.sqrt);
    const Q = [], R = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) {
      const v = new Array(k); let n0 = 0;
      for (let i = 0; i < k; i++) { v[i] = Z[i][j] * sw[i]; n0 += v[i] * v[i]; }
      for (let pass = 0; pass < 2; pass++) for (let l = 0; l < j; l++) {
        let t = 0; for (let i = 0; i < k; i++) t += Q[l][i] * v[i];
        R[l][j] += t; for (let i = 0; i < k; i++) v[i] -= t * Q[l][i];
      }
      let nn = 0; for (let i = 0; i < k; i++) nn += v[i] * v[i];
      nn = Math.sqrt(nn);
      if (!(nn > 1e-9 * Math.sqrt(n0))) fail('Model matrix not of full rank: a moderator is a linear combination of the others.');
      R[j][j] = nn; for (let i = 0; i < k; i++) v[i] /= nn;
      Q.push(v);
    }
    // R^-1 (upper triangular)
    const Ri = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let j = 0; j < p; j++) {
      Ri[j][j] = 1 / R[j][j];
      for (let i = j - 1; i >= 0; i--) { let s = 0; for (let l = i + 1; l <= j; l++) s += R[i][l] * Ri[l][j]; Ri[i][j] = -s / R[i][i]; }
    }
    let ybar = 0; for (let i = 0; i < k; i++) ybar += y[i]; ybar /= k;
    const qty = new Array(p).fill(0);
    for (let j = 0; j < p; j++) for (let i = 0; i < k; i++) qty[j] += Q[j][i] * (y[i] - ybar) * sw[i];
    const b = new Array(p).fill(0);
    for (let j = 0; j < p; j++) for (let l = j; l < p; l++) b[j] += Ri[j][l] * qty[l];
    b[0] += ybar;   // Z has an intercept column, so the centring of y moves only the intercept
    const r = new Array(k), h = new Array(k);
    let rss = 0, swsum = 0, sw2r2 = 0, trP = 0;
    for (let i = 0; i < k; i++) {
      let f = 0; for (let j = 0; j < p; j++) f += Z[i][j] * b[j];
      r[i] = y[i] - f; rss += w[i] * r[i] * r[i]; sw2r2 += w[i] * w[i] * r[i] * r[i]; swsum += w[i];
      let hh = 0; for (let j = 0; j < p; j++) hh += Q[j][i] * Q[j][i];
      h[i] = hh; trP += w[i] * (1 - hh);
    }
    let logdet = 0; for (let j = 0; j < p; j++) logdet += 2 * Math.log(R[j][j]);
    return { b, Ri, Q, h, r, rss, sw: swsum, sw2r2, trP, logdet, w };
  }
  // vb in Z coordinates (unscaled): (Z'WZ)^-1 = R^-1 R^-T
  function invXWX(f) {
    const p = f.Ri.length, V = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let a = 0; a < p; a++) for (let c = 0; c < p; c++) { let s = 0; for (let l = Math.max(a, c); l < p; l++) s += f.Ri[a][l] * f.Ri[c][l]; V[a][c] = s; }
    return V;
  }
  // sum_ij P_ij^2 a_i b_j for P = W^1/2 (I - QQ') W^1/2, without forming the k x k matrix.
  function sumP2(f, a, b) {
    const k = f.w.length, p = f.Q.length, w = f.w;
    let s = 0;
    for (let i = 0; i < k; i++) s += w[i] * w[i] * a[i] * b[i] * (1 - 2 * f.h[i]);
    for (let u = 0; u < p; u++) for (let v = 0; v < p; v++) {
      let A = 0, B = 0;
      for (let i = 0; i < k; i++) { const qq = f.Q[u][i] * f.Q[v][i] * w[i]; A += qq * a[i]; B += qq * b[i]; }
      s += A * B;
    }
    return s;
  }

  function tau2Estimate(y, vi, Z, method) {
    const k = y.length, p = Z[0].length, ones = new Array(k).fill(1);
    const at = (t) => wls(y, Z, vi.map((v) => 1 / (v + t)));
    let tau2, info = { iterations: 0 };
    if (method === 'HS') {
      const f = wls(y, Z, vi.map((v) => 1 / v));
      tau2 = (f.rss - k) / f.sw;
      info.f = f;
    } else if (method === 'DL') {
      const f = wls(y, Z, vi.map((v) => 1 / v));
      tau2 = (f.rss - (k - p)) / f.trP;
      info.f = f;
    } else if (method === 'SJ') {
      let ybar = 0; for (const v of y) ybar += v; ybar /= k;
      let t0 = 0; for (const v of y) t0 += (v - ybar) * (v - ybar); t0 /= k;
      const f = at(t0);
      tau2 = t0 * f.rss / (k - p);
      info.f = f; info.tau0 = t0;
    } else if (method === 'PM') {
      // The page's PM algorithm (index.html pmTau2), with the moderator design matrix.
      const target = k - p, Qat = (t) => { const f = at(t); return f.rss; };
      const q0 = Qat(0);
      if (!Number.isFinite(q0)) fail('Paule-Mandel: no finite Q statistic.');
      if (q0 <= target) tau2 = 0;
      else {
        let lo = 0, hi = Infinity;
        for (const v of vi) hi = Math.min(hi, v);
        let qHi = Qat(hi);
        while (Number.isFinite(qHi) && qHi > target) {
          lo = hi;
          if (hi === Number.MAX_VALUE) fail('Paule-Mandel: no root of the generalised Q equation.');
          hi = Math.min(Number.MAX_VALUE, hi * 2); qHi = Qat(hi);
        }
        if (!Number.isFinite(qHi)) fail('Paule-Mandel: no finite Q statistic.');
        for (;;) {
          const mid = lo + (hi - lo) / 2, qm = Qat(mid);
          if (!Number.isFinite(qm)) fail('Paule-Mandel: no finite Q statistic.');
          if (mid === lo || mid === hi || hi - lo <= 1e-15 * Math.max(Number.MIN_VALUE, hi)) { tau2 = mid; break; }
          if (qm > target) lo = mid; else hi = mid;
        }
      }
    } else if (method === 'HE' || method === 'ML' || method === 'REML' || method === 'EB') {
      const f = wls(y, Z, ones);
      let trPV = 0; for (let i = 0; i < k; i++) trPV += vi[i] * (1 - f.h[i]);
      tau2 = (f.rss - trPV) / (k - p);
      info.f = f; info.trPV = trPV;
      if (method !== 'HE') {
        // Convergence: |change| <= 1e-12 (tau^2 + vh), vh the harmonic mean of vi (the typical sampling variance
        // of the precise studies), i.e. relative to the variance scale, as metafor's absolute threshold is for data
        // on a unit scale (control = list(threshold = 1e-12)). A tighter bound (1e-14 of tau^2 + min vi) is below
        // the rounding of the score and can leave Fisher scoring cycling between two neighbouring doubles.
        let t = Math.max(0, tau2), sw0 = 0;
        for (const v of vi) sw0 += 1 / v;
        const vh = k / sw0;
        let conv = false;
        for (let it = 1; it <= 10000; it++) {
          const g = at(t);
          let adj;
          if (method === 'ML') { let s2 = 0; for (const wi of g.w) s2 += wi * wi; adj = (g.sw2r2 - g.sw) / s2; }
          else if (method === 'REML') adj = (g.sw2r2 - g.trP) / sumP2(g, ones, ones);
          else adj = (g.rss * k / (k - p) - k) / g.sw;
          if (!Number.isFinite(adj)) adj = 0;
          while (t + adj < 0) adj /= 2;
          const old = t; t = t + adj;
          info.iterations = it;
          if (Math.abs(t - old) <= 1e-12 * (t + vh)) { conv = true; break; }
        }
        if (!conv) fail('Fisher scoring did not converge in 10000 iterations.');
        if (method !== 'EB' && t > 0) {
          const ll = (tt) => { const g = at(tt); let s = 0; for (const v of vi) s += Math.log(v + tt);
            return -0.5 * s - 0.5 * g.rss - (method === 'REML' ? 0.5 * g.logdet : 0); };
          const l1 = ll(t), l0 = ll(0);
          if (l0 - l1 > 1e-12 * Math.max(1, Math.abs(l1))) { t = 0; info.ll0 = true; }
        }
        tau2 = t;
      }
    } else fail('Unknown tau^2 estimator ' + method + '.');
    if (!Number.isFinite(tau2)) fail(method + ': no finite tau^2.');
    tau2 = Math.max(0, tau2);
    // SE of tau^2, as rma.uni reports it
    let se;
    const k_p = k - p;
    if (method === 'HS') { const f = info.f, t = tau2; se = Math.sqrt(1 / (f.sw * f.sw) * (2 * k_p + 4 * t * f.trP + 2 * t * t * sumP2(f, ones, ones))); }
    else if (method === 'DL') { const f = info.f, t = tau2; se = Math.sqrt(1 / (f.trP * f.trP) * (2 * k_p + 4 * t * f.trP + 2 * t * t * sumP2(f, ones, ones))); }
    else if (method === 'HE') { const f = info.f, t = tau2; se = Math.sqrt(1 / (k_p * k_p) * (2 * sumP2(f, vi, vi) + 4 * t * info.trPV + 2 * t * t * k_p)); }
    else if (method === 'SJ') { const f = info.f, t = tau2; se = Math.sqrt(info.tau0 * info.tau0 / (k_p * k_p) * (2 * sumP2(f, vi, vi) + 4 * t * sumP2(f, ones, vi) + 2 * t * t * sumP2(f, ones, ones))); }
    else if (method === 'ML') { const g = at(tau2); let s2 = 0; for (const wi of g.w) s2 += wi * wi; se = Math.sqrt(2 / s2); }
    else if (method === 'REML') { const g = at(tau2); se = Math.sqrt(2 / sumP2(g, ones, ones)); }
    else { const g = at(tau2); se = Math.sqrt(2 * k * k / k_p / (g.sw * g.sw)); }
    return { tau2, se, iterations: info.iterations, ll0: !!info.ll0 };
  }

  /**
   * fit({ yi, vi, mods: k x q numbers, names: q names, method, test, newmods: m x q numbers })
   * Returns the quantities print.rma.uni and predict.rma report. Throws Error (with .refusal) on invalid input.
   */
  function fit(input) {
    const method = input.method || 'REML', test = input.test || 'z';
    if (!METHODS.includes(method)) fail('Unknown tau^2 estimator ' + method + '.');
    if (!TESTS.includes(test)) fail('Unknown test ' + test + '.');
    const yi = input.yi, vi = input.vi, mods = input.mods, k = yi.length;
    if (!Array.isArray(mods) || mods.length !== k || vi.length !== k) fail('yi, vi and the moderators need one value per study.');
    const q = k ? mods[0].length : 0, p = q + 1;
    // input.allowNull: the intercept-only model rma(yi, vi) (used by the factor panel when no moderator is chosen).
    if (!(q >= 1) && !(input.allowNull && q === 0)) fail('At least one moderator is needed.');
    for (let i = 0; i < k; i++) {
      if (!Number.isFinite(yi[i]) || !(vi[i] > 0) || !Number.isFinite(vi[i])) fail('Study ' + (i + 1) + ': need a finite estimate and a positive sampling variance.');
      if (mods[i].length !== q || !mods[i].every(Number.isFinite)) fail('Study ' + (i + 1) + ': every moderator value must be a finite number.');
    }
    if (k <= p) fail('k = ' + k + ' studies cannot fit ' + p + ' coefficients with residual heterogeneity; need k > ' + p + '.');
    const names = ['intrcpt'].concat(input.names || mods[0].map((_, j) => 'x' + (j + 1)));
    const D = design(mods, k, q), Z = D.Z;
    // input.tau2 (optional) fixes tau^2, as rma(tau2 = ...): used to check the arithmetic given R's estimate.
    const est = typeof input.tau2 === 'number' ? { tau2: input.tau2, se: NaN, iterations: 0, ll0: false } : tau2Estimate(yi, vi, Z, method);
    const tau2 = est.tau2;
    const f = wls(yi, Z, vi.map((v) => 1 / (v + tau2)));
    let s2w = 1;
    if (test === 'knha' || test === 'adhoc') {
      s2w = f.rss <= EPS ? 0 : f.rss / (k - p);
      if (test === 'adhoc' && s2w < 1) s2w = 1;
    }
    const VZ = invXWX(f).map((row) => row.map((v) => v * s2w));
    // back-transform: beta = T g, vb = T VZ T'
    const T = Array.from({ length: p }, () => new Array(p).fill(0));
    T[0][0] = 1;
    for (let j = 1; j < p; j++) { T[j][j] = 1 / D.scales[j - 1]; T[0][j] = -D.means[j - 1] / D.scales[j - 1]; }
    const beta = T.map((row) => row.reduce((s, t, j) => s + t * f.b[j], 0));
    const TV = T.map((row) => VZ[0].map((_, c) => row.reduce((s, t, j) => s + t * VZ[j][c], 0)));
    const vb = TV.map((row) => T.map((trow) => row.reduce((s, t, j) => s + t * trow[j], 0)));
    const tFamily = test !== 'z', ddf = tFamily ? k - p : null;
    const crit = tFamily ? qt975(ddf) : Z975;
    const coef = beta.map((b, j) => {
      const se = Math.sqrt(vb[j][j]), stat = b / se;
      return { name: names[j], estimate: b, se, stat, p: tFamily ? Tail.p2t(stat, ddf) : Tail.p2norm(stat), ci_lb: b - crit * se, ci_ub: b + crit * se };
    });
    // Omnibus test of the moderators, in the scaled coordinates (the same quadratic form).
    // With moderators QM tests coefficients 2:p; in the intercept-only model it tests the intercept (as metafor).
    const m = q || 1, gb = q ? f.b.slice(1) : f.b.slice(), Vs = q ? VZ.slice(1).map((row) => row.slice(1)) : VZ;
    const L = Array.from({ length: m }, () => new Array(m).fill(0));
    for (let i = 0; i < m; i++) for (let j = 0; j <= i; j++) {
      let s = Vs[i][j]; for (let l = 0; l < j; l++) s -= L[i][l] * L[j][l];
      if (i === j) { if (!(s > 0)) { L[i][i] = NaN; } else L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    const zz = new Array(m).fill(0);
    for (let i = 0; i < m; i++) { let s = gb[i]; for (let l = 0; l < i; l++) s -= L[i][l] * zz[l]; zz[i] = s / L[i][i]; }
    let QM = zz.reduce((s, v) => s + v * v, 0);
    let QMp;
    if (tFamily) { QM /= m; QMp = Tail.pfUpper(QM, m, ddf); } else QMp = Tail.pchisqUpper(QM, m);
    // input.lean: the coefficient tests and QM only (the permutation test refits thousands of times).
    if (input.lean) return { method, test, k, p, names, tau2, ddf, coef, beta, vb, QM, QMdf: [m, ddf], QMp };
    // Residual heterogeneity (weights 1/vi), I^2 and H^2 (i2def 1)
    const fe = wls(yi, Z, vi.map((v) => 1 / v));
    const QE = Math.max(0, fe.rss), QEp = Tail.pchisqUpper(QE, k - p);
    const vt = (k - p) / fe.trP, I2 = 100 * tau2 / (vt + tau2), H2 = tau2 / vt + 1;
    // Pseudo-R^2 against the intercept-only model fitted by the same method
    let R2 = null, tau2_0 = null, r2note = null;
    if (q === 0) r2note = 'not defined without moderators';
    else try {
      tau2_0 = tau2Estimate(yi, vi, Z.map(() => [1]), method).tau2;
      // A tau^2 that is zero but for rounding (under 1e-10 of the typical sampling variance) explains nothing.
      if (tau2_0 <= 1e-10 * vt) {
        R2 = 0;
        if (tau2_0 > 0) r2note = 'the intercept-only ' + method + ' τ² is ' + tau2_0.toPrecision(2) + ', zero but for rounding, so R² is shown as 0; ' +
          'metafor divides by it and can print any value here';
      } else R2 = Math.max(0, 100 * (tau2_0 - tau2) / tau2_0);
    } catch (e) { r2note = 'R² not available: the intercept-only ' + method + ' fit failed (' + e.message + ')'; }
    const preds = (input.newmods || []).map((row, r) => {
      if (!Array.isArray(row) || row.length !== q || !row.every(Number.isFinite)) fail('Prediction row ' + (r + 1) + ' needs ' + q + ' finite moderator value' + (q > 1 ? 's' : '') + '.');
      const z = [1].concat(row.map((x, j) => (x - D.means[j]) / D.scales[j]));
      let pred = 0; for (let j = 0; j < p; j++) pred += z[j] * f.b[j];
      let v = 0; for (let a = 0; a < p; a++) for (let c = 0; c < p; c++) v += z[a] * VZ[a][c] * z[c];
      const se = v < 0 ? NaN : Math.sqrt(v), pise = Math.sqrt(v + tau2);
      return { mods: row.slice(), pred, se, ci_lb: pred - crit * se, ci_ub: pred + crit * se, pi_lb: pred - crit * pise, pi_ub: pred + crit * pise };
    });
    return { method, test, k, p, names, tau2, tau: Math.sqrt(tau2), se_tau2: est.se, iterations: est.iterations, ll0: est.ll0,
      s2w, ddf, crit, coef, beta, vb, QM, QMdf: [m, ddf], QMp, QE, QEdf: k - p, QEp, I2, H2, vt, R2, tau2_0, r2note, preds };
  }

  // ---- R call, CSV ------------------------------------------------------------------------------------------
  const rnum = (v) => String(v);
  // Same rule as the forest-plot (#881) and influence (#885) panels: metafor compares the absolute tau^2 step with
  // threshold, so 1e-12 cannot be met when effects are in large raw units (Codex #861: costs of 100 to 500 stopped
  // with "did not converge"). threshold = tol = 1e-12 * max(1, range(yi)^2, max(sei^2)); unit-scale data keep 1e-12.
  function rControl(input) {
    let lo = Infinity, hi = -Infinity, vmax = 0;
    input.yi.forEach((y, i) => { if (Number.isFinite(y)) { lo = Math.min(lo, y); hi = Math.max(hi, y); } const s = input.sei[i]; if (Number.isFinite(s)) vmax = Math.max(vmax, s * s); });
    const r2 = hi > lo ? (hi - lo) * (hi - lo) : 0, S = Math.max(1, r2, vmax), tmax = Math.max(1e8, 100 * r2);
    const num = (x) => { const t = Number(x.toPrecision(3)), l = Math.log10(t); return (Math.abs(l - Math.round(l)) < 1e-12 ? '1e' + Math.round(l) : t.toExponential()).replace('e+', 'e'); };
    if (!Number.isFinite(S) || !Number.isFinite(tmax)) return 'threshold = 1e-12, tol = 1e-12, maxiter = 10000';
    return 'threshold = ' + num(1e-12 * S) + ', tol = ' + num(1e-12 * S) + ', maxiter = 10000' + (tmax > 1e8 ? ', tau2.max = ' + num(tmax) : '');
  }
  function rCall(input) {
    const names = input.names, cols = ['  yi  = c(' + input.yi.map(rnum).join(', ') + ')', '  sei = c(' + input.sei.map(rnum).join(', ') + ')'];
    names.forEach((n, j) => cols.push('  ' + n + ' = c(' + input.mods.map((r) => rnum(r[j])).join(', ') + ')'));
    const lines = ['library(metafor)', 'dat <- data.frame(', cols.join(',\n'), ')',
      '# Tight convergence (metafor\'s defaults stop iterating at 1e-5 and can differ in the 4th-5th decimal).',
      'res <- rma(yi, sei = sei, mods = ~ ' + names.join(' + ') + ', data = dat, method = "' + input.method + '", test = "' + input.test + '",',
      '           control = list(' + rControl(input) + '))', 'res'];
    if (input.newmods && input.newmods.length) {
      lines.push('predict(res, newmods = rbind(' + input.newmods.map((r) => 'c(' + r.map(rnum).join(', ') + ')').join(', ') + '))');
    }
    return lines.join('\n');
  }
  function csvCell(v) {
    if (v === null || v === undefined) return 'NA';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : (Number.isNaN(v) ? 'NaN' : String(v));
    let s = String(v); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(r) {
    const rows = [['section', 'term', 'estimate', 'se', 'statistic', 'df1', 'df2', 'p', 'ci_lb', 'ci_ub', 'pi_lb', 'pi_ub']];
    const df = r.ddf === null ? 'NA' : r.ddf;
    for (const c of r.coef) rows.push(['coefficient', c.name, c.estimate, c.se, c.stat, df, '', c.p, c.ci_lb, c.ci_ub, '', '']);
    rows.push(['heterogeneity', 'tau2', r.tau2, r.se_tau2, '', '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'tau', r.tau, '', '', '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'I2_percent', r.I2, '', '', '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'H2', r.H2, '', '', '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'R2_percent', r.R2, '', '', '', '', '', '', '', '', '']);
    rows.push(['test', 'QE', r.QE, '', r.QE, r.QEdf, '', r.QEp, '', '', '', '']);
    rows.push(['test', r.ddf === null ? 'QM' : 'QM_F', r.QM, '', r.QM, r.QMdf[0], r.ddf === null ? '' : r.ddf, r.QMp, '', '', '', '']);
    r.preds.forEach((pr) => rows.push(['prediction', pr.mods.map((v, j) => r.names[j + 1] + '=' + v).join(' '), pr.pred, pr.se, '', df, '', '', pr.ci_lb, pr.ci_ub, pr.pi_lb, pr.pi_ub]));
    rows.push(['model', 'method=' + r.method + ' test=' + r.test + ' k=' + r.k, '', '', '', '', '', '', '', '', '', '']);
    return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
  }

  // ---- Extra moderator columns and prediction rows (panel text boxes) -------------------------------------------
  const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const RNAME = /^[A-Za-z][A-Za-z0-9._]*$/;
  const RESERVED = ['if', 'else', 'repeat', 'while', 'function', 'for', 'next', 'break', 'TRUE', 'FALSE', 'NULL', 'Inf', 'NaN', 'NA', 'in',
    'yi', 'vi', 'sei', 'x', 'dat', 'res'];
  function records(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => { const t = raw.trim(); if (t && !t.startsWith('#')) out.push({ line: i + 1, cells: t.split(/\s*[,\t]\s*/) }); });
    return out;
  }
  // Header row of R-style names, then one row per study, in the order of the studies the page analysed.
  function parseExtra(text, k) {
    const recs = records(text);
    if (!recs.length) return { names: [], rows: [] };
    const names = recs[0].cells;
    names.forEach((n) => {
      if (!RNAME.test(n) || RESERVED.includes(n)) fail('Extra moderators, line ' + recs[0].line + ': "' + n.slice(0, 30) + '" is not usable as a moderator name (letters, digits, . and _; not yi, vi, sei, x or an R keyword).');
    });
    if (new Set(names).size !== names.length) fail('Extra moderators: column names must be different.');
    const rows = recs.slice(1).map((r) => {
      if (r.cells.length !== names.length) fail('Extra moderators, line ' + r.line + ': ' + r.cells.length + ' values but ' + names.length + ' column names.');
      return r.cells.map((c, j) => {
        if (!DECIMAL.test(c) || !Number.isFinite(Number(c))) fail('Extra moderators, line ' + r.line + ', column ' + names[j] + ': "' + c.slice(0, 20) + '" is not a number.');
        return Number(c);
      });
    });
    if (rows.length !== k) fail('Extra moderators: ' + rows.length + ' data rows, but the page analysed ' + k + ' studies. Give one row per study, in the same order.');
    return { names, rows };
  }
  function parseNewmods(text, q) {
    return records(text).map((r) => {
      if (r.cells.length !== q) fail('Predict at, line ' + r.line + ': ' + r.cells.length + ' values; the model has ' + q + ' moderator' + (q > 1 ? 's' : '') + '.');
      return r.cells.map((c) => {
        if (!DECIMAL.test(c) || !Number.isFinite(Number(c))) fail('Predict at, line ' + r.line + ': "' + c.slice(0, 20) + '" is not a number.');
        return Number(c);
      });
    });
  }

  // Intercept-only tau^2 by the same algorithms (used for R^2; exposed to cross-check shared/ma-core.js).
  function tau2Intercept(yi, vi, method) { return tau2Estimate(yi, vi, yi.map(() => [1]), method).tau2; }
  const api = { METHODS, TESTS, fit, rCall, rControl, toCSV, parseExtra, parseNewmods, tau2Intercept, _qt975: qt975 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmMetaRegEstimators = api;

  // ---- Panel ------------------------------------------------------------------------------------------------
  if (typeof document === 'undefined') return;
  function init() {
    const mount = document.getElementById('alm-estpanel');
    if (!mount || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    mount.innerHTML =
      '<h2 id="mrest-title">Choose the τ² estimator and test (metafor <code>rma</code>)</h2>' +
      '<p>Refits the studies the page analysed (estimate, SE, moderator <code>x</code>) as <code>metafor::rma(yi, sei = sei, mods = ~ x, method, test)</code>. ' +
      'REML with the z-test is metafor\'s default; PM with the adhoc test reproduces the results above. The results above do not change.</p>' +
      '<div class="mrest-row"><label for="mrest-method">τ² estimator</label> <select id="mrest-method">' +
      METHODS.map((m) => '<option value="' + m + '">' + m + '</option>').join('') + '</select> ' +
      '<label for="mrest-test">Test</label> <select id="mrest-test">' +
      '<option value="z">z (normal; QM chi-square)</option><option value="t">t (Student t, k − p df; QM F)</option>' +
      '<option value="knha">knha (Knapp-Hartung)</option><option value="adhoc">adhoc (Knapp-Hartung, scale at least 1)</option></select></div>' +
      '<label for="mrest-extra">More moderators (optional)</label>' +
      '<p id="mrest-extra-hint" class="mrest-hint">Header line of names (for example <code>year,dose</code>), then one line of numbers per study, in the same order as the studies above. Leave empty for <code>x</code> only.</p>' +
      '<textarea id="mrest-extra" spellcheck="false" rows="4" aria-describedby="mrest-extra-hint"></textarea>' +
      '<label for="mrest-newmods">Predict at (optional)</label>' +
      '<p id="mrest-newmods-hint" class="mrest-hint">One line per prediction: a value of <code>x</code>, then one value per extra moderator, comma-separated.</p>' +
      '<textarea id="mrest-newmods" spellcheck="false" rows="2" aria-describedby="mrest-newmods-hint"></textarea>' +
      '<div><button type="button" id="mrest-run">Fit model</button> <button type="button" id="mrest-csv" disabled>Download CSV</button></div>' +
      '<p id="mrest-status" role="status" aria-live="polite">Not fitted for the current input.</p>' +
      '<div id="mrest-out"></div>';
    const $ = (id) => document.getElementById(id);
    let current = null, usedStudies = null;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (v, d) => (v === null || v === undefined) ? 'NA' : (Number.isFinite(v) ? v.toFixed(d === undefined ? 4 : d) : String(v));
    // A p-value that underflows to 0 (Q = 1e5, z = 40) is below 1e-300, not zero: the tail functions are exact down to about 1e-320.
    const fp = (v) => (Number.isFinite(v) ? (v < 1e-4 ? (v === 0 ? '< 1e-300' : v.toExponential(2)) : v.toFixed(4)) : 'NA');
    const pe = (v) => (v === 0 ? 'p < 1e-300' : 'p = ' + fp(v));
    function clear(msg) {
      current = null; usedStudies = null;
      $('mrest-out').innerHTML = ''; $('mrest-csv').disabled = true;
      $('mrest-status').textContent = msg || 'Not fitted for the current input.';
      $('mrest-status').classList.remove('mrest-refused');
    }
    // Rows of the main box that hold data: the page's parser skips blank, # and the documented header only.
    function mainDataRows() {
      const el = $('f-data'); let n = 0, first = true;
      String(el ? el.value : '').split(/\r?\n/).forEach((raw) => {
        const t = raw.trim(); if (!t || t.startsWith('#')) return;
        const parts = t.split(/\s*[,\t]\s*/);
        const header = first && parts.length === 4 && parts.every((x, j) => x.toLowerCase() === ['label', 'estimate', 'se', 'moderator'][j]);
        first = false; if (!header) n++;
      });
      return n;
    }
    function run() {
      clear();
      try {
        const studies = typeof window._almLastStudies === 'function' ? window._almLastStudies() : [];
        if (!studies || !studies.length) fail('No studies: enter data above (label, estimate, SE, moderator).');
        const extra = parseExtra($('mrest-extra').value, studies.length);
        if (extra.names.length && mainDataRows() !== studies.length) fail('Some rows above were skipped (see Notes), so the extra moderator rows cannot be matched to studies. Fix those rows first.');
        const names = ['x'].concat(extra.names);
        const mods = studies.map((s, i) => [s.x].concat(extra.names.length ? extra.rows[i] : []));
        const newmods = parseNewmods($('mrest-newmods').value, names.length);
        const input = { yi: studies.map((s) => s.est), vi: studies.map((s) => s.v), sei: studies.map((s) => s.se), mods, names,
          method: $('mrest-method').value, test: $('mrest-test').value, newmods };
        const r = fit(input);
        current = { input, result: r }; usedStudies = studies;
        render(r, input);
        $('mrest-csv').disabled = false;
        $('mrest-status').textContent = 'Fitted: k = ' + r.k + ', τ² (' + r.method + ') = ' + fmt(r.tau2) + ', test = ' + r.test + '.';
      } catch (e) {
        clear('Not fitted: ' + e.message);
        $('mrest-status').classList.add('mrest-refused');
      }
    }
    function render(r, input) {
      const stat = r.ddf === null ? 'z' : 't', dfTxt = r.ddf === null ? '' : ' (df = ' + r.ddf + ')';
      let h = '<table id="mrest-coef"><caption>Model results' + esc(dfTxt) + '</caption><thead><tr><th scope="col">Term</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">' + stat + '</th><th scope="col">p</th><th scope="col">95% CI</th></tr></thead><tbody>';
      for (const c of r.coef) h += '<tr><th scope="row">' + esc(c.name) + '</th><td>' + fmt(c.estimate) + '</td><td>' + fmt(c.se) + '</td><td>' + fmt(c.stat, 3) + '</td><td>' + fp(c.p) + '</td><td>[' + fmt(c.ci_lb) + ', ' + fmt(c.ci_ub) + ']</td></tr>';
      h += '</tbody></table>';
      const qm = r.ddf === null ? 'QM(df = ' + r.QMdf[0] + ') = ' + fmt(r.QM) : 'F(df1 = ' + r.QMdf[0] + ', df2 = ' + r.ddf + ') = ' + fmt(r.QM);
      h += '<dl id="mrest-het">' +
        '<dt>τ² (residual)</dt><dd data-mrest="tau2">' + fmt(r.tau2) + ' (SE = ' + fmt(r.se_tau2) + ')</dd>' +
        '<dt>τ</dt><dd data-mrest="tau">' + fmt(r.tau) + '</dd>' +
        '<dt>I² (residual heterogeneity / unaccounted variability)</dt><dd data-mrest="I2">' + fmt(r.I2, 2) + '%</dd>' +
        '<dt>H² (unaccounted variability / sampling variability)</dt><dd data-mrest="H2">' + fmt(r.H2, 2) + '</dd>' +
        '<dt>R² (amount of heterogeneity accounted for)</dt><dd data-mrest="R2">' + (r.R2 === null ? esc(r.r2note) : fmt(r.R2, 2) + '%' + (r.r2note ? ' (' + esc(r.r2note) + ')' : '')) + '</dd>' +
        '<dt>Test for residual heterogeneity</dt><dd data-mrest="QE">QE(df = ' + r.QEdf + ') = ' + fmt(r.QE) + ', ' + pe(r.QEp) + '</dd>' +
        '<dt>Test of moderators (coefficients 2:' + r.p + ')</dt><dd data-mrest="QM">' + qm + ', ' + pe(r.QMp) + '</dd>' +
        (r.ll0 ? '<dt>Note</dt><dd>The likelihood is higher at τ² = 0 than at the Fisher-scoring solution, so τ² = 0 (as metafor).</dd>' : '') +
        '</dl>';
      if (r.preds.length) {
        h += '<table id="mrest-pred"><caption>Predicted values (predict.rma)</caption><thead><tr>' + r.names.slice(1).map((n) => '<th scope="col">' + esc(n) + '</th>').join('') +
          '<th scope="col">pred</th><th scope="col">SE</th><th scope="col">95% CI</th><th scope="col">95% PI</th></tr></thead><tbody>';
        for (const pr of r.preds) h += '<tr>' + pr.mods.map((v) => '<td>' + esc(v) + '</td>').join('') + '<td>' + fmt(pr.pred) + '</td><td>' + fmt(pr.se) + '</td><td>[' + fmt(pr.ci_lb) + ', ' + fmt(pr.ci_ub) + ']</td><td>[' + fmt(pr.pi_lb) + ', ' + fmt(pr.pi_ub) + ']</td></tr>';
        h += '</tbody></table>';
      }
      h += '<details><summary>R call</summary><pre id="mrest-r">' + esc(rCall(input)) + '</pre></details>';
      $('mrest-out').innerHTML = h;
    }
    $('mrest-run').addEventListener('click', run);
    $('mrest-csv').addEventListener('click', () => {
      if (!current) return;
      const blob = new Blob([toCSV(current.result)], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meta-regression-rma.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    // Clear on any change of this panel's inputs or the main data; and whenever the page re-analyses other data
    // (example, import, undo, restore), which replaces the studies array.
    for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
      const t = e.target; if (!t || !t.closest) return;
      if (t.id === 'f-data' || (t.closest('#alm-estpanel') && t.id !== 'mrest-run')) { if (current || $('mrest-status').classList.contains('mrest-refused')) clear(); }
    }, true);
    const statsWrap = document.getElementById('stats-wrap');
    if (statsWrap && typeof MutationObserver === 'function') new MutationObserver(() => {
      if (current && window._almLastStudies && window._almLastStudies() !== usedStudies) clear();
    }).observe(statsWrap, { childList: true, subtree: true });
    api.last = () => current;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
