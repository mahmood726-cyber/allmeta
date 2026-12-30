/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* pubbias-tests: every variant of metafor::regtest() and metafor::ranktest().
 *
 * The main results table has two fixed regression tests: "Egger (generic)", which is
 * regtest(model = "lm", predictor = "sei"), and Thompson-Sharp, which is regtest(model = "rma",
 * predictor = "sei") with a REML tau^2 and a z test. metafor 4.8-0 regtest() also offers:
 *   - predictor = "vi", "ni", "ninv", "sqrtni", "sqrtninv";
 *   - model = "rma" with any tau^2 estimator of rma.uni() and test = "z", "t", "knha" or "adhoc";
 *   - the limit estimate (the intercept, i.e. the fitted effect at predictor = 0) with its CI, for the
 *     predictors sei, vi, ninv and sqrtninv;
 * and ranktest(exact = FALSE) gives the normal approximation instead of the exact Kendall test.
 * This module is a port of regtest() and ranktest() (read from the metafor 4.8-0 namespace in webR) and
 * of the rma.uni() tau^2 estimators for the design X = [1, predictor]:
 *   FE, DL, HE, HS, HSk, SJ, ML, REML, EB and PM, with tau2.min = 0.
 * ML, REML and EB use rma.uni's Fisher scoring from the HE start with step halving at 0 and its
 * check that tau^2 = 0 does not have a higher likelihood (ll0check). PM solves Q(tau^2) = k - p,
 * as rma.uni's uniroot() does. Every sum over the design (det(X'WX), tr(P), tr(PP)) is taken with the predictor
 * centred at its weighted mean, which leaves P and the determinant unchanged and avoids the cancellation of
 * uncentred moments when the predictor is large and nearly constant (ni near 1e6). No DOM. Validated against metafor 4.8-0
 * (hub/shared/tests/unit/b3-regtest-variants.test.mjs). */
(function (g) {
  'use strict';
  const MODELS = ['rma', 'lm'];
  const PREDICTORS = ['sei', 'vi', 'ni', 'ninv', 'sqrtni', 'sqrtninv'];
  const METHODS = ['REML', 'FE', 'DL', 'HE', 'HS', 'HSk', 'SJ', 'ML', 'EB', 'PM'];
  const TESTS = ['z', 't', 'knha', 'adhoc'];
  const LIMIT_PREDICTORS = ['sei', 'vi', 'ninv', 'sqrtninv'];
  const N_PREDICTORS = ['ni', 'ninv', 'sqrtni', 'sqrtninv'];
  const Z975 = 1.959963984540054;
  const THRESHOLD = 1e-12, MAXITER = 100000, LL0TOL = 1e-12;

  // ---- distributions ----
  // erfc by Numerical Recipes erfccheb (relative error ~1e-16), as limit-ma/limit-adjust.js.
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
  const pz2 = (z) => (Number.isFinite(z) ? erfccheb(Math.abs(z) / Math.SQRT2) : (Number.isNaN(z) ? NaN : 0));
  function lg(z) {
    const c = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406, 12.507343278686905, -.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
    if (z < .5) return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - lg(1 - z);
    z--; let x = .99999999999980993; for (let i = 0; i < c.length; i++) x += c[i] / (z + i + 1);
    const t = z + 7.5; return .5 * Math.log(2 * Math.PI) + (z + .5) * Math.log(t) - t + Math.log(x);
  }
  function betacf(a, b, x) {
    let c = 1, d = 1 - (a + b) * x / (a + 1); const floor = 1e-300;
    if (Math.abs(d) < floor) d = floor; d = 1 / d; let h = d;
    for (let m = 1; m < 10000; m++) {
      for (const aa of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
        d = 1 + aa * d; if (Math.abs(d) < floor) d = floor; c = 1 + aa / c; if (Math.abs(c) < floor) c = floor; d = 1 / d; h *= d * c;
      }
      if (Math.abs(d * c - 1) < 2e-16) return h;
    }
    return h;
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const v = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log1p(-x));
    return x < (a + 1) / (a + b + 2) ? v * betacf(a, b, x) / a : 1 - v * betacf(b, a, 1 - x) / b;
  }
  // Two-sided t p-value 2 * pt(-|t|, df).
  function pt2(t, df) {
    if (Number.isNaN(t)) return NaN;
    if (!Number.isFinite(t)) return 0;
    return ibeta(df / 2, .5, df / (df + t * t));
  }
  // qt(0.975, df) by bisection on the accurate two-sided p-value.
  function qt975(df) {
    let lo = 0, hi = 2; while (pt2(hi, df) > 0.05) hi *= 2;
    for (let i = 0; i < 400; i++) { const m = (lo + hi) / 2; if (m === lo || m === hi) break; if (pt2(m, df) > 0.05) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  // ---- weighted least squares on X = [1, x] ----
  // Returns b, (X'WX)^-1, residuals e and the quantities rma.uni builds from P = W - W X (X'WX)^-1 X' W.
  function wfit(y, x, w) {
    const k = y.length;
    let s0 = 0, s1 = 0, t0 = 0;
    for (let i = 0; i < k; i++) { s0 += w[i]; s1 += w[i] * x[i]; t0 += w[i] * y[i]; }
    // Centre x and y at their weighted means for a stable inverse and slope. The rounded means leave sum(w dx) and
    // sum(w dy) away from 0 when the weights span many orders of magnitude and the values are large (ni near 1e6,
    // effects near 20), so a second pass removes what is left: dx and dy are small, and so is its rounding.
    let xm = s1 / s0, ybar = t0 / s0, cx = 0, cy = 0;
    const dx = x.map((xi) => xi - xm), dy = y.map((yi) => yi - ybar);
    for (let i = 0; i < k; i++) { cx += w[i] * dx[i]; cy += w[i] * dy[i]; }
    cx /= s0; cy /= s0; xm += cx; ybar += cy;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < k; i++) { dx[i] -= cx; dy[i] -= cy; sxx += w[i] * dx[i] * dx[i]; sxy += w[i] * dx[i] * dy[i]; }
    const b1 = sxy / sxx, b0 = ybar - b1 * xm;
    // (X'WX)^-1 for the uncentred design.
    const inv = [[1 / s0 + xm * xm / sxx, -xm / sxx], [-xm / sxx, 1 / sxx]];
    // Residuals from the centred form, so that b0 (of the size of b1 * xm) does not enter them.
    const e = dy.map((d, i) => d - b1 * dx[i]);
    return { b: [b0, b1], inv, e, sw: s0, sxx, dx };
  }
  const sum = (a) => a.reduce((s, v) => s + v, 0);
  // P = W - W X (X'WX)^-1 X' W is the same for X and the centred design Xc = [1, x - xm] of fit f (same column
  // space), for which Xc'WXc = diag(sw, sxx). Everything built from P uses Xc: the uncentred moments cancel
  // catastrophically when x is large and nearly constant (agy review of #874).
  function cmoments(f, a) { // Xc' diag(a) Xc = [[m0, m1], [m1, m2]]
    let m0 = 0, m1 = 0, m2 = 0;
    for (let i = 0; i < a.length; i++) { const d = f.dx[i]; m0 += a[i]; m1 += a[i] * d; m2 += a[i] * d * d; }
    return [m0, m1, m2];
  }
  // Pieces of P for weights w: RSS = y'Py, trP, y'PPy and, with full = true, trPP (only REML needs it; O(k^2)).
  // The entries of P are P_ii = w_i (1 - w_i g_ii) and P_ij = -w_i w_j g_ij with g_ij = 1 / sw + dx_i dx_j / sxx.
  // tr(P) is the sum of the P_ii and tr(PP) the sum of all P_ij^2: a sum of squares cannot cancel to 0 or below, as
  // the expanded form sum(w^2) - 2 tr(A B3) + tr(A B2 A B2) did when weights differ by 2^26 (agy review of 9f28aa88).
  function pstats(y, x, w, full) {
    const f = wfit(y, x, w), k = y.length, g0 = 1 / f.sw, g1 = 1 / f.sxx, dx = f.dx;
    const rss = f.e.reduce((s, ei, i) => s + w[i] * ei * ei, 0);
    let trP = 0, trPP = full ? 0 : undefined;
    for (let i = 0; i < k; i++) {
      const pii = w[i] * (1 - w[i] * (g0 + dx[i] * dx[i] * g1)); trP += pii;
      if (!full) continue;
      let off = 0; for (let j = i + 1; j < k; j++) { const pij = w[i] * w[j] * (g0 + dx[i] * dx[j] * g1); off += pij * pij; }
      trPP += pii * pii + 2 * off;
    }
    const yPPy = f.e.reduce((s, ei, i) => s + (w[i] * ei) * (w[i] * ei), 0);
    return { f, rss, trP, trPP, yPPy };
  }
  // Restricted / full log-likelihood of the meta-regression at tau2 (rma.uni's ll0check formulas).
  function loglik(y, x, v, t2, reml) {
    const k = y.length, w = v.map((vi) => 1 / (vi + t2)), f = wfit(y, x, w);
    const rss = f.e.reduce((s, ei, i) => s + w[i] * ei * ei, 0);
    const slv = sum(v.map((vi) => Math.log(vi + t2)));
    if (!reml) return -0.5 * k * Math.log(2 * Math.PI) - 0.5 * slv - 0.5 * rss;
    const det = f.sw * f.sxx; // det(X'WX), from the centred sums: it does not change when x is shifted
    return -0.5 * (k - 2) * Math.log(2 * Math.PI) - 0.5 * slv - 0.5 * Math.log(det) - 0.5 * rss;
  }

  // ---- tau^2 estimators of rma.uni for X = [1, x] (p = 2) ----
  function tau2Of(y, x, v, method, tau2max) {
    const k = y.length, p = 2;
    const ym = sum(y) / k, yc = y.map((t) => t - ym); // rma.uni estimates tau^2 from the centred outcomes (Ymc)
    const he = () => {
      const f = wfit(yc, x, y.map(() => 1));
      const rss = f.e.reduce((s, ei) => s + ei * ei, 0);
      const V = cmoments(f, v), trPV = V[0] - (V[0] / f.sw + V[2] / f.sxx);
      return (rss - trPV) / (k - p);
    };
    if (method === 'FE') return { tau2: 0 };
    if (method === 'HS' || method === 'HSk' || method === 'DL') {
      const w = v.map((vi) => 1 / vi), s = pstats(yc, x, w);
      const t = method === 'HS' ? (s.rss - k) / s.f.sw : method === 'HSk' ? (k / (k - p) * s.rss - k) / s.f.sw : (s.rss - (k - p)) / s.trP;
      return { tau2: Math.max(0, t) };
    }
    if (method === 'HE') return { tau2: Math.max(0, he()) };
    if (method === 'SJ') {
      const t0 = sum(yc.map((t) => t * t)) / k, w = v.map((vi) => 1 / (vi + t0)), s = pstats(yc, x, w);
      return { tau2: Math.max(0, t0 * s.rss / (k - p)) };
    }
    if (method === 'PM') {
      const Q = (t) => pstats(yc, x, v.map((vi) => 1 / (vi + t))).rss - (k - p);
      if (Q(0) < 0) return { tau2: 0 };
      // rma.uni searches [0, tau2.max] and stops when Q(tau2.max) > k - p; the bracket is widened instead.
      let hi = tau2max, widened = false;
      while (Q(hi) > 0) { hi *= 2; widened = true; if (!Number.isFinite(hi)) throw Error('Paule-Mandel tau^2 could not be bracketed.'); }
      let lo = 0;
      for (let i = 0; i < 3000; i++) { const m = (lo + hi) / 2; if (m === lo || m === hi) break; if (Q(m) > 0) lo = m; else hi = m; }
      return { tau2: (lo + hi) / 2, widened };
    }
    if (method === 'ML' || method === 'REML' || method === 'EB') {
      let t2 = Math.max(0, he()), conv = false;
      // convergence is judged relative to tau^2, or to the typical sampling variance while tau^2 is smaller (capped
      // at 1, so ordinary data stop as before): an absolute 1e-12 is too loose for effects in very small units
      const unit = Math.min(1, sum(v) / k);
      for (let iter = 1; iter <= MAXITER; iter++) {
        const old = t2, w = v.map((vi) => 1 / (vi + t2)), s = pstats(yc, x, w, method === 'REML');
        let adj = method === 'ML' ? (s.yPPy - s.f.sw) / sum(w.map((q) => q * q))
          : method === 'REML' ? (s.yPPy - s.trP) / s.trPP
            : (s.rss * k / (k - p) - k) / s.f.sw;
        if (Number.isNaN(adj)) adj = 0; // as rma.uni
        // A step of +-Infinity (a denominator that underflowed to 0) can never be halved into range: stop, do not loop.
        if (!Number.isFinite(adj)) throw Error('Fisher scoring algorithm did not converge (the tau^2 step is not finite: the weights are too extreme for double precision).');
        for (let h = 0; t2 + adj < 0; h++) { if (h > 2200) throw Error('Fisher scoring algorithm did not converge (step halving did not end).'); adj /= 2; }
        t2 += adj;
        if (Math.abs(old - t2) <= THRESHOLD * Math.max(unit, t2)) { conv = true; break; }
      }
      if (!conv) throw Error('Fisher scoring algorithm did not converge.');
      let ll0reset = false;
      if (method !== 'EB' && t2 > THRESHOLD * unit) {
        const reml = method === 'REML';
        if (loglik(yc, x, v, 0, reml) - loglik(yc, x, v, t2, reml) > LL0TOL) { t2 = 0; ll0reset = true; }
      }
      return { tau2: Math.max(0, t2), ll0reset };
    }
    throw Error('Unknown tau^2 estimator: ' + method);
  }

  function mad(a) { // R mad(): 1.4826 * median(|a - median(a)|)
    const med = (b) => { const s = b.slice().sort((p, q) => p - q), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    const m = med(a); return 1.4826 * med(a.map((t) => Math.abs(t - m)));
  }

  function predictorValues(predictor, vi, ni) {
    if (predictor === 'sei') return vi.map(Math.sqrt);
    if (predictor === 'vi') return vi.slice();
    if (!ni) throw Error('No sample size information available to use this predictor.');
    if (predictor === 'ni') return ni.slice();
    if (predictor === 'ninv') return ni.map((n) => 1 / n);
    if (predictor === 'sqrtni') return ni.map(Math.sqrt);
    if (predictor === 'sqrtninv') return ni.map((n) => 1 / Math.sqrt(n));
    throw Error('Unknown predictor: ' + predictor);
  }

  // regtest(yi, vi, ni = ni, model, predictor, method, test). Throws with R's message where R stops.
  function regtest(yi, vi, opts) {
    const o = Object.assign({ model: 'rma', predictor: 'sei', method: 'REML', test: 'z', ni: null }, opts || {});
    if (!MODELS.includes(o.model)) throw Error('Unknown model: ' + o.model);
    if (!PREDICTORS.includes(o.predictor)) throw Error('Unknown predictor: ' + o.predictor);
    if (o.model === 'rma' && !METHODS.includes(o.method)) throw Error('Unknown tau^2 estimator: ' + o.method);
    if (o.model === 'rma' && !TESTS.includes(o.test)) throw Error('Unknown test: ' + o.test);
    const k = yi.length;
    if (vi.length !== k) throw Error("Length of 'yi' and 'vi' (or 'sei') are not the same.");
    if (!yi.every(Number.isFinite) || !vi.every((v) => Number.isFinite(v) && v > 0)) throw Error('Every study needs a finite effect and a positive sampling variance.');
    const ni = o.ni == null ? null : o.ni;
    if (ni && (ni.length !== k || !ni.every((n) => Number.isFinite(n) && n > 0))) throw Error("Length of 'yi' and 'ni' are not the same, or a sample size is not positive.");
    if (k < 3) throw Error('Needs at least 3 studies: the regression has 2 coefficients and needs residual degrees of freedom.');
    const x = predictorValues(o.predictor, vi, ni);
    // lm(yi ~ X - 1) pivots out a predictor whose centred norm is below 1e-7 of its norm (LINPACK dqrdc2).
    const xb = sum(x) / k, cn = Math.sqrt(sum(x.map((t) => (t - xb) * (t - xb)))), xn = Math.sqrt(sum(x.map((t) => t * t)));
    if (!(cn > 1e-7 * xn)) throw Error('Model matrix no longer of full rank after addition of predictor. Cannot fit model.');
    const hasLimit = LIMIT_PREDICTORS.includes(o.predictor);
    const out = { model: o.model, predictor: o.predictor, k, method: o.model === 'rma' ? o.method : null, test: o.model === 'rma' ? o.test : 't' };
    if (o.model === 'lm') {
      const w = vi.map((v) => 1 / v), f = wfit(yi, x, w), df = k - 2;
      const s2 = f.e.reduce((s, ei, i) => s + w[i] * ei * ei, 0) / df;
      const se = [Math.sqrt(s2 * f.inv[0][0]), Math.sqrt(s2 * f.inv[1][1])];
      Object.assign(out, { beta: f.b, se, ddf: df, zval: f.b[1] / se[1], tau2: null, sigma2: s2 });
      out.pval = pt2(out.zval, df);
      if (hasLimit) { const q = qt975(df); Object.assign(out, { est: f.b[0], ciLb: f.b[0] - q * se[0], ciUb: f.b[0] + q * se[0] }); }
      return out;
    }
    const tau2max = Math.max(100, 10 * mad(yi) ** 2);
    const tf = tau2Of(yi, x, vi, o.method, tau2max), tau2 = tf.tau2;
    const w = vi.map((v) => 1 / (v + tau2)), f = wfit(yi, x, w);
    let s2w = 1;
    if (o.test === 'knha' || o.test === 'adhoc') {
      const rss = f.e.reduce((s, ei, i) => s + w[i] * ei * ei, 0);
      s2w = rss <= 2.220446049250313e-16 ? 0 : rss / (k - 2);
      if (o.test === 'adhoc' && s2w < 1) s2w = 1;
    }
    const se = [Math.sqrt(s2w * f.inv[0][0]), Math.sqrt(s2w * f.inv[1][1])];
    const tdist = o.test !== 'z', ddf = tdist ? k - 2 : null, crit = tdist ? qt975(k - 2) : Z975;
    Object.assign(out, { beta: f.b, se, ddf, tau2, zval: f.b[1] / se[1] });
    out.pval = tdist ? pt2(out.zval, ddf) : pz2(out.zval);
    if (tf.widened) out.note = 'PM: Q(tau2.max) > k - p, so rma.uni() would stop ("Value of \'tau2.max\' too low"); the search interval was widened.';
    if (tf.ll0reset) out.note = 'Fisher scoring ended at a point with a lower likelihood than tau^2 = 0, so tau^2 was set to 0 (as rma.uni does).';
    if (hasLimit) Object.assign(out, { est: f.b[0], ciLb: f.b[0] - crit * se[0], ciUb: f.b[0] + crit * se[0] });
    return out;
  }

  // ---- ranktest: cor.test(yi.star, vi, method = "kendall", exact = exact) ----
  function ranktest(yi, vi, opts) {
    const exact = !(opts && opts.exact === false), k = yi.length;
    if (k < 3) throw Error('Needs at least 3 studies.');
    const wi = vi.map((v) => 1 / v), sw = sum(wi), theta = sum(yi.map((y, i) => y * wi[i])) / sw, vb = 1 / sw;
    const ys = yi.map((y, i) => (y - theta) / Math.sqrt(vi[i] - vb));
    if (!ys.every(Number.isFinite)) throw Error('Standardised deviates are undefined.');
    let S = 0, tx = 0, ty = 0;
    const n0 = k * (k - 1) / 2;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const a = Math.sign(ys[i] - ys[j]), b = Math.sign(vi[i] - vi[j]);
      S += a * b; if (a === 0) tx++; if (b === 0) ty++;
    }
    const tau = S / Math.sqrt((n0 - tx) * (n0 - ty));
    const ties = tx > 0 || ty > 0;
    let pval, method;
    // Above k = 170 R's exact p is NaN (gamma(k + 1) overflows) and ranktest() re-runs cor.test(exact = FALSE): the
    // normal approximation, so that ranktest(yi, vi) gives the panel's number (API review #874).
    const big = k > 170;
    if (exact && !ties && !big) {
      // q = number of concordant pairs; two-sided exact p from the Mahonian distribution (R's ckendall).
      const q = Math.round((tau + 1) * k * (k - 1) / 4);
      const lower = q > k * (k - 1) / 4 ? k * (k - 1) / 2 - q : q; // by symmetry P(T >= q) = P(T <= n0 - q)
      let dist = [1];
      for (let nn = 2; nn <= k; nn++) {
        const next = new Array(dist.length + nn - 1).fill(0); let roll = 0;
        for (let i = 0; i < next.length; i++) { if (i < dist.length) roll += dist[i]; if (i >= nn) roll -= dist[i - nn]; next[i] = roll / nn; }
        dist = next;
      }
      let tail = 0; for (let i = 0; i <= lower; i++) tail += dist[i];
      // R: q > n0/2 -> 1 - P(T <= q - 1) = P(T >= q); otherwise P(T <= q).
      pval = Math.min(1, 2 * tail); method = 'exact';
    } else {
      const cnt = (a) => { const m = new Map(); a.forEach((t) => m.set(t, (m.get(t) || 0) + 1)); return [...m.values()]; };
      const gx = cnt(ys), gy = cnt(vi);
      const s1 = (gs) => sum(gs.map((t) => t * (t - 1) * (2 * t + 5)));
      const s2 = (gs) => sum(gs.map((t) => t * (t - 1)));
      const s3 = (gs) => sum(gs.map((t) => t * (t - 1) * (t - 2)));
      const varS = (k * (k - 1) * (2 * k + 5) - s1(gx) - s1(gy)) / 18 + s3(gx) * s3(gy) / (9 * k * (k - 1) * (k - 2)) + s2(gx) * s2(gy) / (2 * k * (k - 1));
      const z = S / Math.sqrt(varS);
      pval = pz2(z); method = !exact ? 'normal' : ties ? 'normal (ties: exact p not available, as cor.test)' : 'normal (k > 170: exact p not available in R, ranktest() falls back to it)';
    }
    return { tau, pval, S, exact: method === 'exact', method, k };
  }

  const q = (s) => JSON.stringify(s);
  // The R call that reproduces a regtest() result.
  function rCall(o) {
    const n = N_PREDICTORS.includes(o.predictor) ? ', ni = ni' : '';
    if (o.model === 'lm') return 'regtest(yi, vi' + n + ', model = "lm", predictor = ' + q(o.predictor) + ')';
    return 'regtest(yi, vi' + n + ', model = "rma", predictor = ' + q(o.predictor) + ', method = ' + q(o.method) + ', test = ' + q(o.test) + ')';
  }
  const rankCall = (o) => 'ranktest(yi, vi' + (o && o.exact === false ? ', exact = FALSE' : '') + ')';

  const api = { regtest, ranktest, rCall, rankCall, tau2Of, MODELS, PREDICTORS, METHODS, TESTS, LIMIT_PREDICTORS, N_PREDICTORS, _pt2: pt2, _qt975: qt975, _pz2: pz2, _loglik: loglik, _pstats: pstats };
  g.AlmRegtest = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
