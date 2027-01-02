/* dta-sroc/cutoffs.js -- meta-analysis of diagnostic accuracy studies that report several cutoffs each: the
 * multiple-thresholds model of Steinhauser, Schumacher & Ruecker (2016, BMC Med Res Methodol 16:97) as in the R
 * package diagmeta 0.5-1 (diagmeta(), diagstats(), the curves of plot.diagmeta()).
 *
 * Model. For study s, cutoff c and group g (0 = non-diseased, 1 = diseased) the proportion with a negative test,
 * (negatives + incr) / (n + 2 incr), is transformed by the quantile function of the logistic or the normal
 * distribution and regressed on the (log) cutoff in a weighted linear mixed model fitted by REML:
 *     y = alpha_g + beta_g * cutoff + (study effects) + e,   Var(e) = sigma^2 / w.
 * The eight models differ in the study effects: common or different random intercepts (CI, DI) and common or
 * different random slopes (CS, DS) for the two groups. From the four coefficients follow the two biomarker
 * distributions, sensitivity and specificity at any cutoff, the summary ROC curve, and the cutoff that maximises
 * the weighted Youden index 2 (lambda Se + (1 - lambda) Sp) - 1.
 *
 * Where this differs from R on purpose (fit.r / result.r hold what R's formulas give, so each can be tested):
 *   - Fit. R passes the model to lme4::lmer with its default optimiser settings, which stop up to 1e-5 short of the
 *     minimum of the REML criterion and depend on the unit of the cutoff. Here the cutoff is rescaled internally
 *     (an equivalent model), the criterion is minimised from several starts, and the solution is polished by
 *     Newton steps. The comparison target is lme4's own criterion minimised to convergence.
 *   - Optimal cutoff, logistic distribution. R finds it by a fixed-point iteration that stops when one step moves
 *     the cutoff by less than 1e-8 (in the unit of the cutoff) and gives no confidence interval. Here the weighted
 *     Youden index is maximised directly (all stationary points are located, the best is taken), and the interval
 *     comes from the delta method through the defining equation, as R does for the normal distribution.
 *   - Optimal cutoff, normal distribution with equal variances: see optcutVarR() below for R's closed form; the
 *     interval here always uses the derivative of the defining equation.
 *   - AUC. R integrates the fitted ROC curve by the trapezoidal rule on 999 points between the 1e-6 and 0.999999
 *     quantiles and divides by the range covered. That value is given (auc), with the exact area (aucExact).
 */
(function (root) {
  'use strict';
  const MODELS = ['CI', 'DI', 'CS', 'DS', 'CICS', 'DICS', 'CIDS', 'DIDS'];
  const WEIGHTS = ['invvar', 'size', 'equal'];
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // ---- distributions ------------------------------------------------------------------------------------------
  const SQRT2 = Math.SQRT2, SQRTPI = Math.sqrt(Math.PI);
  function erfcPos(x) {   // erfc for x >= 0
    if (x < 2.5) {        // erf(x) = 2/sqrt(pi) exp(-x^2) sum 2^n x^(2n+1) / (1 3 5 ... (2n+1)), all terms positive
      let term = x, s = x;
      for (let n = 1; n < 500; n++) { term *= 2 * x * x / (2 * n + 1); s += term; if (term < s * 1e-18) break; }
      return 1 - 2 / SQRTPI * Math.exp(-x * x) * s;
    }
    let f = 0;            // continued fraction x + (1/2)/(x + 1/(x + (3/2)/(x + ...))), evaluated from the tail
    for (let n = 120; n >= 1; n--) f = (n / 2) / (x + f);
    return Math.exp(-x * x) / (SQRTPI * (x + f));
  }
  function pnormUpper(z) { return z >= 0 ? 0.5 * erfcPos(z / SQRT2) : 1 - 0.5 * erfcPos(-z / SQRT2); }
  function pnorm(z) { return pnormUpper(-z); }
  function dnorm(z) { return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p > 0.5) return -qnorm(1 - p);
    const t = Math.sqrt(-2 * Math.log(p));
    let z = -(t - (2.515517 + 0.802853 * t + 0.010328 * t * t) / (1 + 1.432788 * t + 0.189269 * t * t + 0.001308 * t * t * t));
    for (let i = 0; i < 12; i++) {     // Halley steps on pnorm(z) - p (start is good to 4e-4)
      const e = pnorm(z) - p, d = dnorm(z), u = e / d, step = u / (1 + 0.5 * z * u);
      z -= step; if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(z))) break;
    }
    return z;
  }
  const plogis = (x) => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
  const plogisUpper = (x) => plogis(-x);
  const dlogis = (x) => { const e = Math.exp(-Math.abs(x)); return e / ((1 + e) * (1 + e)); };
  const qlogis = (p) => Math.log(p / (1 - p));
  function dist(name) {
    if (name === 'logistic') return { q: qlogis, p: plogis, pu: plogisUpper, d: dlogis, dd: (x) => dlogis(x) * (1 - 2 * plogis(x)) };
    if (name === 'normal') return { q: qnorm, p: pnorm, pu: pnormUpper, d: dnorm, dd: (x) => -x * dnorm(x) };
    fail('The distribution must be "logistic" or "normal".');
  }

  // ---- small dense linear algebra -----------------------------------------------------------------------------
  function chol(A) {   // lower Cholesky factor of a symmetric positive definite matrix, or null
    const n = A.length, L = A.map((r) => r.map(() => 0));
    for (let j = 0; j < n; j++) {
      let d = A[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
      if (!(d > 0)) return null; L[j][j] = Math.sqrt(d);
      for (let i = j + 1; i < n; i++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; }
    }
    return L;
  }
  function fsolve(L, b) { const n = L.length, x = new Array(n); for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; } return x; }
  function bsolve(L, b) { const n = L.length, x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; }
  function cholInverse(L) { const n = L.length, inv = []; for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; inv.push(bsolve(L, fsolve(L, e))); } return inv.map((r, i) => r.map((_, j) => inv[j][i])); }
  function solveSym(A, b) {   // Gaussian elimination with partial pivoting (for the Newton polish; A may be indefinite)
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (!(Math.abs(M[piv][c]) > 1e-300)) return null;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
    return x;
  }

  // ---- the weighted linear mixed model (REML), one grouping factor, q correlated effects per study ------------
  // rows: { study index, x (p values), z (q values), y, w }.  Returns the profiled REML criterion of lme4 as a function
  // of theta (the lower triangle of the relative Cholesky factor, by columns) together with everything at theta.
  function lmmSetup(rows, k, p, q) {
    const st = []; for (let i = 0; i < k; i++) st.push({ A: mat(q, q), B: mat(q, p), c: new Array(q).fill(0) });
    const XtX = mat(p, p), Xty = new Array(p).fill(0); let yty = 0, ldW = 0;
    for (const r of rows) {
      const s = st[r.s], w = r.w;
      for (let a = 0; a < q; a++) { for (let b = 0; b < q; b++) s.A[a][b] += w * r.z[a] * r.z[b]; for (let b = 0; b < p; b++) s.B[a][b] += w * r.z[a] * r.x[b]; s.c[a] += w * r.z[a] * r.y; }
      for (let a = 0; a < p; a++) { for (let b = 0; b < p; b++) XtX[a][b] += w * r.x[a] * r.x[b]; Xty[a] += w * r.x[a] * r.y; }
      yty += w * r.y * r.y; ldW += Math.log(w);
    }
    const n = rows.length, m = q * (q + 1) / 2;
    function lambda(theta) { const L = mat(q, q); let t = 0; for (let j = 0; j < q; j++) for (let i = j; i < q; i++) L[i][j] = theta[t++]; return L; }
    // mode 0: the criterion; 1: criterion and its gradient in theta; 2: everything at theta
    // Gradient: with Sigma = Lam Lam' (relative covariance) and V_i = W_i^-1 + Z_i Sigma Z_i',
    //   d crit / d Sigma = S = sum_i [ G_i - H_i P^-1 H_i' - (n-p)/r2 e_i e_i' ],
    //   G_i = Z_i' V_i^-1 Z_i, H_i = Z_i' V_i^-1 X_i, e_i = Z_i' V_i^-1 (y_i - X_i beta), P = X' V^-1 X,
    // and d crit / d Lam = 2 S Lam (lower triangle).
    function evaluate(theta, mode) {
      const Lam = lambda(theta); let ld = 0; const bad = mode === 0 ? Infinity : null;
      const P = XtX.map((r) => r.slice()), g = Xty.slice(); let yy = yty; const keep = [];
      for (const s of st) {
        const AL = mat(q, q); for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { let v = 0; for (let c = b; c < q; c++) v += s.A[a][c] * Lam[c][b]; AL[a][b] = v; }
        const M = mat(q, q); for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { let v = a === b ? 1 : 0; for (let c = a; c < q; c++) v += Lam[c][a] * AL[c][b]; M[a][b] = v; }
        const L = chol(M); if (!L) return bad;
        for (let a = 0; a < q; a++) ld += 2 * Math.log(L[a][a]);
        const U = []; for (let b = 0; b < p; b++) { const col = new Array(q); for (let a = 0; a < q; a++) { let v = 0; for (let c = a; c < q; c++) v += Lam[c][a] * s.B[c][b]; col[a] = v; } U.push(fsolve(L, col)); }
        const lc = new Array(q); for (let a = 0; a < q; a++) { let v = 0; for (let c = a; c < q; c++) v += Lam[c][a] * s.c[c]; lc[a] = v; }
        const u = fsolve(L, lc);
        for (let a = 0; a < p; a++) { for (let b = 0; b < p; b++) { let v = 0; for (let c = 0; c < q; c++) v += U[a][c] * U[b][c]; P[a][b] -= v; } let v = 0; for (let c = 0; c < q; c++) v += U[a][c] * u[c]; g[a] -= v; }
        for (let c = 0; c < q; c++) yy -= u[c] * u[c];
        if (mode === 1) {
          const K = []; for (let a = 0; a < q; a++) { const col = new Array(q); for (let b = 0; b < q; b++) col[b] = AL[a][b]; K.push(fsolve(L, col)); }   // K[a] = L^-1 Lam' A[:, a]
          const G = mat(q, q), H = mat(q, p), e0 = new Array(q);
          for (let a = 0; a < q; a++) {
            for (let b = 0; b < q; b++) { let v = s.A[a][b]; for (let c = 0; c < q; c++) v -= K[a][c] * K[b][c]; G[a][b] = v; }
            for (let b = 0; b < p; b++) { let v = s.B[a][b]; for (let c = 0; c < q; c++) v -= K[a][c] * U[b][c]; H[a][b] = v; }
            let v = s.c[a]; for (let c = 0; c < q; c++) v -= K[a][c] * u[c]; e0[a] = v;
          }
          keep.push({ G, H, e0 });
        }
      }
      const R = chol(P); if (!R) return bad;
      const t1 = fsolve(R, g); let r2 = yy; for (let a = 0; a < p; a++) r2 -= t1[a] * t1[a];
      if (!(r2 > 0)) return bad;
      let ldRX = 0; for (let a = 0; a < p; a++) ldRX += 2 * Math.log(R[a][a]);
      const dev = ld + ldRX + (n - p) * (1 + Math.log(2 * Math.PI * r2 / (n - p))) - ldW;
      if (mode === 0) return dev;
      const beta = bsolve(R, t1);
      if (mode === 1) {
        const S = mat(q, q), fac = (n - p) / r2;
        for (const kp of keep) {
          const e = kp.e0.map((v, a) => v - kp.H[a].reduce((t, h, b) => t + h * beta[b], 0));
          const HR = kp.H.map((row) => fsolve(R, row));   // rows of H R^-T, so H P^-1 H' = HR HR'
          for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { let v = kp.G[a][b] - fac * e[a] * e[b]; for (let c = 0; c < p; c++) v -= HR[a][c] * HR[b][c]; S[a][b] += v; }
        }
        const grad = []; for (let j2 = 0; j2 < q; j2++) for (let i2 = j2; i2 < q; i2++) { let v = 0; for (let c = j2; c < q; c++) v += S[i2][c] * Lam[c][j2]; grad.push(2 * v); }
        return { f: dev, g: grad };
      }
      const sigma2 = r2 / (n - p), Pinv = cholInverse(R);
      const Sig = mat(q, q); for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { let v = 0; for (let c = 0; c <= Math.min(a, b); c++) v += Lam[a][c] * Lam[b][c]; Sig[a][b] = v * sigma2; }
      return { dev, beta, sigma2, vcov: Pinv.map((r) => r.map((v) => v * sigma2)), Sigma: Sig, theta: theta.slice() };
    }
    return { evaluate, m, n, p, q };
  }
  function mat(a, b) { const M = []; for (let i = 0; i < a; i++) M.push(new Array(b).fill(0)); return M; }

  const norm2 = (v) => Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  // fg(x) -> { f, g } or null. BFGS with backtracking, then Newton steps with the Hessian from differences of the gradient.
  function minimise(fg, x0) {
    const n = x0.length; let x = x0.slice(), cur = fg(x); if (!cur) return { x, value: Infinity, gradNorm: Infinity };
    let fx = cur.f, g = cur.g, H = mat(n, n); for (let i = 0; i < n; i++) H[i][i] = 1;
    for (let it = 0; it < 500; it++) {
      if (norm2(g) < 1e-10) break;
      let d = H.map((r) => -r.reduce((s, v, j) => s + v * g[j], 0));
      let slope = d.reduce((s, v, j) => s + v * g[j], 0);
      if (!(slope < 0)) { d = g.map((v) => -v); slope = -g.reduce((s, v) => s + v * v, 0); H = mat(n, n); for (let i = 0; i < n; i++) H[i][i] = 1; }
      // no step longer than the current size of theta: far out the criterion is flat and a search would stall there
      const dmax = Math.max.apply(null, d.map(Math.abs)), cap = Math.max(1, 0.5 * Math.max.apply(null, x.map(Math.abs)));
      if (dmax > cap) { d = d.map((v) => v * cap / dmax); slope *= cap / dmax; }
      let step = 1, xn = null, nx = null;
      for (let ls = 0; ls < 60; ls++) { xn = x.map((v, j) => v + step * d[j]); nx = fg(xn); if (nx && nx.f <= fx + 1e-4 * step * slope) break; nx = null; step *= 0.5; }
      if (!nx || !(nx.f < fx)) break;
      const s = xn.map((v, j) => v - x[j]), y = nx.g.map((v, j) => v - g[j]), sy = s.reduce((t, v, j) => t + v * y[j], 0);
      if (sy > 1e-14) {
        const Hy = H.map((r) => r.reduce((t, v, j) => t + v * y[j], 0)), yHy = y.reduce((t, v, j) => t + v * Hy[j], 0);
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i][j] += (1 + yHy / sy) * s[i] * s[j] / sy - (Hy[i] * s[j] + s[i] * Hy[j]) / sy;
      }
      const small = Math.abs(fx - nx.f) < 1e-14 * (1 + Math.abs(fx));
      x = xn; fx = nx.f; g = nx.g; if (small && norm2(g) < 1e-7) break;
    }
    for (let it = 0; it < 40; it++) {   // Newton polish; a step is kept when the gradient gets smaller without the criterion rising
      const gn0 = norm2(g); if (gn0 < 1e-12) break;
      const Hm = mat(n, n); let ok = true;
      for (let j = 0; j < n && ok; j++) {
        const h = 1e-5 * Math.max(1, Math.abs(x[j])), a = x.slice(), b = x.slice(); a[j] += h; b[j] -= h;
        const ga = fg(a), gb = fg(b); if (!ga || !gb) { ok = false; break; }
        for (let i = 0; i < n; i++) Hm[i][j] = (ga.g[i] - gb.g[i]) / (2 * h);
      }
      if (!ok) break;
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) Hm[i][j] = Hm[j][i] = 0.5 * (Hm[i][j] + Hm[j][i]);
      let done = true;
      for (let damp = 0, mu = 0; damp < 12; damp++, mu = mu === 0 ? 1e-8 : mu * 100) {
        const A = Hm.map((r, i) => r.map((v, j) => v + (i === j ? mu * (1 + Math.abs(Hm[i][i])) : 0)));
        const d = solveSym(A, g.map((v) => -v)); if (!d || d.some((v) => !Number.isFinite(v))) continue;
        const xn = x.map((v, j) => v + d[j]), nx = fg(xn); if (!nx || !(nx.f <= fx + 1e-12 * (1 + Math.abs(fx)))) continue;
        if (!(norm2(nx.g) < gn0)) continue;
        x = xn; fx = nx.f; g = nx.g; done = false; break;
      }
      if (done) break;
    }
    return { x, value: fx, gradNorm: norm2(g) };
  }

  // random-effects columns of each model, in lme4's order
  const ZSPEC = { CI: ['1'], DI: ['1', 'G'], CS: ['C'], DS: ['C', 'GC'], CICS: ['1', 'C'], DICS: ['1', 'C', 'G'], CIDS: ['1', 'C', 'GC'], DIDS: ['1', 'G', 'C', 'GC'] };
  const SHIFT_INVARIANT = ['CI', 'DI', 'CICS', 'DICS', 'DIDS'];   // each random slope comes with its random intercept
  const ZNAME = { 1: '(Intercept)', G: 'Group', C: 'Cutoff', GC: 'Group:Cutoff' };

  function prepare(data, opts) {
    const o = Object.assign({ distr: 'logistic', model: 'CICS', equalvar: false, lambda: 0.5, logCutoff: false, weights: 'invvar', level: 0.95, incr: 0.5 }, opts || {});
    if (MODELS.indexOf(o.model) < 0) fail('The model must be one of ' + MODELS.join(', ') + '.');
    if (WEIGHTS.indexOf(o.weights) < 0) fail('The weights must be "invvar", "size" or "equal".');
    if (!(o.lambda > 0 && o.lambda < 1)) fail('The weight of sensitivity (lambda) must lie strictly between 0 and 1.');
    if (!(o.level > 0 && o.level < 1)) fail('The confidence level must lie strictly between 0 and 1.');
    if (!(o.incr >= 0) || !Number.isFinite(o.incr)) fail('The continuity increment must be 0 or more.');
    const D = dist(o.distr);
    if (!Array.isArray(data) || data.length < 2) fail('At least two rows (study, cutoff, TP, FP, FN, TN) are needed.');
    const labels = [], index = new Map(), rows = [];
    data.forEach((r, i) => {
      for (const nm of ['TP', 'FP', 'FN', 'TN']) if (!(Number.isFinite(r[nm]) && r[nm] >= 0)) fail('Row ' + (i + 1) + ': ' + nm + ' must be a count of 0 or more.');
      if (!Number.isFinite(r.cutoff)) fail('Row ' + (i + 1) + ': the cutoff must be a number.');
      if (o.logCutoff && !(r.cutoff > 0)) fail('Row ' + (i + 1) + ': a cutoff of 0 or less has no logarithm. Untick "log cutoff" or check the value.');
      if (r.TP + r.FN <= 0 && o.incr === 0) fail('Row ' + (i + 1) + ': no diseased participants.');
      if (r.FP + r.TN <= 0 && o.incr === 0) fail('Row ' + (i + 1) + ': no non-diseased participants.');
      const lab = String(r.study); if (!index.has(lab)) { index.set(lab, labels.length); labels.push(lab); }
      rows.push({ s: index.get(lab), cutoff: r.cutoff, c: o.logCutoff ? Math.log(r.cutoff) : r.cutoff, TP: r.TP, FP: r.FP, FN: r.FN, TN: r.TN });
    });
    if (new Set(rows.map((r) => r.cutoff)).size === 1) fail('All rows have the same cutoff. This model needs at least two different cutoffs; for one cutoff per study use the bivariate model above.');
    if (o.incr === 0 && rows.some((r) => r.TP === 0 || r.FP === 0 || r.FN === 0 || r.TN === 0)) fail('A cell is 0 and the continuity increment is 0, so a proportion of 0 or 1 cannot be transformed. Use an increment above 0 (R: 0.5).');
    const k = labels.length, nr = rows.length, incr = o.incr;
    const w0 = [], w1 = [];
    for (const r of rows) {
      const N0 = r.FP + r.TN, N1 = r.TP + r.FN; r.N0 = N0; r.N1 = N1;
      r.nn0 = (r.TN + incr) / (N0 + 2 * incr); r.nn1 = (r.FN + incr) / (N1 + 2 * incr);
      r.spec = r.nn0; r.sens = 1 - r.nn1;
      if (o.distr === 'logistic') { w0.push((r.TN + incr) * (r.FP + incr) / (N0 + 2 * incr)); w1.push((r.TP + incr) * (r.FN + incr) / (N1 + 2 * incr)); }
      else {
        const d0 = dnorm(qnorm((r.TN + incr) / (N0 + 2 * incr))), d1 = dnorm(qnorm((r.TP + incr) / (N1 + 2 * incr)));
        w0.push(Math.pow(N0 + 2 * incr, 3) * d0 * d0 / ((r.TN + incr) * (r.FP + incr))); w1.push(Math.pow(N1 + 2 * incr, 3) * d1 * d1 / ((r.TP + incr) * (r.FN + incr)));
      }
    }
    const sum = (a) => a.reduce((s, v) => s + v, 0);
    const varNon = k / sum(w0), varDis = k / sum(w1);
    // the same term with the number of rows in place of the number of studies (the reciprocal of the mean row weight);
    // not used in any interval, shown beside R's value so that a reader can see what the choice does
    const varNonRows = nr / sum(w0), varDisRows = nr / sum(w1);
    const rowsWithoutZero = rows.filter((r) => r.TP > 0 && r.FP > 0 && r.FN > 0 && r.TN > 0).length;
    let w;
    if (o.weights === 'equal') w = new Array(2 * nr).fill(1);
    else if (o.weights === 'size') { const N = rows.map((r) => r.N0).concat(rows.map((r) => r.N1)), t = sum(N); w = N.map((v) => 2 * nr * v / t); }
    else { const all = w0.concat(w1), t = sum(all); w = all.map((v) => 2 * nr * v / t); }
    if (w.some((v) => !(v > 0) || !Number.isFinite(v))) fail('A study has a weight of 0 (a group without participants). Remove it or use equal weights.');
    return { o, D, rows, labels, k, nr, w, varNon, varDis, varNonRows, varDisRows, rowsWithoutZero, dataNotes: dataChecks(rows, labels) };
  }

  // Checks of the table that the model cannot make: it treats every row as a separate observation. Nothing is
  // refused or changed (R fits such tables as well); the notes are shown under the results.
  function dataChecks(rows, labels) {
    const notes = [], list = (a) => (a.length > 5 ? a.slice(0, 5).join('; ') + '; and ' + (a.length - 5) + ' more' : a.join('; ')), num = (v) => String(Number(v.toPrecision(8)));
    const by = labels.map(() => []); rows.forEach((r) => by[r.s].push(r));
    const dup = [], sizes = [], rise = [], empty1 = [], empty0 = []; let multi = 0;
    by.forEach((rs, s) => {
      const lab = labels[s].trim() || labels[s], seen = new Map();
      for (const r of rs) seen.set(r.cutoff, (seen.get(r.cutoff) || 0) + 1);
      for (const [c, n] of seen) if (n > 1) dup.push(lab + ', cutoff ' + num(c) + ' is entered ' + (n === 2 ? 'twice' : n + ' times'));
      const n1 = Array.from(new Set(rs.map((r) => r.TP + r.FN))).sort((a, b) => a - b), n0 = Array.from(new Set(rs.map((r) => r.FP + r.TN))).sort((a, b) => a - b);
      if (n1.length > 1) sizes.push(lab + ': ' + n1.join(', ') + ' diseased');
      if (n0.length > 1) sizes.push(lab + ': ' + n0.join(', ') + ' non-diseased');
      if (n1.indexOf(0) >= 0) empty1.push(lab); if (n0.indexOf(0) >= 0) empty0.push(lab);
      if (rs.length > 1) {
        multi++; const o = rs.slice().sort((a, b) => a.cutoff - b.cutoff); let tp = false, fp = false;
        for (let i = 1; i < o.length; i++) { if (o[i].cutoff === o[i - 1].cutoff) continue;
          if (o[i].TP + o[i].FN === o[i - 1].TP + o[i - 1].FN && o[i].TP > o[i - 1].TP) tp = true;
          if (o[i].FP + o[i].TN === o[i - 1].FP + o[i - 1].TN && o[i].FP > o[i - 1].FP) fp = true; }
        if (tp || fp) rise.push(lab + ' (' + (tp && fp ? 'true and false positives rise' : tp ? 'true positives rise' : 'false positives rise') + ')');
      }
    });
    if (dup.length) notes.push('The same study and cutoff more than once: ' + list(dup) + '. Each row is fitted as a separate observation, as in R; remove the copy if it is one.');
    if (sizes.length) notes.push('The number of participants differs between the rows of a study: ' + list(sizes) + '. If all cutoffs were applied to the same people, check these counts.');
    if (rise.length && rise.length > multi / 2 && rise.length > 1) notes.push('In ' + rise.length + ' studies the number of positives rises with the cutoff. The model takes larger values to indicate disease; if smaller values indicate disease, multiply the values by -1.');
    else if (rise.length) notes.push('With a higher cutoff fewer people can test positive, but here they are more: ' + list(rise.map((t) => t.replace(' (true and false positives rise)', ' (true and false positives rise with the cutoff)').replace(' (true positives rise)', ' (true positives rise with the cutoff)').replace(' (false positives rise)', ' (false positives rise with the cutoff)'))) + '. Check these rows.');
    if (empty1.length) notes.push('Rows with no diseased participants: ' + list(empty1) + '. With the increment their sensitivity enters the model as 0.5 (as in R); they carry no information on sensitivity.');
    if (empty0.length) notes.push('Rows with no non-diseased participants: ' + list(empty0) + '. With the increment their specificity enters the model as 0.5 (as in R); they carry no information on specificity.');
    return notes;
  }

  // fit(): the mixed model. Returns coefficients in R's layout (alpha0, alpha1, beta0, beta1 and their covariance).
  function fit(data, opts) {
    const P = prepare(data, opts), o = P.o, D = P.D, nr = P.nr;
    const zs = ZSPEC[o.model], q = zs.length, p = o.equalvar ? 3 : 4;
    // The model is the same in any unit of the cutoff, so the cutoff is rescaled. Where every random slope has its
    // random intercept (all models but CS, DS, CIDS) it is also the same after subtracting a constant, and cutoffs that
    // are large compared with their spread (mean more than 20 standard deviations from 0, e.g. values near 100000 that
    // differ by tens) are centred first: without that the cross-products lose their digits and the search ends in a
    // worse fit. Ordinary data are not centred, so their numbers are exactly what they were.
    const cMean = P.rows.reduce((s, r) => s + r.c, 0) / nr, cSD = Math.sqrt(P.rows.reduce((s, r) => s + (r.c - cMean) * (r.c - cMean), 0) / nr);
    const centre = SHIFT_INVARIANT.indexOf(o.model) >= 0 && cSD > 0 && Math.abs(cMean) > 20 * cSD ? cMean : 0;
    const scale = (centre ? cSD : Math.sqrt(P.rows.reduce((s, r) => s + r.c * r.c, 0) / nr)) || 1;
    if (P.k < 2) fail('At least two studies are needed.');
    const lmRows = [];
    for (let g = 0; g < 2; g++) P.rows.forEach((r, i) => {
      const c = (r.c - centre) / scale, val = { 1: 1, G: g, C: c, GC: g * c };
      lmRows.push({ s: r.s, x: o.equalvar ? [1, g, c] : [1, g, c, g * c], z: zs.map((nm) => val[nm]), y: D.q(g === 0 ? r.nn0 : r.nn1), w: P.w[g * nr + i] });
    });
    const n = lmRows.length, m = q * (q + 1) / 2;
    if (n - p < 1) fail('Too few rows for this model.');
    if (n <= p + m) fail('Too few rows: the model has ' + (p + m + 1) + ' parameters and the data ' + n + ' values.');
    if (P.k * q >= n) fail('Too few rows for model ' + o.model + ': it has ' + q + ' random effect' + (q > 1 ? 's' : '') + ' per study (' + (P.k * q) + ' in all) and the data ' + n + ' values. R (lme4) refuses this as well.');
    const lmm = lmmSetup(lmRows, P.k, p, q), f = (th) => lmm.evaluate(th, 0), fg = (th) => lmm.evaluate(th, 1);
    const ident = (d) => { const th = []; for (let j = 0; j < q; j++) for (let i = j; i < q; i++) th.push(i === j ? d : 0); return th; };
    // Starts: the criterion can have several local minima (one of them often at zero variances), so the search is
    // started from relative standard deviations between 0.01 and 100 and from fixed pseudo-random factors.
    const starts = [0.01, 0.1, 1, 10, 100].map(ident), runs = [];
    {
      let seed = 20161216; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      const dg = new Set(); { let t = 0; for (let j = 0; j < q; j++) { dg.add(t); t += q - j; } }
      for (let r = 0; r < (q > 1 ? 10 : 2); r++) { const size = Math.pow(10, -1.5 + 3.5 * rnd()); starts.push(ident(1).map((_, t) => (dg.has(t) ? size * (0.3 + 1.4 * rnd()) : size * (2 * rnd() - 1)))); }
    }
    // theta = 0 on the diagonal is a stationary point by symmetry (the criterion depends on the factor only through the
    // covariance), so a search that lands there is pushed off it and continued whenever that lowers the criterion
    const diagIdx = []; { let t = 0; for (let j = 0; j < q; j++) { diagIdx.push(t); t += q - j; } }
    for (const s0 of starts) {
      let r = minimise(fg, s0);
      for (let again = 0; again < 2 * q && Number.isFinite(r.value); again++) {
        let moved = false;
        for (const t of diagIdx) if (Math.abs(r.x[t]) < 1e-5) for (const step of [0.05, 0.5]) {
          const x2 = r.x.slice(); x2[t] = step; if (f(x2) < r.value - 1e-9) { const r2 = minimise(fg, x2); if (r2.value < r.value - 1e-10) { r = r2; moved = true; } break; }
        }
        if (!moved) break;
      }
      if (Number.isFinite(r.value)) runs.push(r);
    }
    if (!runs.length) fail('The model could not be fitted to these data.');
    runs.sort((a, b) => a.value - b.value);
    const best = runs[0], F = lmm.evaluate(best.x, 2);
    if (!F) fail('The model could not be fitted to these data.');
    // back to the unit of the cutoff
    const sx = o.equalvar ? [1, 1, scale] : [1, 1, scale, scale], sz = zs.map((nm) => (nm === 'C' || nm === 'GC' ? scale : 1));
    const nC = o.equalvar ? 1 : 2;
    let beta = F.beta.map((v, i) => v / sx[i]), vc = F.vcov.map((r, i) => r.map((v, j) => v / (sx[i] * sx[j])));
    let Sigma = F.Sigma.map((r, i) => r.map((v, j) => v / (sz[i] * sz[j])));
    if (centre) {   // back from c - centre to c: intercepts take up -centre x slope, for the coefficients and for the study effects
      const T = mat(p, p); for (let i = 0; i < p; i++) T[i][i] = 1; T[0][2] = -centre; if (!o.equalvar) T[1][3] = -centre;
      const sand = (M, A) => A.map((ra) => A.map((rb) => { let v = 0; for (let i = 0; i < M.length; i++) for (let j = 0; j < M.length; j++) v += ra[i] * M[i][j] * rb[j]; return v; }));
      beta = T.map((row) => row.reduce((t, v, j) => t + v * beta[j], 0)); vc = sand(vc, T);
      const A = mat(q, q), at = (nm) => zs.indexOf(nm); for (let i = 0; i < q; i++) A[i][i] = 1;
      if (at('C') >= 0) A[at('1')][at('C')] = -centre; if (at('GC') >= 0) A[at('G')][at('GC')] = -centre;
      Sigma = sand(Sigma, A);
    }
    const dev = F.dev + 2 * nC * Math.log(scale);   // log |X' V^-1 X| depends on the unit of the cutoff column(s)
    const npar = p + m + 1;
    const out = { model: o.model, distr: o.distr, equalvar: o.equalvar, weights: o.weights, logCutoff: o.logCutoff, incr: o.incr, lambda: o.lambda, level: o.level,
      k: P.k, nobs: n, labels: P.labels, rows: P.rows, w: P.w, dataNotes: P.dataNotes, centred: centre, varNondiseased: P.varNon, varDiseased: P.varDis, varNondiseasedByRows: P.varNonRows, varDiseasedByRows: P.varDisRows, rowsWithoutZero: P.rowsWithoutZero,
      coef: beta, vcov: vc, sigma: Math.sqrt(F.sigma2), Sigma, reNames: zs.map((nm) => (nm === 'GC' && o.model !== 'DIDS' ? 'Cutoff:Group' : ZNAME[nm])),   /* lme4's names */ remlCrit: dev, logLik: -dev / 2, npar,
      AIC: dev + 2 * npar, BIC: dev + Math.log(n) * npar,
      gradNorm: best.gradNorm, startsAgree: runs.every((r) => Math.abs(r.value - best.value) < 1e-7 * (1 + Math.abs(best.value))), startValues: runs.map((r) => r.value + 2 * nC * Math.log(scale)) };
    // singular fit: a variance of 0 or a correlation of +-1 among the study effects
    const sd = Sigma.map((r, i) => Math.sqrt(Math.max(0, r[i])));
    out.reSD = sd; out.reCorr = Sigma.map((r, i) => r.map((v, j) => (sd[i] > 0 && sd[j] > 0 ? v / (sd[i] * sd[j]) : NaN)));
    const LamRel = F.Sigma.map((r) => r.map((v) => v / F.sigma2)), Lc = chol(LamRel.map((r, i) => r.map((v, j) => v + (i === j ? 0 : 0))));
    let minPivot = Infinity; if (Lc) for (let i = 0; i < q; i++) minPivot = Math.min(minPivot, Lc[i][i] / Math.sqrt(Math.max(LamRel[i][i], 1e-300))); else minPivot = 0;
    out.singular = !(minPivot > 1e-4);
    out.regr = regrOf(beta, vc, o.equalvar);
    return out;
  }
  function regrOf(cf, vc, equalvar) {   // R's section (6): from (Intercept, Group, Cutoff[, Group:Cutoff]) to alpha/beta of the two groups
    const r = { alpha0: cf[0], alpha1: cf[0] + cf[1], beta0: cf[2] };
    r.varAlpha0 = vc[0][0]; r.varAlpha1 = vc[0][0] + vc[1][1] + 2 * vc[0][1]; r.varBeta0 = vc[2][2];
    r.covAlpha0Beta0 = vc[0][2]; r.covAlpha0Alpha1 = vc[0][0] + vc[0][1];
    if (equalvar) {
      r.beta1 = r.beta0; r.varBeta1 = r.varBeta0; r.covAlpha0Beta1 = r.covAlpha0Beta0; r.covAlpha1Beta0 = r.covAlpha0Beta0 + vc[1][2]; r.covAlpha1Beta1 = r.covAlpha1Beta0; r.covBeta0Beta1 = r.varBeta0;
    } else {
      r.beta1 = r.beta0 + cf[3]; r.varBeta1 = r.varBeta0 + vc[3][3] + 2 * vc[2][3];
      r.covAlpha0Beta1 = r.covAlpha0Beta0 + vc[0][3]; r.covAlpha1Beta0 = r.covAlpha0Beta0 + vc[1][2];
      r.covAlpha1Beta1 = r.covAlpha0Beta1 + vc[1][2] + vc[1][3]; r.covBeta0Beta1 = r.varBeta0 + vc[2][3];
    }
    return r;
  }
  const covCommon = (r) => [[r.varAlpha0, r.covAlpha0Alpha1, r.covAlpha0Beta0, r.covAlpha0Beta1], [r.covAlpha0Alpha1, r.varAlpha1, r.covAlpha1Beta0, r.covAlpha1Beta1],
    [r.covAlpha0Beta0, r.covAlpha1Beta0, r.varBeta0, r.covBeta0Beta1], [r.covAlpha0Beta1, r.covAlpha1Beta1, r.covBeta0Beta1, r.varBeta1]];

  // ---- everything that follows from the four coefficients -----------------------------------------------------
  function ciRegr(x, alpha, varAlpha, beta, varBeta, cov, varGroup, zq) {
    const y = alpha + beta * x, se = Math.sqrt(varAlpha + x * x * varBeta + 2 * x * cov + varGroup);
    return { TE: y, se, lower: y - zq * se, upper: y + zq * se };
  }
  const youdenOf = (se, sp, lambda) => 2 * lambda * se + 2 * (1 - lambda) * sp - 1;

  // All stationary points of the weighted Youden index J(x) = 2 (1-lambda) F(a0 + b0 x) + 2 lambda (1 - F(a1 + b1 x)) - 1,
  // and the best of them. J'(x)/2 = (1-lambda) b0 f(u0) - lambda b1 f(u1).
  function optimalCutoff(r, D, lambda) {
    const a0 = r.alpha0, a1 = r.alpha1, b0 = r.beta0, b1 = r.beta1;
    const g = (x) => (1 - lambda) * b0 * D.d(a0 + b0 * x) - lambda * b1 * D.d(a1 + b1 * x);
    const J = (x) => 2 * (1 - lambda) * D.p(a0 + b0 * x) + 2 * lambda * D.pu(a1 + b1 * x) - 1;
    const m0 = -a0 / b0, m1 = -a1 / b1, s = Math.max(1 / b0, 1 / b1), lo = Math.min(m0, m1) - 45 * s, hi = Math.max(m0, m1) + 45 * s, N = 6000;
    // far in the tails both densities underflow to exactly 0; such points carry no sign and are skipped
    const cand = []; let xp = lo, gp = g(lo);
    for (let i = 1; i <= N; i++) {
      const x = lo + (hi - lo) * i / N, gx = g(x);
      if (gx === 0) continue;
      if (gp > 0 && gx < 0) {   // J rises then falls: a local maximum between xp and x
        let a = xp, b = x, fa = gp;
        for (let it = 0; it < 200; it++) { const mid = 0.5 * (a + b), fm = g(mid); if (fm > 0) { a = mid; fa = fm; } else b = mid; if (b - a <= 4e-16 * Math.max(1, Math.abs(a), Math.abs(b))) break; }
        let x0 = 0.5 * (a + b);
        for (let it = 0; it < 4; it++) {   // Newton polish on g
          const gx0 = g(x0), gd = (1 - lambda) * b0 * b0 * D.dd(a0 + b0 * x0) - lambda * b1 * b1 * D.dd(a1 + b1 * x0); const xn = x0 - gx0 / gd;
          if (Number.isFinite(xn) && xn >= a - (b - a) && xn <= b + (b - a)) x0 = xn; else break;
        }
        cand.push({ x: x0, J: J(x0) }); void fa;
      }
      xp = x; gp = gx;
    }
    const edge = Math.max(2 * lambda - 1, 1 - 2 * lambda);   // J at -infinity and at +infinity
    if (!cand.length) return { x: NaN, J: NaN, nMaxima: 0, interior: false };
    cand.sort((p, q2) => q2.J - p.J);
    return { x: cand[0].x, J: cand[0].J, nMaxima: cand.length, interior: cand[0].J > edge };
  }
  // delta-method variance of the optimal cutoff through its defining equation g(x; alpha0, alpha1, beta0, beta1) = 0
  function optcutVar(x, r, D, lambda) {
    const u0 = r.alpha0 + r.beta0 * x, u1 = r.alpha1 + r.beta1 * x, L0 = 1 - lambda, L1 = lambda;
    const gx = L0 * r.beta0 * r.beta0 * D.dd(u0) - L1 * r.beta1 * r.beta1 * D.dd(u1);
    const gp = [L0 * r.beta0 * D.dd(u0), -L1 * r.beta1 * D.dd(u1), L0 * (D.d(u0) + r.beta0 * x * D.dd(u0)), -L1 * (D.d(u1) + r.beta1 * x * D.dd(u1))];
    const d = gp.map((v) => -v / gx), C = covCommon(r); let v = 0;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) v += d[i] * C[i][j] * d[j];
    return { variance: v, gradient: d };
  }
  // what R computes for the optimal cutoff (section 8 of diagmeta()), for comparison
  function optcutR(r, distr, lambda, nIterMax, tol) {
    const a0 = r.alpha0, a1 = r.alpha1, b0 = r.beta0, b1 = r.beta1, mean0 = -a0 / b0, mean1 = -a1 / b1, sd0 = 1 / b0, sd1 = 1 / b1;
    const L = Math.log(lambda / (1 - lambda));
    if (distr === 'logistic') {
      const wmean = (1 - lambda) * mean0 + lambda * mean1;
      if ((1 - lambda) * sd1 === lambda * sd0) return { optcut: wmean, variance: NaN, iter: '' };
      const f = (x) => mean0 + sd0 * Math.acosh((1 - lambda) / lambda * sd1 / sd0 * (1 + Math.cosh((x - mean1) / sd1)) - 1);
      const g = (x) => mean1 - sd1 * Math.acosh(lambda / (1 - lambda) * sd0 / sd1 * (1 + Math.cosh((x - mean0) / sd0)) - 1);
      const iterate = (fn) => { let x = wmean, n = 0; for (;;) { const fx = fn(x); if (Number.isNaN(fx) || Number.isNaN(fx - x)) return { error: true };   /* R: NA in the while condition is an error */ if (!(Math.abs(fx - x) > tol && n < nIterMax)) break; n++; x = fx; } return n < nIterMax ? { x, n } : { error: true }; };
      let it = iterate(f), which = 'f'; if (it.error) { it = iterate(g); which = 'g'; }
      return it.error ? { optcut: NaN, variance: NaN, iter: '' } : { optcut: it.x, variance: NaN, iter: which, steps: it.n };
    }
    const turn = (mean0 * sd1 * sd1 - mean1 * sd0 * sd0) / (sd1 * sd1 - sd0 * sd0);
    const rad = Math.sqrt(sd0 * sd0 * sd1 * sd1 * (2 * (sd1 * sd1 - sd0 * sd0) * (Math.log(sd1) - Math.log(sd0) - L) + (mean1 - mean0) * (mean1 - mean0)) / Math.pow(sd1 * sd1 - sd0 * sd0, 2));
    let optcut;
    if (sd0 < sd1) optcut = turn + rad; else if (sd0 > sd1) optcut = turn - rad; else optcut = (-L * sd0 * sd0 - 0.5 * (mean0 * mean0 - mean1 * mean1)) / (mean1 - mean0);
    return { optcut, variance: optcutVarR(r, lambda), iter: '' };
  }
  function optcutVarR(r, lambda) {   // R's closed-form delta-method variance (normal distribution)
    const a0 = r.alpha0, a1 = r.alpha1, b0 = r.beta0, b1 = r.beta1, L = Math.log(lambda / (1 - lambda));
    if (1 / b1 !== 1 / b0) {
      const S = Math.sqrt(2 * (b0 * b0 - b1 * b1) * (Math.log(b0 / b1) - L) + Math.pow(a0 * b1 - a1 * b0, 2)), D2 = b0 * b0 - b1 * b1;
      const da0 = (-b0 + b1 / S * (a0 * b1 - a1 * b0)) / D2, da1 = (b1 - b0 / S * (a0 * b1 - a1 * b0)) / D2;
      const db0 = (-a0 + 1 / (b0 * S) * D2) / D2 + (4 * b0 * (Math.log(b0 / b1) - L) - 2 * a1 * (a0 * b1 - a1 * b0)) / (2 * S * D2) - (2 * b0 * (a1 * b1 - a0 * b0 + S)) / (D2 * D2);
      const db1 = (a1 - 1 / (b1 * S) * D2) / D2 + (-4 * b1 * (Math.log(b0 / b1) - L) + 2 * a0 * (a0 * b1 - a1 * b0)) / (2 * S * D2) + (2 * b1 * (a1 * b1 - a0 * b0 + S)) / (D2 * D2);
      return da0 * da0 * r.varAlpha0 + da1 * da1 * r.varAlpha1 + db0 * db0 * r.varBeta0 + db1 * db1 * r.varBeta1 + 2 * da0 * da1 * r.covAlpha0Alpha1 + 2 * da0 * db0 * r.covAlpha0Beta0 +
        2 * da0 * db1 * r.covAlpha0Beta1 + 2 * da1 * db0 * r.covAlpha1Beta0 + 2 * da1 * db1 * r.covAlpha1Beta1 + 2 * db0 * db1 * r.covBeta0Beta1;
    }
    const S = L + 0.5 * (a1 * a1 - a0 * a0), da0 = (a1 * (a1 - a0) - S / b0) / Math.pow(a1 - a0, 2), da1 = (-a0 * (a1 - a0) + S / b0) / Math.pow(a1 - a0, 2), db0 = (-S / (b0 * b0)) / (a1 - a0);
    return da0 * da0 * r.varAlpha0 + da1 * da1 * r.varAlpha1 + db0 * db0 * r.varBeta0 + 2 * da0 * da1 * r.covAlpha0Alpha1 + 2 * da0 * db0 * r.covAlpha0Beta0 + 2 * da1 * db0 * r.covAlpha1Beta0;
  }

  // summary(): R's sections (7) to (9) from a fit (or from any set of coefficients)
  function summarise(F, extra) {
    const x = Object.assign({ nIterMax: 1000, tol: 1e-8 }, extra || {});
    const r = F.regr, D = dist(F.distr), lambda = F.lambda, zq = -qnorm((1 - F.level) / 2), back = F.logCutoff ? Math.exp : (v) => v;
    const out = { regr: r, covCommon: covCommon(r) };
    if (!(r.beta0 > 0 && r.beta1 > 0)) {
      out.refused = 'The fitted slope is not positive in both groups (non-diseased ' + fmt(r.beta0) + ', diseased ' + fmt(r.beta1) + '): the proportion with a negative test does not rise with the cutoff. This happens when smaller, not larger, values indicate disease (multiply the values by -1), with large heterogeneity, or when most studies give a single cutoff. R stops here as well.';
      return out;
    }
    const mean0 = -r.alpha0 / r.beta0, mean1 = -r.alpha1 / r.beta1, sd0 = 1 / r.beta0, sd1 = 1 / r.beta1;
    out.dist = { mean0, mean1, sd0, sd1,
      varMean0: r.alpha0 * r.alpha0 / Math.pow(r.beta0, 4) * r.varBeta0 + r.varAlpha0 / (r.beta0 * r.beta0) - 2 * r.alpha0 / Math.pow(r.beta0, 3) * r.covAlpha0Beta0,
      varMean1: r.alpha1 * r.alpha1 / Math.pow(r.beta1, 4) * r.varBeta1 + r.varAlpha1 / (r.beta1 * r.beta1) - 2 * r.alpha1 / Math.pow(r.beta1, 3) * r.covAlpha1Beta1,
      varSd0: r.varBeta0 / Math.pow(r.beta0, 4), varSd1: r.varBeta1 / Math.pow(r.beta1, 4) };
    if (mean1 < mean0) { out.refused = 'The fitted distribution of the diseased lies to the left of that of the non-diseased. Check that higher values indicate disease. R stops here as well.'; return out; }
    // optimal cutoff: exact maximiser and its delta-method interval; R's value beside it
    const oc = optimalCutoff(r, D, lambda), R = optcutR(r, F.distr, lambda, x.nIterMax, x.tol);
    out.optcutR = { optcut: back(R.optcut), internal: R.optcut, variance: R.variance, lower: back(R.optcut - zq * Math.sqrt(R.variance)), upper: back(R.optcut + zq * Math.sqrt(R.variance)), iter: R.iter, steps: R.steps };
    out.nMaxima = oc.nMaxima; out.interior = oc.interior;
    if (Number.isFinite(oc.x)) {
      const v = optcutVar(oc.x, r, D, lambda), se = Math.sqrt(v.variance);
      out.optcut = { value: back(oc.x), internal: oc.x, se, lower: back(oc.x - zq * se), upper: back(oc.x + zq * se), youden: oc.J, gradient: v.gradient };
      out.atOptcut = statsAt(F, [oc.x], NaN, true)[0];
    } else { out.optcut = { value: NaN, internal: NaN, se: NaN, lower: NaN, upper: NaN, youden: NaN }; out.atOptcut = null; }
    // AUC as in R: trapezoidal rule on 999 cutoffs
    const a = (D.q(0.000001) - r.alpha1) / r.beta1, b = (D.q(0.999999) - r.alpha0) / r.beta0, n = 1000;
    const Sens = [], Spec = [], lS = [], uS = [], lP = [], uP = [];
    for (let i = 1; i < n; i++) {
      const t = a + (b - a) * i / n, t0 = ciRegr(t, r.alpha0, r.varAlpha0, r.beta0, r.varBeta0, r.covAlpha0Beta0, F.varNondiseased, zq), t1 = ciRegr(t, r.alpha1, r.varAlpha1, r.beta1, r.varBeta1, r.covAlpha1Beta1, F.varDiseased, zq);
      Sens.push(D.pu(t1.TE)); uS.push(D.pu(t1.lower)); lS.push(D.pu(t1.upper)); Spec.push(D.p(t0.TE)); lP.push(D.p(t0.lower)); uP.push(D.p(t0.upper));
    }
    const trapz = (xx, yy) => { let s = 0; for (let i = 1; i < xx.length; i++) s += (xx[i] - xx[i - 1]) * (yy[i] + yy[i - 1]); return s / 2; };
    const rng = (v) => Math.max.apply(null, v) - Math.min.apply(null, v);
    out.auc = { AUCSens: trapz(Spec, Sens) / rng(Spec), AUCSensLower: trapz(Spec, lS) / rng(Spec), AUCSensUpper: trapz(Spec, uS) / rng(Spec),
      AUCSpec: -trapz(Sens, Spec) / rng(Sens), AUCSpecLower: -trapz(Sens, lP) / rng(Sens), AUCSpecUpper: -trapz(Sens, uP) / rng(Sens) };
    out.auc.AUC = out.auc.AUCSens;
    out.aucExact = aucExact(r, F.distr);
    out.aucExactCI = aucExactCI(r, F.distr, out.aucExact, out.covCommon, zq);
    out.intervalParts = Number.isFinite(oc.x) ? intervalParts(F, oc.x, zq) : null;
    return out;
  }
  // Interval for the AUC itself (R gives the areas under the pointwise bands instead, see out.auc): delta method on the
  // logit scale, gradient of the exact area in (alpha0, alpha1, beta0, beta1) by central differences.
  function aucExactCI(r, distr, auc, cov, zq) {
    const nm = ['alpha0', 'alpha1', 'beta0', 'beta1'], v0 = nm.map((n) => r[n]), none = { se: NaN, lower: NaN, upper: NaN };
    if (!(auc > 0 && auc < 1) || !cov.every((row) => row.every(Number.isFinite))) return none;
    const f = (v) => aucExact({ alpha0: v[0], alpha1: v[1], beta0: v[2], beta1: v[3] }, distr);
    const g = v0.map((x, i) => { const h = 1e-5 * Math.max(1, Math.abs(x)), p = v0.slice(), m = v0.slice(); p[i] += h; m[i] -= h; return (f(p) - f(m)) / (2 * h); });
    let v = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) v += g[i] * cov[i][j] * g[j];
    if (!(v >= 0)) return none;
    const se = Math.sqrt(v), sl = se / (auc * (1 - auc)), lg = Math.log(auc / (1 - auc));
    return { se, lower: plogis(lg - zq * sl), upper: plogis(lg + zq * sl) };
  }
  // What the interval of sensitivity and of specificity at a cutoff is made of (R: ciRegr): the variance of the fitted
  // mean line, plus the within-study term k / sum(weights). Beside it, for the notes of the panel: the between-study
  // variance of a study's own line at that cutoff (z' Sigma z, which R's interval leaves out), the interval with the
  // within-study term taken per row, and the interval for a new study (line + between-study variance).
  function intervalParts(F, x, zq) {
    const r = F.regr, D = dist(F.distr), zs = F.model && F.Sigma ? ZSPEC[F.model] : null;
    const one = (g) => {
      const al = g ? r.alpha1 : r.alpha0, be = g ? r.beta1 : r.beta0, y = al + be * x;
      const varLine = (g ? r.varAlpha1 : r.varAlpha0) + x * x * (g ? r.varBeta1 : r.varBeta0) + 2 * x * (g ? r.covAlpha1Beta1 : r.covAlpha0Beta0);
      const varWithin = g ? F.varDiseased : F.varNondiseased, varWithinByRows = g ? F.varDiseasedByRows : F.varNondiseasedByRows;
      let varBetween = NaN;
      if (zs) { const val = { 1: 1, G: g, C: x, GC: g * x }, z = zs.map((nm) => val[nm]); varBetween = 0; for (let a = 0; a < z.length; a++) for (let b = 0; b < z.length; b++) varBetween += z[a] * F.Sigma[a][b] * z[b]; }
      const lim = (v) => { const s = Math.sqrt(v); return g ? [D.pu(y + zq * s), D.pu(y - zq * s)] : [D.p(y - zq * s), D.p(y + zq * s)]; };
      return { varLine, varWithin, varWithinByRows, varBetween, shown: lim(varLine + varWithin), lineOnly: lim(varLine), byRows: lim(varLine + varWithinByRows), newStudy: lim(varLine + varBetween) };
    };
    return { cutoffInternal: x, spec: one(0), sens: one(1) };
  }
  // P(value of a diseased person > value of a non-diseased person) under the two fitted distributions
  function aucExact(r, distr) {
    const mean0 = -r.alpha0 / r.beta0, mean1 = -r.alpha1 / r.beta1, sd0 = 1 / r.beta0, sd1 = 1 / r.beta1;
    if (distr === 'normal') return pnorm((mean1 - mean0) / Math.sqrt(sd0 * sd0 + sd1 * sd1));
    // logistic: integral of S1(x) f0(x) dx, composite Gauss-Legendre in u = (x - mean0)/sd0 over +-45
    const gx = [-0.906179845938664, -0.5384693101056831, 0, 0.5384693101056831, 0.906179845938664], gw = [0.23692688505618908, 0.47862867049936647, 0.5688888888888889, 0.47862867049936647, 0.23692688505618908];
    let s = 0; const panels = 3600, lo = -45, h = 90 / panels;
    for (let i = 0; i < panels; i++) { const c = lo + (i + 0.5) * h; for (let j = 0; j < 5; j++) { const u = c + 0.5 * h * gx[j], xv = mean0 + sd0 * u; s += gw[j] * 0.5 * h * dlogis(u) * plogisUpper(r.alpha1 + r.beta1 * xv); } }
    return s;
  }
  // diagstats(): sensitivity, specificity, predictive values and density ratio at cutoffs (internal scale)
  function statsAt(F, cutoffsInternal, prevalence, internal) {
    const r = F.regr, D = dist(F.distr), zq = -qnorm((1 - F.level) / 2), back = F.logCutoff ? Math.exp : (v) => v;
    return cutoffsInternal.map((c0, i) => {
      const c = internal ? c0 : (F.logCutoff ? Math.log(c0) : c0), prev = Array.isArray(prevalence) ? prevalence[i % prevalence.length] : prevalence;
      const c1 = ciRegr(c, r.alpha1, r.varAlpha1, r.beta1, r.varBeta1, r.covAlpha1Beta1, F.varDiseased, zq), c0r = ciRegr(c, r.alpha0, r.varAlpha0, r.beta0, r.varBeta0, r.covAlpha0Beta0, F.varNondiseased, zq);
      const Sens = D.pu(c1.TE), Spec = D.p(c0r.TE), d0 = r.beta0 * D.d(c0r.TE), d1 = r.beta1 * D.d(c1.TE);
      const o = { cutoff: internal ? back(c) : c0, Sens, seSens: c1.se, lowerSens: D.pu(c1.upper), upperSens: D.pu(c1.lower), Spec, seSpec: c0r.se, lowerSpec: D.p(c0r.lower), upperSpec: D.p(c0r.upper),
        prevalence: prev, PPV: Sens * prev / (prev * Sens + (1 - prev) * (1 - Spec)), NPV: Spec * (1 - prev) / (prev * (1 - Sens) + (1 - prev) * Spec), PD: prev * d1 / (prev * d1 + (1 - prev) * d0),
        densNondiseased: d0, densDiseased: d1, youden: youdenOf(Sens, Spec, F.lambda) };
      // interval of the weighted Youden index (R: ciYouden, used by plot.diagmeta)
      const pq = 2 * F.lambda * D.d(c1.TE), qq = 2 * (1 - F.lambda) * D.d(c0r.TE);
      const vy = qq * qq * c0r.se * c0r.se + pq * pq * c1.se * c1.se - 2 * pq * qq * (r.covAlpha0Alpha1 + c * r.covAlpha0Beta1 + c * r.covAlpha1Beta0 + c * c * r.covBeta0Beta1);
      o.seYouden = Math.sqrt(vy); o.lowerYouden = o.youden - zq * o.seYouden; o.upperYouden = o.youden + zq * o.seYouden;
      return o;
    });
  }
  function diagstats(F, q) {
    const r = F.regr, D = dist(F.distr), back = F.logCutoff ? Math.exp : (v) => v, x = q || {};
    let cut = (x.cutoffs || []).slice();
    for (const c of cut) if (!Number.isFinite(c) || (F.logCutoff && !(c > 0))) fail('Each cutoff must be a number' + (F.logCutoff ? ' above 0 (the model is on the log scale)' : '') + '.');
    const chk = (v, nm) => { if (!(v > 0 && v < 1)) fail(nm + ' must lie strictly between 0 and 1.'); };
    if (x.sens != null) { chk(x.sens, 'The sensitivity asked for'); cut.push(back((D.q(1 - x.sens) - r.alpha1) / r.beta1)); }
    if (x.spec != null) { chk(x.spec, 'The specificity asked for'); cut.push(back((D.q(x.spec) - r.alpha0) / r.beta0)); }
    if (Array.isArray(x.prevalence)) {   // one prevalence per cutoff, recycled as in R
      x.prevalence.forEach((v) => chk(v, 'Each prevalence'));
      if (cut.length % x.prevalence.length !== 0 && x.prevalence.length % cut.length !== 0) fail('The numbers of cutoffs (' + cut.length + ') and of prevalences (' + x.prevalence.length + ') do not match.');
    } else if (x.prevalence != null && !Number.isNaN(x.prevalence)) chk(x.prevalence, 'The prevalence');
    return statsAt(F, cut, x.prevalence == null ? NaN : x.prevalence, false);
  }
  function fmt(v) { return Number.isFinite(v) ? String(Number(v.toPrecision(6))) : String(v); }

  function analyse(data, opts) { const F = fit(data, opts); const S = summarise(F, opts); return Object.assign({ fit: F }, S); }

  // ---- data box -----------------------------------------------------------------------------------------------
  // One row per study and cutoff. A heading line may name the columns (study, cutoff, TP, FP, FN, TN in any order;
  // diagmeta's tpos/fpos/fneg/tneg/cutpoint/studlab are understood). Without a heading the order is
  // study, cutoff, TP, FP, FN, TN.
  const ALIASES = { study: 'study', studlab: 'study', author: 'study', id: 'study', study_id: 'study', cutoff: 'cutoff', cutpoint: 'cutoff', threshold: 'cutoff', cut: 'cutoff',
    tp: 'TP', tpos: 'TP', fp: 'FP', fpos: 'FP', fn: 'FN', fneg: 'FN', tn: 'TN', tneg: 'TN' };
  function parse(text) {
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l[0] !== '#');
    if (!lines.length) fail('No data. Enter one row per study and cutoff: study, cutoff, TP, FP, FN, TN.');
    const sep = lines.some((l) => l.indexOf('\t') >= 0) ? '\t' : lines.some((l) => l.indexOf(';') >= 0) ? ';' : ',';
    const split = (l) => l.split(sep).map((c) => c.trim());
    const num = (s) => { const t = sep === ',' ? s : s.replace(',', '.'); return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : NaN; };
    let cols = ['study', 'cutoff', 'TP', 'FP', 'FN', 'TN'], start = 0;
    const h = split(lines[0]).map((c) => ALIASES[c.toLowerCase()]);
    if (h.filter(Boolean).length >= 5) {
      for (const need of ['cutoff', 'TP', 'FP', 'FN', 'TN']) if (h.indexOf(need) < 0) fail('The heading line has no column for ' + need + '.');
      if (h.indexOf('study') < 0) fail('The heading line has no column for the study.');
      cols = h; start = 1;
    }
    const rows = [];
    for (let i = start; i < lines.length; i++) {
      const c = split(lines[i]);
      if (sep === ',' && c.length > cols.length && c.length >= 2 * cols.length - 2) fail('Line ' + (i + 1) + ' has more values than columns. If the numbers use a decimal comma, separate the columns with semicolons or tabs.');
      if (c.length !== cols.length) fail('Line ' + (i + 1) + ' has ' + c.length + ' values; ' + cols.length + ' are expected (' + cols.map((v) => v || '-').join(', ') + ').');
      const r = {}; cols.forEach((nm, j) => { if (nm === 'study') r.study = c[j]; else if (nm) r[nm] = num(c[j]); });
      for (const nm of ['cutoff', 'TP', 'FP', 'FN', 'TN']) if (!Number.isFinite(r[nm])) fail('Line ' + (i + 1) + ': "' + c[cols.indexOf(nm)] + '" is not a number (' + nm + ').');
      for (const nm of ['TP', 'FP', 'FN', 'TN']) if (r[nm] < 0 || Math.round(r[nm]) !== r[nm]) fail('Line ' + (i + 1) + ': ' + nm + ' must be a whole number of 0 or more.');
      if (!r.study) fail('Line ' + (i + 1) + ': the study label is empty.');
      rows.push(r);
    }
    return rows;
  }

  // example data of the panel; written by validate/cutoffs-reference-build.mjs from the data the R reference was run on
  const EXAMPLES = /*EXAMPLES*/{"schneider.log":{"label":"Schneider 2017 (FeNO for asthma, 29 studies), log cutoff","log":true,"rows":[["Arora 2006 ",6,133,34,5,0],["Arora 2006 ",7,131,33,7,1],["Arora 2006 ",8,130,31,8,3],["Arora 2006 ",9,127,30,11,4],["Arora 2006 ",10,119,28,19,6],["Arora 2006 ",11,115,26,23,8],["Arora 2006 ",12,113,25,25,9],["Arora 2006 ",13,110,21,28,13],["Arora 2006 ",14,102,19,36,15],["Arora 2006 ",15,98,19,40,15],["Arora 2006 ",16,92,17,46,17],["Arora 2006 ",17,87,14,51,20],["Arora 2006 ",18,83,14,55,20],["Arora 2006 ",19,78,13,60,21],["Arora 2006 ",20,73,11,65,23],["Arora 2006 ",25,56,7,82,27],["Arora 2006 ",30,45,7,93,27],["Arora 2006 ",40,32,3,106,31],["Arora 2006 ",46,23,0,115,34],["Cordeiro 2011 ",27,33,6,9,66],["El Halawini 2003 ",12,7,29,0,13],["El Halawini 2003 ",18,6,19,1,23],["El Halawini 2003 ",22,5,17,2,25],["El Halawini 2003 ",47,2,6,5,36],["Florentin 2014 ",10.5,13,70,6,89],["Fortuna 2007 ",20,17,10,5,18],["Fukuhara 2011 ",40,33,2,9,17],["Giovannini 2014 ",30,3,0,18,21],["Heffler 2006 ",10,18,29,0,1],["Heffler 2006 ",15,18,26,0,4],["Heffler 2006 ",20,18,20,0,10],["Heffler 2006 ",25,18,16,0,14],["Heffler 2006 ",30,14,15,4,15],["Heffler 2006 ",34,14,14,4,16],["Heffler 2006 ",36,14,12,4,18],["Heffler 2006 ",40,11,11,7,19],["Heffler 2006 ",45,11,8,7,22],["Heffler 2006 ",50,10,7,8,23],["Heffler 2006 ",55,9,6,9,24],["Heffler 2006 ",60,9,4,9,26],["Heffler 2006 ",65,8,4,10,26],["Heffler 2006 ",75,8,3,10,27],["Heffler 2006 ",80,7,1,11,29],["Heffler 2006 ",85,5,1,13,29],["Heffler 2006 ",100,5,0,13,30],["Katsoulis 2013 ",10,39,39,9,25],["Katsoulis 2013 ",15,35,33,13,31],["Katsoulis 2013 ",20,31,26,17,38],["Katsoulis 2013 ",25,24,16,24,48],["Katsoulis 2013 ",30,24,12,24,52],["Katsoulis 2013 ",32,23,10,25,54],["Kostikas 2008 ",10,54,56,9,30],["Kostikas 2008 ",15,43,29,20,57],["Kostikas 2008 ",19,33,13,30,73],["Kostikas 2008 ",20,31,13,32,73],["Kostikas 2008 ",25,19,7,44,79],["Kostikas 2008 ",30,16,4,47,82],["Kowal 2009 ",10,178,362,0,0],["Kowal 2009 ",20,172,222,6,140],["Kowal 2009 ",30,162,107,16,255],["Kowal 2009 ",40,156,59,22,303],["Kowal 2009 ",50,127,34,51,328],["Kowal 2009 ",60,115,18,63,344],["Kowal 2009 ",70,110,10,68,352],["Kowal 2009 ",80,102,8,76,354],["Kowal 2009 ",90,84,3,94,359],["Kowal 2009 ",100,71,0,107,362],["Linkosalo 2012 ",10,16,8,2,4],["Linkosalo 2012 ",20,13,2,5,10],["Linkosalo 2012 ",30,9,1,9,11],["Linkosalo 2012 ",40,7,1,11,11],["Linkosalo 2012 ",50,2,1,16,11],["Malinovschi 2012 current smoker",10,25,42,7,38],["Malinovschi 2012 current smoker",15,18,22,14,58],["Malinovschi 2012 current smoker",17,18,14,14,66],["Malinovschi 2012 current smoker",20,14,10,18,70],["Malinovschi 2012 current smoker",25,8,6,24,74],["Malinovschi 2012 current smoker",30,6,5,26,75],["Malinovschi 2012 current smoker",35,5,3,27,77],["Malinovschi 2012 current smoker",50,3,2,29,78],["Malinovschi 2012 ex-smoker",10,18,36,1,7],["Malinovschi 2012 ex-smoker",15,15,23,4,20],["Malinovschi 2012 ex-smoker",20,13,11,6,32],["Malinovschi 2012 ex-smoker",22,12,6,7,37],["Malinovschi 2012 ex-smoker",25,8,4,11,39],["Malinovschi 2012 ex-smoker",30,8,2,11,41],["Malinovschi 2012 ex-smoker",35,7,1,12,42],["Malinovschi 2012 ex-smoker",50,3,1,16,42],["Malinovschi 2012 never smoker",10,41,46,4,17],["Malinovschi 2012 never smoker",15,35,23,10,40],["Malinovschi 2012 never smoker",20,23,11,22,52],["Malinovschi 2012 never smoker",25,18,7,27,56],["Malinovschi 2012 never smoker",30,16,6,29,57],["Malinovschi 2012 never smoker",35,12,4,33,59],["Malinovschi 2012 never smoker",50,9,3,36,60],["Pedrosa 2010 ",40,26,22,9,57],["Pizzimenti 2009 ",55,11,17,3,125],["Sato 2008 ",14,47,17,1,6],["Sato 2008 ",18.5,46,12,2,11],["Sato 2008 ",27.4,42,6,6,17],["Sato 2008 ",38.8,38,2,10,21],["Sato 2008 ",50.6,33,0,15,23],["Schleich 2012 ",34,29,4,53,88],["Schneider 2009 ",12,64,65,11,20],["Schneider 2009 ",16,52,40,23,45],["Schneider 2009 ",20,48,36,27,49],["Schneider 2009 ",35,24,14,51,71],["Schneider 2009 ",46,24,6,51,79],["Schneider 2009 ",76,10,0,65,85],["Schneider 2013 ",9,148,208,6,31],["Schneider 2013 ",12,131,170,23,69],["Schneider 2013 ",16,108,127,46,112],["Schneider 2013 ",20,92,88,62,151],["Schneider 2013 ",25,75,60,79,179],["Schneider 2013 ",35,51,29,103,210],["Schneider 2013 ",41,42,19,112,220],["Schneider 2013 ",42,40,19,114,220],["Schneider 2013 ",43,39,19,116,220],["Schneider 2013 ",44,39,19,116,220],["Schneider 2013 ",45,39,19,116,220],["Schneider 2013 ",46,35,19,119,220],["Schneider 2013 ",71,28,7,126,232],["Sivan 2009 ",15,62,13,7,31],["Sivan 2009 ",19,59,5,10,39],["Sivan 2009 ",25,52,5,17,39],["Smith 2004 ",15,15,11,2,19],["Smith 2004 ",20,15,6,2,24],["Smith 2004 ",25,12,5,5,25],["Smith 2004 ",30,12,4,5,26],["Smith 2005 ",15,22,13,5,12],["Smith 2005 ",47,15,2,12,23],["Voutilainen 2013 ",30,13,6,17,51],["Wang 2015 bronchodilatation",41,134,83,51,247],["Wang 2015 bronchoprovocation",64,65,16,60,327],["Woo 2012 ",5,157,67,10,11],["Woo 2012 ",10,134,43,33,35],["Woo 2012 ",15,120,26,47,52],["Woo 2012 ",20,101,15,66,63],["Woo 2012 ",21,95,10,72,68],["Woo 2012 ",22,90,10,77,68],["Woo 2012 ",23,86,7,81,71],["Woo 2012 ",24,84,7,83,71],["Woo 2012 ",25,83,6,84,72],["Woo 2012 ",30,71,4,96,74],["Woo 2012 ",35,54,1,113,77],["Woo 2012 ",40,41,1,126,77],["Woo 2012 ",41,39,0,128,78],["Woo 2012 ",45,29,0,138,78],["Woo 2012 ",50,24,0,143,78],["Zhang 2011 ",40,29,9,10,58]]},"simA":{"label":"Simulated, 10 studies, 3 to 6 cutoffs","log":false,"rows":[["Study 01",20,69,2,26,71],["Study 01",28,36,1,59,72],["Study 01",36,8,0,87,73],["Study 02",12,120,121,2,6],["Study 02",16,117,94,5,33],["Study 02",20,109,65,13,62],["Study 02",42,22,0,100,127],["Study 03",12,70,82,3,24],["Study 03",24,54,13,19,93],["Study 03",36,10,0,63,106],["Study 03",42,3,0,70,106],["Study 04",12,87,51,0,3],["Study 04",32,52,1,35,53],["Study 04",42,11,0,76,54],["Study 05",12,152,97,1,4],["Study 05",16,151,81,2,20],["Study 05",20,144,56,9,45],["Study 05",32,95,5,58,96],["Study 06",12,102,110,0,1],["Study 06",16,100,100,2,11],["Study 06",24,90,56,12,55],["Study 06",28,85,22,17,89],["Study 06",32,73,11,29,100],["Study 07",12,96,102,0,16],["Study 07",20,87,53,9,65],["Study 07",24,77,21,19,97],["Study 07",28,62,9,34,109],["Study 07",32,47,3,49,115],["Study 08",12,158,113,2,7],["Study 08",20,153,59,7,61],["Study 08",24,136,31,24,89],["Study 08",32,78,2,82,118],["Study 09",20,144,38,1,4],["Study 09",28,129,23,16,19],["Study 09",32,116,5,29,37],["Study 09",36,94,2,51,40],["Study 09",42,47,0,98,42],["Study 10",16,140,52,11,26],["Study 10",20,130,35,21,43],["Study 10",28,104,5,47,73],["Study 10",32,75,1,76,77],["Study 10",36,40,0,111,78],["Study 10",42,19,0,132,78]]},"simD":{"label":"Simulated lognormal marker, 8 studies, log cutoff","log":true,"rows":[["Study 01",3.32,112,48,0,0],["Study 01",4.953,112,47,0,1],["Study 01",16.445,95,18,17,30],["Study 02",4.953,133,65,24,88],["Study 02",7.389,118,27,39,126],["Study 02",16.445,66,2,91,151],["Study 02",24.533,38,0,119,153],["Study 02",36.598,19,0,138,153],["Study 03",3.32,143,121,0,13],["Study 03",4.953,140,103,3,31],["Study 03",11.023,121,39,22,95],["Study 04",3.32,57,133,0,13],["Study 04",4.953,55,108,2,38],["Study 04",24.533,26,9,31,137],["Study 05",4.953,108,108,1,5],["Study 05",7.389,104,97,5,16],["Study 05",11.023,100,69,9,44],["Study 05",16.445,94,34,15,79],["Study 06",11.023,89,21,28,111],["Study 06",16.445,70,6,47,126],["Study 06",36.598,40,0,77,132],["Study 06",66.686,24,0,93,132],["Study 07",3.32,82,131,0,7],["Study 07",7.389,79,86,3,52],["Study 07",16.445,60,16,22,122],["Study 07",24.533,46,4,36,134],["Study 07",66.686,12,0,70,138],["Study 08",3.32,43,121,0,6],["Study 08",7.389,40,58,3,69],["Study 08",11.023,36,29,7,98],["Study 08",24.533,22,2,21,125],["Study 08",66.686,4,0,39,127]]}}/*/EXAMPLES*/;

  const api = { MODELS, WEIGHTS, EXAMPLES, dataChecks, fit, summarise, analyse, diagstats, statsAt, parse, optimalCutoff, optcutVar, optcutR, optcutVarR, aucExact, regrOf,
    _pnorm: pnorm, _qnorm: qnorm, _dist: dist, _minimise: minimise };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmCutoffs = api;
})(typeof window !== 'undefined' ? window : globalThis);
