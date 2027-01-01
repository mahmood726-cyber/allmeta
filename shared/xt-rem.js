/* XT-REM: random-effects (logit-normal) bulk + generalized Pareto (GPD) tail for extreme event proportions.
 * Method: Dedeic J, Ivetic J, Milicevic S, Vidojevic K, Delic M. XT-REM: A Two-Component Model for Meta-Analysis of Extreme Event
 *   Proportions. arXiv:2603.24263 (2026). Independent implementation from the printed formulas (2)-(3), (6)-(7), (9)-(15); authors' code not read.
 * Model: studies with observed p_i = r_i/n_i <= u go to a logit-normal random-effects model, theta_i ~ N(mu, tau2 + s2_i), s2_i = 1/r_i + 1/(n_i - r_i)
 *   (0.5 added to both cells when r_i = 0 or r_i = n_i). Studies with p_i > u contribute the excess y_i = p_i - u to a GPD(xi, beta).
 *   The paper's likelihood (11)-(14) is the sum of the two parts, so (mu, tau2) and (xi, beta) are fitted separately by maximum likelihood.
 * Aggregate estimate = invlogit(mu). Tail quantile = u + (beta/xi)((1-q)^(-xi) - 1), or u - beta log(1-q) when xi = 0 (the paper's 99th percentile).
 * Fixed threshold u is the paper's main case; threshold = {dynamic: 0.9} is the paper's eq 15 (u = invlogit(mu + z_q tau)) solved by iteration.
 * NOT from the paper (added here, stated so): Wald intervals (REM part conditional on tau2; GPD part from a numeric Hessian, delta method for quantiles),
 *   a lower bound xi >= xiMin (default -0.5) because the GPD likelihood is unbounded for xi < -1, and a common-scale log-likelihood.
 * The paper's reported lnL/AIC adds a density on the logit scale (bulk) to a density on the proportion scale (tail) and compares that with an all-study
 *   logit-scale REM. Those are densities of different variables; logLikCommonScale adds the Jacobian p(1-p) to the tail terms. That is still NOT like for like:
 *   the sum takes as known which studies lie above u, and lets the bulk normal spread over the whole line. On made-up pure random-effects data with u at the 85%
 *   point both of these AICs chose XT-REM in every one of 900 data sets. logLikNormalised is the log of a proper density of all studies: the bulk normal is cut off at u,
 *   and the share zeta = nTail/k above u is one more parameter. Only aicNormalised may be set beside the all-study REM's AIC (added here, not in the paper).
 * With few exceedances (the paper's own example has two) the GPD part has 2 parameters for 2 numbers: treat tail output as exploratory.
 */
(function (global) {
  'use strict';
  function erf(x) { const s = Math.sign(x); x = Math.abs(x); if (x > 6) return s; let sum = x, term = x; for (let n = 1; n < 200; n++) { term *= -x * x / n; sum += term / (2 * n + 1); if (Math.abs(term) < 1e-17) break; } return s * 2 / Math.sqrt(Math.PI) * sum; }
  function zq(p) { let lo = -10, hi = 10; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (0.5 * (1 + erf(m / Math.SQRT2)) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
  const logit = (p) => Math.log(p / (1 - p));
  const invlogit = (x) => 1 / (1 + Math.exp(-x));
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  function golden(f, lo, hi, it) { // maximise f on [lo,hi]
    const g = (Math.sqrt(5) - 1) / 2; let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < (it || 120); i++) { if (fc < fd) { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } else { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } if (b - a < 1e-13 * (1 + Math.abs(a) + Math.abs(b))) break; }
    return (a + b) / 2;
  }

  /* ---------- study level ---------- */
  function studyLogit(r, n, cc) {
    if (!Number.isInteger(r) || !Number.isInteger(n) || n < 1 || r < 0 || r > n) throw new RangeError('xtRem: each study needs integer events r and n with 0 <= r <= n, n >= 1');
    const p = r / n; let a = r, b = n - r;
    if (a === 0 || b === 0) { a += cc; b += cc; }
    return { p, theta: Math.log(a / b), s2: 1 / a + 1 / b };
  }

  /* ---------- REM part: ML for (mu, tau2) with known s2 ---------- */
  function remProfile(theta, s2, tau2) {
    let sw = 0, swt = 0; const w = s2.map((v) => 1 / (v + tau2));
    for (let i = 0; i < theta.length; i++) { sw += w[i]; swt += w[i] * theta[i]; }
    const mu = swt / sw; let ll = 0;
    for (let i = 0; i < theta.length; i++) ll += -0.5 * (Math.log(2 * Math.PI * (s2[i] + tau2)) + (theta[i] - mu) * (theta[i] - mu) / (s2[i] + tau2));
    return { mu, ll, se: Math.sqrt(1 / sw) };
  }
  function remML(theta, s2) {
    const k = theta.length; if (k < 1) throw new RangeError('xtRem: REM part is empty');
    if (k === 1) { const f = remProfile(theta, s2, 0); return { mu: theta[0], tau2: 0, se: Math.sqrt(s2[0]), logLik: f.ll, k, note: 'one study in the REM part: tau2 not estimable, set to 0' }; }
    const mean = sum(theta) / k, v = sum(theta.map((t) => (t - mean) * (t - mean))) / k, top = Math.max(v * 20, 10 * Math.max(...s2), 1e-3);
    const G = 400, ts = [0]; for (let i = 1; i <= G; i++) ts.push(top * Math.pow(i / G, 3));
    const lls = ts.map((t) => remProfile(theta, s2, t).ll); let bi = 0; for (let i = 1; i <= G; i++) if (lls[i] > lls[bi]) bi = i;
    let tau2 = ts[bi];
    if (bi > 0) { const t2 = golden((t) => remProfile(theta, s2, t).ll, ts[bi - 1], ts[Math.min(G, bi + 1)]); if (remProfile(theta, s2, t2).ll >= lls[bi]) tau2 = t2; }
    else { const t2 = golden((t) => remProfile(theta, s2, t).ll, 0, ts[1]); if (remProfile(theta, s2, t2).ll > lls[0] + 1e-12) tau2 = t2; }
    const f = remProfile(theta, s2, tau2);
    return { mu: f.mu, tau2, se: f.se, logLik: f.ll, k };
  }

  /* ---------- GPD part ---------- */
  function gpdLogLik(y, xi, beta) {
    if (!(beta > 0)) return -Infinity; const n = y.length;
    if (Math.abs(xi) < 1e-9) return -n * Math.log(beta) - sum(y) / beta;
    let s = 0; for (const v of y) { const z = 1 + xi * v / beta; if (!(z > 0)) return -Infinity; s += Math.log(z); }
    return -n * Math.log(beta) - (1 / xi + 1) * s;
  }
  function gpdBetaProfile(y, xi) { // best beta for fixed xi
    const ymax = Math.max(...y), ymean = sum(y) / y.length;
    if (Math.abs(xi) < 1e-9) return { beta: ymean, ll: gpdLogLik(y, 0, ymean) };
    const lo0 = xi < 0 ? -xi * ymax * (1 + 1e-9) : 1e-12 * ymean;
    const lo = Math.log(Math.max(lo0, 1e-300)), hi = Math.log(Math.max(ymax, ymean) * 1e4 + Math.abs(xi) * ymax * 10);
    // coarse scan then golden refine (guards against a non-unimodal shape near the boundary)
    let bi = -1, bv = -Infinity; const M = 200, pts = [];
    for (let i = 0; i <= M; i++) { const lb = lo + (hi - lo) * i / M; const v = gpdLogLik(y, xi, Math.exp(lb)); pts.push(lb); if (v > bv) { bv = v; bi = i; } }
    if (!(bv > -Infinity)) return { beta: NaN, ll: -Infinity };
    const a = pts[Math.max(0, bi - 1)], b = pts[Math.min(M, bi + 1)];
    const lb = golden((l) => gpdLogLik(y, xi, Math.exp(l)), a, b); const beta = Math.exp(lb);
    return { beta, ll: gpdLogLik(y, xi, beta) };
  }
  function gpdFit(y, opts) {
    const o = Object.assign({ xiMin: -0.5, xiMax: 3 }, opts || {}), n = y.length;
    if (n < 1) throw new RangeError('xtRem: no exceedances to fit the GPD');
    if (y.some((v) => !(v > 0) || !Number.isFinite(v))) throw new RangeError('xtRem: excesses must be positive and finite');
    if (n === 1) return { xi: NaN, beta: NaN, logLik: NaN, n, note: 'one exceedance: GPD not identifiable (2 parameters from 1 observation)' };
    const G = 240; let bi = 0, bv = -Infinity;
    const prof = (x) => gpdBetaProfile(y, x);
    for (let i = 0; i <= G; i++) { const x = o.xiMin + (o.xiMax - o.xiMin) * i / G; const v = prof(x).ll; if (v > bv) { bv = v; bi = i; } }
    const step = (o.xiMax - o.xiMin) / G, a = Math.max(o.xiMin, o.xiMin + bi * step - step), b = Math.min(o.xiMax, o.xiMin + bi * step + step);
    let xi = golden((x) => prof(x).ll, a, b); if (prof(xi).ll < bv) xi = o.xiMin + bi * step;
    const p = prof(xi);
    return { xi, beta: p.beta, logLik: p.ll, n, atLowerBound: xi - o.xiMin < 1e-6, atUpperBound: o.xiMax - xi < 1e-6 };
  }
  function gpdQuantile(u, xi, beta, q) { return Math.abs(xi) < 1e-9 ? u - beta * Math.log(1 - q) : u + beta / xi * (Math.pow(1 - q, -xi) - 1); }
  function gpdHessianSE(y, xi, beta) { // numeric Hessian of the joint log-likelihood, inverted
    const f = (x, b) => gpdLogLik(y, x, b), hx = 1e-4 * Math.max(1, Math.abs(xi)), hb = 1e-4 * beta;
    const fxx = (f(xi + hx, beta) - 2 * f(xi, beta) + f(xi - hx, beta)) / (hx * hx), fbb = (f(xi, beta + hb) - 2 * f(xi, beta) + f(xi, beta - hb)) / (hb * hb);
    const fxb = (f(xi + hx, beta + hb) - f(xi + hx, beta - hb) - f(xi - hx, beta + hb) + f(xi - hx, beta - hb)) / (4 * hx * hb);
    const det = fxx * fbb - fxb * fxb; if (!(fxx < 0 && det > 0) || !Number.isFinite(det)) return null;
    return { vXi: -fbb / det, vBeta: -fxx / det, cov: fxb / det };
  }
  function quantileSE(u, xi, beta, q, H) {
    if (!H) return NaN; const e = 1e-6, g = (x, b) => gpdQuantile(u, x, b, q);
    const dx = (g(xi + e, beta) - g(xi - e, beta)) / (2 * e), db = (g(xi, beta + e) - g(xi, beta - e)) / (2 * e);
    const v = dx * dx * H.vXi + db * db * H.vBeta + 2 * dx * db * H.cov; return v >= 0 ? Math.sqrt(v) : NaN;
  }

  /* ---------- combined fit ---------- */
  function prep(studies, cc) {
    if (!Array.isArray(studies) || studies.length < 2) throw new RangeError('xtRem: need at least two studies');
    return studies.map((s) => Object.assign({ r: s.r, n: s.n }, studyLogit(s.r, s.n, cc)));
  }
  function fitAtThreshold(rows, u, o) {
    const bulk = rows.filter((x) => x.p <= u), tail = rows.filter((x) => x.p > u);
    if (bulk.length < 1) throw new RangeError('xtRem: threshold leaves no studies in the random-effects part');
    const rem = remML(bulk.map((x) => x.theta), bulk.map((x) => x.s2));
    const y = tail.map((x) => x.p - u);
    const z = zq(1 - (1 - o.level) / 2);
    const out = { u, nBulk: bulk.length, nTail: tail.length, tailStudies: tail.map((x) => ({ r: x.r, n: x.n, p: x.p })), rem: null, gpd: null };
    const muLo = rem.mu - z * rem.se, muHi = rem.mu + z * rem.se;
    out.rem = { mu: rem.mu, tau2: rem.tau2, seMu: rem.se, logLik: rem.logLik, aggregate: invlogit(rem.mu), aggregateCI: [invlogit(muLo), invlogit(muHi)], ciNote: 'Wald on logit(mu), conditional on tau2 (not from the paper)' };
    if (rem.note) out.rem.note = rem.note;
    let tailLL = 0, jac = 0, norm = null;
    if (tail.length >= 1) {
      const g = gpdFit(y, o.gpd);
      out.gpd = { n: tail.length, xi: g.xi, beta: g.beta, logLik: g.logLik };
      if (g.note) out.gpd.note = g.note;
      if (Number.isFinite(g.xi)) {
        tailLL = g.logLik; jac = sum(tail.map((x) => Math.log(x.p * (1 - x.p))));
        const H = gpdHessianSE(y, g.xi, g.beta);
        out.gpd.seXi = H ? Math.sqrt(H.vXi) : NaN; out.gpd.seBeta = H ? Math.sqrt(H.vBeta) : NaN;
        out.gpd.atLowerBound = g.atLowerBound; out.gpd.atUpperBound = g.atUpperBound;
        out.gpd.quantiles = {};
        for (const q of o.quantiles) { const v = gpdQuantile(u, g.xi, g.beta, q), se = quantileSE(u, g.xi, g.beta, q, H); out.gpd.quantiles[q] = { est: v, se, ci: Number.isFinite(se) ? [Math.max(u, v - z * se), v + z * se] : null }; }
        if (tail.length < 10) out.gpd.warning = 'fewer than 10 exceedances: tail estimates are exploratory and Wald intervals are unreliable';
        if (g.atLowerBound) out.gpd.warning = (out.gpd.warning ? out.gpd.warning + '; ' : '') + 'xi is at its lower bound ' + o.gpd.xiMin + ' (likelihood flat/unbounded towards xi <= -1)';
      }
    }
    out.k = 2 + (Number.isFinite(out.gpd && out.gpd.xi) ? 2 : 0);
    out.logLik = rem.logLik + tailLL;               // the paper's ln L = ln L_REM + ln L_EVT (eq 14)
    out.aic = 2 * out.k - 2 * out.logLik;
    out.logLikCommonScale = out.logLik + jac;       // tail densities converted to the logit scale (Jacobian p(1-p)); not in the paper
    out.aicCommonScale = 2 * out.k - 2 * out.logLikCommonScale;
    if (Number.isFinite(out.gpd && out.gpd.xi)) {
      // proper density of all studies: (1 - zeta) * normal / P(theta <= logit u) below u, zeta * GPD * p(1-p) above it
      const lu = logit(u), K = rows.length, zeta = tail.length / K;
      const cut = sum(bulk.map((x) => Math.log(0.5 * (1 + erf((lu - rem.mu) / Math.sqrt(2 * (rem.tau2 + x.s2)))))));
      norm = out.logLikCommonScale - cut + bulk.length * Math.log(1 - zeta) + tail.length * Math.log(zeta);
    }
    out.logLikNormalised = norm; out.aicNormalised = norm === null ? null : 2 * (out.k + 1) - 2 * norm;
    return out;
  }
  function xtRem(studies, opts) {
    const o = Object.assign({ threshold: 0.09, cc: 0.5, level: 0.95, quantiles: [0.99], gpd: {} }, opts || {});
    o.gpd = Object.assign({ xiMin: -0.5, xiMax: 3 }, o.gpd);
    if (!(o.level > 0 && o.level < 1)) throw new RangeError('xtRem: level must be between 0 and 1, such as 0.95');
    if (o.quantiles.some((q) => !(q > 0 && q < 1))) throw new RangeError('xtRem: quantiles must be in (0,1)');
    const rows = prep(studies, o.cc);
    const all = remML(rows.map((x) => x.theta), rows.map((x) => x.s2));
    const remAll = { mu: all.mu, tau2: all.tau2, seMu: all.se, logLik: all.logLik, aic: 4 - 2 * all.logLik, aggregate: invlogit(all.mu), k: 2 };
    let fit, dyn = null;
    if (typeof o.threshold === 'number') {
      if (!(o.threshold > 0 && o.threshold < 1)) throw new RangeError('xtRem: threshold must be a proportion in (0,1)');
      fit = fitAtThreshold(rows, o.threshold, o);
    } else if (o.threshold && typeof o.threshold === 'object' && o.threshold.dynamic > 0 && o.threshold.dynamic < 1) {
      const zz = zq(o.threshold.dynamic); let u = invlogit(all.mu + zz * Math.sqrt(all.tau2)), prevKey = null, seen = new Set(), conv = false, it = 0;
      for (; it < 50; it++) {
        const key = rows.map((x) => (x.p > u ? 1 : 0)).join('');
        if (key === prevKey) { conv = true; break; } if (seen.has(key)) break; seen.add(key); prevKey = key;
        fit = fitAtThreshold(rows, u, o); u = invlogit(fit.rem.mu + zz * Math.sqrt(fit.rem.tau2));
      }
      fit = fitAtThreshold(rows, u, o);   // also after convergence: the partition is settled, but the excesses p - u must be taken from the final u, not the one before
      dyn = { q: o.threshold.dynamic, converged: conv, iterations: it, note: 'eq 15 is circular (u depends on the REM fit, the REM fit on u); solved by iterating the partition; a cycle is reported as converged:false' };
    } else throw new RangeError('xtRem: threshold must be a number in (0,1) or {dynamic: q}');
    return Object.assign(fit, { remAll, dynamic: dyn, cc: o.cc, level: o.level,
      note: 'Separable likelihood as in paper eq 11-14. Tail intervals and the common-scale log-likelihood are additions, not printed in the paper. The paper\'s AIC (and the common-scale one) prefers this model even on data without an extreme tail; compare aicNormalised with remAll.aic instead.' });
  }

  const api = { xtRem, remML, gpdFit, gpdLogLik, gpdQuantile, studyLogit, logit, invlogit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmXtRem = api;
})(typeof window !== 'undefined' ? window : globalThis);
