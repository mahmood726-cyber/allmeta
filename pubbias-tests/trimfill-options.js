/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests: trim-and-fill with every option of metafor::trimfill() and meta::trimfill().
 *
 * The main results table has one fixed trim-and-fill row (L0 estimator, REML model, side chosen by
 * metafor's rule); its trimFill() object is a frozen R-replay contract and is not touched here.
 * This module adds what metafor 4.8-0 trimfill.rma.uni(x, side, estimator, maxiter) and
 * meta 8.3-0 trimfill.meta(x, left, ma.common, type, n.iter.max) also offer:
 *   - estimator = "L0", "R0" or "Q0" (Duval & Tweedie 2000), with metafor's se.k0 and, for R0, p.k0;
 *   - side = "left" or "right", or metafor's rule: the sign of the slope of
 *     rma.uni(yi, vi, mods = sqrt(vi), method = <the model's method>) (negative slope -> "right");
 *   - the model x = rma(yi, vi, method = M) for M in REML, DL, PM, ML, HE, SJ, EB, HS and FE; metafor
 *     fits the trimmed sets, the side regression and the filled data with the model's own method;
 *   - meta's variant: side from the sign of Egger's intercept (metabias(method = "Egger")), trimming
 *     about the common-effect mean (ma.common = TRUE, the default) or the random-effects mean,
 *     type = "L" or "R" with average ranks for ties and rounding res0 + 0.5 down, at most n.iter.max
 *     iterations, then metagen() on the filled data (I^2 from Q, as meta reports it).
 * The tau^2 estimators are a port of metafor 4.8-0 rma.uni() for the design X = [1] (the pooled
 * models) or X = [1, sqrt(vi)] (the side regression): FE, HS, HE, DL, SJ in closed form; ML, REML
 * and EB by rma.uni's Fisher scoring from the HE start with step halving at 0 and, for ML and REML,
 * its check that tau^2 = 0 does not have a higher likelihood; PM as the root of Q(tau^2) = k - p.
 * Iterations run to a change below 1e-12 (relative once tau^2 > 1; rma.uni's default threshold is 1e-5), and the PM root is
 * bracketed without rma.uni's tau2.max = 100 cap. shared/ma-core.js has the same intercept-only
 * estimators, but not the meta-regression the side rule needs; the unit test checks the two agree.
 * No DOM. Validated against metafor 4.8-0 and meta 8.3-0
 * (hub/shared/tests/unit/b3-trimfill-options.test.mjs). */
(function (g) {
  'use strict';
  const METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS', 'FE'];
  const ESTIMATORS = ['L0', 'R0', 'Q0'];
  const SIDES = ['auto', 'left', 'right'];
  const Z975 = 1.959963984540054;
  const THRESHOLD = 1e-12, MAXITER = 10000, LL0TOL = Math.pow(2.220446049250313e-16, 0.25);

  // erfc by Numerical Recipes erfccheb (as shared/reverse-bayes.js and shared/gsdesign.js).
  const COF = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2,
    -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4,
    4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6,
    1.5626441722e-8, -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9,
    -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12, -6.886027e-12,
    8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15,
    -9.4e-17, 1.21e-16, -2.8e-17];
  function erfccheb(z) {
    let d = 0, dd = 0, tmp; const t = 2 / (2 + z), ty = 4 * t - 2;
    for (let j = COF.length - 1; j > 0; j--) { tmp = d; d = ty * d - dd + COF[j]; dd = tmp; }
    return t * Math.exp(-z * z + 0.5 * (COF[0] + ty * d) - dd);
  }
  // Two-sided normal p-value 2 * pnorm(-|z|).
  const pz2 = (z) => (Number.isNaN(z) ? NaN : !Number.isFinite(z) ? 0 : erfccheb(Math.abs(z) / Math.SQRT2));

  // R's round(): halves go to the even integer.
  function rround(x) {
    if (!Number.isFinite(x)) return x;
    const f = Math.floor(x), d = x - f;
    return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1);
  }

  // ---- weighted least squares for X = [1] or X = [1, x] ----
  // Returns the GLS fit and the traces rma.uni needs, without forming the k x k matrix P = W - W X (X'WX)^-1 X'W:
  //   Q = y'Py = sum w r^2, y'PPy = sum (w r)^2, tr(P), tr(PP).
  function cross(X, a) { // sum a_i x_i x_i'
    const p = X[0].length, M = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let i = 0; i < X.length; i++) for (let r = 0; r < p; r++) for (let c = 0; c < p; c++) M[r][c] += a[i] * X[i][r] * X[i][c];
    return M;
  }
  function inv(M) {
    if (M.length === 1) { if (!(M[0][0] > 0)) throw Error('Singular model matrix.'); return [[1 / M[0][0]]]; }
    const det = M[0][0] * M[1][1] - M[0][1] * M[1][0];
    if (!(det > 0) || !(Math.abs(det) > 1e-14 * Math.abs(M[0][0] * M[1][1]))) throw Error('The side regression on sqrt(vi) is singular (all standard errors are equal); choose the side.');
    return [[M[1][1] / det, -M[0][1] / det], [-M[1][0] / det, M[0][0] / det]];
  }
  const mul = (A, B) => A.map((row) => B[0].map((_, c) => row.reduce((s, a, j) => s + a * B[j][c], 0)));
  const tr = (A) => A.reduce((s, row, i) => s + row[i], 0);
  function wfit(y, X, w, traces) {
    const k = y.length, p = X[0].length, A = cross(X, w), Ai = inv(A);
    const Xwy = new Array(p).fill(0);
    for (let i = 0; i < k; i++) for (let r = 0; r < p; r++) Xwy[r] += w[i] * X[i][r] * y[i];
    const beta = Ai.map((row) => row.reduce((s, a, j) => s + a * Xwy[j], 0));
    let Q = 0, yPPy = 0, sw = 0;
    for (let i = 0; i < k; i++) {
      let f = 0; for (let r = 0; r < p; r++) f += X[i][r] * beta[r];
      const res = y[i] - f; Q += w[i] * res * res; yPPy += (w[i] * res) * (w[i] * res); sw += w[i];
    }
    const out = { beta, vb: Ai, Q, yPPy, sw, A };
    if (traces) {
      const w2 = w.map((x) => x * x), w3 = w.map((x) => x * x * x), B2 = mul(Ai, cross(X, w2));
      out.sw2 = w2.reduce((s, x) => s + x, 0);
      out.trP = sw - tr(B2);
      out.trPP = out.sw2 - 2 * tr(mul(Ai, cross(X, w3))) + tr(mul(B2, B2));
    }
    return out;
  }
  const design = (k, x) => (x ? x.map((xi) => [1, xi]) : Array.from({ length: k }, () => [1]));
  const sum = (a) => a.reduce((s, x) => s + x, 0);

  // rma.uni's tau^2 for X (k x p). Returns { tau2, iter }.
  function tau2Of(y, v, X, method, threshold) {
    const k = y.length, p = X[0].length;
    // Every design here has an intercept, so tau^2 does not depend on the origin. Taken about their mean, effects far from
    // zero with small variances (1 +/- 1e-5) leave no rounding noise for the stopping rule below to stumble over.
    const centre = sum(y) / k; y = y.map((yi) => yi - centre);
    if (method === 'FE') return { tau2: 0, iter: 0 };
    if (k === 1) return { tau2: 0, iter: 0 }; // rma.uni: method "k1"
    const wAt = (t) => v.map((vi) => 1 / (vi + t));
    let tau2, iter = 0;
    if (method === 'HS') { const f = wfit(y, X, wAt(0)); tau2 = (f.Q - k) / f.sw; }
    else if (method === 'DL') { const f = wfit(y, X, wAt(0), true); tau2 = (f.Q - (k - p)) / f.trP; }
    else if (method === 'SJ') {
      const m = sum(y) / k, t0 = y.reduce((s, yi) => s + (yi - m) * (yi - m), 0) / (k - 1) * (k - 1) / k;
      tau2 = t0 * wfit(y, X, wAt(t0)).Q / (k - p);
    } else if (method === 'PM') {
      const target = k - p, Qf = (t) => wfit(y, X, wAt(t)).Q;
      if (Qf(0) < target) tau2 = 0;
      else {
        let lo = 0, hi = 1;
        while (Qf(hi) > target) { lo = hi; hi *= 2; if (hi > 1e300) throw Error('Paule-Mandel: no root of Q(tau^2) = k - p.'); }
        for (let i = 0; i < 2000; i++) {
          const mid = (lo + hi) / 2; if (mid <= lo || mid >= hi) break;
          if (Qf(mid) > target) lo = mid; else hi = mid;
        }
        tau2 = (lo + hi) / 2;
      }
    } else if (['HE', 'ML', 'REML', 'EB'].includes(method)) {
      const ols = wfit(y, X, new Array(k).fill(1)), XVX = cross(X, v);
      const he = (ols.Q - (sum(v) - tr(mul(ols.vb, XVX)))) / (k - p);
      if (method === 'HE') tau2 = he;
      else {
        tau2 = Math.max(0, he);
        let change = Infinity;
        // Stop when the change is below 1e-12 relative to the size of the problem: tau^2 itself, or the typical
        // sampling variance while tau^2 is still smaller than that (capped at 1, so ordinary data stop as before).
        // An absolute 1e-12 is below the floating-point spacing of a large tau^2 (1e4 for effects in hundreds) and far
        // too loose for effects in very small units, where tau^2 itself is near 1e-12.
        const unit = Math.min(1, sum(v) / k);
        while (threshold === undefined ? change > THRESHOLD * Math.max(unit, tau2) : change > threshold) {
          iter++;
          const old = tau2, f = wfit(y, X, wAt(tau2), method !== 'EB');
          let adj = method === 'ML' ? (f.yPPy - f.sw) / f.sw2
            : method === 'REML' ? (f.yPPy - f.trP) / f.trPP
              : (f.Q * k / (k - p) - k) / f.sw;
          if (Number.isNaN(adj)) adj = 0;
          while (tau2 + adj < 0) adj /= 2;
          tau2 += adj; change = Math.abs(old - tau2);
          // EB scoring can jump between two values for ever. Its equation is that of Paule-Mandel, whose root is bracketed.
          if (iter > MAXITER && method === 'EB' && threshold === undefined) return { tau2: tau2Of(y, v, X, 'PM').tau2, iter };
          if (iter > MAXITER) throw Error('Fisher scoring algorithm did not converge (' + method + ').');
        }
        if (method !== 'EB') { // rma.uni's ll0check
          const ll = (t) => {
            const f = wfit(y, X, wAt(t));
            let sl = 0; for (const vi of v) sl += Math.log(vi + t);
            const logdet = p === 1 ? Math.log(f.A[0][0]) : Math.log(f.A[0][0] * f.A[1][1] - f.A[0][1] * f.A[1][0]);
            return method === 'ML' ? -0.5 * k * Math.log(2 * Math.PI) - 0.5 * sl - 0.5 * f.Q
              : -0.5 * (k - p) * Math.log(2 * Math.PI) - 0.5 * sl - 0.5 * logdet - 0.5 * f.Q;
          };
          if (ll(0) - ll(tau2) > LL0TOL && tau2 > (threshold === undefined ? THRESHOLD * Math.min(1, sum(v) / k) : threshold)) tau2 = 0;
        }
      }
    } else throw Error('Unknown tau^2 estimator "' + method + '".');
    return { tau2: Math.max(0, tau2), iter };
  }

  // rma(yi, vi, method) without moderators: estimate, SE, z test, 95% CI, tau^2, I^2 (rma.uni's i2def 1), QE.
  function rma(yi, vi, method) {
    const k = yi.length;
    if (k < 1) throw Error('No studies.');
    const X = design(k), { tau2 } = tau2Of(yi, vi, X, method);
    const f = wfit(yi, X, vi.map((v) => 1 / (v + tau2)));
    const est = f.beta[0], se = Math.sqrt(f.vb[0][0]), zval = est / se;
    const fe = wfit(yi, X, vi.map((v) => 1 / v), true), QE = Math.max(0, fe.Q);
    let I2 = 0;
    if (k > 1) {
      if (method === 'FE') I2 = Math.max(0, 100 * (QE - (k - 1)) / QE);
      else { const vt = (k - 1) / fe.trP; I2 = 100 * tau2 / (vt + tau2); }
    }
    return { k, method, est, se, zval, pval: pz2(zval), ciLb: est - Z975 * se, ciUb: est + Z975 * se, tau2, I2, QE };
  }

  // metafor's side rule: slope of rma.uni(yi, vi, mods = sqrt(vi), method) < 0 -> "right", else "left".
  function sideRule(yi, vi, method) {
    const x = vi.map(Math.sqrt), X = design(yi.length, x), { tau2 } = tau2Of(yi, vi, X, method);
    const slope = wfit(yi, X, vi.map((v) => 1 / (v + tau2))).beta[1];
    return { side: slope < 0 ? 'right' : 'left', slope };
  }

  // Indices sorted by value, ties kept in input order (R's sort(index.return = TRUE) and order() are stable).
  const orderOf = (a) => a.map((_, i) => i).sort((i, j) => (a[i] - a[j]) || (i - j));
  // tol (optional, default off): values within tol of the first of a run are ranked as equal, in input order. Used
  // only for the "tied distances" note; the result shown never uses it.
  function ranksFirst(a, tol) { // rank(a, ties.method = "first")
    const r = new Array(a.length);
    if (tol > 0) {
      const o = orderOf(a), b = a.slice();
      for (let s = 0; s < o.length;) { let e = s; while (e + 1 < o.length && a[o[e + 1]] - a[o[s]] <= tol) { e++; b[o[e]] = a[o[s]]; } s = e + 1; }
      orderOf(b).forEach((i, pos) => { r[i] = pos + 1; }); return r;
    }
    orderOf(a).forEach((i, pos) => { r[i] = pos + 1; }); return r;
  }
  function ranksAverage(a, tol) { // rank(a), ties averaged; values within tol of the first of a run count as tied
    const o = orderOf(a), r = new Array(a.length), t = tol > 0 ? tol : 0;
    for (let s = 0; s < o.length;) {
      let e = s; while (e + 1 < o.length && a[o[e + 1]] - a[o[s]] <= t) e++;
      for (let j = s; j <= e; j++) r[o[j]] = (s + e) / 2 + 1;
      s = e + 1;
    }
    return r;
  }

  function check(yi, vi) {
    if (!Array.isArray(yi) || !Array.isArray(vi) || yi.length !== vi.length) throw Error('Effects and variances must have the same length.');
    if (!yi.every(Number.isFinite) || !vi.every((v) => Number.isFinite(v) && v > 0)) throw Error('Effects must be finite and variances positive.');
    if (yi.length < 3) throw Error('Trim and fill needs at least 3 studies.');
  }

  // metafor 4.8-0 trimfill.rma.uni(rma(yi, vi, method), side, estimator, maxiter).
  function trimfill(yi, vi, opts) {
    const o = Object.assign({ method: 'REML', estimator: 'L0', side: 'auto', maxiter: 100 }, opts || {});
    check(yi, vi);
    if (!METHODS.includes(o.method)) throw Error('Unknown tau^2 estimator "' + o.method + '".');
    if (!ESTIMATORS.includes(o.estimator)) throw Error('Unknown estimator "' + o.estimator + '".');
    if (!SIDES.includes(o.side)) throw Error('Unknown side "' + o.side + '".');
    const k = yi.length, auto = o.side === 'auto';
    const side = auto ? sideRule(yi, vi, o.method).side : o.side, s = side === 'right' ? -1 : 1;
    const ix = orderOf(yi.map((x) => s * x)), y = ix.map((i) => s * yi[i]), v = ix.map((i) => vi[i]);
    let k0 = 0, k0sav = -1, iter = 0, seK0 = NaN, beta = NaN, yc = null;
    while (Math.abs(k0 - k0sav) > 0) {
      k0sav = k0; iter++;
      if (iter > o.maxiter) throw Error('Trim and fill algorithm did not converge (more than ' + o.maxiter + ' iterations).');
      const yt = y.slice(0, k - k0), vt = v.slice(0, k - k0), Xt = design(yt.length), t2 = tau2Of(yt, vt, Xt, o.method).tau2;
      beta = wfit(yt, Xt, vt.map((x) => 1 / (x + t2))).beta[0];
      yc = y.map((x) => x - beta);
      const tolAbs = o.tieTol > 0 ? o.tieTol * Math.max(Math.abs(beta), Math.abs(y[0]), Math.abs(y[k - 1])) : 0;
      const r = ranksFirst(yc.map(Math.abs), tolAbs), rs = yc.map((c, i) => (Math.abs(c) <= tolAbs ? 0 : Math.sign(c)) * r[i]);
      let k0r;
      if (o.estimator === 'R0') {
        const neg = rs.filter((x) => x < 0);
        if (!neg.length) throw Error('R0 is undefined here: no study lies below the trimmed mean.');
        k0r = (k - Math.max(...neg.map((x) => -x))) - 1;
        seK0 = Math.sqrt(2 * Math.max(0, k0r) + 2);
      } else {
        const Sr = rs.reduce((acc, x) => (x > 0 ? acc + x : acc), 0);
        if (o.estimator === 'L0') k0r = (4 * Sr - k * (k + 1)) / (2 * k - 1);
        else {
          const disc = 2 * k * k - 4 * Sr + 1 / 4;
          if (!(disc >= 0)) throw Error('Q0 is undefined here (2k² − 4·Sr + 1/4 < 0: the rank sum is too large); metafor stops with "missing value where TRUE/FALSE needed". Use L0 or R0.');
          k0r = k - 1 / 2 - Math.sqrt(disc);
        }
        const varSr = 1 / 24 * (k * (k + 1) * (2 * k + 1) + 10 * k0r ** 3 + 27 * k0r ** 2 + 17 * k0r - 18 * k * k0r ** 2 - 18 * k * k0r + 6 * k ** 2 * k0r);
        seK0 = o.estimator === 'L0' ? 4 * Math.sqrt(varSr) / (2 * k - 1)
          : 2 * Math.sqrt(varSr) / Math.sqrt((k - 1 / 2) ** 2 - k0r * (2 * k - k0r - 1));
      }
      k0 = Math.max(0, rround(k0r));
      seK0 = Number.isNaN(seK0) ? NaN : Math.max(0, seK0);
    }
    const filled = [];
    if (k0 > 0) {
      for (let j = k - k0; j < k; j++) {
        const c = (yc[j] - beta);
        filled.push({ yi: side === 'right' ? c : -1 * c, vi: v[j] });
      }
    }
    const fit = k0 > 0 ? rma(yi.concat(filled.map((f) => f.yi)), vi.concat(filled.map((f) => f.vi)), o.method) : rma(yi, vi, o.method);
    let pK0 = NaN;
    if (o.estimator === 'R0') { let acc = 0; for (let m = -1; m <= k0 - 1; m++) acc += 0.5 ** (m + 2); pK0 = 1 - acc; }
    return { k, method: o.method, estimator: o.estimator, side, sideAuto: auto, k0, seK0, pK0, iterations: iter,
      trimmedMean: s * beta, filled, fit, kAll: k + k0 };
  }

  // ---- meta 8.3-0 trimfill.meta ----
  const META_METHODS = ['REML', 'DL', 'PM', 'ML', 'HE', 'SJ', 'EB', 'HS'];
  // Egger's intercept: lm(TE / seTE ~ I(1 / seTE)) (meta::metabias(method = "Egger")$estimate[1]).
  function eggerIntercept(yi, vi) {
    const se = vi.map(Math.sqrt), z = yi.map((y, i) => y / se[i]), prec = se.map((s) => 1 / s);
    if (prec.every((x) => x === prec[0])) throw Error('Egger\'s test is not feasible when all studies have the same precision (meta stops here too); choose the side.');
    return wfit(z, design(z.length, prec), new Array(z.length).fill(1)).beta[0];
  }
  // trimThreshold: only to reproduce meta's own numbers in tests. meta trims with metagen()'s default control
  // (rma.uni threshold 1e-5) and passes no control; the panel solves the trimming fits to 1e-12 like every other fit.
  function metaMean(TE, v, maCommon, methodTau, trimThreshold) {
    const X = design(TE.length), tau2 = maCommon || TE.length === 1 ? 0 : tau2Of(TE, v, X, methodTau, trimThreshold).tau2;
    return wfit(TE, X, v.map((x) => 1 / (x + tau2))).beta[0];
  }
  function estimateMissing(TE, TEsum, type) { // meta:::estimate.missing
    // Distances that are equal in exact arithmetic (|1.1 - 1| and |0.9 - 1|) differ in the last bits of TE - TEsum, and
    // which way depends on how TEsum was rounded; R then splits the tie by that rounding (Codex #878: yi 1.1, 1.2, 0.9).
    // Distances within rounding error of TE - TEsum are ranked as ties (average ranks, as rank() does for exact ties).
    const scale = Math.max(Math.abs(TEsum), ...TE.map(Math.abs));
    // A distance within that rounding error of zero has no sign (identical effects: TEsum 0.9999999999999999 made every
    // TE - TEsum +1e-16, a positive rank each, k0 3 where meta gives 0; Codex #878, second round).
    const tol = 64 * Number.EPSILON * scale;
    const c = TE.map((x) => x - TEsum), n = c.length, r = ranksAverage(c.map(Math.abs), tol), rs = c.map((x, i) => (Math.abs(x) <= tol ? 0 : r[i] * Math.sign(x)));
    let res0;
    if (type === 'L') res0 = (4 * rs.reduce((a, x) => (x > 0 ? a + x : a), 0) - n * (n + 1)) / (2 * n - 1);
    else res0 = n - Math.abs(Math.min(...rs)) - 1.5;
    return { res0, plus: Math.floor(Math.max(0, res0 + 0.5)) };
  }
  function metaTrimfill(yi, vi, opts) {
    const o = Object.assign({ type: 'L', left: null, maCommon: true, methodTau: 'REML', nIterMax: 50 }, opts || {});
    check(yi, vi);
    if (!['L', 'R'].includes(o.type)) throw Error('meta::trimfill has type "L" or "R" only.');
    if (!META_METHODS.includes(o.methodTau)) throw Error('Unknown method.tau "' + o.methodTau + '".');
    // Egger's intercept only decides the side when none is chosen; with a side chosen meta never computes it, so equal
    // standard errors (Egger's regression singular) still trim and fill (Codex #878). With no side meta stops there too.
    const k = yi.length, auto = o.left === null || o.left === undefined, egger = auto ? eggerIntercept(yi, vi) : null;
    const left = auto ? Math.sign(egger) === 1 : !!o.left;
    const s = left ? 1 : -1, ord = orderOf(yi.map((x) => s * x)), TE = ord.map((i) => s * yi[i]), v = ord.map((i) => vi[i]);
    let TEsum = metaMean(TE, v, o.maCommon, o.methodTau, o.trimThreshold), nIter = 0, k0last = -1, k0 = 0, res0 = NaN;
    while (k0last !== k0 && k0 <= k - 1 && nIter < o.nIterMax) {
      nIter++; k0last = k0;
      TEsum = metaMean(TE.slice(0, k - k0), v.slice(0, k - k0), o.maCommon, o.methodTau, o.trimThreshold);
      const t = estimateMissing(TE, TEsum, o.type); res0 = t.res0; k0 = t.plus;
    }
    if (k0 > k - 1) k0 = k - 1;
    const filled = [];
    for (let j = k - k0; j < k; j++) filled.push({ yi: s * (2 * TEsum - TE[j]), vi: v[j] });
    const Y = yi.concat(filled.map((f) => f.yi)), V = vi.concat(filled.map((f) => f.vi));
    const common = rma(Y, V, 'FE'), random = rma(Y, V, o.methodTau);
    // meta reports I^2 from Q (method.I2 = "Q"): max(0, (Q - df) / Q).
    const df = Y.length - 1, I2 = common.QE > 0 ? 100 * Math.max(0, (common.QE - df) / common.QE) : 0;
    return { k, type: o.type, left, leftAuto: o.left === null || o.left === undefined, egger, maCommon: o.maCommon, methodTau: o.methodTau,
      k0, nIter, res0, trimmedMean: s * TEsum, filled, common, random, tau2: random.tau2, I2, Q: common.QE, kAll: k + k0 };
  }

  // ---- R calls ----
  function rCall(o) {
    const args = ['x'];
    if (o.side !== 'auto') args.push('side = "' + o.side + '"');
    if (o.estimator !== 'L0') args.push('estimator = "' + o.estimator + '"');
    return 'x <- rma(yi, vi, method = "' + o.method + '")\ntf <- trimfill(' + args.join(', ') + ')\nc(k0 = tf$k0, se.k0 = tf$se.k0, p.k0 = tf$p.k0); summary(tf)';
  }
  function metaRCall(o) {
    if (o.estimator === 'Q0') return '# meta::trimfill() has no Q0 estimator (type = "L" or "R" only).';
    const args = ['m'];
    if (o.side !== 'auto') args.push('left = ' + (o.side === 'left' ? 'TRUE' : 'FALSE'));
    if (o.maCommon === false && o.method !== 'FE') args.push('ma.common = FALSE');
    if (o.estimator === 'R0') args.push('type = "R"');
    const tau = o.method === 'FE' ? 'REML' : o.method;
    return 'm <- metagen(yi, sqrt(vi), method.tau = "' + tau + '")\ntf <- trimfill(' + args.join(', ') + ')\n' +
      (o.method === 'FE' ? 'c(tf$k0, tf$TE.common, tf$seTE.common)' : 'c(tf$k0, tf$TE.random, tf$seTE.random, tf$tau2, tf$I2)');
  }

  const api = { METHODS, ESTIMATORS, SIDES, META_METHODS, THRESHOLD, MAXITER, tau2Of, rma, sideRule, trimfill,
    eggerIntercept, estimateMissing, metaTrimfill, rCall, metaRCall, ranksFirst, ranksAverage, rround, pz2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmTrimfillOptions = api;
})(typeof window !== 'undefined' ? window : globalThis);
